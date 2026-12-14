import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GoogleAuth } from 'google-auth-library';
import { eq, and, inArray } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { PG_CONNECTION } from '../db/dbProvider';
import * as schema from '../db/schema';
import {
  boardNotificationSettings,
  conversations,
  pushTokens,
  userSettings,
} from '../db/schema';
import { isNotificationPreferenceEnabled } from '../common/notification-preferences';
import type { NotificationPreferenceKey } from '../../../shared/index';

export type PushPlatform = 'EXPO' | 'FCM' | 'WEB_PUSH';

export interface PushPayload {
  title: string;
  body: string;
  /** Extra key/value pairs delivered with the notification (deep links, ids). */
  data?: Record<string, string>;
  /** Internal preference category; this value is not sent to push providers. */
  preference?: NotificationPreferenceKey;
}

interface ServiceAccountCreds {
  project_id: string;
  client_email: string;
  private_key: string;
}

interface ExpoPushTicket {
  status?: 'ok' | 'error';
  message?: string;
  details?: { error?: string };
}

interface ExpoPushResponse {
  data?: ExpoPushTicket[];
}

interface RegisteredPushDevice {
  token: string;
  platform: PushPlatform;
}

const FCM_SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';
const FCM_ENDPOINT = (projectId: string) =>
  `https://fcm.googleapis.com/v1/projects/${projectId}/messages:send`;
const EXPO_PUSH_ENDPOINT = 'https://exp.host/--/api/v2/push/send';
const PUSH_NOTIFICATION_CHANNEL_ID = 'outscout-updates';
const EXPO_BATCH_SIZE = 100;
const FCM_CONCURRENCY = 10;

/**
 * Device push delivery for Expo Push Service and FCM HTTP v1.
 *
 * Tokens are stored in `push_tokens` (Postgres = source of truth). Delivery
 * uses the FCM v1 REST API with an OAuth2 token minted from a service
 * account (google-auth-library — no firebase-admin dependency). Direct FCM
 * delivery is skipped without that account; Expo delivery does not depend
 * on Firebase credentials.
 *
 * Expo push tokens are only valid with Expo's push gateway. Native FCM tokens
 * use one FCM HTTP v1 request per token. Web Push subscriptions require a
 * separate Web Push transport and are intentionally not sent to either API.
 */
@Injectable()
export class PushService {
  private readonly logger = new Logger(PushService.name);
  private readonly configured: boolean;
  private readonly projectId: string | null;
  private readonly googleAuth: GoogleAuth | null;

  constructor(
    @Inject(PG_CONNECTION) private readonly db: NodePgDatabase<typeof schema>,
    private readonly configService: ConfigService,
  ) {
    const creds = this.resolveServiceAccount();
    if (creds) {
      this.configured = true;
      this.projectId = creds.project_id;
      this.googleAuth = new GoogleAuth({
        credentials: {
          client_email: creds.client_email,
          private_key: creds.private_key,
          project_id: creds.project_id,
        },
        scopes: [FCM_SCOPE],
      });
    } else {
      this.configured = false;
      this.projectId = null;
      this.googleAuth = null;
      this.logger.warn(
        'No FCM service account configured (FCM_SERVICE_ACCOUNT_JSON or ' +
          'FCM_PROJECT_ID/FCM_CLIENT_EMAIL/FCM_PRIVATE_KEY) — direct FCM delivery is disabled; Expo delivery remains available',
      );
    }
  }

  // ── Token management ──────────────────────────────────────

  /** Register (or refresh) a device token for the user. Idempotent. */
  async registerToken(
    userId: string,
    token: string,
    platform: PushPlatform = 'EXPO',
  ): Promise<{ registered: boolean }> {
    await this.db
      .insert(pushTokens)
      .values({ userId, token, platform })
      .onConflictDoUpdate({
        target: pushTokens.token,
        set: { userId, platform, updatedAt: new Date() },
      });
    return { registered: true };
  }

