import {
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { and, desc, eq, gt, isNull, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { OAuth2Client } from 'google-auth-library';
import { PG_CONNECTION } from '../db/dbProvider';
import * as schema from '../db/schema';
import { passwordResetTokens, refreshTokens, users } from '../db/schema';
import { MESSAGES } from '../common/messages';
import { MailService } from '../common/mail/mail.service';
import type {
  OnboardingInterest,
  OnboardingProfileInput,
} from '../../../shared/index';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';

const BCRYPT_ROUNDS = 10;
const REFRESH_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

/** Sanitized user shape — never contains passwordHash. */
export interface AuthUser {
  id: string;
  email: string;
  username: string | null;
  name: string;
  avatarUrl: string | null;
  bannerUrl?: string | null;
  bio: string | null;
  homeBase: string | null;
  onboardingInterests: OnboardingInterest[];
  privateProfile: boolean;
  hasPassword: boolean;
  passwordChangedAt: string | null;
  /** Refresh-token row id of the session that issued this request. */
  sessionId?: string | null;
}

export interface SessionMeta {
  deviceName?: string | null;
  platform?: string | null;
}

export interface TokensResponse {
  accessToken: string;
  refreshToken: string;
  user: AuthUser;
}

interface GoogleProfile {
  email: string;
  name: string;
  avatarUrl: string | null;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  /** Verifies Google id_tokens for the mobile token-exchange endpoint. */
  private readonly oauthClient = new OAuth2Client();

  constructor(
    @Inject(PG_CONNECTION) private readonly db: NodePgDatabase<typeof schema>,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly mailService: MailService,
  ) {}

  async register(dto: RegisterDto): Promise<TokensResponse> {
    const existing = await this.db.query.users.findFirst({
      where: eq(users.email, dto.email.toLowerCase()),
    });
    if (existing) {
      throw new ConflictException(MESSAGES.AUTH.EMAIL_EXISTS);
    }

    const username = dto.username?.trim().toLowerCase() || null;
    if (username) {
      const existingUsername = await this.db.query.users.findFirst({
        where: eq(users.username, username),
      });
      if (existingUsername) {
        throw new ConflictException(MESSAGES.AUTH.USERNAME_TAKEN);
      }
    }

    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);
    const hasOnboardingSubmission =
      dto.onboardingPlan !== undefined || dto.onboardingInterests !== undefined;
    const [user] = await this.db
      .insert(users)
      .values({
        email: dto.email.toLowerCase(),
        name: username ?? dto.name,
        username,
        passwordHash,
        passwordChangedAt: new Date(),
        onboardingPlan: dto.onboardingPlan ?? null,
        onboardingInterests: dto.onboardingInterests ?? [],
        onboardingCompletedAt: hasOnboardingSubmission ? new Date() : null,
      })
      .returning();

    const tokens = await this.issueTokens(user.id, this.db, {
      deviceName: dto.deviceName ?? 'Web browser',
      platform: dto.platform ?? 'web',
    });
    void this.mailService.sendWelcomeEmail(user.email, user.name).catch(() => {
      this.logger.warn('Could not prepare a welcome email.');
    });
    return tokens;
  }

  async login(dto: LoginDto): Promise<TokensResponse> {
    const user = await this.db.query.users.findFirst({
      where: eq(users.email, dto.email.toLowerCase()),
    });
    if (!user?.passwordHash) {
      throw new UnauthorizedException(MESSAGES.AUTH.INVALID_CREDENTIALS);
    }
    const valid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedException(MESSAGES.AUTH.INVALID_CREDENTIALS);
    }
    return this.issueTokens(user.id, this.db, {
      deviceName: dto.deviceName ?? 'Web browser',
      platform: dto.platform ?? 'web',
    });
  }

  /** Verifies + rotates a refresh token: revokes the old one, issues a new pair. */
  async refresh(refreshToken: string): Promise<TokensResponse> {
    const payload = await this.verifyRefreshToken(refreshToken);
    const tokenHash = this.hashToken(refreshToken);
    return this.db.transaction(async (tx) => {
      // Serialize rotation with account-wide revocation and other rotations.
      const [account] = await tx
        .select({
          sessionVersion: users.sessionVersion,
          suspendedAt: users.suspendedAt,
        })
        .from(users)
        .where(eq(users.id, payload.sub))
        .for('update');
      if (
        !account ||
        account.suspendedAt ||
        account.sessionVersion !== (payload.ver ?? 0)
      ) {
        throw new UnauthorizedException(MESSAGES.AUTH.INVALID_REFRESH_TOKEN);
      }
      const stored = await tx.query.refreshTokens.findFirst({
        where: and(
          eq(refreshTokens.tokenHash, tokenHash),
          eq(refreshTokens.userId, payload.sub),
          isNull(refreshTokens.revokedAt),
        ),
      });
      if (!stored || stored.expiresAt.getTime() < Date.now()) {
        throw new UnauthorizedException(MESSAGES.AUTH.INVALID_REFRESH_TOKEN);
      }
      await tx
        .update(refreshTokens)
        .set({ revokedAt: new Date() })
        .where(eq(refreshTokens.id, stored.id));
      return this.issueTokens(stored.userId, tx, {
        deviceName: stored.deviceName,
        platform: stored.platform,
      });
    });
  }

  async logout(refreshToken: string): Promise<void> {
    const payload = await this.verifyRefreshToken(refreshToken).catch(
      () => null,
    );
    if (!payload) {
      return; // already invalid — nothing to revoke
    }
    const stored = await this.db.query.refreshTokens.findFirst({
      where: and(
        eq(refreshTokens.tokenHash, this.hashToken(refreshToken)),
        eq(refreshTokens.userId, payload.sub),
      ),
    });
    if (stored) {
      await this.revokeRefreshToken(stored.id);
    }
  }

  async findOrCreateGoogleUser(
    profile: GoogleProfile,
    onboarding?: OnboardingProfileInput,
  ): Promise<AuthUser> {
    const email = profile.email.toLowerCase();
    const existing = await this.db.query.users.findFirst({
      where: eq(users.email, email),
    });
    if (existing) {
      return this.toAuthUser(existing);
    }
    const hasOnboardingSubmission =
      onboarding?.onboardingPlan !== undefined ||
      onboarding?.onboardingInterests !== undefined;
    const [user] = await this.db
      .insert(users)
      .values({
        email,
        name: profile.name,
        avatarUrl: profile.avatarUrl,
        onboardingPlan: onboarding?.onboardingPlan ?? null,
        onboardingInterests: onboarding?.onboardingInterests ?? [],
        onboardingCompletedAt: hasOnboardingSubmission ? new Date() : null,
        // no passwordHash — account can only sign in via Google
      })
      .returning();
    return this.toAuthUser(user);
  }

  /**
   * Mobile Google sign-in: verify the app-supplied id_token against Google,
   * find-or-create the user, then issue the app's own JWT pair.
   */
  async googleMobileSignIn(
    idToken: string,
    onboarding?: OnboardingProfileInput,
    meta?: SessionMeta,
  ): Promise<TokensResponse> {
    const clientId = this.configService.getOrThrow<string>('GOOGLE_CLIENT_ID');
    const ticket = await this.oauthClient
      .verifyIdToken({ idToken, audience: clientId })
      .catch(() => {
        throw new UnauthorizedException(MESSAGES.AUTH.GOOGLE_ID_TOKEN_INVALID);
      });

    const payload = ticket.getPayload();
    const email = payload?.email;
    if (!payload?.sub || !email || payload.email_verified === false) {
      throw new UnauthorizedException(MESSAGES.AUTH.GOOGLE_NO_EMAIL);
    }
    if (payload.exp * 1000 < Date.now()) {
      throw new UnauthorizedException(MESSAGES.AUTH.GOOGLE_ID_TOKEN_EXPIRED);
    }

    const user = await this.findOrCreateGoogleUser(
      {
        email,
        name: payload.name ?? email.split('@')[0],
        avatarUrl: payload.picture ?? null,
      },
      onboarding,
    );
    return this.issueTokens(user.id, this.db, {
      deviceName: meta?.deviceName ?? 'Web browser',
      platform: meta?.platform ?? 'web',
    });
  }

  async getUserById(
    id: string,
    sessionVersion = 0,
    sessionId?: string | null,
  ): Promise<AuthUser> {
    const user = await this.requireActiveAccount(id, this.db);
    if ((user.sessionVersion ?? 0) !== sessionVersion) {
      throw new UnauthorizedException(MESSAGES.AUTH.INVALID_CREDENTIALS);
    }
    return { ...this.toAuthUser(user), sessionId: sessionId ?? null };
  }

  /** Active refresh sessions for the signed-in account (devices list). */
  async listSessions(userId: string, currentSessionId?: string | null) {
    const rows = await this.db.query.refreshTokens.findMany({
      where: and(
        eq(refreshTokens.userId, userId),
        isNull(refreshTokens.revokedAt),
        gt(refreshTokens.expiresAt, new Date()),
      ),
      orderBy: [desc(refreshTokens.lastUsedAt), desc(refreshTokens.createdAt)],
    });
    return {
      sessions: rows.map((row) => ({
        id: row.id,
        deviceName: row.deviceName,
        platform: row.platform,
        createdAt: row.createdAt.toISOString(),
        lastUsedAt: row.lastUsedAt.toISOString(),
        expiresAt: row.expiresAt.toISOString(),
        current: row.id === currentSessionId,
      })),
    };
  }

  /** Revoke one refresh session that belongs to the signed-in account. */
  async revokeSession(userId: string, sessionId: string) {
    const session = await this.db.query.refreshTokens.findFirst({
      where: and(
        eq(refreshTokens.id, sessionId),
        eq(refreshTokens.userId, userId),
      ),
      columns: { id: true, revokedAt: true },
    });
    if (!session) {
      throw new NotFoundException(MESSAGES.AUTH.SESSION_NOT_FOUND);
    }
    if (!session.revokedAt) {
      await this.db
        .update(refreshTokens)
        .set({ revokedAt: new Date() })
        .where(eq(refreshTokens.id, sessionId));
    }
    return { revoked: true };
  }

  private async requireActiveAccount(
    id: string,
    db: Pick<NodePgDatabase<typeof schema>, 'query'>,
  ) {
    const user = await db.query.users.findFirst({
      where: eq(users.id, id),
    });
    if (!user) {
      throw new UnauthorizedException(MESSAGES.AUTH.USER_NOT_FOUND);
    }
    if (user.suspendedAt)
      throw new UnauthorizedException(MESSAGES.ADMIN.SUSPENDED_ACCOUNT);
    return user;
  }

  async issueTokens(
    userId: string,
    db: Pick<NodePgDatabase<typeof schema>, 'insert' | 'query'> = this.db,
    meta?: SessionMeta,
  ): Promise<TokensResponse> {
    const account = await this.requireActiveAccount(userId, db);
    const refreshToken = await this.jwtService.signAsync(
      { sub: userId, ver: account.sessionVersion ?? 0 },
      {
        secret: this.configService.getOrThrow('JWT_REFRESH_SECRET'),
        expiresIn: '7d',
        jwtid: randomUUID(),
      },
    );

    const now = new Date();
    const [session] = await db
      .insert(refreshTokens)
      .values({
        userId,
        tokenHash: this.hashToken(refreshToken),
        deviceName: meta?.deviceName ?? null,
        platform: meta?.platform ?? null,
        lastUsedAt: now,
        expiresAt: new Date(now.getTime() + REFRESH_TTL_MS),
      })
      .returning({ id: refreshTokens.id });

    const accessToken = await this.jwtService.signAsync({
      sub: userId,
      ver: account.sessionVersion ?? 0,
      sid: session.id,
    });
    const user: AuthUser = {
      ...this.toAuthUser(account),
      sessionId: session.id,
    };

    return { accessToken, refreshToken, user };
  }

  // ── Password Reset ─────────────────────────────────────

  async forgotPassword(email: string): Promise<{ success: boolean }> {
    const user = await this.db.query.users.findFirst({
      where: eq(users.email, email.toLowerCase()),
    });
    // Always return success to prevent email enumeration. Google-only accounts
    // also receive a link so they can set a password for email sign-in.
    if (!user) {
      return { success: true };
    }

    // Generate a random token and store its hash.
    const rawToken = randomBytes(32).toString('hex');
    const tokenHash = this.hashToken(rawToken);
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour

    await this.db.insert(passwordResetTokens).values({
      userId: user.id,
      tokenHash,
      expiresAt,
    });

    const frontendUrl = this.configService.getOrThrow<string>('FRONTEND_URL');
    await this.mailService
      .sendPasswordResetEmail(user.email, rawToken, frontendUrl)
      .catch(() => {
        this.logger.warn('Could not prepare a password reset email.');
      });

    return { success: true };
  }

  async resetPassword(
    token: string,
    newPassword: string,
  ): Promise<TokensResponse> {
    const tokenHash = this.hashToken(token);
    const stored = await this.db.query.passwordResetTokens.findFirst({
      where: and(
        eq(passwordResetTokens.tokenHash, tokenHash),
        isNull(passwordResetTokens.usedAt),
      ),
    });

    if (!stored || stored.expiresAt.getTime() < Date.now()) {
      throw new UnauthorizedException(MESSAGES.AUTH.INVALID_RESET_TOKEN);
    }

    const passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
    return this.db.transaction(async (tx) => {
      const [account] = await tx
        .select({ id: users.id, suspendedAt: users.suspendedAt })
        .from(users)
        .where(eq(users.id, stored.userId))
        .for('update');
      if (!account || account.suspendedAt) {
        throw new UnauthorizedException(MESSAGES.AUTH.INVALID_RESET_TOKEN);
      }

      const now = new Date();
      const [claimed] = await tx
        .update(passwordResetTokens)
        .set({ usedAt: now })
        .where(
          and(
            eq(passwordResetTokens.id, stored.id),
            isNull(passwordResetTokens.usedAt),
            gt(passwordResetTokens.expiresAt, now),
          ),
        )
        .returning({ id: passwordResetTokens.id });
      if (!claimed) {
        throw new UnauthorizedException(MESSAGES.AUTH.INVALID_RESET_TOKEN);
      }

      await tx
        .update(passwordResetTokens)
        .set({ usedAt: now })
        .where(
          and(
            eq(passwordResetTokens.userId, account.id),
            isNull(passwordResetTokens.usedAt),
          ),
        );
      await tx
        .update(users)
        .set({
          passwordHash,
          passwordChangedAt: now,
          updatedAt: now,
          sessionVersion: sql`${users.sessionVersion} + 1`,
        })
        .where(eq(users.id, account.id));
      await tx
        .update(refreshTokens)
        .set({ revokedAt: now })
        .where(
          and(
            eq(refreshTokens.userId, account.id),
            isNull(refreshTokens.revokedAt),
          ),
        );
      return this.issueTokens(account.id, tx, {
        deviceName: 'Web browser',
        platform: 'web',
      });
    });
  }

  private async verifyRefreshToken(
    refreshToken: string,
  ): Promise<{ sub: string; ver?: number }> {
    try {
      return await this.jwtService.verifyAsync<{ sub: string; ver?: number }>(
        refreshToken,
        {
          secret: this.configService.getOrThrow('JWT_REFRESH_SECRET'),
        },
      );
    } catch {
      throw new UnauthorizedException(MESSAGES.AUTH.INVALID_REFRESH_TOKEN);
    }
  }

  private async revokeRefreshToken(id: string): Promise<void> {
    await this.db
      .update(refreshTokens)
      .set({ revokedAt: new Date() })
      .where(eq(refreshTokens.id, id));
  }

  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  private toAuthUser(user: {
    id: string;
    email: string;
    username?: string | null;
    name: string;
    avatarUrl: string | null;
    bannerUrl?: string | null;
    bio: string | null;
    homeBase?: string | null;
    onboardingInterests?: string[] | null;
    privateProfile: boolean;
    passwordHash?: string | null;
    passwordChangedAt?: Date | null;
  }): AuthUser {
    return {
      id: user.id,
      email: user.email,
      username: user.username ?? null,
      name: user.name,
      avatarUrl: user.avatarUrl,
      bannerUrl: user.bannerUrl ?? null,
      bio: user.bio,
      homeBase: user.homeBase ?? null,
      onboardingInterests: (user.onboardingInterests ??
        []) as OnboardingInterest[],
      privateProfile: user.privateProfile,
      hasPassword: Boolean(user.passwordHash),
      passwordChangedAt: user.passwordChangedAt
        ? user.passwordChangedAt.toISOString()
        : null,
    };
  }
}
