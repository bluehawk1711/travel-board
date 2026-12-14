"use client";

import { useState, type FormEvent } from "react";
import { MapPin } from "@/components/ui/brand-icons";
import { CalendarDays, ImagePlus } from "lucide-react";
import { EXPERIENCE_ACTIVITIES, MAX_TRIP_DAYS, TRIP_CURRENCIES, tripDateCount, UI_MESSAGES, validTripClocks, type ExperienceType, type TripCoverCredit } from "@travel-board/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { BoardDetail } from "@/lib/board-types";
import type { CreateBoardPayload } from "@/lib/boards";
import { useBoardCategories } from "@/lib/queries";
import type { SearchUser } from "@/lib/types";
import { TripCoverPicker } from "./trip-cover-picker";
import { TripMemberPicker } from "./trip-member-picker";

const REMINDERS = [null, 1, 3, 9] as const;

export function BoardDetailsForm({
  initial,
  defaults,
  lockExperience = false,
  submitLabel,
  pending,
  error,
  onSubmit,
  onCancel,
}: {
  initial?: BoardDetail;
  /** Create-flow values carried over from the experience step. */
  defaults?: Partial<CreateBoardPayload>;
  /** Hide the experience picker when the create wizard already asked for it. */
  lockExperience?: boolean;
  submitLabel?: string;
  pending: boolean;
  error?: string | null;
  onSubmit: (values: CreateBoardPayload) => void;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState(initial?.title ?? defaults?.title ?? "");
  const [description, setDescription] = useState(initial?.description ?? defaults?.description ?? "");
  const [experienceType, setExperienceType] = useState<ExperienceType>(initial?.experienceType ?? defaults?.experienceType ?? "TRIP");
  const [activityPreferences, setActivityPreferences] = useState<string[]>(initial?.activityPreferences ?? defaults?.activityPreferences ?? []);
  const [destination, setDestination] = useState(initial?.destination ?? defaults?.destination ?? "");
  const [categoryId, setCategoryId] = useState(initial?.category?.id ?? defaults?.categoryId ?? null);
  const [visibility, setVisibility] = useState(initial?.visibility ?? defaults?.visibility ?? "PUBLIC");
  const [archived, setArchived] = useState(Boolean(initial?.archivedAt));
  const [start, setStart] = useState(initial?.startDate?.slice(0, 10) ?? defaults?.startDate?.slice(0, 10) ?? "");
  const [end, setEnd] = useState(initial?.endDate?.slice(0, 10) ?? defaults?.endDate?.slice(0, 10) ?? "");
  const [startTime, setStartTime] = useState(initial?.startTime ?? defaults?.startTime ?? "");
  const [endTime, setEndTime] = useState(initial?.endTime ?? defaults?.endTime ?? "");
  const existingDays = initial?.sections.filter((section) => !section.isUnscheduled).length ?? 0;
  const [days, setDays] = useState(String(initial ? Math.max(1, existingDays) : defaults?.dayCount ?? 7));
  const [currency, setCurrency] = useState(initial?.currency ?? defaults?.currency ?? "INR");
  const [reminder, setReminder] = useState<number | null>(initial ? initial.reminderDays ?? null : defaults?.reminderDays ?? 3);
  const [custom, setCustom] = useState(reminder !== null && ![1, 3, 9].includes(reminder));
  const [members, setMembers] = useState<SearchUser[]>([]);
  const [cover, setCover] = useState(initial?.coverImageUrl ?? undefined);
  const [credit, setCredit] = useState<TripCoverCredit | null>(initial?.coverCredit ?? null);
  const [coverPending, setCoverPending] = useState(false);
  const { data: categories } = useBoardCategories();
  const isItinerary = !initial || initial.boardType === "ITINERARY";
  const manageSettings = !initial || initial.role === "OWNER";
  const dateCount = tripDateCount(start, end);
  const requested = dateCount ?? Number(days);
  const invalidDates = Boolean(start && end && !dateCount);
  const invalidClocks = !validTripClocks(start, end, start ? startTime : null, end ? endTime : null);
  const invalidDays = isItinerary && (!Number.isInteger(requested) || requested > MAX_TRIP_DAYS || requested < 1);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!title.trim() || pending || coverPending || invalidDates || invalidDays || invalidClocks) return;
    onSubmit({
      title: title.trim(),
      description: description.trim(),
      destination: destination.trim(),
      experienceType,
      activityPreferences,
      ...(manageSettings ? { boardType: initial?.boardType ?? "ITINERARY", visibility, currency } : {}),
      categoryId,
      startDate: start || null,
      endDate: end || null,
      startTime: start && startTime ? startTime : null,
      endTime: end && endTime ? endTime : null,
      coverImageUrl: cover,
      coverCredit: credit,
      reminderDays: reminder,
      ...(isItinerary && requested <= MAX_TRIP_DAYS ? { dayCount: requested } : {}),
      ...(initial ? (manageSettings && archived !== Boolean(initial.archivedAt) ? { archived } : {}) : { memberIds: members.map((user) => user.id) }),
    });
  }

  return (
    <form className="space-y-5" onSubmit={submit}>
      {!lockExperience && <section aria-label="Plan type" className="space-y-3 rounded-xl border bg-card p-4">
        <h2 className="font-bold">What are you planning?</h2>
        <div className="flex flex-wrap gap-2">
          {(["TRIP", "HANGOUT", "DATE", "HIKING", "NIGHT_OUT", "CUSTOM"] as const).map((type) => (
            <Button key={type} type="button" size="sm" variant={experienceType === type ? "default" : "outline"} onClick={() => { setExperienceType(type); setActivityPreferences([]); }}>
              {type === "NIGHT_OUT" ? "Night out" : type.charAt(0) + type.slice(1).toLowerCase()}
            </Button>
          ))}
        </div>
        {EXPERIENCE_ACTIVITIES[experienceType].length > 0 ? (
          <div className="space-y-2">
            <p className="text-sm font-medium">Activities</p>
            <div className="flex flex-wrap gap-2">
              {EXPERIENCE_ACTIVITIES[experienceType].map((activity) => (
                <Button key={activity} type="button" size="sm" variant={activityPreferences.includes(activity) ? "secondary" : "outline"} aria-pressed={activityPreferences.includes(activity)} onClick={() => setActivityPreferences((current) => current.includes(activity) ? current.filter((item) => item !== activity) : [...current, activity])}>{activity}</Button>
              ))}
            </div>
          </div>
        ) : null}
      </section>}
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="space-y-5">
          <section aria-label="Plan cover" className="space-y-3 rounded-xl border bg-card p-4">
            <h2 className="flex items-center gap-2 font-bold"><ImagePlus className="size-4" aria-hidden /> Cover image</h2>
            <TripCoverPicker value={cover} onPending={setCoverPending} onChange={(url, selectedCredit) => { setCover(url); setCredit(selectedCredit); }} />
          </section>
          <section className="space-y-3 rounded-xl border bg-card p-4">
            <h2 className="flex items-center gap-2 font-bold"><MapPin className="size-4" aria-hidden /> Plan details</h2>
            <Label htmlFor="board-title">Title</Label>
            <Input id="board-title" required placeholder="e.g. Kyoto in autumn" maxLength={120} value={title} onChange={(event) => setTitle(event.target.value)} />
            <Label htmlFor="board-destination">Destination</Label>
            <Input id="board-destination" maxLength={200} value={destination} onChange={(event) => setDestination(event.target.value)} />
            <Label htmlFor="board-description">Description</Label>
            <Textarea id="board-description" rows={3} maxLength={2000} value={description} onChange={(event) => setDescription(event.target.value)} />
          </section>
        </div>
        <div className="space-y-5">
          <section className="space-y-3 rounded-xl border bg-card p-4">
            <h2 className="flex items-center gap-2 font-bold"><CalendarDays className="size-4" aria-hidden /> Dates and currency</h2>
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="space-y-1"><Label htmlFor="trip-start">Start date</Label><Input id="trip-start" type="date" value={start} onChange={(event) => setStart(event.target.value)} /></div>
              <div className="space-y-1"><Label htmlFor="trip-end">End date</Label><Input id="trip-end" type="date" min={start || undefined} value={end} onChange={(event) => setEnd(event.target.value)} /></div>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="space-y-1"><Label htmlFor="trip-start-time">Start time</Label><Input id="trip-start-time" type="time" value={start ? startTime : ""} disabled={!start} onChange={(event) => setStartTime(event.target.value)} /></div>
              <div className="space-y-1"><Label htmlFor="trip-end-time">End time</Label><Input id="trip-end-time" type="time" value={end ? endTime : ""} disabled={!end} onChange={(event) => setEndTime(event.target.value)} /></div>
            </div>
            {isItinerary && (
              <div className="space-y-1">
                <Label htmlFor="trip-days">Number of days</Label>
                <Input id="trip-days" type="number" min={1} max={MAX_TRIP_DAYS} required={dateCount === null} readOnly={dateCount !== null} value={dateCount === null ? days : requested} onChange={(event) => setDays(event.target.value)} />
                {requested < existingDays ? <p className="text-xs text-muted-foreground">Stops from removed days move to Unscheduled.</p> : null}
              </div>
            )}
            {manageSettings && <div className="space-y-1">
              <Label htmlFor="trip-currency">Currency</Label>
              <DropdownMenu>
                <DropdownMenuTrigger asChild><Button id="trip-currency" type="button" variant="outline" className="w-full justify-start">{currency}</Button></DropdownMenuTrigger>
                <DropdownMenuContent align="start">
                  <DropdownMenuRadioGroup value={currency} onValueChange={setCurrency}>
                    {[...new Set([currency, ...TRIP_CURRENCIES])].map((code) => <DropdownMenuRadioItem key={code} value={code}>{code}</DropdownMenuRadioItem>)}
                  </DropdownMenuRadioGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>}
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">Reminder</legend>
              <div className="flex flex-wrap gap-1.5">
                {REMINDERS.map((value) => (
                  <Button key={String(value)} type="button" size="sm" variant={!custom && reminder === value ? "default" : "outline"} aria-pressed={!custom && reminder === value} onClick={() => { setCustom(false); setReminder(value); }}>
                    {value === null ? "None" : `${value} ${value === 1 ? "day" : "days"}`}
                  </Button>
                ))}
                <Button type="button" size="sm" variant={custom ? "default" : "outline"} aria-pressed={custom} onClick={() => { setCustom(true); setReminder(reminder ?? 0); }}>Custom</Button>
              </div>
              {custom ? <Input aria-label="Days before trip" type="number" min={0} max={90} value={reminder ?? 0} onChange={(event) => setReminder(Number(event.target.value))} required /> : null}
              {reminder !== null ? <p className="text-xs text-muted-foreground">Send an in-app reminder before the start date.</p> : null}
            </fieldset>
            {!initial ? <TripMemberPicker selected={members} onChange={setMembers} /> : null}
          </section>
          <section className="space-y-3 rounded-xl border bg-card p-4">
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">Trip theme</legend>
              <div className="flex flex-wrap gap-1.5">
                <Button type="button" size="sm" variant={categoryId === null ? "secondary" : "outline"} aria-pressed={categoryId === null} onClick={() => setCategoryId(null)}>No theme</Button>
                {(categories ?? []).filter((category) => category.active || category.id === categoryId).map((category) => (
                  <Button key={category.id} type="button" size="sm" variant={categoryId === category.id ? "secondary" : "outline"} aria-pressed={categoryId === category.id} onClick={() => setCategoryId(category.id)}>{category.name}</Button>
                ))}
              </div>
            </fieldset>
            {manageSettings && <fieldset className="space-y-2">
              <legend className="text-sm font-medium">Visibility</legend>
              <div className="flex flex-wrap gap-1.5">
                {(["PUBLIC", "PRIVATE"] as const).map((value) => <Button key={value} type="button" size="sm" variant={visibility === value ? "secondary" : "outline"} aria-pressed={visibility === value} onClick={() => setVisibility(value)}>{value === "PUBLIC" ? "Public" : "Private"}</Button>)}
              </div>
            </fieldset>}
            {initial && manageSettings ? (
              <Button type="button" size="sm" variant="outline" aria-pressed={archived} onClick={() => setArchived(!archived)}>{archived ? "Restore trip" : "Archive trip"}</Button>
            ) : null}
          </section>
        </div>
      </div>
      {invalidDates || invalidDays || invalidClocks || error ? (
        <p role="alert" className="text-sm text-destructive">{invalidDates ? "Choose an end date on or after the start date." : invalidDays ? "Choose a valid number of trip days." : invalidClocks ? UI_MESSAGES.BOARDS.INVALID_TRIP_CLOCKS : error}</p>
      ) : null}
      <div className="flex flex-wrap items-center justify-end gap-2 border-t pt-4">
        <Button type="button" variant="ghost" disabled={pending} onClick={onCancel}>Cancel</Button>
        <Button type="submit" disabled={pending || coverPending || invalidDates || invalidDays || invalidClocks || !title.trim()}>
          {pending ? "Saving…" : submitLabel ?? (initial ? "Save changes" : "Create plan")}
        </Button>
      </div>
    </form>
  );
}
