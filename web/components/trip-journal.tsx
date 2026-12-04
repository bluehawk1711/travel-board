"use client";

import Image from "next/image";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { BookOpen, ImagePlus, MapPin, Plus } from "lucide-react";
import { JOURNAL_MOODS, JOURNAL_PHOTO_LIMIT, journalMetadata, type JournalMetadata } from "@travel-board/shared";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { isLocalUpload, uploadImage } from "@/lib/api";
import { createBoardItem, updateBoardItem, deleteBoardItem } from "@/lib/boards";
import { itemMetadata, type BoardDetail, type BoardItem, type BoardSection } from "@/lib/board-types";
import { queryKeys } from "@/lib/queries";
import { TravelMap } from "./travel-map";

interface Draft {
  day: BoardSection;
  entry?: BoardItem;
  stopId?: string;
}

export function TripJournal({ board }: { board: BoardDetail }) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [gallery, setGallery] = useState(false);
  const [focused, setFocused] = useState<string | null>(null);
  const canEdit = board.role === "OWNER" || board.role === "EDITOR";
  const timeline = useMemo(() => board.sections.map((day) => ({
    day,
    entries: day.items.flatMap((entry) => {
      const meta = itemMetadata(entry, "JOURNAL");
      return meta ? [{ entry, meta }] : [];
    }),
  })), [board.sections]);
  const points = useMemo(() => board.sections.flatMap((section) => section.items.flatMap((item) => (
    item.lat !== null && item.lng !== null
      ? [{ id: item.id, name: item.title, latitude: item.lat, longitude: item.lng }]
      : []
  ))), [board.sections]);
  const entries = timeline.flatMap((day) => day.entries);

  if (!entries.length && (!canEdit || !board.sections.length)) return null;

  return (
    <Sheet onOpenChange={(open) => { if (!open) setDraft(null); }}>
      <SheetTrigger asChild>
        <Button variant="outline" className="shadow-none"><BookOpen aria-hidden /> Journal</Button>
      </SheetTrigger>
      <SheetContent side="bottom" className="h-[94dvh] gap-0 overflow-hidden rounded-t-2xl">
        <SheetHeader className="border-b pl-5 pr-12 sm:pl-8">
          <SheetTitle className="text-xl font-bold">{board.title} journal</SheetTitle>
          <SheetDescription>Entries and photos follow this board’s visibility.</SheetDescription>
        </SheetHeader>
        <div className="grid min-h-0 flex-1 overflow-y-auto lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] lg:overflow-hidden">
          <div className="min-w-0 space-y-6 px-5 py-4 sm:px-8 lg:min-h-0 lg:overflow-y-auto">
            <div className="flex flex-wrap items-center gap-2" aria-label="Journal view">
              <Button size="sm" variant={gallery ? "outline" : "default"} aria-pressed={!gallery} onClick={() => setGallery(false)}>Timeline</Button>
              <Button size="sm" variant={gallery ? "default" : "outline"} aria-pressed={gallery} onClick={() => setGallery(true)}>Photos</Button>
            </div>
            {draft ? (
              <JournalEditor boardId={board.id} draft={draft} onClose={() => setDraft(null)} />
            ) : null}
            {gallery ? (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {entries.flatMap(({ entry, meta }) => meta.photos.map((url) => (
                  <JournalPhoto key={`${entry.id}:${url}`} url={url} name={entry.title} />
                )))}
                {entries.every(({ meta }) => !meta.photos.length) ? <p className="col-span-full text-sm text-muted-foreground">Add photos to an entry to start the gallery.</p> : null}
              </div>
            ) : timeline.map(({ day, entries: dayEntries }) => {
              if (!canEdit && !dayEntries.length) return null;
              const anchors = day.items.filter((item) => item.lat !== null && item.lng !== null);
              return (
                <section key={day.id} className="space-y-3" aria-label={day.title}>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2">
                    <h3 className="text-base font-bold">{day.title}</h3>
                    {canEdit ? <Button size="sm" variant="ghost" onClick={() => setDraft({ day })}><Plus aria-hidden /> Add entry</Button> : null}
                  </div>
                  {dayEntries.map(({ entry, meta }) => {
                    const stop = anchors.find((item) => item.id === meta.stopId);
                    return (
                      <Card key={entry.id} className="gap-0 overflow-hidden py-0 shadow-none">
                        {meta.photos.length ? (
                          <div className={meta.photos.length > 1 ? "grid grid-cols-2 gap-px bg-border" : ""}>
                            {meta.photos.map((url) => <JournalPhoto key={url} url={url} name={entry.title} />)}
                          </div>
                        ) : null}
                        <CardContent className="space-y-3 p-4">
                          {stop ? <Button size="sm" variant="ghost" className="h-7 px-0 text-muted-foreground" onClick={() => setFocused(stop.id)}><MapPin aria-hidden /> {stop.title}</Button> : null}
                          <div className="flex flex-wrap justify-between gap-2">
                            <h4 className="text-lg font-bold">{entry.title}</h4>
                            {canEdit ? <Button size="sm" variant="outline" onClick={() => setDraft({ day, entry })}>Edit entry</Button> : null}
                          </div>
                          {entry.description ? <p className="whitespace-pre-wrap text-sm leading-relaxed">{entry.description}</p> : null}
                          <p className="text-xs text-muted-foreground">{[meta.mood, meta.weather, ...meta.tags].filter(Boolean).join(" · ")}</p>
                        </CardContent>
                      </Card>
                    );
                  })}
                  {canEdit ? anchors.filter((stop) => !dayEntries.some(({ meta }) => meta.stopId === stop.id)).map((stop) => (
                    <div key={stop.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed px-3 py-2">
                      <Button size="sm" variant="ghost" className="h-auto justify-start whitespace-normal px-0 text-left" onClick={() => setFocused(stop.id)}><MapPin aria-hidden /> {stop.title}</Button>
                      <Button size="sm" variant="outline" onClick={() => { setDraft({ day, stopId: stop.id }); setFocused(stop.id); }}>Write about this stop</Button>
                    </div>
                  )) : null}
                </section>
              );
            })}
          </div>
          {points.length ? (
            <aside className="hidden min-h-0 border-l bg-muted/35 p-4 lg:flex [&>*]:flex-1" aria-label="Journal locations">
              <TravelMap points={points} onFocus={setFocused} focusedId={focused} workspace />
            </aside>
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}

function JournalPhoto({ url, name }: { url: string; name: string }) {
  return <div className="relative aspect-[3/2] overflow-hidden bg-muted">
    <Image src={url} alt={name} fill sizes="(min-width: 1024px) 35vw, 90vw" className="object-cover" unoptimized={isLocalUpload(url)} />
  </div>;
}

function JournalEditor({ boardId, draft, onClose }: { boardId: string; draft: Draft; onClose: () => void }) {
  // A change of day or entry must reset all fields and pending file selections.
  return <JournalForm key={`${draft.day.id}:${draft.entry?.id ?? draft.stopId ?? "new"}`} boardId={boardId} draft={draft} onClose={onClose} />;
}

function JournalForm({ boardId, draft, onClose }: { boardId: string; draft: Draft; onClose: () => void }) {
  const { day, entry } = draft;
  const meta = entry ? itemMetadata(entry, "JOURNAL") : null;
  const client = useQueryClient();
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => { form.current?.scrollIntoView({ block: "nearest" }); }, []);
  const [title, setTitle] = useState(entry?.title ?? "");
  const [body, setBody] = useState(entry?.description ?? "");
  const [mood, setMood] = useState<JournalMetadata["mood"]>(meta?.mood ?? null);
  const [weather, setWeather] = useState(meta?.weather ?? "");
  const [tags, setTags] = useState(meta?.tags.join(", ") ?? "");
  const [photos, setPhotos] = useState(meta?.photos ?? []);
  const [files, setFiles] = useState<File[]>([]);
  const save = useMutation({
    mutationFn: async (remove: boolean) => {
      if (remove && entry) { await deleteBoardItem(entry.id); return; }
      const images = [...photos];
      for (const file of files) images.push((await uploadImage(file)).url);
      const metadata = journalMetadata({ mood, weather, tags, photos: images, stopId: meta?.stopId ?? draft.stopId ?? null });
      const values = { title: title.trim(), description: body.trim() || null, imageUrl: metadata.photos[0] ?? null, metadata };
      if (entry) await updateBoardItem(entry.id, values);
      else await createBoardItem(boardId, {
        ...values, type: "NOTE", sectionId: day.id,
        position: Math.max(-1, ...day.items.map((item) => item.position)) + 1,
      });
    },
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: queryKeys.board(boardId) });
      onClose();
    },
  });
  const remaining = JOURNAL_PHOTO_LIMIT - photos.length;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (title.trim() && !save.isPending) save.mutate(false);
  };
  return (
    <Card className="shadow-none">
      <CardContent>
        <form ref={form} className="space-y-3" onSubmit={submit}>
          <h3 className="font-bold">{entry ? "Edit entry" : "New entry"} · {day.title}</h3>
          <Label htmlFor="journal-title">Title</Label>
          <Input id="journal-title" autoFocus required maxLength={200} value={title} onChange={(event) => setTitle(event.target.value)} />
          <Label htmlFor="journal-body">What happened?</Label>
          <Textarea id="journal-body" rows={4} maxLength={2000} value={body} onChange={(event) => setBody(event.target.value)} />
          <div className="flex flex-wrap gap-2" aria-label="Mood">
            {JOURNAL_MOODS.map((option) => <Button key={option} type="button" size="sm" variant={mood === option ? "secondary" : "outline"} aria-pressed={mood === option} onClick={() => setMood(mood === option ? null : option)}>{option}</Button>)}
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="space-y-1"><Label htmlFor="journal-weather">Observed weather</Label><Input id="journal-weather" maxLength={80} value={weather} onChange={(event) => setWeather(event.target.value)} /></div>
            <div className="space-y-1"><Label htmlFor="journal-tags">Tags, separated by commas</Label><Input id="journal-tags" maxLength={240} value={tags} onChange={(event) => setTags(event.target.value)} /></div>
          </div>
          {photos.length ? <div className="grid grid-cols-3 gap-2">
            {photos.map((url, index) => <div key={url} className="min-w-0 space-y-1">
              <JournalPhoto url={url} name={title} />
              <Button type="button" size="sm" variant="ghost" onClick={() => setPhotos(photos.filter((photo) => photo !== url))} aria-label={`Remove photo ${index + 1}`}>Remove</Button>
            </div>)}
          </div> : null}
          {remaining > 0 ? <>
            <Label htmlFor="journal-photos"><ImagePlus className="size-4" aria-hidden /> Add up to {remaining} photos</Label>
            <Input id="journal-photos" type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={(event) => setFiles(Array.from(event.target.files ?? []).slice(0, remaining))} />
          </> : null}
          {save.isError ? <p role="alert" className="text-sm text-destructive">{save.error.message}</p> : null}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={save.isPending || !title.trim()}>Save entry</Button>
            <Button type="button" variant="ghost" disabled={save.isPending} onClick={onClose}>Cancel</Button>
            {entry ? <Button type="button" variant="outline" disabled={save.isPending} onClick={() => { if (window.confirm("Delete this journal entry?")) save.mutate(true); }}>Delete entry</Button> : null}
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