  /** Remove a device token (app uninstall / token rotation). */
  async unregisterToken(
    userId: string,
    token: string,
  ): Promise<{ unregistered: boolean }> {
    await this.db
      .delete(pushTokens)
      .where(and(eq(pushTokens.userId, userId), eq(pushTokens.token, token)));
    return { unregistered: true };
  }

  // ── Delivery ──────────────────────────────────────────────

  /**
   * Send a push notification to one user if they have push enabled and at
   * least one registered device. Never throws — delivery failures are
   * logged, they must not break the calling business flow.
   */
  async sendToUser(userId: string, payload: PushPayload): Promise<void> {
    try {
      if (
        !(await this.pushEnabled(userId, payload.preference)) ||
        !(await this.excludeBoardMuted([userId], payload)).length
      ) {
        return;
      }
      const rows = await this.db
        .select({ token: pushTokens.token, platform: pushTokens.platform })
        .from(pushTokens)
        .where(eq(pushTokens.userId, userId));
      if (rows.length === 0) {
        return;
      }
      await this.deliver(
        rows.map((row) => ({
          token: row.token,
          platform: row.platform as PushPlatform,
        })),
        payload,
      );
    } catch (error) {
      this.logger.warn(
        `Push delivery failed for user ${userId}: ${String(error)}`,
      );
    }
  }

  /** Send to devices for many users. Never throws. */
  async sendToUsers(userIds: string[], payload: PushPayload): Promise<void> {
    if (userIds.length === 0) {
      return;
    }
    try {
      const categoryEnabled = await this.filterPushEnabled(
        userIds,
        payload.preference,
      );
      const enabled = await this.excludeBoardMuted(categoryEnabled, payload);
      if (enabled.length === 0) {
        return;
      }
      const rows = await this.db
        .select({ token: pushTokens.token, platform: pushTokens.platform })
        .from(pushTokens)
        .where(inArray(pushTokens.userId, enabled));
      await this.deliver(
        rows.map((row) => ({
          token: row.token,
          platform: row.platform as PushPlatform,
        })),
        payload,
      );
    } catch (error) {
      this.logger.warn(`Push batch delivery failed: ${String(error)}`);
    }
  }

  /** Prefer a category-specific alert, falling back to another enabled category. */
  async sendToUsersWithFallback(
    userIds: string[],
    preferredPayload: PushPayload,
    fallbackPayload: PushPayload,
  ): Promise<void> {
    if (!userIds.length) return;

    try {
      const preferredAllowed = await this.excludeBoardMuted(
        userIds,
        preferredPayload,
      );
      const uniqueIds = [
        ...new Set(
          await this.excludeBoardMuted(preferredAllowed, fallbackPayload),
        ),
      ];
      if (!uniqueIds.length) return;
      const settings = await this.db.query.userSettings.findMany({
        columns: {
          userId: true,
          notificationsEnabled: true,
          notificationPreferences: true,
        },
        where: inArray(userSettings.userId, uniqueIds),
      });
      const byUser = new Map(
        settings.map((setting) => [setting.userId, setting]),
      );
      const preferredIds: string[] = [];
      const fallbackIds: string[] = [];
      for (const userId of uniqueIds) {
        const setting = byUser.get(userId);
        if (setting && !setting.notificationsEnabled) continue;
        if (
          isNotificationPreferenceEnabled(
            setting?.notificationPreferences,
            preferredPayload.preference,
          )
        ) {
          preferredIds.push(userId);
        } else if (
          isNotificationPreferenceEnabled(
            setting?.notificationPreferences,
            fallbackPayload.preference,
          )
        ) {
          fallbackIds.push(userId);
        }
      }
      const deliveryIds = [...preferredIds, ...fallbackIds];
      if (!deliveryIds.length) return;
      const rows = await this.db
        .select({
          userId: pushTokens.userId,
          token: pushTokens.token,
          platform: pushTokens.platform,
        })
        .from(pushTokens)
        .where(inArray(pushTokens.userId, deliveryIds));
      const preferredSet = new Set(preferredIds);
      await Promise.all([
        this.deliver(
          rows
            .filter((row) => preferredSet.has(row.userId))
            .map((row) => ({
              token: row.token,
              platform: row.platform as PushPlatform,
            })),
          preferredPayload,
        ),
        this.deliver(
          rows
            .filter((row) => !preferredSet.has(row.userId))
            .map((row) => ({
              token: row.token,
              platform: row.platform as PushPlatform,
            })),
          fallbackPayload,
        ),
      ]);
    } catch (error) {
      this.logger.warn(`Push batch delivery failed: ${String(error)}`);
    }
  }

