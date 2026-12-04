import { LoadingSection } from '@/components/ui/loading-section';
import { StyleSheet, View } from 'react-native';
import { Tabs } from 'expo-router';

import { BottomTabBar } from '@/components/bottom-tab-bar';
import { useAuthStore } from '@/lib/auth-store';
import { UI_MESSAGES } from '@travel-board/shared';

export default function TabsLayout() {
  // Redirects (in both directions) are handled once by `useAuthGuard` in the
  // root layout — here we only hold the UI until the session is known.
  const status = useAuthStore((state) => state.status);

  if (status !== 'authenticated') {
    return (
      <View style={styles.loading}>
        <LoadingSection for="session" />
      </View>
    );
  }

  return (
    <Tabs
      backBehavior="history"
      screenOptions={{ headerShown: false }}
      tabBar={(props) => <BottomTabBar {...props} />}
    >
      {/* The five bottom-bar destinations. */}
      <Tabs.Screen name="index" options={{ title: UI_MESSAGES.NAV.HOME }} />
      <Tabs.Screen name="search" options={{ title: UI_MESSAGES.NAV.SEARCH }} />
      <Tabs.Screen name="chat/index" options={{ title: UI_MESSAGES.NAV.CHATS }} />
      <Tabs.Screen name="boards" options={{ title: UI_MESSAGES.NAV.BOARDS }} />
      {/* Secondary destinations — reached from Home/Explore chips, the avatar
          in the Home header or deep links; hidden from the bottom bar. */}
      <Tabs.Screen name="following" options={{ href: null }} />
      <Tabs.Screen name="explore" options={{ href: null }} />
      {/* Profile is opened from the avatar in the Home header; its gear leads
          to Settings, which is hidden from the bar as well. */}
      <Tabs.Screen name="profile" options={{ href: null }} />
      <Tabs.Screen name="settings" options={{ href: null }} />
      {/* On-device diagnostics viewer, pushed from Settings → Diagnostics. */}
      <Tabs.Screen name="logs" options={{ href: null }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
