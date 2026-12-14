"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Bookmark, Grid2X2, List, MapPin, Plus, Search, Trash2, X } from "lucide-react";
import { useSignedIn } from "@/hooks/use-signed-in";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { WorkspaceEmpty } from "@/components/travel-workspace/workspace-ui";
import { SaveToBoardButton } from "@/components/save-to-board";
import type { CatalogPlace } from "@/lib/catalog";
import { queryKeys } from "@/lib/queries";
import { fetchSavedPlaces, unsavePlace, type SavedPlace } from "@/lib/saved-places";

function toCatalogPlace({ placeId, snapshot }: SavedPlace): CatalogPlace {
  return {
    id: placeId,
    name: snapshot.name,
    slug: snapshot.slug,
    latitude: snapshot.latitude,
    longitude: snapshot.longitude,
    shortDescription: snapshot.shortDescription,
    formattedAddress: snapshot.formattedAddress,
    primaryImageUrl: snapshot.primaryImageUrl,
    featured: false,
    country: snapshot.country,
    region: snapshot.region,
    city: snapshot.city,
    category: snapshot.category,
  };
}

export default function SavedPlacesPage() {
  const signedIn = useSignedIn();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [view, setView] = useState<"grid" | "list">("grid");
  const [query, setQuery] = useState("");
  const [city, setCity] = useState("All cities");
  const [category, setCategory] = useState("All places");
  const places = useInfiniteQuery({
    queryKey: queryKeys.savedPlaces,
    queryFn: ({ pageParam }) => fetchSavedPlaces(pageParam, 24),
    initialPageParam: 0,
    getNextPageParam: (page) => page.nextOffset ?? undefined,
    enabled: signedIn,
  });
  const remove = useMutation({
    mutationFn: unsavePlace,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.savedPlaces });
      void queryClient.invalidateQueries({ queryKey: queryKeys.savedPlaceIds });
    },
  });
  const rows = useMemo(() => places.data?.pages.flatMap((page) => page.items) ?? [], [places.data]);
  const cities = useMemo(() => ["All cities", ...new Set(rows.map((row) => row.snapshot.city.name))], [rows]);
  const categories = useMemo(() => ["All places", ...new Set(rows.map((row) => row.snapshot.category.name))], [rows]);
  const filtered = useMemo(() => rows.filter((row) => {
    const text = `${row.snapshot.name} ${row.snapshot.city.name} ${row.snapshot.category.name}`.toLowerCase();
    if (query.trim() && !text.includes(query.trim().toLowerCase())) return false;
    if (city !== "All cities" && row.snapshot.city.name !== city) return false;
    if (category !== "All places" && row.snapshot.category.name !== category) return false;
    return true;
  }), [rows, query, city, category]);

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-16 pt-6 sm:px-6 sm:pt-9">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-primary">Your private library</p>
          <h1 className="mt-1 text-3xl font-bold tracking-[-0.04em] sm:text-4xl">Saved Places</h1>
          <p className="mt-1 text-sm text-muted-foreground">{rows.length ? `${rows.length} ${rows.length === 1 ? "place" : "places"} across ${cities.length - 1} ${cities.length - 1 === 1 ? "city" : "cities"}` : "A quiet shortlist of places you want to remember."}</p>
        </div>
        <div className="flex items-center gap-1 rounded-full border border-border bg-card p-1">
          <button type="button" aria-label="Grid view" aria-pressed={view === "grid"} onClick={() => setView("grid")} className={`grid size-8 place-items-center rounded-full transition-colors ${view === "grid" ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground"}`}><Grid2X2 className="size-4" /></button>
          <button type="button" aria-label="List view" aria-pressed={view === "list"} onClick={() => setView("list")} className={`grid size-8 place-items-center rounded-full transition-colors ${view === "list" ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground"}`}><List className="size-4" /></button>
        </div>
      </header>

      {!signedIn ? (
        <div className="mt-8"><WorkspaceEmpty icon={<Bookmark />} title="Sign in to see saved places" action={<Button asChild variant="brand"><Link href="/login?next=%2Fsaved-places">Sign in</Link></Button>} /></div>
      ) : places.isPending ? (
        <div className="mt-8 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">{Array.from({ length: 8 }, (_, index) => <div key={index} className="aspect-[4/3] animate-pulse rounded-[18px] bg-muted motion-reduce:animate-none" />)}</div>
      ) : places.isError ? (
        <div role="alert" className="mt-8 space-y-3 rounded-2xl border border-destructive/30 p-5 text-sm text-destructive"><p>Could not load saved places.</p><Button variant="outline" onClick={() => void places.refetch()}>Try again</Button></div>
      ) : rows.length === 0 ? (
        <div className="mt-8"><WorkspaceEmpty icon={<Bookmark />} title="No saved places yet" action={<Button asChild variant="brand"><Link href="/places">Browse places</Link></Button>} /></div>
      ) : (
        <>
          <div className="sticky top-14 z-20 -mx-4 mt-5 border-y border-border bg-background/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6">
            <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center">
              <div className="relative min-w-0 flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search saved places" aria-label="Search saved places" className="rounded-full bg-card pl-9" />
                {query && <button type="button" aria-label="Clear search" onClick={() => setQuery("")} className="absolute right-2 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded-full text-muted-foreground hover:bg-muted"><X className="size-3.5" /></button>}
              </div>
              <div className="flex gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {categories.map((item) => <button key={item} type="button" aria-pressed={category === item} onClick={() => setCategory(item)} className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${category === item ? "border-foreground bg-foreground text-background" : "border-border bg-card text-muted-foreground hover:text-foreground"}`}>{item}</button>)}
              </div>
              {cities.length > 2 && <select value={city} onChange={(event) => setCity(event.target.value)} aria-label="Filter by city" className="h-9 shrink-0 rounded-full border border-border bg-card px-3 text-xs font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring/40">{cities.map((item) => <option key={item}>{item}</option>)}</select>}
            </div>
          </div>

          {filtered.length === 0 ? (
            <div className="mt-8 rounded-[24px] border border-dashed border-border py-16 text-center"><p className="text-sm text-muted-foreground">No saved places match those filters.</p><Button variant="outline" className="mt-3" onClick={() => { setQuery(""); setCity("All cities"); setCategory("All places"); }}>Clear filters</Button></div>
          ) : view === "grid" ? (
            <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {filtered.map((saved) => {
                const snapshot = saved.snapshot;
                return (
                  <article key={saved.placeId} className="group relative overflow-hidden rounded-[20px] border border-border bg-card shadow-card">
                    <div className="relative aspect-[4/3] overflow-hidden bg-muted">
                      {snapshot.primaryImageUrl ? <Image src={snapshot.primaryImageUrl} alt="" fill sizes="(max-width: 640px) 50vw, 25vw" className="object-cover transition-transform duration-500 group-hover:scale-[1.035]" /> : <MapPin className="absolute inset-0 m-auto size-7 text-muted-foreground" />}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/72 via-black/5 to-transparent" />
                      <button type="button" disabled={remove.isPending} aria-label={`Remove ${snapshot.name} from saved places`} onClick={() => remove.mutate(saved.placeId)} className="absolute right-2 top-2 grid size-7 place-items-center rounded-full bg-black/40 text-white backdrop-blur transition-colors hover:bg-destructive disabled:opacity-60"><Trash2 className="size-3.5" /></button>
                      <div className="absolute inset-x-3 bottom-3">
                        <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-white/70">{snapshot.category.name}</p>
                        <h2 className="line-clamp-2 text-base font-bold leading-snug text-white">{snapshot.name}</h2>
                        <p className="mt-0.5 flex items-center gap-1 truncate text-[11px] text-white/75"><MapPin className="size-3" />{snapshot.city.name}</p>
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2 px-3 py-2.5">
                      <Link href={`/places/${saved.placeId}`} className="text-xs font-bold text-primary">View place</Link>
                      <SaveToBoardButton source={{ kind: "place", place: toCatalogPlace(saved) }} variant="ghost" label="Add" />
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="mt-5 divide-y divide-border overflow-hidden rounded-[20px] border border-border bg-card">
              {filtered.map((saved) => {
                const snapshot = saved.snapshot;
                return (
                  <article key={saved.placeId} className="flex items-center gap-3 p-3 sm:p-4">
                    <Link href={`/places/${saved.placeId}`} className="relative size-16 shrink-0 overflow-hidden rounded-xl bg-muted sm:size-20">{snapshot.primaryImageUrl ? <Image src={snapshot.primaryImageUrl} alt="" fill sizes="80px" className="object-cover" /> : <MapPin className="absolute inset-0 m-auto size-5 text-muted-foreground" />}</Link>
                    <div className="min-w-0 flex-1"><Link href={`/places/${saved.placeId}`} className="block truncate text-sm font-bold hover:underline">{snapshot.name}</Link><p className="mt-0.5 truncate text-xs text-muted-foreground">{snapshot.city.name} · {snapshot.category.name}</p><p className="mt-1 line-clamp-1 text-[11px] text-muted-foreground">{snapshot.formattedAddress ?? snapshot.shortDescription ?? "Saved for later"}</p></div>
                    <div className="hidden sm:block"><SaveToBoardButton source={{ kind: "place", place: toCatalogPlace(saved) }} variant="outline" label="Add to board" /></div>
                    <Button type="button" size="icon-sm" variant="ghost" aria-label={`Remove ${snapshot.name}`} disabled={remove.isPending} onClick={() => remove.mutate(saved.placeId)}><Trash2 /></Button>
                  </article>
                );
              })}
            </div>
          )}

          {places.hasNextPage && <div className="mt-6 flex justify-center"><Button variant="outline" disabled={places.isFetchingNextPage} onClick={() => void places.fetchNextPage()}>{places.isFetchingNextPage ? "Loading…" : "Load more"}</Button></div>}
          <div className="mt-5 flex justify-center"><Button asChild variant="outline"><Link href="/places"><Plus /> Find more places</Link></Button></div>
        </>
      )}

      {remove.isError && <p role="alert" className="mt-4 text-sm text-destructive">Could not remove that place. Try again.</p>}
      {signedIn && <div className="mt-6 flex justify-center"><Button variant="ghost" size="sm" onClick={() => router.push("/places")}>Browse more places</Button></div>}
    </main>
  );
}
