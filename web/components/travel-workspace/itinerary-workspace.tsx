"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarDays, FileText, Link2, Route, Sparkles } from "lucide-react";
import { Plus } from "@/components/ui/brand-icons";
import {
  clockMinutes, clockTime, DEFAULT_ITINERARY_SETTINGS, formatMinor, ITINERARY_ENTRY_TYPES, ITINERARY_WARNINGS,
  orderedTripDays, TRAVEL_MODES, tripDateAt, visitingOrder, type ItineraryDocument, type ItineraryEntry, type ItineraryEntryEdit,
  type ItineraryGeneration, type ItineraryPlan, type ItinerarySettings, type ItineraryShareOptions,
} from "@travel-board/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { workspaceApi, updateBoardSection } from "@/lib/boards";
import type { BoardDetail } from "@/lib/board-types";
import { queryKeys } from "@/lib/queries";
import { PhotoAttribution, WorkspaceEmpty, WorkspaceLoading, WorkspacePhoto, WorkspaceSelect, actionClass, formatWorkspaceDate, panelClass } from "./workspace-ui";

const entryKinds = ["activity", "meal", "break", "stay"] as const;
const label = (value: string) => value[0].toUpperCase() + value.slice(1);

function sourceTimeline(board: BoardDetail): ItineraryPlan {
  const sequence = visitingOrder(board.sections);
  return {
    warnings: [], unscheduled: [],
    days: orderedTripDays(board.sections).map((day, index) => ({
      id: day.id, date: tripDateAt(board.startDate, index), title: day.title,
      notes: day.notes ?? null, accommodation: day.accommodation ?? null, spendingMinor: null,
      entries: sequence.filter((visit) => visit.sectionId === day.id).map(({ item }) => ({
        id: item.id, itemId: item.id, kind: "visit", title: item.title,
        startTime: item.startTime, durationMinutes: item.visit?.durationMinutes ?? null,
        imageUrl: item.imageUrl, photoCredit: item.visit?.photoCredit,
      })),
    })),
  };
}

