import { useMutation, useQuery } from '@tanstack/react-query';
import * as Location from 'expo-location';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { tripStyles } from '@/components/board/workspace-controls';
import { ThemedText } from '@/components/themed-text';
import { AppSelect } from '@/components/ui/app-select';
import { LoadingSection } from '@/components/ui/loading-section';
import { PillButton } from '@/components/ui/pill-button';
import { SearchField } from '@/components/ui/search-field';
import { api } from '@/lib/api';

export function PlanLocation({ location, onChange }: { location: string; onChange: (location: string) => void }) {
  const [input, setInput] = useState(location);
  const [term, setTerm] = useState('');
  const [confirmed, setConfirmed] = useState(location);
  const chooseCity = (city: string) => {
    setConfirmed(city);
    setInput(city);
    onChange(city);
  };
  useEffect(() => {
    const handle = setTimeout(() => setTerm(input.trim()), 300);
    return () => clearTimeout(handle);
  }, [input]);

  const places = useQuery({
    queryKey: ['catalog', 'create-location', term],
    queryFn: ({ signal }) => api.getCatalogPlaces({ q: term, limit: 12 }, signal),
    enabled: term.length >= 2 && term !== confirmed,
    retry: false,
  });
  const providerCities = useQuery({
    queryKey: ['provider-places', 'create-location', term],
    queryFn: async ({ signal }) => (await api.searchProviderPlaces(term, { maxResults: 10 }, signal)).response.items
      .filter((place) => place.reference.providerType === 'area')
      .map((place) => place.name),
    enabled: term.length >= 2 && term !== confirmed && places.isSuccess && places.data.items.length === 0,
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
  const nearby = useMutation({
    mutationFn: async () => {
      const permissions = await Location.requestForegroundPermissionsAsync();
      if (!permissions.granted) throw new Error('Location permission is off. Enter your destination below.');
      const { coords } = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Low });
      const results = await api.getCatalogPlaces({ lat: coords.latitude, lng: coords.longitude, radius: 30_000, limit: 1 });
      const catalogCity = results.items[0]?.city.name;
      if (catalogCity) return catalogCity;
      const [address] = await Location.reverseGeocodeAsync({ latitude: coords.latitude, longitude: coords.longitude });
      const city = address?.city ?? address?.subregion ?? address?.region;
      if (!city) throw new Error('No covered city was found nearby. Enter your destination below.');
      try {
        const suggestions = await api.searchProviderPlaces(city, {
          latitude: coords.latitude,
          longitude: coords.longitude,
          radiusMeters: 30_000,
          maxResults: 10,
        });
        return suggestions.response.items.find((place) => place.reference.providerType === 'area')?.name ?? city;
      } catch {
        return city;
      }
    },
  });
  const cities = [...new Set([
    ...(places.data?.items.map((place) => place.city.name) ?? []),
    ...(places.data?.items.length ? [] : providerCities.data ?? []),
  ])];
  return <View style={tripStyles.stack}>
    <SearchField placeholder="City or destination" value={input} onChangeText={(next) => {
      nearby.reset();
      setInput(next);
      setConfirmed('');
      onChange(next.trim().slice(0, 180));
    }} />
    {input.trim().length >= 2 && places.fetchStatus === 'fetching' ? <LoadingSection for="destinations" /> : null}
    {cities.length > 0 && term === input.trim() && term !== confirmed ? <AppSelect label="City suggestions" options={cities.map((city) => ({ label: city, value: city }))}
      onChange={(city) => { nearby.reset(); chooseCity(city); }} /> : null}
    <View style={tripStyles.wrap}>
      <PillButton variant="secondary" compact loading={nearby.isPending} label="Use nearby city" onPress={() => nearby.mutate(undefined, { onSuccess: chooseCity })} />
      <PillButton variant="ghost" compact label="Decide later" onPress={() => { nearby.reset(); chooseCity(''); }} />
    </View>
    {nearby.error ? <ThemedText type="small" accessibilityRole="alert" themeColor="danger">{nearby.error.message}</ThemedText> : null}
    {places.isError ? <ThemedText type="small" themeColor="textSecondary">You can continue with the destination you entered.</ThemedText> : null}
  </View>;
}
