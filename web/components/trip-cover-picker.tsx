"use client";

import Image from "next/image";
import { Search } from "@/components/ui/brand-icons";
import { ImagePlus } from "lucide-react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import type { TripCoverCredit } from "@travel-board/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { isLocalUpload, uploadImage } from "@/lib/api";
import { fetchCatalogPhotos, isLocalCatalogPhoto, listCatalogPlaces } from "@/lib/catalog";

export function TripCoverPicker({ value, onChange, onPending }: {
  value?: string | null;
  onChange: (url: string, credit: TripCoverCredit | null) => void;
  onPending: (pending: boolean) => void;
}) {
  const [input, setInput] = useState("");
  const [search, setSearch] = useState("");
  const photos = useQuery({
    queryKey: ["trip-cover-photos", search],
    queryFn: ({ signal }) => listCatalogPlaces({ q: search, limit: 8 }, signal),
    enabled: search.length >= 2,
    retry: false,
  });
  const cover = useMutation({
    mutationFn: async (source: File | string) => {
      if (typeof source !== "string") {
        const { url } = await uploadImage(source);
        return { url, credit: null };
      }
      const photo = (await fetchCatalogPhotos(source)).find((item) => item.primary);
      if (!photo) throw new Error("This place does not have an available cover photo.");
      return { url: photo.publicUrl, credit: { attribution: photo.attribution, sourceUrl: photo.sourceUrl, licenseUrl: photo.licenseUrl } };
    },
    onMutate: () => onPending(true),
    onSuccess: ({ url, credit }) => onChange(url, credit),
    onSettled: () => onPending(false),
  });

  return (
    <div className="space-y-3">
      <div className="relative aspect-[2/1] overflow-hidden rounded-xl bg-muted">
        <Image src={value ?? "/board-cover.webp"} unoptimized={Boolean(value && (isLocalUpload(value) || isLocalCatalogPhoto(value)))} fill sizes="(min-width: 1024px) 520px, 100vw" className="object-cover" alt="Trip cover preview" />
      </div>
      <div className="space-y-2 rounded-lg border border-dashed p-3" onDragOver={(event) => event.preventDefault()} onDrop={(event) => {
        event.preventDefault();
        const file = event.dataTransfer.files[0];
        if (file && !cover.isPending) cover.mutate(file);
      }}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Label htmlFor="trip-cover-file" className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border bg-card px-3 text-sm font-semibold transition-colors hover:bg-muted focus-within:ring-2 focus-within:ring-ring">
            <ImagePlus className="size-4" aria-hidden /> {cover.isPending ? "Preparing…" : "Choose a photo"}
          </Label>
          <span className="text-xs text-muted-foreground">or drop an image here</span>
        </div>
        <Input id="trip-cover-file" className="sr-only" type="file" disabled={cover.isPending} accept="image/jpeg,image/png,image/webp" onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) cover.mutate(file);
        }} />
      </div>
      <div className="flex flex-wrap gap-2">
        <Input className="min-w-0 flex-1" aria-label="Search photos by place" placeholder="Search photos by place" value={input} maxLength={120} onChange={(event) => setInput(event.target.value)} onKeyDown={(event) => {
          if (event.key === "Enter") { event.preventDefault(); setSearch(input.trim()); }
        }} />
        <Button type="button" variant="secondary" disabled={input.trim().length < 2} onClick={() => setSearch(input.trim())}><Search aria-hidden /> Search photos</Button>
      </div>
      {photos.isFetching || cover.isPending ? <p role="status" className="text-sm text-muted-foreground">{cover.isPending ? "Preparing the cover…" : "Finding place photos…"}</p> : null}
      {photos.isError ? <Button type="button" size="sm" variant="ghost" onClick={() => void photos.refetch()}>Retry photos</Button> : null}
      {cover.isError ? <p role="alert" className="text-sm text-destructive">{cover.error.message}</p> : null}
      {photos.isSuccess ? (
        <div className="grid grid-cols-2 gap-2">
          {photos.data.items.every((place) => !place.primaryImageUrl) ? <p className="col-span-full text-sm text-muted-foreground">No matching place photos.</p> : null}
          {photos.data.items.flatMap((place) => place.primaryImageUrl ? (
            <Button key={place.id} type="button" variant="outline" disabled={cover.isPending} className="relative aspect-[4/3] h-auto overflow-hidden justify-end flex-col items-start p-0" onClick={() => cover.mutate(place.id)} aria-label={`Use ${place.name} as cover`}>
              <Image src={place.primaryImageUrl} alt="" fill sizes="140px" unoptimized={isLocalCatalogPhoto(place.primaryImageUrl)} className="object-cover" />
              <span className="relative w-full truncate bg-black/70 px-2 py-1 text-left text-xs text-white">{place.name}</span>
            </Button>
          ) : [])}
        </div>
      ) : null}
    </div>
  );
}
