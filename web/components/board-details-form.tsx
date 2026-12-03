"use client";

import { useMemo, useState, type FormEvent } from "react";
import { format, parseISO } from "date-fns";
import type { DateRange } from "react-day-picker";
import {
  Autocomplete,
  AutocompleteContent,
  AutocompleteInput,
  AutocompleteItem,
  AutocompleteList,
} from "@/components/ui/autocomplete";
import RangeCalendar from "@/components/shadcn-space/calendar/calendar-14";
import { AutoGrowTextarea } from "@/components/shadcn-space/textarea/textarea-05";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { BoardDetail } from "@/lib/board-types";
import type { CreateBoardPayload } from "@/lib/boards";
import { useBoardCategories, useDestinationOptions } from "@/lib/queries";

const BOARD_TYPES = [
  { id: "ITINERARY", label: "Itinerary" },
  { id: "FREEFORM", label: "Freeform" },
] as const;
const VISIBILITIES = [
  { id: "PUBLIC", label: "Public" },
  { id: "PRIVATE", label: "Private" },
] as const;

type BoardFields = Pick<
  BoardDetail,
  | "title"
  | "description"
  | "destination"
  | "startDate"
  | "endDate"
  | "boardType"
  | "category"
  | "visibility"
  | "archivedAt"
>;
export function BoardDetailsForm({
  initial,
  pending,
  error,
  onSubmit,
  onCancel,
}: {
  initial?: BoardFields;
  pending: boolean;
  error?: string | null;
  onSubmit: (values: CreateBoardPayload) => void;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState(initial?.title ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [destination, setDestination] = useState(initial?.destination ?? "");
  const [type, setType] = useState<BoardFields["boardType"]>(
    initial?.boardType ?? "ITINERARY",
  );
  const [categoryId, setCategoryId] = useState<string | null>(
    initial?.category?.id ?? null,
  );
  const { data: categories } = useBoardCategories();
  const [visibility, setVisibility] = useState<BoardFields["visibility"]>(
    initial?.visibility ?? "PUBLIC",
  );
  const [archived, setArchived] = useState(Boolean(initial?.archivedAt));
  const [dates, setDates] = useState<DateRange | undefined>(() =>
    initial?.startDate
      ? {
          from: parseISO(initial.startDate.slice(0, 10)),
          to: initial.endDate
            ? parseISO(initial.endDate.slice(0, 10))
            : undefined,
        }
      : undefined,
  );
  const { data: destinations } = useDestinationOptions();
  const options = useMemo(
    () =>
      (destinations ?? []).filter((name) =>
        name.toLowerCase().includes(destination.trim().toLowerCase()),
      ),
    [destination, destinations],
  );

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!title.trim() || pending) return;
    onSubmit({
      title: title.trim(),
      description: initial
        ? description.trim()
        : description.trim() || undefined,
      destination: initial
        ? destination.trim().slice(0, 200)
        : destination.trim().slice(0, 200) || undefined,
      boardType: type,
      categoryId,
      visibility,
      startDate: dates?.from ? format(dates.from, "yyyy-MM-dd") : undefined,
      endDate: dates?.to ? format(dates.to, "yyyy-MM-dd") : undefined,
      // Archiving is an edit-only action; new boards always start active.
      ...(initial ? { archived } : {}),
    });
  }

  return (
    <form className="space-y-5" onSubmit={submit}>
      <div className="space-y-2">
        <Label htmlFor="board-title">Title</Label>
        <Input
          id="board-title"
          required
          placeholder="e.g. Kyoto in autumn"
          maxLength={120}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
        />
      </div>
      <AutoGrowTextarea
        label="Description"
        placeholder="What’s this trip about?"
        value={description}
        onChange={(value) => setDescription(value.slice(0, 2000))}
      />
      <div className="grid gap-5 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="board-destination">Destination</Label>
          <Autocomplete
            defaultInputValue={destination}
            onInputValueChange={setDestination}
          >
            <AutocompleteInput
              id="board-destination"
              placeholder="Search or type a destination"
              maxLength={200}
              showClear
            />
            {options.length > 0 && (
              <AutocompleteContent>
                <AutocompleteList>
                  {options.map((name) => (
                    <AutocompleteItem key={name} value={name} label={name}>
                      {name}
                    </AutocompleteItem>
                  ))}
                </AutocompleteList>
              </AutocompleteContent>
            )}
          </Autocomplete>
        </div>
        <div className="space-y-2">
          <Label>Trip dates</Label>
          <RangeCalendar
            value={dates ?? null}
            onValueChange={(range) => setDates(range ?? undefined)}
          />
          {dates && (
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={() => setDates(undefined)}
            >
              Clear trip dates
            </Button>
          )}
        </div>
      </div>
      <fieldset className="space-y-2">
        <legend className="mb-2 text-sm font-medium">Trip theme</legend>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            aria-pressed={categoryId === null}
            variant={categoryId === null ? "secondary" : "outline"}
            onClick={() => setCategoryId(null)}
            className="shadow-none"
          >
            No theme
          </Button>
          {(categories ?? [])
            .filter((category) => category.active || category.id === categoryId)
            .map((category) => (
              <Button
                key={category.id}
                type="button"
                size="sm"
                aria-pressed={categoryId === category.id}
                variant={categoryId === category.id ? "secondary" : "outline"}
                onClick={() => setCategoryId(category.id)}
                className="shadow-none"
              >
                {category.name}
              </Button>
            ))}
        </div>
        {categories && categories.length === 0 && (
          <p className="text-xs text-muted-foreground">
            Trip themes are managed by site staff.
          </p>
        )}
      </fieldset>
      <div className="grid gap-5 sm:grid-cols-2">
        <fieldset className="space-y-2">
          <legend className="mb-2 text-sm font-medium">Board type</legend>
          <div className="flex flex-wrap gap-2">
            {BOARD_TYPES.map(({ id, label }) => (
              <Button
                key={id}
                type="button"
                size="sm"
                aria-pressed={type === id}
                variant={type === id ? "secondary" : "outline"}
                onClick={() => setType(id)}
                className="shadow-none"
              >
                {label}
              </Button>
            ))}
          </div>
        </fieldset>
        <fieldset className="space-y-2">
          <legend className="mb-2 text-sm font-medium">Visibility</legend>
          <div className="flex flex-wrap gap-2">
            {VISIBILITIES.map(({ id, label }) => (
              <Button
                key={id}
                type="button"
                size="sm"
                aria-pressed={visibility === id}
                variant={visibility === id ? "secondary" : "outline"}
                onClick={() => setVisibility(id)}
                className="shadow-none"
              >
                {label}
              </Button>
            ))}
          </div>
        </fieldset>
      </div>
      {initial && (
        <fieldset className="space-y-2">
          <legend className="mb-2 text-sm font-medium">Archive</legend>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              aria-pressed={!archived}
              variant={!archived ? "secondary" : "outline"}
              onClick={() => setArchived(false)}
              className="shadow-none"
            >
              Active
            </Button>
            <Button
              type="button"
              size="sm"
              aria-pressed={archived}
              variant={archived ? "secondary" : "outline"}
              onClick={() => setArchived(true)}
              className="shadow-none"
            >
              Archived
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            An archived trip keeps its days and stops but disappears from
            Explore and public links. Restore it any time.
          </p>
        </fieldset>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button
          type="button"
          variant="ghost"
          disabled={pending}
          onClick={onCancel}
        >
          Cancel
        </Button>
        <Button type="submit" disabled={pending || !title.trim()}>
          {pending ? "Saving…" : initial ? "Save changes" : "Create board"}
        </Button>
      </div>
    </form>
  );
}