function ItineraryTimeline({ plan, currency, compact, editor, onVisit, onEntry, onDay, onRegenerate }: {
  plan: ItineraryPlan; currency: string; compact?: boolean; editor?: boolean;
  onVisit?: (id: string) => void; onEntry?: (dayId: string, entry?: ItineraryEntry) => void;
  onDay?: (dayId: string) => void; onRegenerate?: (dayId: string) => void;
}) {
  return (
    <div className="space-y-4">
      {!plan.days.length && <WorkspaceEmpty icon={<CalendarDays />} title="Your itinerary is open">Add trip days and assign destinations from the board.</WorkspaceEmpty>}
      {plan.days.map((day, index) => {
        const featured = !compact ? day.entries.find((entry) => entry.imageUrl) : undefined;
        return <article key={day.id} id={"itinerary-workspace-day-" + day.id} className={panelClass + " scroll-mt-44 overflow-hidden"}>
          <header className="flex flex-wrap items-center justify-between gap-3 border-b bg-muted/45 p-4">
            <div className="flex min-w-0 items-center gap-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[#1a3a2c] text-sm font-bold text-white dark:bg-[#b7f633] dark:text-black">{index + 1}</span>
              <div className="min-w-0"><h3 className="truncate font-semibold">{day.title}</h3>
                <p className="text-xs text-muted-foreground">{[formatWorkspaceDate(day.date), day.spendingMinor != null ? formatMinor(day.spendingMinor, day.spendingCurrency ?? currency) + " planned" : null].filter(Boolean).join(" · ")}</p>
              </div>
            </div>
            {editor && <div className="flex flex-wrap gap-1">
              <Button variant="ghost" size="sm" onClick={() => onDay?.(day.id)}>Day details</Button>
              <Button variant="ghost" size="sm" onClick={() => onRegenerate?.(day.id)}>Generate day</Button>
              {onEntry && <Button variant="outline" size="sm" onClick={() => onEntry(day.id)}><Plus /> Activity</Button>}
            </div>}
          </header>
          {featured && <div className="relative h-32 sm:h-40">
            <WorkspacePhoto src={featured.imageUrl} sizes="(max-width: 767px) 100vw, 960px" />
            <div className="absolute inset-0 bg-linear-to-t from-black/75 to-transparent" />
            <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 px-4 pb-3 text-white"><strong className="truncate text-sm">{featured.title}</strong><PhotoAttribution overlay credit={featured.photoCredit} /></div>
          </div>}
          <div className="space-y-3 px-4 py-3">
            {day.accommodation && <p className="text-sm"><strong>Stay</strong> · {day.accommodation}</p>}
            {day.notes && <p className="whitespace-pre-wrap text-sm text-muted-foreground">{day.notes}</p>}
            {day.entries.length === 0 && <p className="py-3 text-sm text-muted-foreground">No plans for this day yet.</p>}
            <ol className="space-y-2.5">
              {day.entries.map((entry) => <li key={entry.id} className="relative flex items-start gap-3 border-b py-2.5 last:border-b-0">
                <span className="w-12 shrink-0 pt-1 font-mono text-xs font-semibold tabular-nums text-muted-foreground">{entry.startTime ?? "—"}</span>
                {entry.imageUrl && !compact && <div className="relative h-12 w-14 shrink-0 overflow-hidden rounded-lg"><WorkspacePhoto src={entry.imageUrl} sizes="80px" /></div>}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2">
                    <strong className="text-sm">{entry.title}</strong>
                    {entry.photoCredit && <PhotoAttribution credit={entry.photoCredit} />}
                  </div>
                  <p className="text-xs text-muted-foreground">{[
                    label(entry.kind),
                    entry.durationMinutes ? entry.durationMinutes + " min" : null,
                    entry.startTime && entry.durationMinutes && clockMinutes(entry.startTime) + entry.durationMinutes < 1440
                      ? "Ends " + clockTime(clockMinutes(entry.startTime) + entry.durationMinutes) : null,
                    entry.locked ? "Locked" : null,
                  ].filter(Boolean).join(" · ")}</p>
                  {entry.notes && !compact && <p className="mt-1 whitespace-pre-wrap text-sm text-muted-foreground">{entry.notes}</p>}
                </div>
                {editor && onEntry && <Button variant="ghost" size="sm" aria-label={"Edit " + entry.title} onClick={() => onEntry(day.id, entry)}>Edit</Button>}
                {!onEntry && entry.itemId && onVisit && <Button variant="ghost" size="sm" onClick={() => onVisit(entry.itemId!)}>Details</Button>}
              </li>)}
            </ol>
          </div>
        </article>;
      })}
      {plan.warnings.length > 0 && <aside className="rounded-2xl border border-amber-500/40 bg-amber-500/8 px-4 py-3 text-sm" aria-label="Scheduling issues">
        <h3 className="font-semibold">Check these visits</h3>
        <ul className="mt-2 space-y-1 text-muted-foreground">
          {plan.warnings.map((warning, index) => <li key={index}>{warning.title} · {ITINERARY_WARNINGS[warning.code]}</li>)}
        </ul>
      </aside>}
      {plan.unscheduled.length > 0 && <div className="rounded-2xl border p-4"><h3 className="font-semibold">Unscheduled</h3>
        <ul className="mt-1 flex flex-wrap gap-2">{plan.unscheduled.map((entry) => <li key={entry.id} className="rounded-full bg-muted px-3 py-1 text-xs">{entry.title}</li>)}</ul>
      </div>}
    </div>
  );
}