  // ── Internals ─────────────────────────────────────────────

  private async excludeBoardMuted(
    userIds: string[],
    payload: PushPayload,
  ): Promise<string[]> {
    if (!userIds.length) return [];
    const data = payload.data;
    let boardId =
      data?.boardId ??
      (data?.targetType === 'BOARD' ? data.targetId : undefined);
    if (!boardId && data?.targetType === 'CONVERSATION' && data.targetId) {
      const conversation = await this.db.query.conversations.findFirst({
        columns: { boardId: true },
        where: eq(conversations.id, data.targetId),
      });
      boardId = conversation?.boardId ?? undefined;
    }
    if (!boardId) return userIds;
    const muted = await this.db.query.boardNotificationSettings.findMany({
      columns: { userId: true },
      where: and(
        eq(boardNotificationSettings.boardId, boardId),
        eq(boardNotificationSettings.muted, true),
        inArray(boardNotificationSettings.userId, userIds),
      ),
    });
    const blocked = new Set(muted.map((setting) => setting.userId));
    return userIds.filter((id) => !blocked.has(id));
  }

  private async pushEnabled(
    userId: string,
    preference: NotificationPreferenceKey | undefined,
  ): Promise<boolean> {
    const row = await this.db.query.userSettings.findFirst({
      columns: {
        notificationsEnabled: true,
        notificationPreferences: true,
      },
      where: eq(userSettings.userId, userId),
    });
    // Default: enabled (settings row is created lazily on first settings write).
    return row
      ? row.notificationsEnabled &&
          isNotificationPreferenceEnabled(
            row.notificationPreferences,
            preference,
          )
      : true;
  }

  private async filterPushEnabled(
    userIds: string[],
    preference: NotificationPreferenceKey | undefined,
  ): Promise<string[]> {
    const rows = await this.db.query.userSettings.findMany({
      columns: {
        userId: true,
        notificationsEnabled: true,
        notificationPreferences: true,
      },
      where: inArray(userSettings.userId, userIds),
    });
    const disabled = new Set(
      rows
        .filter(
          (row) =>
            !row.notificationsEnabled ||
            !isNotificationPreferenceEnabled(
              row.notificationPreferences,
              preference,
            ),
        )
        .map((row) => row.userId),
    );
    return userIds.filter((id) => !disabled.has(id));
  }

  private async deliver(
    devices: RegisteredPushDevice[],
    payload: PushPayload,
  ): Promise<void> {
    if (devices.length === 0) {
      return;
    }

    const expoDevices = devices.filter((device) => device.platform === 'EXPO');
    const fcmDevices = devices.filter((device) => device.platform === 'FCM');
    const webPushCount = devices.filter(
      (device) => device.platform === 'WEB_PUSH',
    ).length;

    if (webPushCount > 0) {
      this.logger.debug(
        `Web Push transport is not configured — skipping ${webPushCount} subscription(s)`,
      );
    }

    await Promise.allSettled([
      this.deliverExpo(expoDevices, payload),
      this.deliverFcm(fcmDevices, payload),
    ]);
  }

