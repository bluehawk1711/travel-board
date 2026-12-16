"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { ImagePlus } from "lucide-react";
import Image from "next/image";
import { boardPlaceMetadata } from "@travel-board/shared";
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
import { fetchBoard, isLocalUpload, uploadImage } from "@/lib/api";
import { isLocalCatalogPhoto, listCatalogPlaces, type CatalogPlace } from "@/lib/catalog";
import { itemMetadata, type BoardItem } from "@/lib/board-types";
import { createBoardItem, updateBoardItem } from "@/lib/boards";
import { queryKeys, useMyBoards } from "@/lib/queries";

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
    queryFn: ({ signal }) => listCatalogPlaces({ q: query, limit: 6, providerFallback: true }, signal),
    enabled: query.length >= 2,
    staleTime: 0,
    gcTime: 0,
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
                    {place.city.name || place.formattedAddress || place.attribution?.join(", ") || "Place"}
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

function SavedStopPicker({ boardId, onSelect }: { boardId: string; onSelect: (item: BoardItem) => void }) {
  const [sourceId, setSourceId] = useState(boardId);
  const [filter, setFilter] = useState("");
  const boards = useMyBoards();
  const source = useQuery({
    queryKey: queryKeys.board(sourceId),
    queryFn: () => fetchBoard(sourceId),
  });
  const name = boards.data?.find((board) => board.id === sourceId)?.title ?? "This board";
  const items = source.data?.sections.flatMap((day) => day.items).filter((item) => (
    MAP_TYPES.includes(item.type) && item.title.toLowerCase().includes(filter.trim().toLowerCase())
  )) ?? [];
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-1">
        <p className="text-sm font-semibold">Places from your boards</p>
        <DropdownMenu>
          <DropdownMenuTrigger asChild><Button type="button" size="sm" variant="outline" className="max-w-44 truncate">{name}</Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="max-h-64 overflow-y-auto">
            <DropdownMenuRadioGroup value={sourceId} onValueChange={setSourceId}>
              {boards.data?.map((board) => <DropdownMenuRadioItem key={board.id} value={board.id}>{board.title}</DropdownMenuRadioItem>)}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <Input aria-label="Filter saved stops" type="search" placeholder="Filter places in this board" value={filter} onChange={(event) => setFilter(event.target.value)} />
      {source.isPending ? <p role="status" className="text-sm text-muted-foreground">Loading board stops…</p> : null}
      {source.isError ? <Button type="button" size="sm" variant="ghost" onClick={() => void source.refetch()}>Retry board stops</Button> : null}
      {source.isSuccess && !items.length ? <p className="text-sm text-muted-foreground">No saved stops match.</p> : null}
      <div className="max-h-52 overflow-y-auto">
        {items.map((item) => (
          <Button key={item.id} type="button" variant="ghost" size="sm" className="w-full justify-start" onClick={() => onSelect(item)}>
            <MapPin aria-hidden /> <span className="truncate">{item.title}</span>
          </Button>
        ))}
      </div>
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
  const [savedStop, setSavedStop] = useState<BoardItem | null>(null);
  const placeMeta = item ? itemMetadata(item, "PLACE_DETAILS") : null;
  const [address, setAddress] = useState(placeMeta?.address ?? "");
  const [tags, setTags] = useState(placeMeta?.tags.join(", ") ?? "");
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState("");
  const isPlace = MAP_TYPES.includes(type);

  function choosePlace(selected: CatalogPlace) {
    setPlace(selected);
    setSavedStop(null);
    setTitle(selected.name);
    setDescription(selected.shortDescription ?? "");
    setLatitude(String(selected.latitude));
    setLongitude(String(selected.longitude));
    setAddress(selected.formattedAddress ?? "");
    setTags("");
  }

  function reuseStop(stop: BoardItem) {
    const details = itemMetadata(stop, "PLACE_DETAILS");
    setPlace(null);
    setSavedStop(stop);
    setTitle(stop.title);
    setDescription(stop.description ?? "");
    setLatitude(stop.lat?.toString() ?? "");
    setLongitude(stop.lng?.toString() ?? "");
    setAddress(details?.address ?? "");
    setTags(details?.tags.join(", ") ?? "");
  }
  const preview = place?.primaryImageUrl ?? savedStop?.imageUrl ?? item?.imageUrl;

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
        : (preview ?? null);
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
              placeId: place?.id ?? savedStop?.placeId ?? item?.placeId ?? null,
              placeCategory:
                place?.category.slug ?? savedStop?.placeCategory ?? item?.placeCategory ?? null,
              metadata: boardPlaceMetadata(address, tags),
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
      {isPlace ? (
        <div className="grid gap-4 rounded-xl border p-3 sm:grid-cols-2">
          <div className="min-w-0 space-y-3">
            <CatalogPicker onSelect={choosePlace} />
            {preview ? <div className="relative aspect-[3/2] overflow-hidden rounded-lg bg-muted">
              <Image src={preview} alt={title} fill sizes="360px" className="object-cover" unoptimized={isLocalCatalogPhoto(preview) || isLocalUpload(preview)} />
            </div> : null}
          </div>
          <SavedStopPicker boardId={boardId} onSelect={reuseStop} />
        </div>
      ) : null}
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
          <div className="col-span-2 space-y-2">
            <Label htmlFor="board-item-address">Address</Label>
            <Input id="board-item-address" value={address} maxLength={500} onChange={(event) => setAddress(event.target.value)} />
          </div>
          <div className="col-span-2 space-y-2">
            <Label htmlFor="board-item-tags">Tags, separated by commas</Label>
            <Input id="board-item-tags" value={tags} maxLength={240} onChange={(event) => setTags(event.target.value)} />
          </div>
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
