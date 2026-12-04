"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { boardPlaceMetadata, DRIVE_RADII, driveDistance, driveRevision, driveStatus, driveTime, type DrivePlace } from "@travel-board/shared";
import { CarFront, MapPin, Route } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Input } from "@/components/ui/input";
import { TravelMap } from "@/components/travel-map";
import { createBoardItem, fetchBoardDrive, fetchDrivePlaces } from "@/lib/boards";
import type { BoardDetail, BoardSection } from "@/lib/board-types";
import { queryKeys } from "@/lib/queries";

export function TripDrive({ board }: { board: BoardDetail }) {
  const [dayId, setDayId] = useState<string>();
  const day = board.sections.find((section) => section.id === dayId) ?? board.sections[0];
  if (!day) return null;

  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button variant="outline" className="shadow-none"><Route aria-hidden /> Trip map</Button>
      </SheetTrigger>
      <SheetContent side="bottom" className="h-[94dvh] gap-0 rounded-t-2xl px-0">
        <SheetHeader className="gap-1 border-b px-5 pr-12 sm:px-8">
          <SheetTitle className="text-xl font-bold">{board.title}</SheetTitle>
          <SheetDescription>Day plan and driving routes</SheetDescription>
        </SheetHeader>
        <div className="flex shrink-0 gap-2 overflow-x-auto border-b px-5 py-3 sm:px-8" aria-label="Trip days">
          {board.sections.map((section) => (
            <Button
              key={section.id}
              variant={section.id === day.id ? "default" : "outline"}
              size="sm"
              className="shrink-0 shadow-none"
              aria-pressed={section.id === day.id}
              onClick={() => setDayId(section.id)}
            >
              {section.title}
            </Button>
          ))}
        </div>
        <DayDrive key={day.id} boardId={board.id} day={day} canEdit={board.role === "OWNER" || board.role === "EDITOR"} />
      </SheetContent>
    </Sheet>
  );
}

function DayDrive({ boardId, day, canEdit }: { boardId: string; day: BoardSection; canEdit: boolean }) {
  const [focused, setFocused] = useState<string | null>(null);
  const items = useMemo(() => [...day.items].sort((a, b) => a.position - b.position), [day.items]);
  const points = useMemo(() => items.flatMap((item) => (
    item.lat !== null && item.lng !== null
      ? [{ id: item.id, name: item.title, latitude: item.lat, longitude: item.lng }]
      : []
  )), [items]);
  const drive = useQuery({
    queryKey: ["board", boardId, "drive", day.id, driveRevision(items)],
    queryFn: ({ signal }) => fetchBoardDrive(boardId, day.id, signal),
    enabled: false,
    retry: false,
    gcTime: 10 * 60_000,
  });
  const route = drive.data?.status === "ready" ? drive.data : null;
  const legs = new Map(route?.legs.map((leg) => [leg.toId, leg]));
  const mapped = new Set(points.map((point) => point.id));

  return (
    <div className="grid min-h-0 flex-1 gap-5 overflow-y-auto p-5 lg:grid-cols-[minmax(15rem,20rem)_minmax(0,1fr)] sm:px-8 xl:grid-cols-[minmax(15rem,20rem)_minmax(0,1fr)_minmax(15rem,19rem)] xl:overflow-hidden">
      <div className="order-2 space-y-4 lg:order-1 lg:min-h-0 lg:overflow-y-auto lg:pr-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-lg font-bold">{day.title}</h3>
          <Button size="sm" onClick={() => void drive.refetch()} disabled={drive.isFetching}>
            <CarFront aria-hidden /> {drive.isFetching ? "Calculating…" : route ? "Recalculate" : "Calculate drive"}
          </Button>
        </div>
        {route && (
          <dl aria-label="Driving summary" className="grid grid-cols-3 gap-3 rounded-xl border bg-muted/45 p-3">
            <div><dt className="text-xs text-muted-foreground">Distance</dt><dd className="mt-1 font-bold tabular-nums">{driveDistance(route.distanceMeters)}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Driving</dt><dd className="mt-1 font-bold tabular-nums">{driveTime(route.durationSeconds)}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Stops</dt><dd className="mt-1 font-bold tabular-nums">{route.stopCount}</dd></div>
          </dl>
        )}
        {drive.isError ? <p role="alert" className="text-sm text-destructive">{drive.error.message}</p> : null}
        {drive.data && drive.data.status !== "ready" ? <p role="status" className="text-sm text-muted-foreground">{driveStatus(drive.data.status)}</p> : null}
        {items.length ? (
          <ol aria-label="Stops in itinerary order" className="divide-y divide-border">
            {items.map((item) => {
              const leg = legs.get(item.id);
              return (
                <li key={item.id} className="space-y-1 py-2">
                  {leg ? (
                    <p className="flex items-center gap-2 pl-3 text-xs tabular-nums text-muted-foreground">
                      <CarFront className="size-3.5" aria-hidden /> {driveDistance(leg.distanceMeters)} · {driveTime(leg.durationSeconds)}
                    </p>
                  ) : null}
                  <Button
                    variant={focused === item.id ? "secondary" : "ghost"}
                    className="h-auto min-h-9 w-full min-w-0 justify-start px-3 text-left whitespace-normal"
                    disabled={!mapped.has(item.id)}
                    onClick={() => setFocused(item.id)}
                    aria-pressed={focused === item.id}
                  >
                    <MapPin aria-hidden />
                    <span className="min-w-0 flex-1">{item.title}</span>
                    {item.startTime ? <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{item.startTime.slice(0, 5)}</span> : null}
                  </Button>
                </li>
              );
            })}
          </ol>
        ) : <p className="text-sm text-muted-foreground">This day has no stops yet.</p>}
        {route ? <p className="text-xs text-muted-foreground">Route by OSRM · <a href="https://www.openstreetmap.org/copyright" className="underline">OpenStreetMap contributors</a></p> : null}
      </div>
      <div className="min-h-80 lg:order-2 lg:flex lg:min-h-0 lg:[&>*]:flex-1">
        <TravelMap points={points} driveLine={route?.coordinates} focusedId={focused} onFocus={setFocused} workspace />
      </div>
      <DriveNearby key={driveRevision(items)} boardId={boardId} day={day} ready={Boolean(route)} canEdit={canEdit} />
    </div>
  );
}

