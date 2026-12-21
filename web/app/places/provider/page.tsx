"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Compass, MapPin } from "lucide-react";
import { ApiError, authFetch } from "@/lib/api";
import type { CatalogPlaceDetail, ProviderPlaceReference } from "@/lib/catalog";
import { Button } from "@/components/ui/button";
import { TravelMapButton } from "@/components/travel-map";
import { SaveToBoardButton } from "@/components/save-to-board";

interface ProviderPlaceDetails {
  reference: ProviderPlaceReference;
  name: string;
  location: { latitude: number; longitude: number } | null;
  formattedAddress: string | null;
  locality?: string | null;
  region?: string | null;
  country?: string | null;
  countryCodeIso2?: string | null;
  categories: string[];
  attribution: string[];
}

function slug(value: string) {
  return (
    value
      .normalize("NFKD")
      .replace(/\p{Diacritic}/gu, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "place"
  );
}

function toCatalogPlace(data: ProviderPlaceDetails, sessionId: string): CatalogPlaceDetail {
  const latitude = data.location?.latitude ?? 0;
  const longitude = data.location?.longitude ?? 0;
  const cityName = data.locality ?? data.region ?? data.country ?? data.name;
  const categoryName = data.categories[0] ?? (data.reference.providerType === "area" ? "City" : "Place");
  return {
    id: `external:${data.reference.provider}:${data.reference.providerType}:${data.reference.providerId}`,
    name: data.name,
    slug: slug(data.name),
    latitude,
    longitude,
    shortDescription: null,
    formattedAddress: data.formattedAddress,
    primaryImageUrl: null,
    featured: false,
    country: {
      name: data.country ?? "",
      slug: slug(data.country ?? ""),
      isoCode: data.countryCodeIso2 ?? "",
    },
    region: { name: data.region ?? "", slug: slug(data.region ?? "") },
    city: { name: cityName, slug: slug(cityName) },
    category: { name: categoryName, slug: slug(categoryName) },
    description: null,
    tags: data.categories,
    openingHours: null,
    sourceUrl: null,
    navigationUrl: data.location
      ? `https://www.google.com/maps/search/?api=1&query=${latitude},${longitude}`
      : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(data.name)}`,
    providerReference: { ...data.reference, sessionId },
    attribution: data.attribution,
  };
}

function ProviderPlaceContent() {
  const params = useSearchParams();
  const provider = params.get("provider") ?? "";
  const providerId = params.get("providerId") ?? "";
  const providerType = params.get("providerType") ?? "";
  const sessionId = params.get("sessionId") ?? "";
  const fallbackName = params.get("name") ?? "Place";
  const reference = { provider, providerId, providerType };
  const valid = Boolean(provider && providerId && providerType && sessionId);
  const details = useQuery({
    queryKey: ["provider-place", provider, providerType, providerId, sessionId],
    queryFn: () =>
      authFetch<ProviderPlaceDetails>("/places/catalog/provider/details", {
        method: "POST",
        cache: "no-store",
        body: JSON.stringify({ reference, sessionId }),
      }),
    enabled: valid,
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
  const place = details.data ? toCatalogPlace(details.data, sessionId) : null;

  if (!valid) {
    return (
      <div role="alert" className="rounded-2xl border border-border px-5 py-8">
        <h2 className="font-semibold">This place link is incomplete</h2>
        <Button asChild variant="outline" className="mt-4">
          <Link href="/places">Back to places</Link>
        </Button>
      </div>
    );
  }

  if (details.isPending) {
    return (
      <div role="status" className="space-y-4">
        <div className="aspect-[4/3] animate-pulse rounded-[26px] bg-muted motion-reduce:animate-none" />
        <div className="h-8 w-1/2 animate-pulse rounded-full bg-muted motion-reduce:animate-none" />
        <span className="sr-only">Loading place details</span>
      </div>
    );
  }

  if (details.isError || !place) {
    const error = details.error;
    const needsSignIn = error instanceof ApiError && error.status === 401;
    return (
      <div role="alert" className="rounded-2xl border border-border px-5 py-8">
        <h2 className="font-semibold">
          {needsSignIn ? "Sign in to view this place" : "Place details are unavailable"}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {needsSignIn
            ? "Live Google place details need a signed-in session."
            : error instanceof ApiError
              ? error.message
              : "The place provider could not return details. Try again."}
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          {needsSignIn ? (
            <Button asChild>
              <Link href={`/login?next=${encodeURIComponent(`/places/provider?${params.toString()}`)}`}>Sign in</Link>
            </Button>
          ) : (
            <Button variant="outline" onClick={() => void details.refetch()}>Try again</Button>
          )}
          <Button asChild variant="outline">
            <Link href="/places">Back to places</Link>
          </Button>
        </div>
      </div>
    );
  }

  const locality = [place.city.name, place.region.name, place.country.name]
    .filter((value, index, values) => Boolean(value) && values.indexOf(value) === index)
    .join(", ");

  return (
    <article className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_310px] lg:items-start">
      <div className="min-w-0 space-y-6">
        <section className="overflow-hidden rounded-[26px] border border-border bg-card">
          <div className="relative aspect-[16/9] bg-muted">
            <MapPin aria-hidden className="absolute inset-0 m-auto size-10 text-muted-foreground" />
          </div>
          <div className="space-y-2 p-5">
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-primary">
              {place.category.name}
            </p>
            <h1 className="text-3xl font-extrabold tracking-[-0.035em] sm:text-4xl">{place.name}</h1>
            {locality ? <p className="text-sm text-muted-foreground">{locality}</p> : null}
            {place.formattedAddress ? (
              <p className="flex items-start gap-1.5 pt-1 text-xs leading-relaxed text-muted-foreground">
                <MapPin className="mt-0.5 size-3.5 shrink-0" />
                {place.formattedAddress}
              </p>
            ) : null}
          </div>
        </section>

        <div className="flex flex-wrap items-stretch gap-2">
          <Button asChild variant="outline">
            <a href={place.navigationUrl} target="_blank" rel="noreferrer">
              <Compass className="size-4" /> Directions
            </a>
          </Button>
          {details.data?.location ? null : (
            <p className="self-center text-xs text-muted-foreground">Coordinates were not returned for this place.</p>
          )}
        </div>

        <p className="text-[11px] leading-relaxed text-muted-foreground">
          Place data: {place.attribution?.join(", ") ?? "provider"}. Live results are temporary and are not saved to the local catalog.
        </p>
      </div>

      <aside className="hidden lg:block">
        <div className="space-y-3 rounded-[24px] border border-border bg-card p-4 shadow-card">
          <p className="text-sm font-bold">Plan around this place</p>
          <p className="text-[11px] text-muted-foreground">Add it to a new or existing board.</p>
          <SaveToBoardButton source={{ kind: "place", place }} variant="brand" className="w-full" />
          {details.data?.location ? (
            <div className="[&>button]:w-full">
              <TravelMapButton title={place.name} points={[place]} />
            </div>
          ) : null}
        </div>
      </aside>

      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background/95 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] backdrop-blur lg:hidden">
        <div className="mx-auto flex max-w-lg items-center gap-2">
          <SaveToBoardButton source={{ kind: "place", place }} variant="brand" className="flex-1" />
        </div>
      </div>
    </article>
  );
}

export default function ProviderPlacePage() {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-28 pt-3 sm:px-6 sm:pt-5">
      <Button variant="ghost" size="sm" asChild className="mb-2">
        <Link href="/places">
          <ArrowLeft /> Places
        </Link>
      </Button>
      <Suspense
        fallback={
          <div role="status" className="aspect-[4/3] animate-pulse rounded-[26px] bg-muted motion-reduce:animate-none">
            <span className="sr-only">Loading place</span>
          </div>
        }
      >
        <ProviderPlaceContent />
      </Suspense>
    </main>
  );
}
