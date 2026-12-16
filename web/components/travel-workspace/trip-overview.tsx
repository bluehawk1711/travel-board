"use client";

import { useQuery } from "@tanstack/react-query";
import { CalendarDays, ChevronDown, Clock3, Users, WalletCards } from "lucide-react";
import { ArrowUpRight, MapPin } from "@/components/ui/brand-icons";
import { formatMinor, isDestination, orderedTripDays, tripDateAt, tripProgress } from "@travel-board/shared";
import { Button } from "@/components/ui/button";
import type { BoardDetail, BoardItem } from "@/lib/board-types";
import { workspaceApi } from "@/lib/boards";
import { queryKeys } from "@/lib/queries";
import { cn } from "@/lib/utils";
import { formatWorkspaceDate, panelClass, WorkspacePhoto } from "./workspace-ui";

export function TripOverview({ board, onBudget }: { board: BoardDetail; onBudget: () => void }) {
  const days = orderedTripDays(board.sections).length;
  const { places, scheduled, percent } = tripProgress(board.sections);
  const budget = useQuery({
    queryKey: queryKeys.boardBudget(board.id), queryFn: () => workspaceApi.budget(board.id),
    enabled: Boolean(board.role), staleTime: 60_000,
  }).data;
  const estimate = budget?.settings.limitMinor ?? budget?.summary.estimate;
  return <section aria-label="Trip overview" className={cn(panelClass, "mt-3 grid grid-cols-2 gap-x-4 gap-y-3 px-4 py-3 sm:grid-cols-[1fr_1fr_1fr_1.35fr] sm:items-center sm:px-5 lg:grid-cols-[1fr_1fr_1fr_1.4fr_1.6fr]")}>
    {[
      { label: "Trip duration", value: days + (days === 1 ? " day" : " days"), Icon: CalendarDays },
      { label: "Saved places", value: places, Icon: MapPin },
      { label: "Travelers", value: board.memberCount, Icon: Users },
    ].map(({ label, value, Icon }) => <div key={label} className="flex min-w-0 items-center gap-2.5">
      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground"><Icon className="size-4" aria-hidden /></span>
      <div className="min-w-0"><p className="truncate text-xs text-muted-foreground">{label}</p><p className="text-sm font-bold tabular-nums">{value}</p></div>
    </div>)}
    {board.role && <Button type="button" onClick={onBudget} variant="secondary" className="h-auto min-w-0 justify-start rounded-xl px-2.5 py-1.5 text-left">
      <WalletCards className="size-4 shrink-0" /><span className="min-w-0 flex-1"><span className="block text-[11px] font-medium">Trip budget</span>
        <span className="block break-words text-sm font-bold tabular-nums">{budget && estimate ? formatMinor(estimate, budget.settings.currency) : "Open"}</span></span>
      <ArrowUpRight className="size-3.5 shrink-0" />
    </Button>}
    <div className="col-span-2 min-w-0 sm:col-span-4 lg:col-span-1">
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-x-2 text-xs">
        <span className="font-semibold">Planning progress</span><span className="text-muted-foreground">{scheduled} of {places} scheduled</span>
      </div>
      <div role="progressbar" aria-label="Places scheduled" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} className="h-1.5 overflow-hidden rounded-full bg-muted">
        <div className="h-full rounded-full bg-[#476b54] transition-[width] motion-reduce:transition-none dark:bg-[#b7f633]" style={{ width: percent + "%" }} />
      </div>
    </div>
  </section>;
}

export function DesktopTripDays({ board }: { board: BoardDetail }) {
  const days = orderedTripDays(board.sections);
  return <aside aria-label="Trip days" className={cn(panelClass, "hidden self-start p-3 xl:block")}>
    <div className="mb-2 px-2 pt-1"><h2 className="font-semibold">Trip days</h2><p className="truncate text-xs text-muted-foreground">{board.destination ?? board.title}</p></div>
    <nav aria-label="Visiting days" className="max-h-[28rem] space-y-1 overflow-auto">
      {days.map((day, index) => <a key={day.id} href={"#visit-day-" + day.id} className="flex items-center gap-2 rounded-lg px-2 py-2 hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring">
        <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-muted text-xs font-bold tabular-nums">{index + 1}</span>
        <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{day.title}</span><span className="block truncate text-[11px] text-muted-foreground">{formatWorkspaceDate(tripDateAt(board.startDate, index)) ?? "Date open"}</span></span>
        <span className="text-xs tabular-nums text-muted-foreground">{day.items.filter(isDestination).length}</span>
      </a>)}
      {!days.length && <p className="p-2 text-xs text-muted-foreground">Add a day to start scheduling places.</p>}
      {board.sections.some((section) => section.isUnscheduled && section.items.some(isDestination)) && <a href="#visit-day-unscheduled" className="block rounded-lg px-2 py-2 text-sm font-medium hover:bg-muted">Unscheduled places</a>}
    </nav>
  </aside>;
}
export function DesktopVisitInspector({ board, selected, onOpen }: { board: BoardDetail; selected?: BoardItem; onOpen: (id: string) => void }) {
  const day = board.sections.find(({ id }) => id === selected?.sectionId);
  return <aside className={cn(panelClass, "hidden self-start overflow-hidden xl:block")} aria-label="Selected destination">
    <details open className="group">
      <summary className="flex cursor-pointer items-center justify-between gap-2 px-3 py-3 text-sm font-bold"><span>Destination details</span><ChevronDown className="size-4 transition-transform group-open:rotate-180 motion-reduce:transition-none" /></summary>
      {selected ? <div className="space-y-2.5 border-t p-3">
        <div className="relative aspect-[1.7] overflow-hidden rounded-xl"><WorkspacePhoto src={selected.imageUrl} sizes="240px" /></div>
        <div><h3 className="font-bold leading-tight">{selected.title}</h3><p className="text-xs text-muted-foreground">{[selected.visit?.city, selected.placeCategory].filter(Boolean).join(" · ")}</p></div>
        <p className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground"><Clock3 className="size-3.5" /> {[day?.title, selected.startTime, selected.visit?.durationMinutes && selected.visit.durationMinutes + " min"].filter(Boolean).join(" · ")}</p>
        {selected.visit?.notes && <p className="line-clamp-4 text-sm leading-relaxed text-muted-foreground">{selected.visit.notes}</p>}
        {selected.visit?.providerAttribution && <p className="text-xs text-muted-foreground">Place data: {selected.visit.providerAttribution}</p>}
        <Button type="button" size="sm" variant="outline" className="w-full" onClick={() => onOpen(selected.id)}>Open visit <ArrowUpRight /></Button>
      </div> : <p className="border-t p-3 text-xs text-muted-foreground">Choose a place on the canvas to see its visit details.</p>}
    </details>
  </aside>;
}