function DriveNearby({ boardId, day, ready, canEdit }: {
  boardId: string; day: BoardSection; ready: boolean; canEdit: boolean;
}) {
  const [radius, setRadius] = useState<number>(5);
  const [search, setSearch] = useState("");
  const [criteria, setCriteria] = useState<{ radius: number; q: string } | null>(null);
  const client = useQueryClient();
  const nearby = useQuery({
    queryKey: ["board", boardId, "drive-places", day.id, criteria, driveRevision(day.items)],
    enabled: ready && Boolean(criteria),
    queryFn: ({ signal }) => fetchDrivePlaces(boardId, day.id, criteria!.radius, criteria!.q, signal),
    retry: false,
    staleTime: 5 * 60_000,
  });
  const add = useMutation({
    mutationFn: (place: DrivePlace) => createBoardItem(boardId, {
      type: "PLACE", sectionId: day.id, title: place.name,
      description: place.shortDescription, imageUrl: place.primaryImageUrl, placeId: place.id,
      placeCategory: place.category.slug, metadata: boardPlaceMetadata(place.formattedAddress ?? "", ""),
      lat: place.latitude, lng: place.longitude, position: Math.max(-1, ...day.items.map((item) => item.position)) + 1,
    }),
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.board(boardId) }),
  });
  const saved = new Set(day.items.map((item) => item.placeId));
  const results = nearby.data?.items.filter((item) => !saved.has(item.id)) ?? [];
  return (
    <aside className="order-3 space-y-3 xl:min-h-0 xl:overflow-y-auto" aria-label="Places along the drive">
      <h3 className="text-lg font-bold">Along this drive</h3>
      {!ready ? <p className="text-sm text-muted-foreground">Calculate the route to find places near the road.</p> : (
        <>
          <form className="space-y-2 rounded-xl border p-3" onSubmit={(event) => {
            event.preventDefault();
            const q = search.trim();
            if (criteria?.q === q && criteria.radius === radius) void nearby.refetch();
            else setCriteria({ radius, q });
          }}>
            <Input aria-label="Find a place along the drive" placeholder="Name, city or type" maxLength={120} value={search} onChange={(event) => setSearch(event.target.value)} />
            <div className="flex flex-wrap gap-1" aria-label="Distance from the route">
              {DRIVE_RADII.map((km) => <Button type="button" key={km} size="sm" variant={radius === km ? "secondary" : "ghost"} aria-pressed={radius === km} onClick={() => setRadius(km)}>{km} km</Button>)}
            </div>
            <Button type="submit" size="sm" disabled={nearby.isFetching}>{nearby.isFetching ? "Searching…" : "Search catalog"}</Button>
          </form>
          {nearby.isError ? <p className="text-sm text-destructive" role="alert">{nearby.error.message}</p> : null}
          {add.isError ? <p className="text-sm text-destructive" role="alert">{add.error.message}</p> : null}
          {nearby.isSuccess && !results.length ? <p className="text-sm text-muted-foreground">No additional places match in the catalog.</p> : null}
          {nearby.data?.limited ? <p className="text-xs text-muted-foreground">Narrow your search to see more specific matches.</p> : null}
          <ul className="divide-y divide-border">
            {results.map((place) => <li key={place.id} className="space-y-1 py-2">
              <Link href={`/places/${place.id}`} className="text-sm font-semibold hover:underline">{place.name}</Link>
              <p className="text-xs text-muted-foreground">{place.category.name} · {driveDistance(place.distanceMeters)} from the route</p>
              {canEdit ? <Button size="sm" variant="outline" disabled={add.isPending} onClick={() => add.mutate(place)}>Add to day</Button> : null}
            </li>)}
          </ul>
        </>
      )}
    </aside>
  );
}
