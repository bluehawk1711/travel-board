"use client";

import { useDeferredValue, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarDays, Check, Trash2 } from "lucide-react";
import { ArrowUpRight, MapPin, Plus, Search } from "@/components/ui/brand-icons";
import { MAX_EXPENSE_MINOR, isDestination, minorInput, nearbyPlaceGroup, orderedTripDays, parseMinor, tripDateAt, type VisitPlacement } from "@travel-board/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { SaveToBoardButton } from "@/components/save-to-board";
import type { BoardDetail, BoardItem } from "@/lib/board-types";
import { createBoardItem, deleteBoardItem, updateBoardItem, createBoardSection } from "@/lib/boards";
import { fetchCatalogPhotos, fetchCatalogPlace, listCatalogPlaces, type CatalogPlace, type CatalogPlaceDetail } from "@/lib/catalog";
import { queryKeys } from "@/lib/queries";
import { PhotoAttribution, WorkspaceEmpty, WorkspacePhoto, WorkspaceSelect, actionClass, formatWorkspaceDate } from "./workspace-ui";

function normalized(text: string) {
  return text.normalize("NFKD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();
}

export function useTripRecommendations(board: BoardDetail) {
  const first = board.sections.flatMap((section) => section.items).find((item) => isDestination(item) && item.lat !== null && item.lng !== null);
  const label = board.destination?.split(/[,/&→]| and /i)[0]?.trim().slice(0, 120) ?? "";
  return useQuery({
    queryKey: ["catalog", "trip-nearby", label, first?.lat, first?.lng],
    queryFn: async ({ signal }) => {
      const result = await listCatalogPlaces({ q: label, limit: 24, providerFallback: true }, signal);
      const area = normalized(label);
      return first || !area ? result.items : result.items.filter((place) =>
        [place.city.name, place.region.name, place.country.name].some((value) => normalized(value) === area));
    },
    enabled: Boolean(label || first),
    staleTime: 0,
    gcTime: 0,
  });
}

export function TripRecommendations({ board, onPick }: { board: BoardDetail; onPick: (place: CatalogPlace) => void }) {
  const query = useTripRecommendations(board);
  const [filter, setFilter] = useState("All nearby");
  const added = useMemo(() => new Set(board.sections.flatMap((section) => section.items.map((item) => item.placeId))), [board.sections]);
  const available = query.data?.filter((place) => !added.has(place.id)) ?? [];
  const groups = [...new Set(available.map((place) => nearbyPlaceGroup(place.category.slug)))];
  const selected = groups.some((group) => group === filter) ? filter : "All nearby";
  const places = available.filter((place) => selected === "All nearby" || nearbyPlaceGroup(place.category.slug) === selected).slice(0, 8);
  if (!places.length && !query.isFetching && !query.isError) return null;
  return (
    <section aria-label="Discover more nearby" className="space-y-3">
      <header className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-xl font-bold tracking-tight">Discover more nearby</h2>
        {groups.length > 1 && <div className="flex flex-wrap gap-1.5" aria-label="Nearby categories">{["All nearby", ...groups].map((group) =>
          <Button key={group} type="button" size="sm" variant={group === selected ? "secondary" : "ghost"} aria-pressed={group === selected} onClick={() => setFilter(group)}>{group}</Button>)}</div>}
      </header>
      {query.isError && <Button variant="outline" size="sm" onClick={() => void query.refetch()}>Retry nearby places</Button>}
      <div className="grid auto-cols-[minmax(166px,1fr)] grid-flow-col gap-3 overflow-x-auto pb-1 sm:auto-cols-[minmax(194px,1fr)]">
        {query.isFetching && places.length === 0 && <div className="h-[154px] animate-pulse rounded-2xl bg-muted motion-reduce:animate-none" role="status"><span className="sr-only">Finding nearby places</span></div>}
        {places.map((place) => (
          <article key={place.id} className="relative isolate min-h-[154px] overflow-hidden rounded-2xl bg-[#1a3a2c] text-white">
            <WorkspacePhoto src={place.primaryImageUrl} sizes="220px" /><span className="absolute inset-0 bg-linear-to-t from-black/90 via-black/20 to-transparent" />
            <div className="absolute inset-x-0 bottom-0 p-3"><h3 className="truncate text-sm font-bold">{place.name}</h3><p className="truncate text-[11px] text-white/85">{place.city.name} · {place.category.name}</p></div>
            <div className="absolute right-2 top-2 flex gap-1"><SaveToBoardButton source={{ kind: "place", place }} iconOnly variant="ghost" className="bg-black/65 text-white hover:bg-black/85 hover:text-white" />
              <Button type="button" size="icon-sm" variant="ghost" className="bg-white text-[#1a3a2c] hover:bg-[#b7f633] hover:text-[#131f00]" onClick={() => onPick(place)} aria-label={"Add " + place.name}><Plus /></Button></div>
          </article>
        ))}
      </div>
    </section>
  );
}

export function DayOptions({ board, includeUnscheduled = true }: { board: BoardDetail; includeUnscheduled?: boolean }) {
  return <>
    {includeUnscheduled && <option value="">Unscheduled</option>}
    {orderedTripDays(board.sections).map((day, index) => {
      const date = formatWorkspaceDate(tripDateAt(board.startDate, index));
      return <option key={day.id} value={day.id}>{[day.title, date].filter(Boolean).join(" · ")}</option>;
    })}
  </>;
}

export function AddDestinationSheet({ board, dayId, place, onClose, onSaved }: {
  board: BoardDetail; dayId: string | null; place?: CatalogPlace; onClose: () => void; onSaved: () => void;
}) {
  const [day, setDay] = useState(dayId ?? "");
  const [selected, setSelected] = useState(place);
  const [search, setSearch] = useState("");
  const [manual, setManual] = useState(false);
  const query = useDeferredValue(search.trim());
  const nearby = useTripRecommendations(board);
  const catalog = useQuery({
    queryKey: ["catalog", "add-destination", query],
    queryFn: ({ signal }) => listCatalogPlaces({ q: query, limit: 12, providerFallback: true }, signal),
    enabled: query.length >= 2 && !manual,
    staleTime: 0,
    gcTime: 0,
  });
  const save = useMutation({
    mutationFn: async (data: FormData) => {
      if (manual) {
        const title = String(data.get("name")).trim();
        const lat = data.get("latitude") ? Number(data.get("latitude")) : null;
        const lng = data.get("longitude") ? Number(data.get("longitude")) : null;
        if (!title || (lat === null) !== (lng === null)) throw new Error("Enter a name and both coordinates, or leave both coordinates empty.");
        return createBoardItem(board.id, {
          title, type: "PLACE", sectionId: day || null,
          lat, lng,
          visit: { city: String(data.get("city")).trim() || null, country: String(data.get("country")).trim() || null },
        });
      }
      if (!selected) throw new Error("Choose a place to add.");
      if (selected.providerReference) {
        return createBoardItem(board.id, {
          sectionId: day || null,
          title: selected.name,
          type: "PLACE",
          placeId: selected.id,
          placeCategory: selected.category.name,
          description: selected.formattedAddress ?? undefined,
          lat: selected.latitude,
          lng: selected.longitude,
          metadata: { kind: "PLACE_DETAILS", address: selected.formattedAddress, tags: [] },
          visit: { city: selected.city.name || null, country: selected.country.name || null, providerAttribution: selected.attribution?.join(", ") ?? null },
        });
      }
      const [details, photos] = await Promise.allSettled([fetchCatalogPlace(selected.id), fetchCatalogPhotos(selected.id)]);
      const detail = details.status === "fulfilled" ? details.value : selected as CatalogPlaceDetail;
      const image = photos.status === "fulfilled" ? photos.value.find((photo) => photo.primary || photo.publicUrl === detail.primaryImageUrl) : null;
      return createBoardItem(board.id, {
        sectionId: day || null, title: detail.name, type: "PLACE", placeId: detail.id,
        description: detail.shortDescription, imageUrl: image?.publicUrl ?? null,
        placeCategory: detail.category.name, lat: detail.latitude, lng: detail.longitude,
        metadata: { kind: "PLACE_DETAILS", address: detail.formattedAddress, tags: detail.tags ?? [] },
        visit: {
          city: detail.city.name, country: detail.country.name, openingHours: detail.openingHours ?? null,
          photoCredit: image ? { sourceUrl: image.sourceUrl, licenseUrl: image.licenseUrl, attribution: image.attribution } : null,
        },
      });
    },
    onSuccess: onSaved,
  });
  const alreadyAdded = useMemo(() => new Set(board.sections.flatMap((section) => section.items.map((item) => item.placeId))), [board.sections]);
  const results = query.length >= 2 ? catalog : nearby;
  const places = results.data && (Array.isArray(results.data) ? results.data : results.data.items);
  return (
    <Sheet open onOpenChange={(open) => { if (!open && !save.isPending) onClose(); }}>
      <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-lg">
        <SheetHeader><SheetTitle>Add destination</SheetTitle><SheetDescription>Choose a place and where it belongs in your trip.</SheetDescription></SheetHeader>
        <form className="flex flex-col gap-4 px-4 pb-5" onSubmit={(event) => { event.preventDefault(); if (!save.isPending) save.mutate(new FormData(event.currentTarget)); }}>
          <label className="grid gap-1.5 text-sm font-medium">Add to <WorkspaceSelect value={day} onChange={(event) => setDay(event.target.value)}><DayOptions board={board} /></WorkspaceSelect></label>
          {manual ? <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1.5 text-sm sm:col-span-2">Place name<Input name="name" required maxLength={200} /></label>
            <label className="grid gap-1.5 text-sm">City<Input name="city" maxLength={150} /></label>
            <label className="grid gap-1.5 text-sm">Country<Input name="country" maxLength={150} /></label>
            <label className="grid gap-1.5 text-sm">Latitude<Input name="latitude" type="number" step="any" min={-90} max={90} /></label>
            <label className="grid gap-1.5 text-sm">Longitude<Input name="longitude" type="number" step="any" min={-180} max={180} /></label>
          </div> : <>
            <label className="relative block"><Search className="pointer-events-none absolute left-3 top-3.5 size-4 text-muted-foreground" />
              <Input aria-label="Search destinations" placeholder="Search places" className="h-11 pl-9" value={search} onChange={(event) => setSearch(event.target.value)} />
            </label>
            {selected && <div className="flex items-center gap-3 rounded-2xl border bg-muted p-3" aria-live="polite">
              <span className="relative size-12 shrink-0 overflow-hidden rounded-lg"><WorkspacePhoto src={selected.primaryImageUrl} sizes="48px" /></span>
              <div className="min-w-0 flex-1"><p className="truncate font-semibold">{selected.name}</p><p className="truncate text-xs text-muted-foreground">{[selected.city.name, selected.country.name].filter(Boolean).join(", ")}</p></div>
              <Check className="size-4" aria-hidden />
            </div>}
            <div aria-live="polite">
              {results.isFetching && <p role="status" className="border-b pb-2 text-sm text-muted-foreground">Searching the catalog…</p>}
              {results.isError && <Button type="button" variant="outline" size="sm" onClick={() => void results.refetch()}>Retry place search</Button>}
              {places?.filter((item) => item.id !== selected?.id && (query.length >= 2 || !alreadyAdded.has(item.id))).map((item) =>
                <Button key={item.id} type="button" variant="ghost" className="h-auto w-full justify-start rounded-xl py-2 pl-2 text-left" onClick={() => setSelected(item)}>
                  <span className="relative size-10 shrink-0 overflow-hidden rounded-lg"><WorkspacePhoto src={item.primaryImageUrl} sizes="40px" /></span>
                  <span className="min-w-0"><span className="block truncate">{item.name}</span><span className="block truncate text-xs font-normal text-muted-foreground">{item.city.name} · {item.category.name}</span></span>
                  {alreadyAdded.has(item.id) && <span className="ml-auto shrink-0 text-xs text-muted-foreground">Revisit</span>}
                </Button>,
              )}
              {query.length >= 2 && !results.isFetching && !results.isError && !places?.length && <WorkspaceEmpty icon={<Search />} title="No matching places">Try a nearby city or add your own stop.</WorkspaceEmpty>}
            </div>
          </>}
          {save.error && <p role="alert" className="text-sm text-destructive">{save.error.message}</p>}
          <div className="sticky bottom-0 flex flex-wrap justify-between gap-2 border-t bg-background pb-2 pt-3">
            <Button type="button" variant="ghost" onClick={() => setManual(!manual)}>{manual ? "Search catalog" : "Add manually"}</Button>
            <Button type="submit" disabled={save.isPending || (!manual && !selected)} className={actionClass}><Plus /> {save.isPending ? "Adding…" : "Add to trip"}</Button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  );
}

export function VisitDetailsSheet({ board, item, editable, onClose, onMove, onMap, onSaved }: {
  board: BoardDetail; item: BoardItem; editable: boolean; onClose: () => void;
  onMove: (item: BoardItem, placement: VisitPlacement) => Promise<void>; onMap: () => void; onSaved: () => void;
}) {
  const section = board.sections.find((day) => day.id === item.sectionId);
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const currency = board.currency ?? "INR";
  const save = useMutation({
    mutationFn: async (data: FormData) => {
      const rawCost = String(data.get("cost")).trim();
      const cost = rawCost ? parseMinor(rawCost, currency) : null;
      if (rawCost && (cost === null || cost > MAX_EXPENSE_MINOR)) throw new Error("Enter a valid cost in " + currency + ".");
      const title = String(data.get("title")).trim();
      if (!title) throw new Error("Enter a visit name.");
      await updateBoardItem(item.id, {
        title, startTime: String(data.get("time")) || null,
        visit: {
          durationMinutes: data.get("duration") ? Number(data.get("duration")) : null,
          estimatedCostMinor: cost, notes: String(data.get("notes")).trim() || null,
          status: data.get("visited") ? "visited" : "planned", arrivalLocked: Boolean(data.get("locked") && data.get("time")),
        },
      });
      const day = String(data.get("day")) || null;
      if (day !== (section?.isUnscheduled ? null : item.sectionId)) await onMove(item, { sectionId: day });
    },
    onSuccess: onSaved,
  });
  const remove = useMutation({ mutationFn: () => deleteBoardItem(item.id), onSuccess: onSaved });
  const pending = save.isPending || remove.isPending;
  return (
    <Sheet open onOpenChange={(open) => { if (!open && !pending) onClose(); }}>
      <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-lg">
        <div className="relative h-52 shrink-0 overflow-hidden border-b bg-muted">
          <WorkspacePhoto src={item.imageUrl} sizes="520px" />
          <div className="absolute bottom-2 right-3"><PhotoAttribution credit={item.visit?.photoCredit} overlay /></div>
        </div>
        <SheetHeader><SheetTitle className="text-2xl">{item.title}</SheetTitle>
          <SheetDescription>{[item.visit?.city, item.visit?.country, item.placeCategory].filter(Boolean).join(" · ") || section?.title}</SheetDescription>
        </SheetHeader>
        <div className="space-y-4 px-4 pb-5">
          {item.description && <p className="text-sm text-muted-foreground">{item.description}</p>}
          {item.visit?.openingHours && <p className="text-sm"><strong>Opening hours</strong><br />{item.visit.openingHours}</p>}
          {item.lat != null && item.lng != null && <Button type="button" variant="outline" size="sm" onClick={onMap}><MapPin /> Show on map <ArrowUpRight /></Button>}
          {!editable && <SaveToBoardButton source={{ kind: "item", itemId: item.id, title: item.title }} variant="ghost" />}
          {editable && <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); save.mutate(new FormData(event.currentTarget)); }}>
            <label className="grid gap-1 text-sm font-medium">Name<Input name="title" defaultValue={item.title} required maxLength={200} /></label>
            <label className="grid gap-1 text-sm font-medium">Assigned day<WorkspaceSelect name="day" defaultValue={section?.isUnscheduled ? "" : item.sectionId}><DayOptions board={board} /></WorkspaceSelect></label>
            <div className="grid grid-cols-2 gap-3">
              <label className="grid gap-1 text-sm font-medium">Arrival time<Input name="time" type="time" defaultValue={item.startTime?.slice(0, 5) ?? ""} /></label>
              <label className="grid gap-1 text-sm font-medium">Duration (min)<Input name="duration" type="number" min={5} max={1440} defaultValue={item.visit?.durationMinutes ?? ""} /></label>
            </div>
            <label className="flex items-center gap-2 text-sm"><input name="locked" type="checkbox" defaultChecked={item.visit?.arrivalLocked} className="accent-[#386951]" /> Keep this arrival time during scheduling</label>
            <label className="grid gap-1 text-sm font-medium">Estimated cost ({currency})<Input name="cost" inputMode="decimal" defaultValue={item.visit?.estimatedCostMinor == null ? "" : minorInput(item.visit.estimatedCostMinor, currency)} /></label>
            <label className="grid gap-1 text-sm font-medium">Visit notes<Textarea name="notes" rows={3} maxLength={2000} defaultValue={item.visit?.notes ?? ""} /></label>
            <label className="flex items-center gap-2 text-sm"><input name="visited" type="checkbox" defaultChecked={item.visit?.status === "visited"} className="accent-[#386951]" /> Mark as visited</label>
            {(save.error || remove.error) && <p role="alert" className="text-sm text-destructive">{(save.error || remove.error)?.message}</p>}
            {deleteConfirm && <div className="space-y-2 rounded-xl border p-3 text-sm"><p>Remove this visit from the board?</p>
              <Button type="button" variant="destructive" size="sm" onClick={() => remove.mutate()} disabled={pending}>Remove visit</Button>
              <Button type="button" variant="ghost" size="sm" onClick={() => setDeleteConfirm(false)}>Cancel</Button></div>}
            <div className="flex justify-between gap-2">
              <Button type="button" variant="ghost" className="text-destructive" onClick={() => setDeleteConfirm(true)} disabled={pending}><Trash2 /> Remove</Button>
              <Button type="submit" className={actionClass} disabled={pending}>{save.isPending ? "Saving…" : "Save visit"}</Button>
            </div>
          </form>}
        </div>
      </SheetContent>
    </Sheet>
  );
}

