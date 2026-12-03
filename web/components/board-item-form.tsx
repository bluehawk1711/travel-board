"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { ImagePlus } from "lucide-react";
import { MapPin } from "@/components/ui/brand-icons";
import { CoordinatePicker } from "@/components/travel-map";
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
import { uploadImage } from "@/lib/api";
import { listCatalogPlaces, type CatalogPlace } from "@/lib/catalog";
import type { BoardItem } from "@/lib/board-types";
import { createBoardItem, updateBoardItem } from "@/lib/boards";

export const ITEM_LABELS: Record<BoardItem["type"], string> = {
  PLACE: "Place",
  NOTE: "Note",
  IMAGE: "Image",
  LINK: "Link",
  RESTAURANT: "Restaurant",
  HOTEL: "Hotel",
  ACTIVITY: "Activity",
  RESERVATION: "Reservation",
  EXPENSE: "Expense",
  CHECKLIST: "Checklist",
};

const CREATE_TYPES = [
  "PLACE",
  "NOTE",
  "IMAGE",
  "LINK",
  "RESTAURANT",
  "HOTEL",
  "ACTIVITY",
] as const;
const MAP_TYPES: BoardItem["type"][] = [
  "PLACE",
  "RESTAURANT",
  "HOTEL",
  "ACTIVITY",
];

function CatalogPicker({
  onSelect,
}: {
  onSelect: (place: CatalogPlace) => void;
}) {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(search.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [search]);
  const places = useQuery({
    queryKey: ["catalog", "board-picker", query],
    queryFn: ({ signal }) => listCatalogPlaces({ q: query, limit: 6 }, signal),
    enabled: query.length >= 2,
    retry: false,
  });

  return (
    <div className="space-y-2">
      <Label htmlFor="board-place-search">Find a place</Label>
      <Input
        id="board-place-search"
        type="search"
        placeholder="Search the places catalog"
        value={search}
        maxLength={120}
        onChange={(event) => setSearch(event.target.value)}
      />
      {query.length >= 2 && search.trim() === query && (
        <div aria-live="polite" className="rounded-xl border border-border p-1">
          {places.isPending ? (
            <p className="p-2 text-sm text-muted-foreground">
              Searching places…
            </p>
          ) : places.isError ? (
            <p className="p-2 text-sm text-muted-foreground">
              Catalog unavailable. You can enter the place below.
            </p>
          ) : places.data.items.length === 0 ? (
            <p className="p-2 text-sm text-muted-foreground">
              No matches. You can enter the place below.
            </p>
          ) : (
            places.data.items.map((place) => (
              <Button
                key={place.id}
                type="button"
                variant="ghost"
                className="h-auto w-full justify-start whitespace-normal rounded-lg px-2.5 py-2 text-left"
                onClick={() => {
                  onSelect(place);
                  setSearch("");
                  setQuery("");
                }}
              >
                <MapPin aria-hidden className="text-muted-foreground" />
                <span>
                  {place.name}
                  <span className="block text-xs font-normal text-muted-foreground">
                    {place.city.name}
                  </span>
                </span>
              </Button>
            ))
          )}
        </div>
      )}
    </div>
  );
}

