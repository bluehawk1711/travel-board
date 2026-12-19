import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ExperienceCard } from '@/components/experiences/experience-card';
import { ScreenHeader } from '@/components/premium/screen-header';
import { ThemedText } from '@/components/themed-text';
import { LoadingSection } from '@/components/ui/loading-section';
import { PillButton } from '@/components/ui/pill-button';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api } from '@/lib/api';
import { queryKeys } from '@/lib/query-keys';

export default function ExperienceDetailScreen() {
  const theme = useTheme();
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string }>();
  const id = typeof params.id === 'string' ? params.id : '';
  const query = useQuery({
    queryKey: queryKeys.experiences.detail(id),
    queryFn: ({ signal }) => api.getExperience(id, signal),
    enabled: Boolean(id),
  });

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top', 'left', 'right']}>
      <ScreenHeader
        title="Experience"
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/experiences' as Href))}
      />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {query.isPending ? (
          <LoadingSection for="experience" />
        ) : query.isError || !query.data ? (
          <View style={styles.state}>
            <ThemedText type="small" themeColor="textSecondary">
              This experience is unavailable. It may have been deleted or you may not have access.
            </ThemedText>
            <PillButton variant="secondary" label="Retry" onPress={() => void query.refetch()} />
          </View>
        ) : (
          <ExperienceCard post={query.data} onDeleted={() => router.back()} />
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: {
    padding: Spacing.four,
    paddingBottom: Spacing.six,
  },
  state: {
    alignItems: 'center',
    gap: Spacing.three,
    paddingVertical: Spacing.six,
  },
});
