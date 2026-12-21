import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { forecastCondition } from '@travel-board/shared';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { CalendarField, calendarValue } from '@/components/ui/calendar-field';
import { LoadingSection } from '@/components/ui/loading-section';
import { Chip, PillButton } from '@/components/ui/pill-button';
import { ThemedInput } from '@/components/ui/themed-input';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api } from '@/lib/api';
import { useAuthStore } from '@/lib/auth-store';

export function PlacePlanning({ id, initialDate }: { id: string; initialDate?: string }) {
  return (
    <>
      <PlaceWeather id={id} initialDate={initialDate} />
      <PlaceReviews id={id} />
    </>
  );
}

export function PlaceWeather({ id, initialDate }: { id: string; initialDate?: string }) {
  const today = calendarValue(new Date());
  const [date, setDate] = useState(() => {
    if (!initialDate || initialDate < today || !/^\d{4}-\d{2}-\d{2}$/.test(initialDate)) return today;
    const parsed = new Date(initialDate + 'T00:00:00.000Z');
    return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === initialDate ? initialDate : today;
  });
  const weather = useQuery({
    queryKey: ['catalog', id, 'weather', date],
    queryFn: ({ signal }) => api.getPlaceWeather(id, date, signal),
    retry: false,
    staleTime: 30 * 60_000,
  });
  const forecast = weather.data?.forecast;
  return (
    <View style={styles.section}>
      <ThemedText style={styles.sectionTitle} accessibilityRole="header">Weather for your visit</ThemedText>
      <CalendarField label="Visit date" value={date} minimum={today} clearable={false} onChange={setDate} />
      {weather.isPending ? <LoadingSection for="weather" /> : null}
      {weather.isError ? <PillButton compact variant="ghost" label="Retry forecast" onPress={() => void weather.refetch()} /> : null}
      {forecast ? (
        <View style={styles.section}>
          <ThemedText type="smallBold">{forecastCondition(forecast.weatherCode)} · {Math.round(forecast.highC)}° / {Math.round(forecast.lowC)}°C</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">{forecast.precipitationPercent}% chance of precipitation · Forecast in destination local time</ThemedText>
        </View>
      ) : null}
      {weather.isSuccess && !forecast ? <ThemedText type="small" themeColor="textSecondary">No forecast is available for that date. Check again closer to your visit.</ThemedText> : null}
    </View>
  );
}

export function PlaceReviews({ id }: { id: string }) {
  const theme = useTheme();
  const userId = useAuthStore((state) => state.user?.id);
  const client = useQueryClient();
  const key = ['catalog', id, 'reviews', userId] as const;
  const [editing, setEditing] = useState(false);
  const [rating, setRating] = useState(0);
  const [body, setBody] = useState('');
  const reviews = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => api.getPlaceReviews(id, signal),
  });
  const save = useMutation({
    mutationFn: (remove: boolean) => remove ? api.removePlaceReview(id) : api.updatePlaceReview(id, rating, body),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ['catalog', id, 'reviews'] });
      setEditing(false);
    },
  });

  return (
    <View style={styles.section}>
      <ThemedText style={styles.sectionTitle} accessibilityRole="header">Traveler reviews</ThemedText>
      {reviews.isPending ? <LoadingSection for="reviews" /> : null}
      {reviews.isError ? <PillButton compact variant="ghost" label="Retry reviews" onPress={() => void reviews.refetch()} /> : null}
      {reviews.data ? (
        <>
          <ThemedText type="small" themeColor="textSecondary">
            {reviews.data.count ? `${reviews.data.average?.toFixed(1)} / 5 · ${reviews.data.count} ratings` : 'No reviews yet.'}
          </ThemedText>
          {!editing && userId ? <PillButton compact variant="secondary" label={reviews.data.own ? 'Edit your review' : 'Write a review'} onPress={() => {
            setRating(reviews.data.own?.rating ?? 0);
            setBody(reviews.data.own?.body ?? '');
            save.reset();
            setEditing(true);
          }} /> : null}
          {editing && userId ? (
            <View style={styles.section}>
              <ThemedText type="smallBold">Your rating out of five</ThemedText>
              <View style={styles.row}>
                {[1, 2, 3, 4, 5].map((value) => <Chip key={value} label={String(value)} active={rating === value} onPress={() => setRating(value)} />)}
              </View>
              <ThemedInput multiline maxLength={800} value={body} onChangeText={setBody} accessibilityLabel="Your review" placeholder="Share something helpful about your visit" style={[styles.input, { borderColor: theme.borderSubtle }]} />
              <View style={styles.row}>
                <PillButton compact label="Save review" disabled={rating === 0} loading={save.isPending} onPress={() => save.mutate(false)} />
                <PillButton compact label="Cancel" variant="ghost" disabled={save.isPending} onPress={() => setEditing(false)} />
                {reviews.data.own ? <PillButton compact label="Remove" variant="ghost" disabled={save.isPending} onPress={() => save.mutate(true)} /> : null}
              </View>
              {save.isError ? <ThemedText accessibilityRole="alert" themeColor="danger">{save.error.message}</ThemedText> : null}
            </View>
          ) : null}
          {reviews.data.items.map((review) => (
            <View key={review.userId} style={[styles.review, { borderColor: theme.borderSubtle }]}>
              <ThemedText type="smallBold">{review.name} · {review.rating}/5</ThemedText>
              {review.body ? <ThemedText type="small">{review.body}</ThemedText> : null}
            </View>
          ))}
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: Spacing.two },
  sectionTitle: { fontSize: 18, lineHeight: 24, fontWeight: '800', letterSpacing: -0.2 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  input: { borderWidth: 1, borderRadius: Radius.md, padding: Spacing.three, minHeight: 76, textAlignVertical: 'top' },
  review: { borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: Spacing.two, gap: Spacing.one },
});