  private async deliverExpo(
    devices: RegisteredPushDevice[],
    payload: PushPayload,
  ): Promise<void> {
    if (devices.length === 0) {
      return;
    }

    const accessToken = this.configService.get<string>('EXPO_ACCESS_TOKEN');
    for (let offset = 0; offset < devices.length; offset += EXPO_BATCH_SIZE) {
      const batch = devices.slice(offset, offset + EXPO_BATCH_SIZE);
      const messages = batch.map((device) => ({
        to: device.token,
        title: payload.title,
        body: payload.body,
        data: payload.data ?? {},
        sound: 'default',
        channelId: PUSH_NOTIFICATION_CHANNEL_ID,
      }));

      try {
        const response = await fetch(EXPO_PUSH_ENDPOINT, {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
          },
          body: JSON.stringify(messages),
        });

        if (!response.ok) {
          this.logger.warn(`Expo Push Service responded ${response.status}`);
          continue;
        }

        const result = (await response.json()) as ExpoPushResponse;
        const rejected = (result.data ?? []).filter(
          (ticket) => ticket.status === 'error',
        );
        if (rejected.length > 0) {
          const reasons = [
            ...new Set(
              rejected
                .map((ticket) => ticket.details?.error)
                .filter((error): error is string => Boolean(error)),
            ),
          ];
          this.logger.warn(
            `Expo Push Service rejected ${rejected.length} notification(s)${
              reasons.length ? ` (${reasons.join(', ')})` : ''
            }`,
          );
        }
      } catch (error) {
        this.logger.warn(`Expo push delivery failed: ${String(error)}`);
      }
    }
  }

  private async deliverFcm(
    devices: RegisteredPushDevice[],
    payload: PushPayload,
  ): Promise<void> {
    if (devices.length === 0) {
      return;
    }
    if (!this.configured || !this.projectId || !this.googleAuth) {
      this.logger.debug(
        `FCM not configured — skipping delivery to ${devices.length} device(s)`,
      );
      return;
    }
    const projectId = this.projectId;

    let oauthToken: string | null | undefined;
    try {
      const client = await this.googleAuth.getClient();
      ({ token: oauthToken } = await client.getAccessToken());
    } catch (error) {
      this.logger.warn(`Could not mint FCM OAuth token: ${String(error)}`);
      return;
    }
    if (!oauthToken) {
      this.logger.warn('Could not mint FCM OAuth token — skipping delivery');
      return;
    }

    for (let offset = 0; offset < devices.length; offset += FCM_CONCURRENCY) {
      const batch = devices.slice(offset, offset + FCM_CONCURRENCY);
      await Promise.allSettled(
        batch.map((device) =>
          this.sendFcm(device.token, payload, oauthToken, projectId),
        ),
      );
    }
  }

  private async sendFcm(
    deviceToken: string,
    payload: PushPayload,
    oauthToken: string,
    projectId: string,
  ): Promise<void> {
    try {
      const response = await fetch(FCM_ENDPOINT(projectId), {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${oauthToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          message: {
            token: deviceToken,
            notification: { title: payload.title, body: payload.body },
            data: payload.data ?? {},
            android: {
              notification: { channel_id: PUSH_NOTIFICATION_CHANNEL_ID },
            },
            apns: { payload: { aps: { sound: 'default' } } },
          },
        }),
      });

      if (!response.ok) {
        const text = await response.text().catch(() => '');
        this.logger.warn(
          `FCM responded ${response.status}: ${text.slice(0, 500)}`,
        );
        return;
      }

      await response.json().catch(() => undefined);
    } catch (error) {
      this.logger.warn(`FCM push delivery failed: ${String(error)}`);
    }
  }

  private resolveServiceAccount(): ServiceAccountCreds | null {
    const json = this.configService.get<string>('FCM_SERVICE_ACCOUNT_JSON');
    if (json) {
      try {
        const parsed = JSON.parse(json) as ServiceAccountCreds;
        if (parsed.project_id && parsed.client_email && parsed.private_key) {
          return parsed;
        }
      } catch {
        this.logger.warn('FCM_SERVICE_ACCOUNT_JSON is not valid JSON');
      }
      return null;
    }
    const projectId = this.configService.get<string>('FCM_PROJECT_ID');
    const clientEmail = this.configService.get<string>('FCM_CLIENT_EMAIL');
    const privateKey = this.configService.get<string>('FCM_PRIVATE_KEY');
    if (projectId && clientEmail && privateKey) {
      return {
        project_id: projectId,
        client_email: clientEmail,
        private_key: privateKey,
      };
    }
    return null;
  }
}
