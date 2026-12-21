import { MAX_TRIP_MEMBERS, type TripCoverCredit } from '@travel-board/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { LoadingSection } from '@/components/ui/loading-section';
import { Chip, PillButton } from '@/components/ui/pill-button';
import { SearchField } from '@/components/ui/search-field';
import { Radius, Spacing } from '@/constants/theme';
import { api } from '@/lib/api';
import { useAuthStore } from '@/lib/auth-store';
import type { SearchUser } from '@/lib/types';

export function TripMemberPicker({ selected, onChange, exclude, label = 'Travel buddies', limit = MAX_TRIP_MEMBERS }: {
  selected: SearchUser[];
  onChange: (users: SearchUser[]) => void;
  exclude?: ReadonlySet<string>;
  label?: string;
  limit?: number;
}) {
  const me = useAuthStore((state) => state.user?.id);
  const [input, setInput] = useState('');
  const [query, setQuery] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setQuery(input.trim()), 250);
    return () => clearTimeout(timer);
  }, [input]);
  const people = useQuery({ queryKey: ['trip-member-picker', query], queryFn: () => api.searchUsers(query), enabled: query.length >= 2 });
  const results = people.data?.users.filter((user) => user.id !== me && !exclude?.has(user.id)) ?? [];
  return (
    <View style={styles.group}>
      <ThemedText type="smallBold">{label}</ThemedText>
      <SearchField placeholder="Search travelers by name or email" value={input} onChangeText={setInput} />
      <View style={styles.wrap}>
        {selected.map((user) => <Chip key={user.id} label={`${user.name} ×`} active onPress={() => onChange(selected.filter((person) => person.id !== user.id))} />)}
      </View>
      {query === input.trim() && query.length >= 2 ? (
        <ScrollView style={styles.results} nestedScrollEnabled keyboardShouldPersistTaps="handled" contentContainerStyle={styles.group}>
          {people.isPending ? <LoadingSection for="members" /> : null}
          {people.isError ? <PillButton compact label="Retry search" variant="ghost" onPress={() => void people.refetch()} /> : null}
          {people.isSuccess && !results.length ? <ThemedText type="small" themeColor="textSecondary">No matching travelers.</ThemedText> : null}
          {results.map((user) => {
            const added = selected.some((person) => person.id === user.id);
            return <Chip key={user.id} label={user.email ? `${user.name} · ${user.email}` : user.name} active={added} disabled={!added && selected.length >= limit} onPress={() => onChange(added ? selected.filter((person) => person.id !== user.id) : [...selected, user])} />;
          })}
        </ScrollView>
      ) : null}
    </View>
  );
}

export function PlaceCoverSearch({ onSelect, onPending }: {
  onSelect: (url: string, credit: TripCoverCredit) => void;
  onPending: (pending: boolean) => void;
}) {
  const [input, setInput] = useState('');
  const [query, setQuery] = useState('');
  const places = useQuery({
    queryKey: ['trip-cover-photos', query],
    queryFn: ({ signal }) => api.getCatalogPlaces({ q: query, limit: 8 }, signal),
    enabled: query.length >= 2,
    retry: false,
  });
  const photo = useMutation({
    mutationFn: async (id: string) => {
      const entry = (await api.getCatalogPhotos(id)).find((image) => image.primary);
      if (!entry) throw new Error('This place does not have an available cover photo.');
      return entry;
    },
    onMutate: () => onPending(true),
    onSettled: () => onPending(false),
    onSuccess: (entry) => onSelect(entry.publicUrl, {
      attribution: entry.attribution, sourceUrl: entry.sourceUrl, licenseUrl: entry.licenseUrl,
    }),
  });
  const search = () => { if (input.trim().length >= 2) setQuery(input.trim()); };
  return (
    <View style={styles.group}>
      <SearchField placeholder="Search photos by place" value={input} onChangeText={setInput} onSubmitEditing={search} />
      <PillButton compact label="Search photos" variant="secondary" disabled={input.trim().length < 2} onPress={search} />
      {places.isFetching || photo.isPending ? <LoadingSection for="places" /> : null}
      {places.isError ? <PillButton compact label="Retry photos" variant="ghost" onPress={() => void places.refetch()} /> : null}
      {photo.isError ? <ThemedText type="small" themeColor="danger" accessibilityRole="alert">{photo.error.message}</ThemedText> : null}
      {places.isSuccess ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row} keyboardShouldPersistTaps="handled">
          {places.data.items.every((place) => !place.primaryImageUrl) ? <ThemedText type="small" themeColor="textSecondary">No matching place photos.</ThemedText> : null}
          {places.data.items.map((place) => place.primaryImageUrl ? (
            <Pressable accessibilityRole="button" accessibilityLabel={`Use ${place.name} as cover`} key={place.id} disabled={photo.isPending} onPress={() => photo.mutate(place.id)} style={styles.place}>
              <Image source={place.primaryImageUrl} style={styles.photo} contentFit="cover" />
              <ThemedText type="smallBold" numberOfLines={1}>{place.name}</ThemedText>
            </Pressable>
          ) : null)}
        </ScrollView>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: Spacing.two },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  results: { maxHeight: 160 },
  row: { gap: Spacing.two },
  place: { gap: Spacing.one, width: 115 },
  photo: { height: 76, borderRadius: Radius.md },
});
