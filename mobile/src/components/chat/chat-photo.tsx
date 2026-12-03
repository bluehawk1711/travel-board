import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { PillButton } from '@/components/ui/pill-button';
import { useTheme } from '@/hooks/use-theme';
import { api, getAccessToken } from '@/lib/api';
import { useApiUrl } from '@/lib/api-url-store';

export function ChatPhoto({ conversationId, messageId }: { conversationId: string; messageId: string | number }) {
  const base = useApiUrl();
  const theme = useTheme();
  const [authorization, setAuthorization] = useState<{ base: string; token: string } | null>(null);
  const token = authorization?.base === base ? authorization.token : null;
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    const loadToken = async () => {
      try {
        if (retry) await api.me();
        const value = await getAccessToken();
        if (active) {
          setAuthorization(value ? { base, token: value } : null);
          setFailed(!value);
        }
      } catch {
        if (active) setFailed(true);
      }
    };
    void loadToken();
    return () => { active = false; };
  }, [base, retry]);

  return (
    <View style={[styles.frame, { backgroundColor: theme.chatMuted }]}>
      {failed ? (
        <PillButton compact label="Retry photo" variant="ghost" onPress={() => {
          setAuthorization(null);
          setFailed(false);
          setRetry((current) => current + 1);
        }} />
      ) : token ? (
        <Image
          source={{
            uri: `${base}/chat/conversations/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(messageId)}/image`,
            headers: { Authorization: `Bearer ${token}` },
          }}
          cachePolicy="none"
          contentFit="contain"
          style={StyleSheet.absoluteFill}
          accessibilityLabel="Shared photo"
          onError={() => setFailed(true)}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { width: 216, height: 156, borderRadius: 9, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
});
