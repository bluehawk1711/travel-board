"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Route } from "lucide-react";
import { ArrowUpRight, MapPin } from "@/components/ui/brand-icons";
import { driveDistance, driveRevision, driveTime, isDestination, orderedTripDays, TRAVEL_MODES, visitingOrder, type TravelMode } from "@travel-board/shared";
import type { BoardDetail } from "@/lib/board-types";
import { fetchBoardDrive } from "@/lib/boards";
import { Button } from "@/components/ui/button";
import { TravelMap, type TravelMapPoint } from "@/components/travel-map";
import { TripDrive } from "@/components/trip-drive";
import { WorkspaceEmpty, WorkspacePhoto, WorkspaceSelect, panelClass } from "./workspace-ui";

function modeLabel(value: TravelMode) { return value[0].toUpperCase() + value.slice(1); }

export default function TripMapWorkspace({ board, focusedId, onFocus, onVisit }: {
  board: BoardDetail; focusedId: string | null; onFocus: (id: string) => void; onVisit: (id: string) => void;
}) {
  const days = orderedTripDays(board.sections);
  const [dayFilter, setDayFilter] = useState<string | undefined>();
  const [mode, setMode] = useState<TravelMode>("driving");
  const initialDay = board.sections.find((section) => section.items.some(({ id }) => id === focusedId));
  const day = dayFilter === undefined ? (initialDay?.isUnscheduled ? "unscheduled" : initialDay?.id ?? days[0]?.id ?? "") : dayFilter;
  const { points, schematic, selected, revision } = (() => {
    const numbered = visitingOrder(board.sections);
    const visible = numbered.filter(({ sectionId }) => !day || sectionId === day);
    const section = board.sections.find((candidate) => candidate.id === day);
    const pool = day === "unscheduled" ? board.sections.filter((candidate) => candidate.isUnscheduled) : day ? (section ? [section] : []) : board.sections;
    const display: { item: typeof numbered[number]["item"]; number?: number }[] = [
      ...visible,
      ...pool.filter((candidate) => candidate.isUnscheduled).flatMap((candidate) => candidate.items.filter(isDestination).map((item) => ({ item }))),
    ];
    const points: TravelMapPoint[] = display.flatMap(({ item, number }) => item.lat == null || item.lng == null ? [] : [{
      id: item.id, name: item.title, latitude: item.lat, longitude: item.lng, sequence: number,
    }]);
    const line: [number, number][] = points.filter((point) => point.sequence).map((point) => [point.longitude, point.latitude]);
    const selected = display.find(({ item }) => item.id === focusedId)?.item;
    return { points, schematic: line.length > 1 ? line : undefined, selected, revision: driveRevision(section?.items ?? []) };
  })();
  const route = useQuery({
    queryKey: ["trip-route", board.id, day, mode, revision],
    queryFn: ({ signal }) => fetchBoardDrive(board.id, day, signal, mode),
    enabled: Boolean(day && day !== "unscheduled" && schematic),
    staleTime: 120_000, retry: false,
  });
  const measured = route.data?.status === "ready" ? route.data : null;
  return <section className={panelClass + " overflow-hidden"}>
    <header className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3.5">
      <div><h2 className="font-semibold">Trip map</h2>
        <p className="text-xs text-muted-foreground">{measured ? driveDistance(measured.distanceMeters) + " · " + driveTime(measured.durationSeconds)
          : route.isFetching ? "Checking route…" : schematic ? "Dashed lines show visiting order" : points.length + " mapped stops"}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <WorkspaceSelect aria-label="Map day" value={day} onChange={(event) => setDayFilter(event.target.value)}>
          <option value="">All days</option>{days.map((section) => <option key={section.id} value={section.id}>{section.title}</option>)}
          {board.sections.some((section) => section.isUnscheduled) && <option value="unscheduled">Unscheduled</option>}
        </WorkspaceSelect>
        <WorkspaceSelect aria-label="Travel mode" value={mode} onChange={(event) => setMode(event.target.value as TravelMode)}>
          {TRAVEL_MODES.map((value) => <option key={value} value={value}>{modeLabel(value)}</option>)}
        </WorkspaceSelect>
      </div>
    </header>
    {!points.length
      ? <WorkspaceEmpty icon={<MapPin />} title="No mapped places here">Add a destination with a location, or choose another day.</WorkspaceEmpty>
      : <div className="grid gap-4 p-3 md:grid-cols-[minmax(0,1fr)_15rem] lg:p-4">
        <div className="flex h-[min(58dvh,36rem)] min-h-[330px] flex-col">
          <TravelMap key={day} workspace points={points} driveLine={measured?.coordinates ?? schematic}
            schematic={!measured} focusedId={focusedId} onFocus={onFocus} />
        </div>
        <div className="min-w-0 space-y-3">
          {selected && <div className="overflow-hidden rounded-xl border">
            <div className="relative h-24"><WorkspacePhoto src={selected.imageUrl} sizes="240px" /></div>
            <div className="space-y-1 p-3"><h3 className="font-semibold">{selected.title}</h3>
              <p className="text-xs text-muted-foreground">{selected.visit?.city ?? selected.placeCategory}</p>
              <Button type="button" variant="ghost" size="sm" onClick={() => onVisit(selected.id)}>Visit details <ArrowUpRight /></Button>
            </div>
          </div>}
          <details open className="rounded-xl border p-2"><summary className="cursor-pointer px-1 py-2 text-sm font-semibold">Mapped destinations</summary>
          <ul className="max-h-64 space-y-1 overflow-auto" aria-label="Map stops">
            {points.map((point) => <li key={point.id}>
              <Button type="button" variant={point.id === focusedId ? "secondary" : "ghost"} className="w-full justify-start rounded-lg px-2" onClick={() => onFocus(point.id)}>
                <span className="grid min-w-5 place-items-center rounded-full bg-muted px-1 text-xs">{point.sequence ?? "–"}</span><span className="truncate">{point.name}</span>
              </Button>
            </li>)}
          </ul></details>
          {schematic && !measured && !route.isFetching && <p className="flex gap-2 text-xs text-muted-foreground"><Route className="size-4 shrink-0" /> Route and travel time are unconfirmed for this view.</p>}
          {board.role && days.length > 0 && <TripDrive board={{ ...board, sections: days }} />}
        </div>
      </div>}
  </section>;
}
