"use client";

import { useEffect, useState } from "react";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { ChevronDown } from "lucide-react";
import { Search } from "@/components/ui/brand-icons";
import { PlaceCard } from "@/components/place-card";
import { TravelMapButton, type TravelMapBounds } from "@/components/travel-map";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  type CatalogLabel,
  listCatalogLabels,
  listCatalogPlaces,
  providerPlaceHref,
} from "@/lib/catalog";

export function PlacesGridSkeleton() {
  return (
    <div
      role="status"
      className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3"
    >
      <span className="sr-only">Loading places</span>
      {Array.from({ length: 6 }, (_, index) => (
        <div
          key={index}
          className="aspect-square animate-pulse rounded-2xl bg-muted motion-reduce:animate-none"
        />
      ))}
    </div>
  );
}

function PlaceFilter({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: CatalogLabel[];
  value: string;
  onChange: (value: string) => void;
}) {
  const selected = options.find((option) => option.slug === value)?.name;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" className="min-w-0 max-w-full shadow-none">
          <span className="truncate">{selected ?? label}</span>
          <ChevronDown aria-hidden className="size-4 text-muted-foreground" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-72 overflow-y-auto">
        <DropdownMenuRadioGroup value={value} onValueChange={onChange}>
          <DropdownMenuRadioItem value="">{label}</DropdownMenuRadioItem>
          {options.map((option) => (
            <DropdownMenuRadioItem key={option.slug} value={option.slug}>
              {option.name}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function PlacesBrowser({
  citySlug,
  initialQuery = "",
}: {
  citySlug?: string;
  initialQuery?: string;
}) {
  const [draft, setDraft] = useState(initialQuery);
  const [query, setQuery] = useState(initialQuery.trim());
  const [city, setCity] = useState("");
  const [category, setCategory] = useState("");
  const [bounds, setBounds] = useState<TravelMapBounds>();

  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(draft.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [draft]);

  const cities = useQuery({
    queryKey: ["catalog", "cities"],
    queryFn: ({ signal }) => listCatalogLabels("cities", signal),
    enabled: !citySlug,
    staleTime: 60_000,
  });
  const categories = useQuery({
    queryKey: ["catalog", "categories"],
    queryFn: ({ signal }) => listCatalogLabels("categories", signal),
    staleTime: 60_000,
  });
  const selectedCity = citySlug ?? city;
  const result = useInfiniteQuery({
    queryKey: ["catalog", "places", query, selectedCity, category, bounds],
    queryFn: ({ pageParam, signal }) =>
      listCatalogPlaces(
        {
          q: query,
          city: selectedCity,
          category,
          offset: pageParam,
          limit: 18,
          providerFallback: true,
          ...bounds,
        },
        signal,
      ),
    initialPageParam: 0,
    getNextPageParam: (page) => page.nextOffset ?? undefined,
    staleTime: 30_000,
    retry: 1,
  });
  const places = result.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <section aria-label="Place results" className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:max-w-sm">
          <Search
            aria-hidden
            className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            type="search"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            aria-label="Search places"
            placeholder="Search by place or city"
            maxLength={120}
            className="h-11 rounded-full bg-card pl-10"
          />
        </div>
        {!citySlug && cities.data && (
          <PlaceFilter
            label="All cities"
            options={cities.data.items}
            value={city}
            onChange={setCity}
          />
        )}
        {categories.data && (
          <PlaceFilter
            label="All categories"
            options={categories.data.items}
            value={category}
            onChange={setCategory}
          />
        )}
        <TravelMapButton
          title="Places on the map"
          points={places.map((place) => ({
            ...place,
            href: `/places/${place.id}`,
          }))}
          onSearchBounds={setBounds}
        />
        {bounds && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setBounds(undefined)}
          >
            Clear map area
          </Button>
        )}
      </div>

      {result.isPending ? (
        <PlacesGridSkeleton />
      ) : result.isError && places.length === 0 ? (
        <div
          role="alert"
          className="rounded-2xl border border-border px-5 py-8"
        >
          <h2 className="font-semibold">Places are temporarily unavailable</h2>
          <Button
            variant="outline"
            className="mt-4"
            onClick={() => void result.refetch()}
          >
            Try again
          </Button>
        </div>
      ) : places.length === 0 ? (
        <div
          role="status"
          className="rounded-2xl border border-border px-5 py-8"
        >
          <h2 className="font-semibold">
            {query || selectedCity || category || bounds
              ? "No places match your filters"
              : "No places published yet"}
          </h2>
          {(query || city || category || bounds) && (
            <Button
              variant="outline"
              className="mt-4"
              onClick={() => {
                setDraft("");
                setQuery("");
                setCity("");
                setCategory("");
                setBounds(undefined);
              }}
            >
              Clear filters
            </Button>
          )}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-x-5 gap-y-6 sm:grid-cols-2 lg:grid-cols-3">
            {places.map((place) => (
              <PlaceCard key={place.id} place={place} href={providerPlaceHref(place)} />
            ))}
          </div>
          {result.hasNextPage && (
            <div className="flex flex-col items-center gap-2">
              <Button
                variant="outline"
                disabled={result.isFetchingNextPage}
                onClick={() => void result.fetchNextPage()}
              >
                {result.isFetchingNextPage
                  ? "Loading places…"
                  : result.isFetchNextPageError
                    ? "Retry loading"
                    : "Load more places"}
              </Button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
