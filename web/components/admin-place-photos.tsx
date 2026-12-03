"use client";

import Image from "next/image";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Trash2 } from "lucide-react";
import { Plus } from "@/components/ui/brand-icons";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { authFetch } from "@/lib/api";
import type { CatalogPhoto } from "@/lib/catalog";

type ManagedPhoto = CatalogPhoto & {
  width: number;
  height: number;
  sizeBytes: number;
};

const fields = [
  { name: "creator", label: "Creator", maxLength: 260 },
  {
    name: "sourceUrl",
    label: "Original source URL",
    maxLength: 1000,
    url: true,
  },
  { name: "licenseId", label: "License", maxLength: 120 },
  { name: "licenseUrl", label: "License URL", maxLength: 1000, url: true },
  { name: "attribution", label: "Attribution text", maxLength: 900 },
] as const;

const attachFields = [
  {
    name: "publicUrl",
    label: "Image URL",
    type: "url",
    maxLength: 1000,
    hint: "Public https object URL already published to storage.",
  },
  { name: "sourceUrl", label: "Original source URL", type: "url", maxLength: 1000 },
  { name: "creator", label: "Creator", type: "text", maxLength: 260 },
  { name: "licenseId", label: "License", type: "text", maxLength: 120 },
  { name: "licenseUrl", label: "License URL", type: "url", maxLength: 1000 },
  { name: "width", label: "Width (px)", type: "number", maxLength: 5 },
  { name: "height", label: "Height (px)", type: "number", maxLength: 5 },
  { name: "sizeBytes", label: "File size (bytes)", type: "number", maxLength: 8 },
] as const;

type AttachValues = {
  publicUrl: string;
  sourceUrl: string;
  creator: string;
  licenseId: string;
  licenseUrl: string;
  attribution: string;
  width: string;
  height: string;
  sizeBytes: string;
  makePrimary: boolean;
};

const EMPTY_ATTACH: AttachValues = {
  publicUrl: "",
  sourceUrl: "",
  creator: "",
  licenseId: "",
  licenseUrl: "",
  attribution: "",
  width: "",
  height: "",
  sizeBytes: "",
  makePrimary: false,
};

function invalidatePhotos(client: ReturnType<typeof useQueryClient>) {
  return client.invalidateQueries({ queryKey: ["admin", "places-catalog"] });
}

