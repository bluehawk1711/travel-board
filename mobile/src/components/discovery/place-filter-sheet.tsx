import { type ComponentProps, type ReactNode, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { AppSheet } from '@/components/ui/app-sheet';
import { Ionicons } from '@/components/ui/brand-icons';
import { PillButton } from '@/components/ui/pill-button';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import {
  DEFAULT_EXPLORE_FILTERS,
  SHOW_ME_OPTIONS,
  SORT_OPTIONS,
  VIBES,
  WHERE_OPTIONS,
  type ExploreFilters,
  type ExploreSort,
  type ExploreWhere,
  type ShowMe,
} from '@/lib/explore-filters';
import { hapticFeedback } from '@/lib/haptics';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <ThemedText type="default" style={styles.sectionTitle} accessibilityRole="header">
        {title}
      </ThemedText>
      {children}
    </View>
  );
}

function Divider() {
  const theme = useTheme();
  return <View style={[styles.divider, { backgroundColor: theme.borderSubtle }]} />;
}

export function ExploreFilterSheet({
  visible,
  filters,
  homeBase,
  onApply,
  onClose,
}: {
  visible: boolean;
  filters: ExploreFilters;
  homeBase: string;
  onApply: (filters: ExploreFilters) => void;
  onClose: () => void;
}) {
  const theme = useTheme();
  const [draft, setDraft] = useState<ExploreFilters>(() => ({ ...filters }));

  const update = <K extends keyof ExploreFilters>(key: K, value: ExploreFilters[K]) => {
    hapticFeedback('selection');
    setDraft((current) => ({ ...current, [key]: value }));
  };

  const reset = () => {
    hapticFeedback('selection');
    setDraft({ ...DEFAULT_EXPLORE_FILTERS });
  };

  const cityMissing = draft.where === 'my-city' && !homeBase.trim();

  return (
    <AppSheet visible={visible} title="Explore your way." onClose={onClose} expanded>
      <View style={styles.introRow}>
        <ThemedText type="small" themeColor="textSecondary" style={styles.introText}>
          Discover more of what you love.
        </ThemedText>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Reset filters"
          hitSlop={10}
          onPress={reset}
          style={styles.reset}
        >
          <ThemedText type="smallBold">Reset</ThemedText>
        </Pressable>
      </View>

      <Section title="Show me">
        <View style={styles.pillRow} accessibilityRole="radiogroup">
          {SHOW_ME_OPTIONS.map((option) => {
            const selected = draft.showMe === option.value;
            return (
              <Pressable
                key={option.value}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
                onPress={() => update('showMe', option.value as ShowMe)}
                style={[
                  styles.pill,
                  { backgroundColor: selected ? theme.primary : theme.backgroundElement },
                ]}
              >
                <ThemedText
                  type="smallBold"
                  style={{ color: selected ? theme.onPrimary : theme.text }}
                >
                  {option.label}
                </ThemedText>
              </Pressable>
            );
          })}
        </View>
      </Section>

      <Divider />

      <Section title="Where to explore?">
        <View style={styles.pillRow} accessibilityRole="radiogroup">
          {WHERE_OPTIONS.map((option) => {
            const selected = draft.where === option.value;
            return (
              <Pressable
                key={option.value}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
                onPress={() => update('where', option.value as ExploreWhere)}
                style={[
                  styles.pill,
                  { backgroundColor: selected ? theme.accentSoft : theme.backgroundElement },
                ]}
              >
                <ThemedText type="smallBold">{option.label}</ThemedText>
              </Pressable>
            );
          })}
        </View>
        {cityMissing ? (
          <ThemedText type="small" themeColor="textSecondary">
            Add your home base in profile to explore your city.
          </ThemedText>
        ) : null}
      </Section>

      <Divider />

      <Section title="What's your vibe?">
        <View style={styles.vibeGrid} accessibilityRole="radiogroup">
          {VIBES.map((vibe) => {
            const selected = draft.vibe === vibe.id;
            return (
              <Pressable
                key={vibe.id}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
                accessibilityLabel={vibe.label}
                onPress={() => update('vibe', selected ? null : vibe.id)}
                style={[
                  styles.vibeTile,
                  {
                    backgroundColor: selected ? theme.accentSoft : theme.backgroundElement,
                    borderColor: selected ? theme.accent : 'transparent',
                  },
                ]}
              >
                <Ionicons
                  name={vibe.icon as ComponentProps<typeof Ionicons>['name']}
                  size={21}
                  color={theme.text}
                />
                <ThemedText type="smallBold" numberOfLines={2} style={styles.vibeLabel}>
                  {vibe.label}
                </ThemedText>
              </Pressable>
            );
          })}
        </View>
      </Section>

      <Divider />

      <Section title="Sort by">
        <View style={styles.pillRow} accessibilityRole="radiogroup">
          {SORT_OPTIONS.map((option) => {
            const selected = draft.sort === option.value;
            return (
              <Pressable
                key={option.value}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
                onPress={() => update('sort', option.value as ExploreSort)}
                style={[
                  styles.pill,
                  { backgroundColor: selected ? theme.accentSoft : theme.backgroundElement },
                ]}
              >
                <ThemedText type="smallBold">{option.label}</ThemedText>
              </Pressable>
            );
          })}
        </View>
      </Section>

      <PillButton
        label="Apply filters"
        onPress={() => {
          hapticFeedback('light');
          onApply(draft);
        }}
        style={styles.apply}
      />
    </AppSheet>
  );
}

const styles = StyleSheet.create({
  introRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  introText: { flex: 1 },
  reset: { paddingVertical: Spacing.one, paddingLeft: Spacing.two },
  section: { gap: Spacing.two + Spacing.half },
  sectionTitle: { fontSize: 15, lineHeight: 20, fontWeight: '700' },
  divider: { height: StyleSheet.hairlineWidth, marginVertical: Spacing.one },
  pillRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  pill: {
    minHeight: 38,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  vibeGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: Spacing.two },
  vibeTile: {
    width: '31.5%',
    minHeight: 78,
    borderRadius: Radius.lg,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: Spacing.one,
    paddingVertical: Spacing.two,
  },
  vibeLabel: { fontSize: 11.5, lineHeight: 14, textAlign: 'center' },
  apply: { alignSelf: 'stretch', minHeight: 52, marginTop: Spacing.one },
});