export function BoardItemForm({
  boardId,
  sectionId,
  position,
  item,
  onSaved,
  onSavingChange,
}: {
  boardId: string;
  sectionId: string;
  position: number;
  item?: BoardItem;
  onSaved: (item: BoardItem) => void;
  onSavingChange: (pending: boolean) => void;
}) {
  const [type, setType] = useState<BoardItem["type"]>(item?.type ?? "PLACE");
  const [title, setTitle] = useState(item?.title ?? "");
  const [description, setDescription] = useState(item?.description ?? "");
  const [url, setUrl] = useState(item?.url ?? "");
  const [date, setDate] = useState(item?.date?.slice(0, 10) ?? "");
  const [time, setTime] = useState(item?.startTime ?? "");
  const [latitude, setLatitude] = useState(item?.lat?.toString() ?? "");
  const [longitude, setLongitude] = useState(item?.lng?.toString() ?? "");
  const [image, setImage] = useState<File | null>(null);
  const [place, setPlace] = useState<CatalogPlace | null>(null);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState("");
  const isPlace = MAP_TYPES.includes(type);

  function choosePlace(selected: CatalogPlace) {
    setPlace(selected);
    setTitle(selected.name);
    setDescription(selected.shortDescription ?? "");
    setLatitude(String(selected.latitude));
    setLongitude(String(selected.longitude));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!title.trim() || saving) return;
    if (isPlace && Boolean(latitude) !== Boolean(longitude)) {
      setFailure("Enter both latitude and longitude.");
      return;
    }
    setSaving(true);
    onSavingChange(true);
    setFailure("");
    try {
      const imageUrl = image
        ? (await uploadImage(image)).url
        : (place?.primaryImageUrl ?? item?.imageUrl ?? null);
      const values = {
        title: title.trim(),
        description: description.trim() || null,
        date: date || null,
        startTime: time || null,
        ...(type === "LINK" ? { url: url.trim() } : {}),
        ...(isPlace
          ? {
              lat: latitude ? Number(latitude) : null,
              lng: longitude ? Number(longitude) : null,
              placeId: place?.id ?? item?.placeId ?? null,
              placeCategory:
                place?.category.slug ?? item?.placeCategory ?? null,
            }
          : {}),
        ...(isPlace || image || type === "IMAGE" ? { imageUrl } : {}),
      };
      const saved = item
        ? await updateBoardItem(item.id, values)
        : await createBoardItem(boardId, {
            ...values,
            type,
            sectionId,
            position,
          });
      onSaved(saved);
    } catch (error) {
      setFailure(
        error instanceof Error ? error.message : "Could not save this item.",
      );
    } finally {
      setSaving(false);
      onSavingChange(false);
    }
  }

  return (
    <form
      className="space-y-4 px-5 pb-6"
      onSubmit={(event) => void submit(event)}
    >
      {!item && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" variant="outline" className="shadow-none">
              Item type · {ITEM_LABELS[type]}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            <DropdownMenuRadioGroup
              value={type}
              onValueChange={(value) => setType(value as BoardItem["type"])}
            >
              {CREATE_TYPES.map((kind) => (
                <DropdownMenuRadioItem value={kind} key={kind}>
                  {ITEM_LABELS[kind]}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      {isPlace && <CatalogPicker onSelect={choosePlace} />}
      <div className="space-y-2">
        <Label htmlFor="board-item-title">Name</Label>
        <Input
          id="board-item-title"
          value={title}
          maxLength={200}
          required
          onChange={(event) => setTitle(event.target.value)}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="board-item-description">
          {type === "NOTE" ? "Note" : "Description"}
        </Label>
        <Textarea
          id="board-item-description"
          value={description}
          maxLength={2000}
          rows={3}
          onChange={(event) => setDescription(event.target.value)}
        />
      </div>
      {type === "LINK" && (
        <div className="space-y-2">
          <Label htmlFor="board-item-url">Link URL</Label>
          <Input
            id="board-item-url"
            type="url"
            value={url}
            maxLength={2000}
            required
            onChange={(event) => setUrl(event.target.value)}
          />
        </div>
      )}
      {(isPlace || type === "IMAGE") && (
        <div className="space-y-2">
          <Label htmlFor="board-item-image" className="flex items-center gap-2">
            <ImagePlus aria-hidden className="size-4" /> Image
          </Label>
          <Input
            id="board-item-image"
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            required={type === "IMAGE" && !item?.imageUrl}
            onChange={(event) => setImage(event.target.files?.[0] ?? null)}
          />
        </div>
      )}
      {isPlace && (
        <div className="grid grid-cols-2 gap-3">
          <div className="min-w-0 space-y-2">
            <Label htmlFor="board-item-latitude">Latitude</Label>
            <Input
              id="board-item-latitude"
              type="number"
              min={-90}
              max={90}
              step="any"
              value={latitude}
              onChange={(event) => setLatitude(event.target.value)}
            />
          </div>
          <div className="min-w-0 space-y-2">
            <Label htmlFor="board-item-longitude">Longitude</Label>
            <Input
              id="board-item-longitude"
              type="number"
              min={-180}
              max={180}
              step="any"
              value={longitude}
              onChange={(event) => setLongitude(event.target.value)}
            />
          </div>
          <div className="col-span-2">
            <CoordinatePicker
              latitude={latitude ? Number(latitude) : undefined}
              longitude={longitude ? Number(longitude) : undefined}
              onPick={(point) => {
                setLatitude(point.latitude.toFixed(6));
                setLongitude(point.longitude.toFixed(6));
              }}
            />
          </div>
        </div>
      )}
      <div className="grid grid-cols-2 gap-3">
        <div className="min-w-0 space-y-2">
          <Label htmlFor="board-item-date">Date</Label>
          <Input
            id="board-item-date"
            type="date"
            value={date}
            onChange={(event) => setDate(event.target.value)}
          />
        </div>
        <div className="min-w-0 space-y-2">
          <Label htmlFor="board-item-time">Start time</Label>
          <Input
            id="board-item-time"
            type="time"
            value={time}
            onChange={(event) => setTime(event.target.value)}
          />
        </div>
      </div>
      {failure && (
        <p role="alert" className="text-sm text-destructive">
          {failure}
        </p>
      )}
      <Button
        type="submit"
        disabled={saving || !title.trim()}
        className="w-full"
      >
        {saving ? "Saving…" : item ? "Save changes" : "Add item"}
      </Button>
    </form>
  );
}