function Generator({ board, document, dayId, onClose, onSaved }: {
  board: BoardDetail; document: ItineraryDocument; dayId?: string; onClose: () => void; onSaved: (value: ItineraryDocument) => void;
}) {
  const [settings, setSettings] = useState<ItinerarySettings>({ ...DEFAULT_ITINERARY_SETTINGS, ...document.settings });
  const [replaceManual, setReplaceManual] = useState(false);
  const [proposal, setProposal] = useState<{ plan: ItineraryPlan; request: ItineraryGeneration }>();
  const preview = useMutation({
    mutationFn: (data: ItineraryGeneration) => workspaceApi.preview(board.id, data),
    onSuccess: (plan, request) => setProposal({ plan, request }),
  });
  const save = useMutation({ mutationFn: (data: ItineraryGeneration) => workspaceApi.generate(board.id, data), onSuccess: onSaved });
  const updating = preview.isPending || save.isPending;
  function change<K extends keyof ItinerarySettings>(key: K, value: ItinerarySettings[K]) {
    setSettings((state) => ({ ...state, [key]: value }));
    setProposal(undefined);
  }
  return (
    <Sheet open onOpenChange={(open) => { if (!open && !updating) onClose(); }}>
      <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-2xl">
        <SheetHeader>
          <SheetTitle>Generate itinerary</SheetTitle>
          <SheetDescription>{dayId ? "Preview a schedule for this day." : "Preview a schedule based on your visiting order and trip days."}</SheetDescription>
        </SheetHeader>
        <div className="space-y-4 px-4 pb-5">
          <div className="grid grid-cols-2 gap-3">
            <label className="grid gap-1.5 text-sm">Travel pace<WorkspaceSelect value={settings.pace} onChange={(event) => change("pace", event.target.value as ItinerarySettings["pace"])}>
              <option value="relaxed">Relaxed</option><option value="balanced">Balanced</option><option value="packed">Packed</option>
            </WorkspaceSelect></label>
            <label className="grid gap-1.5 text-sm">Transport<WorkspaceSelect value={settings.travelMode} onChange={(event) => change("travelMode", event.target.value as ItinerarySettings["travelMode"])}>
              {TRAVEL_MODES.map((mode) => <option key={mode} value={mode}>{label(mode)}</option>)}
            </WorkspaceSelect></label>
            <label className="grid gap-1.5 text-sm">Daily start<Input type="time" value={settings.startTime} onChange={(event) => change("startTime", event.target.value)} /></label>
            <label className="grid gap-1.5 text-sm">Daily end<Input type="time" value={settings.endTime} onChange={(event) => change("endTime", event.target.value)} /></label>
          </div>
          <div className="grid gap-2 rounded-2xl border bg-card p-3">
            {([
              ["respectOrder", "Respect visiting order"], ["includeBreaks", "Include meal and rest breaks"],
              ["includeTravel", "Include measured travel times"], ["includeExpenses", "Include planned spending"], ["includeAccommodation", "Include accommodation"],
              ["scheduleUnassigned", "Assign unscheduled places where they fit"],
            ] as const).map(([key, title]) => <label className="flex items-center gap-2 text-sm" key={key}>
              <input type="checkbox" checked={settings[key]} onChange={(event) => change(key, event.target.checked)} className="accent-[#386951]" />{title}
            </label>)}
            {document.plan && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={replaceManual}
              onChange={(event) => { setReplaceManual(event.target.checked); setProposal(undefined); }} className="accent-[#386951]" /> Replace manual edits</label>}
          </div>
          {(preview.error || save.error) && <p role="alert" className="text-sm text-destructive">{(preview.error || save.error)?.message}</p>}
          {proposal && <ItineraryTimeline plan={proposal.plan} currency={board.currency ?? "INR"} compact />}
          <div className="sticky bottom-0 flex flex-wrap justify-end gap-2 border-t bg-background py-3">
            <Button variant={proposal ? "outline" : "default"} className={proposal ? undefined : actionClass} disabled={updating || !settings.startTime || !settings.endTime}
              onClick={() => preview.mutate({ settings, revision: document.revision, sourceRevision: document.sourceRevision, dayId, replaceManual })}>
              <Sparkles /> {preview.isPending ? "Preparing…" : "Preview schedule"}
            </Button>
            {proposal && <Button className={actionClass} disabled={updating} onClick={() => save.mutate(proposal.request)}>{save.isPending ? "Saving…" : "Apply itinerary"}</Button>}
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}

function EntrySheet({ board, plan, entry, initialDayId, onClose, onSave, onRemove, pending, error }: {
  board: BoardDetail; plan: ItineraryPlan; entry?: ItineraryEntry; initialDayId: string;
  onClose: () => void; onSave: (entry: ItineraryEntryEdit) => void; onRemove: (id: string) => void; pending: boolean; error?: string;
}) {
  const [time, setTime] = useState(entry?.startTime ?? "");
  function shift(offset: number) {
    const next = clockMinutes(time || "09:00") + offset;
    setTime(clockTime(Math.min(1439, Math.max(0, next))));
  }
  return <Sheet open onOpenChange={(open) => { if (!open && !pending) onClose(); }}>
    <SheetContent className="w-full overflow-y-auto sm:max-w-md">
      <SheetHeader><SheetTitle>{entry ? "Edit activity" : "Add activity"}</SheetTitle><SheetDescription>{board.title}</SheetDescription></SheetHeader>
      <form className="space-y-3 px-4 pb-5" onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const title = String(form.get("title")).trim();
        if (!title) return;
        onSave({
          id: entry?.id, dayId: String(form.get("day")), title,
          kind: String(form.get("kind")) as ItineraryEntryEdit["kind"], startTime: time || null,
          durationMinutes: form.get("duration") ? Number(form.get("duration")) : null,
          notes: String(form.get("notes")).trim() || null,
        });
      }}>
        <label className="grid gap-1.5 text-sm">Title<Input name="title" defaultValue={entry?.title} maxLength={200} required /></label>
        <label className="grid gap-1.5 text-sm">Type<WorkspaceSelect name="kind" defaultValue={entry?.kind ?? "activity"}>
          {(entry ? ITINERARY_ENTRY_TYPES : entryKinds).map((kind) => <option key={kind} value={kind}>{label(kind)}</option>)}
        </WorkspaceSelect></label>
        <label className="grid gap-1.5 text-sm">Day<WorkspaceSelect name="day" defaultValue={initialDayId}>{plan.days.map((day) => <option key={day.id} value={day.id}>{day.title}</option>)}</WorkspaceSelect></label>
        <div className="grid grid-cols-2 gap-3">
          <label className="grid gap-1.5 text-sm">Start time<Input type="time" value={time} onChange={(event) => setTime(event.target.value)} /></label>
          <label className="grid gap-1.5 text-sm">Duration (min)<Input name="duration" type="number" min={1} max={1440} defaultValue={entry?.durationMinutes ?? ""} /></label>
        </div>
        <div className="flex gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => shift(-15)}>15 min earlier</Button>
          <Button type="button" variant="outline" size="sm" onClick={() => shift(15)}>15 min later</Button>
        </div>
        <label className="grid gap-1.5 text-sm">Notes<Textarea name="notes" rows={3} defaultValue={entry?.notes ?? ""} maxLength={2000} /></label>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          {entry && <Button type="button" variant="ghost" className="text-destructive" disabled={pending} onClick={() => onRemove(entry.id)}>Remove activity</Button>}
          <Button type="submit" className={actionClass} disabled={pending}>Save activity</Button>
        </div>
      </form>
    </SheetContent>
  </Sheet>;
}