function AttachPhotoForm({
  path,
  onDone,
}: {
  path: string;
  onDone: () => void;
}) {
  const client = useQueryClient();
  const [values, setValues] = useState<AttachValues>(EMPTY_ATTACH);
  const attach = useMutation({
    mutationFn: (record: AttachValues) =>
      authFetch(path, {
        method: "POST",
        body: JSON.stringify({
          record: {
            publicUrl: record.publicUrl.trim(),
            sourceUrl: record.sourceUrl.trim(),
            creator: record.creator.trim(),
            licenseId: record.licenseId.trim(),
            licenseUrl: record.licenseUrl.trim(),
            attribution: record.attribution.trim(),
            width: Number(record.width),
            height: Number(record.height),
            sizeBytes: Number(record.sizeBytes),
            makePrimary: record.makePrimary,
          },
        }),
      }),
    onSuccess: async () => {
      await invalidatePhotos(client);
      setValues(EMPTY_ATTACH);
      onDone();
    },
  });

  function change<K extends keyof AttachValues>(
    key: K,
    value: AttachValues[K],
  ) {
    setValues((previous) => ({ ...previous, [key]: value }));
  }

  return (
    <form
      className="space-y-3 rounded-xl border border-border p-3"
      onSubmit={(event) => {
        event.preventDefault();
        attach.mutate(values);
      }}
    >
      {attachFields.map((field) => (
        <div className="space-y-1" key={field.name}>
          <Label htmlFor={`attach-${field.name}`}>{field.label}</Label>
          <Input
            id={`attach-${field.name}`}
            type={field.type}
            required
            maxLength={field.maxLength}
            min={field.type === "number" ? 1 : undefined}
            value={values[field.name]}
            disabled={attach.isPending}
            onChange={(event) => change(field.name, event.target.value)}
          />
          {"hint" in field && field.hint && (
            <p className="text-xs text-muted-foreground">{field.hint}</p>
          )}
        </div>
      ))}
      <div className="space-y-1">
        <Label htmlFor="attach-attribution">Attribution text</Label>
        <Textarea
          id="attach-attribution"
          required
          maxLength={900}
          value={values.attribution}
          disabled={attach.isPending}
          onChange={(event) => change("attribution", event.target.value)}
        />
      </div>
      <Button
        type="button"
        size="sm"
        variant="outline"
        aria-pressed={values.makePrimary}
        onClick={() => change("makePrimary", !values.makePrimary)}
      >
        Use as primary photo{" "}
        <span className="text-muted-foreground">
          {values.makePrimary ? "On" : "Off"}
        </span>
      </Button>
      {attach.error && (
        <p role="alert" className="text-sm text-destructive">
          {attach.error.message}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" disabled={attach.isPending}>
          {attach.isPending ? "Attaching…" : "Attach photo"}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={attach.isPending}
          onClick={onDone}
        >
          Cancel
        </Button>
      </div>
    </form>
  );
}

function PhotoEditor({ path, photo }: { path: string; photo: ManagedPhoto }) {
  const client = useQueryClient();
  const [edited, setEdited] = useState<Partial<CatalogPhoto>>({});
  const update = useMutation({
    mutationFn: (record: object) =>
      authFetch(`${path}/${photo.id}`, {
        method: "PATCH",
        body: JSON.stringify({ record }),
      }),
    onSuccess: async () => {
      await invalidatePhotos(client);
      setEdited({});
    },
  });
  const remove = useMutation({
    mutationFn: () =>
      authFetch(`${path}/${photo.id}`, { method: "DELETE" }),
    onSuccess: () => invalidatePhotos(client),
  });
  return (
    <form
      className="grid gap-3 pb-3"
      onSubmit={(event) => {
        event.preventDefault();
        update.mutate(edited);
      }}
    >
      <div className="flex flex-wrap items-start gap-3">
        <Image
          src={photo.publicUrl}
          alt="Catalog image preview"
          width={128}
          height={86}
          unoptimized
          className="h-20 w-28 rounded-lg bg-muted object-cover"
        />
        <div className="min-w-0 space-y-2 text-sm text-muted-foreground">
          <p>
            {photo.width} × {photo.height} px ·{" "}
            {Math.ceil(photo.sizeBytes / 1024)} KiB
          </p>
          {photo.sourceUrl.startsWith("https://") && (
            <Button asChild size="sm" variant="outline">
              <a href={photo.sourceUrl} target="_blank" rel="noreferrer">
                Original photo <ExternalLink aria-hidden />
              </a>
            </Button>
          )}
        </div>
      </div>
      {fields.map((field) => {
        const id = `${photo.id}-${field.name}`;
        const props = {
          id,
          required: true,
          maxLength: field.maxLength,
          value: edited[field.name] ?? photo[field.name],
          onChange: (
            event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
          ) =>
            setEdited((previous) => ({
              ...previous,
              [field.name]: event.target.value,
            })),
          disabled: update.isPending || remove.isPending,
        };
        return (
          <div className="space-y-1" key={field.name}>
            <Label htmlFor={id}>{field.label}</Label>
            {field.name === "attribution" ? (
              <Textarea {...props} />
            ) : (
              <Input {...props} type={"url" in field ? "url" : "text"} />
            )}
          </div>
        );
      })}
      {update.error && (
        <p role="alert" className="text-sm text-destructive">
          {update.error.message}
        </p>
      )}
      {remove.error && (
        <p role="alert" className="text-sm text-destructive">
          {remove.error.message}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          type="submit"
          size="sm"
          disabled={update.isPending || remove.isPending || !Object.keys(edited).length}
        >
          Save photo attribution
        </Button>
        {!photo.primary && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={update.isPending || remove.isPending || !!Object.keys(edited).length}
            onClick={() => update.mutate({ makePrimary: true })}
          >
            Set as primary photo
          </Button>
        )}
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={update.isPending || remove.isPending}
          onClick={() => {
            if (
              window.confirm(
                "Detach this photo from the place? The stored object is not deleted.",
              )
            ) {
              remove.mutate();
            }
          }}
        >
          <Trash2 aria-hidden /> Delete photo
        </Button>
      </div>
    </form>
  );
}

export function AdminPlacePhotos({ placeId }: { placeId: string }) {
  const path = `/admin/places-catalog/places/${placeId}/photos`;
  const [offset, setOffset] = useState(0);
  const [adding, setAdding] = useState(false);
  const photos = useQuery({
    queryKey: ["admin", "places-catalog", "photos", placeId, offset],
    retry: false,
    queryFn: ({ signal }) =>
      authFetch<{ items: ManagedPhoto[]; nextOffset: number | null }>(
        `${path}?offset=${offset}`,
        { signal },
      ),
  });

  return (
    <section
      className="mt-4 space-y-2 border-t border-border px-5 pb-6 pt-4"
      aria-label="Photo provenance"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">Photo provenance</h3>
        {!adding && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setAdding(true)}
          >
            <Plus aria-hidden /> Attach photo
          </Button>
        )}
      </div>
      {adding && (
        <AttachPhotoForm path={path} onDone={() => setAdding(false)} />
      )}
      {photos.isPending && (
        <p role="status" className="text-sm text-muted-foreground">
          Loading photos…
        </p>
      )}
      {photos.error && (
        <p role="alert" className="text-sm text-destructive">
          {photos.error.message}
        </p>
      )}
      {photos.data?.items.length === 0 && !adding && (
        <p className="text-sm text-muted-foreground">
          No photos are attached to this record.
        </p>
      )}
      <Accordion type="single" collapsible>
        {photos.data?.items.map((photo) => (
          <AccordionItem key={photo.id} value={photo.id}>
            <AccordionTrigger>
              <span className="min-w-0 truncate">{photo.creator}</span>
              {photo.primary && <Badge variant="outline">Primary</Badge>}
            </AccordionTrigger>
            <AccordionContent>
              <PhotoEditor path={path} photo={photo} />
            </AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>
      {(offset > 0 || photos.data?.nextOffset != null) && (
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={!offset}
            onClick={() => setOffset(Math.max(0, offset - 40))}
          >
            Previous photos
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={photos.data?.nextOffset == null}
            onClick={() => setOffset(photos.data?.nextOffset ?? offset)}
          >
            Next photos
          </Button>
        </div>
      )}
    </section>
  );
}
