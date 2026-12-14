import type { Href } from 'expo-router';

function stringValue(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

/** Resolve push payloads to existing authenticated app routes. */
export function pushNotificationRoute(payload: unknown): Href {
  if (!payload || typeof payload !== 'object') return '/notifications';

  const data = payload as Record<string, unknown>;
  const type = stringValue(data.type);
  const targetId = stringValue(data.targetId);
  const targetType = stringValue(data.targetType);
  const actorId = stringValue(data.actorId);

  if (type === 'COLLABORATION_INVITATION') return '/(tabs)/chat';

  if (type === 'NEW_FOLLOWER' && actorId) {
    return { pathname: '/user/[id]', params: { id: actorId } };
  }

  if (type === 'FOLLOW_REQUEST' && targetId) {
    return {
      pathname: '/user/[id]',
      params: { id: targetId, tab: 'requests' },
    };
  }

  if (
    (type === 'NEW_CHAT_MESSAGE' || targetType === 'CONVERSATION') &&
    targetId
  ) {
    return { pathname: '/chat/[id]', params: { id: targetId } };
  }

  if (
    targetId &&
    (targetType === 'BOARD' ||
      type === 'NEW_BOARD_FOLLOWER' ||
      type === 'NEW_COMMENT' ||
      type === 'NEW_LIKE' ||
      type === 'NEW_SAVE' ||
      type === 'TRIP_REMINDER')
  ) {
    return { pathname: '/board/[id]', params: { id: targetId } };
  }

  return '/notifications';
}