export function ItineraryPublicationSheet({ board, onClose }: { board: BoardDetail; onClose: () => void }) {
  const client = useQueryClient();
  const key = queryKeys.itineraryPublication(board.id);
  const publication = useQuery({ queryKey: key, queryFn: () => workspaceApi.publication(board.id) });
  const [options, setOptions] = useState<ItineraryShareOptions>({ notes: false, travelers: false, budget: false, map: false });
  const [token, setToken] = useState<string>();
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const publish = useMutation({
    mutationFn: () => workspaceApi.publish(board.id, options),
    onSuccess: ({ token }) => { setToken(token); void client.invalidateQueries({ queryKey: key }); },
  });
  const revoke = useMutation({
    mutationFn: () => workspaceApi.revoke(board.id),
    onSuccess: () => { setToken(undefined); setCopied(false); void client.invalidateQueries({ queryKey: key }); },
  });
  const pending = publish.isPending || revoke.isPending;
  const published = Boolean(token || publication.data?.publishedAt);
  const path = token ? "/itineraries/" + token : null;
  const url = path ? new URL(path, window.location.origin).href : null;
  return <Sheet open onOpenChange={(open) => { if (!open && !pending) onClose(); }}>
    <SheetContent className="w-full overflow-y-auto sm:max-w-md">
      <SheetHeader><SheetTitle>Share itinerary</SheetTitle><SheetDescription>Publish a read-only snapshot with details you choose to include.</SheetDescription></SheetHeader>
      <div className="grid gap-3 px-4 pb-5 text-sm">
        {board.visibility === "PRIVATE" || board.archivedAt
          ? <p>Make this trip public and active to publish an itinerary link.</p>
          : <>
            {([{ key: "notes", title: "Trip and visit notes" }, { key: "travelers", title: "Traveler names and avatars" },
              { key: "budget", title: "Budget summary" }, { key: "map", title: "Map preview" }] as const).map(({ key, title }) =>
              <label key={key} className="flex items-center gap-2"><input type="checkbox" className="accent-[#386951]" checked={options[key]}
                onChange={(event) => setOptions({ ...options, [key]: event.target.checked })} />{title}</label>)}
            {published && !token && <p>A link is active. Publishing again replaces that link.</p>}
            <Button className={actionClass} disabled={pending} onClick={() => publish.mutate()}>{published ? "Replace link" : "Publish itinerary"}</Button>
          </>}
        {url && <>
          <Input aria-label="Public itinerary link" readOnly value={url} onFocus={(event) => event.target.select()} />
          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={() => void navigator.clipboard.writeText(url).then(() => { setCopied(true); setCopyError(false); }, () => setCopyError(true))}><Link2 /> {copied ? "Copied" : "Copy link"}</Button>
            <Button asChild variant="outline"><Link href={path!} target="_blank" rel="noreferrer">Open presentation</Link></Button>
          </div>
          {copyError && <p role="status">Select the link above to copy it.</p>}
        </>}
        {published && <Button type="button" variant="ghost" className="text-destructive" disabled={pending} onClick={() => revoke.mutate()}>Revoke link</Button>}
        {(publication.error || publish.error || revoke.error) && <p role="alert" className="text-destructive">{(publication.error || publish.error || revoke.error)?.message}</p>}
      </div>
    </SheetContent>
  </Sheet>;
}

