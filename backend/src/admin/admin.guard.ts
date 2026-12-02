import { ForbiddenException, Inject, Injectable } from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AuthUser } from '../auth/auth.service';
import { MESSAGES } from '../common/messages';
import { PG_CONNECTION } from '../db/dbProvider';
import type * as schema from '../db/schema';
import { users } from '../db/schema';
import { eq } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { isUUID } from 'class-validator';

@Injectable()
export class AdminGuard implements CanActivate {
  private readonly allowedIds: Set<string>;

  constructor(
    config: ConfigService,
    @Inject(PG_CONNECTION) private readonly db: NodePgDatabase<typeof schema>,
  ) {
    const ids = config.get<string>('ADMIN_USER_IDS', '');
    this.allowedIds = new Set(
      ids
        .split(',')
        .map((id) => id.trim().toLowerCase())
        .filter(Boolean),
    );
  }

  isBootstrap(id: string): boolean {
    return this.allowedIds.has(id.toLowerCase());
  }

  bootstrapIds(): string[] {
    return [...this.allowedIds].filter((id) => isUUID(id));
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const { user } = context.switchToHttp().getRequest<{ user?: AuthUser }>();
    if (user) {
      if (this.isBootstrap(user.id)) return true;
      const account = await this.db.query.users.findFirst({
        columns: { adminStaff: true, suspendedAt: true },
        where: eq(users.id, user.id),
      });
      if (account?.adminStaff && !account.suspendedAt) return true;
    }
    throw new ForbiddenException(MESSAGES.ADMIN.ACCESS_REQUIRED);
  }
}
