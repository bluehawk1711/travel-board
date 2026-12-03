import { Ionicons } from '@/components/ui/brand-icons';
import { StyleSheet, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { useTheme } from '@/hooks/use-theme';

export function ChatAvatar({
  name,
  uri,
  group = false,
  board = false,
  online = false,
  size = 52,
}: {
  name: string;
  uri?: string | null;
  group?: boolean;
  board?: boolean;
  online?: boolean;
  size?: number;
}) {
  const theme = useTheme();
  if (!group)
    return <Avatar name={name} uri={uri} online={online} size={size} />;
  return (
    <View
      style={[
        styles.group,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: theme.chatOutgoing,
        },
      ]}
    >
      <Ionicons
        name={board ? 'map-outline' : 'people-outline'}
        size={size * 0.44}
        color={theme.chatAccent}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  group: { alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
});