export default function ItineraryWorkspace({ board, onVisit, legacy }: { board: BoardDetail; onVisit: (id: string) => void; legacy?: React.ReactNode }) {
  const editable = board.role === "OWNER" || board.role === "EDITOR";
  const [generator, setGenerator] = useState<{ dayId?: string }>();
  const [entry, setEntry] = useState<{ dayId: string; entry?: ItineraryEntry }>();
  const [dayEditor, setDayEditor] = useState<string>();
  const [publishing, setPublishing] = useState(false);
  const [compact, setCompact] = useState(false);
  const client = useQueryClient();
  const key = queryKeys.boardItinerary(board.id);
  const doc = useQuery({ queryKey: key, queryFn: () => workspaceApi.itinerary(board.id), enabled: Boolean(board.role) });
  const document = doc.data;
  const plan = document?.plan ?? sourceTimeline(board);
  const finish = (next: ItineraryDocument) => {
    client.setQueryData(key, next);
    setGenerator(undefined);
    setEntry(undefined);
    void client.invalidateQueries({ queryKey: queryKeys.board(board.id), exact: true });
  };
  const update = useMutation({
    mutationFn: (data: { entry?: ItineraryEntryEdit; removeId?: string }) => workspaceApi.editItinerary(board.id, { revision: document!.revision, ...data }),
    onSuccess: finish,
    onError: () => void client.invalidateQueries({ queryKey: key }),
  });
  const changeDay = useMutation({
    mutationFn: (data: { title: string; notes: string; accommodation: string }) => updateBoardSection(dayEditor!, data),
    onSuccess: () => { setDayEditor(undefined); void client.invalidateQueries({ queryKey: queryKeys.board(board.id) }); },
  });
  const editingDay = board.sections.find(({ id }) => id === dayEditor);
  return (
    <section className="space-y-4" aria-label="Itinerary workspace">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="text-xl font-bold tracking-tight">Your itinerary</h2><p className="text-sm text-muted-foreground">{plan.days.length} days · {visitingOrder(board.sections).length} stops</p></div>
        <div className="flex flex-wrap gap-2">
          {board.role && <Button variant="outline" asChild><Link href={"/boards/" + board.id + "/presentation"}><FileText /> Presentation</Link></Button>}
          {board.role === "OWNER" && <Button variant="outline" onClick={() => setPublishing(true)}><Link2 /> Publish</Button>}
          {editable && document && plan.days.length > 0 && <Button className={actionClass} onClick={() => setGenerator({})}><Sparkles /> Generate itinerary</Button>}
        </div>
      </header>
      {plan.days.length > 0 && <div className="flex flex-wrap items-center justify-between gap-2">
        <nav aria-label="Itinerary days" className="flex max-w-full gap-1.5 overflow-x-auto pb-1">
          {plan.days.map((day, index) => <Button key={day.id} asChild variant="outline" size="sm" className="shrink-0"><a href={"#itinerary-workspace-day-" + day.id}>Day {index + 1}</a></Button>)}
        </nav>
        <div className="flex gap-1" aria-label="Itinerary detail">
          <Button type="button" size="sm" variant={compact ? "secondary" : "ghost"} aria-pressed={compact} onClick={() => setCompact(true)}>Compact</Button>
          <Button type="button" size="sm" variant={compact ? "ghost" : "secondary"} aria-pressed={!compact} onClick={() => setCompact(false)}>Detailed</Button>
        </div>
      </div>}
      {board.role && doc.isPending && <WorkspaceLoading label="Loading saved itinerary" />}
      {doc.isError && <Button variant="outline" onClick={() => void doc.refetch()}>Retry saved itinerary</Button>}
      {document?.outdated && <div className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/8 p-3 text-sm">
        <Route className="size-4" /> The board changed after this schedule was saved.
        {editable && <Button size="sm" variant="outline" onClick={() => setGenerator({})}>Preview a refresh</Button>}
      </div>}
      {(!board.role || !doc.isPending) && <ItineraryTimeline plan={plan} currency={board.currency ?? "INR"} compact={compact} editor={editable} onVisit={onVisit}
        onEntry={document?.plan ? (dayId, value) => { update.reset(); setEntry({ dayId, entry: value }); } : undefined}
        onDay={(dayId) => { changeDay.reset(); setDayEditor(dayId); }} onRegenerate={(dayId) => { if (document) setGenerator({ dayId }); }} />}
      {legacy}
      {generator && document && <Generator board={board} document={document} dayId={generator.dayId} onClose={() => setGenerator(undefined)} onSaved={finish} />}
      {entry && <EntrySheet board={board} plan={plan} entry={entry.entry} initialDayId={entry.dayId} onClose={() => setEntry(undefined)}
        onSave={(entry) => update.mutate({ entry })} onRemove={(removeId) => update.mutate({ removeId })} pending={update.isPending} error={update.error?.message} />}
      {publishing && <ItineraryPublicationSheet board={board} onClose={() => setPublishing(false)} />}
      {editingDay && <Sheet open onOpenChange={(open) => { if (!open && !changeDay.isPending) setDayEditor(undefined); }}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-md"><SheetHeader><SheetTitle>Day details</SheetTitle><SheetDescription>Plan your stay and record notes for this day.</SheetDescription></SheetHeader>
          <form className="space-y-3 px-4" onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            const title = String(data.get("title")).trim();
            if (title) changeDay.mutate({ title, notes: String(data.get("notes")).trim(), accommodation: String(data.get("accommodation")).trim() });
          }}>
            <label className="grid gap-1 text-sm">Day name<Input name="title" required maxLength={120} defaultValue={editingDay.title} /></label>
            <label className="grid gap-1 text-sm">Accommodation<Input name="accommodation" maxLength={600} defaultValue={editingDay.accommodation ?? ""} /></label>
            <label className="grid gap-1 text-sm">Day notes<Textarea name="notes" maxLength={3000} rows={4} defaultValue={editingDay.notes ?? ""} /></label>
            {changeDay.error && <p role="alert" className="text-sm text-destructive">{changeDay.error.message}</p>}
            <Button type="submit" className={actionClass} disabled={changeDay.isPending}>Save day</Button>
          </form>
        </SheetContent>
      </Sheet>}
    </section>
  );
}