export function AddDaySheet({ board, onClose, onSaved }: { board: BoardDetail; onClose: () => void; onSaved: () => void }) {
  const client = useQueryClient();
  const days = orderedTripDays(board.sections);
  const save = useMutation({
    mutationFn: (title: string) => createBoardSection(board.id, { title, position: days.length }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: queryKeys.board(board.id) });
      onSaved();
    },
  });
  return <Sheet open onOpenChange={(open) => { if (!open && !save.isPending) onClose(); }}>
    <SheetContent className="w-full sm:max-w-md"><SheetHeader><SheetTitle>Add day</SheetTitle><SheetDescription>Give this day a name to organize your visits.</SheetDescription></SheetHeader>
      <form className="grid gap-3 px-4" onSubmit={(event) => {
        event.preventDefault();
        const title = String(new FormData(event.currentTarget).get("title")).trim();
        if (title) save.mutate(title);
      }}>
        <label className="grid gap-1 text-sm">Day name<Input name="title" defaultValue={"Day " + (days.length + 1)} required maxLength={120} /></label>
        {save.error && <p role="alert" className="text-sm text-destructive">{save.error.message}</p>}
        <Button type="submit" className={actionClass} disabled={save.isPending}><CalendarDays /> Add day</Button>
      </form>
    </SheetContent>
  </Sheet>;
}
