import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import { useRouter, type Href } from 'expo-router';

import { api } from '@/lib/api';
import { useAuthStore } from '@/lib/auth-store';
import {
  androidPushChannelOptions,
  PUSH_NOTIFICATION_CHANNEL_ID,
} from '@/lib/push-notification-config';
import { pushNotificationRoute } from '@/lib/push-notification-routing';

/**
 * Registers this device's Expo push token with the API once the user is
 * authenticated. The backend stores the token in `push_tokens` (Postgres =
 * source of truth) and respects `user_settings.notificationsEnabled` at
 * delivery time, so the client always registers when permission is granted.
 *
 * Skipped on web (no Expo push transport) and when the user denies the
 * OS permission prompt. Best-effort: registration failures never block the
 * auth flow.
 */
export function usePushRegistration(): void {
  const router = useRouter();
  const status = useAuthStore((state) => state.status);
  const registeredTokenRef = useRef<string | null>(null);
  const handledResponsesRef = useRef(new Set<string>());
  const pendingRouteRef = useRef<Href | null>(null);

  useEffect(() => {
    let cancelled = false;
    let subscription: { remove: () => void } | undefined;

    const openResponse = (response: {
      actionIdentifier: string;
      notification: {
        request: {
          identifier: string;
          content: { data?: unknown };
        };
      };
    }) => {
      const responseKey = `${response.notification.request.identifier}:${response.actionIdentifier}`;
      if (handledResponsesRef.current.has(responseKey)) return;
      handledResponsesRef.current.add(responseKey);

      const route = pushNotificationRoute(
        response.notification.request.content.data,
      );
      if (status === 'authenticated') router.push(route);
      else pendingRouteRef.current = route;
    };

    void import('expo-notifications')
      .then(async (Notifications) => {
        if (cancelled) return;
        subscription = Notifications.addNotificationResponseReceivedListener(
          openResponse,
        );
        const lastResponse =
          await Notifications.getLastNotificationResponseAsync();
        if (cancelled || !lastResponse) return;
        openResponse(lastResponse);
        await Notifications.clearLastNotificationResponseAsync();
      })
      .catch(() => {
        // Notification taps are an enhancement; routing failures must not block startup.
      });

    return () => {
      cancelled = true;
      subscription?.remove();
    };
  }, [router, status]);

  useEffect(() => {
    if (status !== 'authenticated' || !pendingRouteRef.current) return;
    const route = pendingRouteRef.current;
    pendingRouteRef.current = null;
    router.push(route);
  }, [router, status]);

  useEffect(() => {
    if (status !== 'authenticated' || Platform.OS === 'web') {
      return;
    }

    let cancelled = false;

    const register = async () => {
      try {
        const Notifications = await import('expo-notifications');
        Notifications.setNotificationHandler({
          handleNotification: async () => ({
            shouldShowBanner: true,
            shouldShowList: true,
            shouldPlaySound: true,
            shouldSetBadge: false,
          }),
        });

        if (Platform.OS === 'android') {
          await Notifications.setNotificationChannelAsync(
            PUSH_NOTIFICATION_CHANNEL_ID,
            androidPushChannelOptions(Notifications.AndroidImportance.DEFAULT),
          );
        }

        let { status: permission } = await Notifications.getPermissionsAsync();
        if (permission !== 'granted') {
          ({ status: permission } =
            await Notifications.requestPermissionsAsync());
        }
        if (permission !== 'granted' || cancelled) {
          return;
        }

        const projectId =
          Constants.expoConfig?.extra?.eas?.projectId ??
          Constants.easConfig?.projectId;
        const tokenResponse = await Notifications.getExpoPushTokenAsync(
          projectId ? { projectId } : undefined,
        );
        const token = tokenResponse.data;
        if (!token || cancelled || token === registeredTokenRef.current) {
          return;
        }

        await api.registerPushToken({ token, platform: 'EXPO' });
        registeredTokenRef.current = token;
      } catch {
        // Best-effort — push is an accelerator, never a hard dependency.
      }
    };

    void register();

    return () => {
      cancelled = true;
    };
  }, [status]);

  // Unregister on sign-out so we don't deliver to a dead session. Also
  // cleans up the stored token if the app logs out on another device.
  useEffect(() => {
    if (status !== 'unauthenticated') {
      return;
    }
    const token = registeredTokenRef.current;
    if (!token) {
      return;
    }
    registeredTokenRef.current = null;
    void api.unregisterPushToken(token).catch(() => {});
  }, [status]);
}
