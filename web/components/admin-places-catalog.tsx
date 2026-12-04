"use client";

import Link from "next/link";
import { useId, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, Pencil } from "lucide-react";
import { Plus, Search } from "@/components/ui/brand-icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { ApiError, authFetch } from "@/lib/api";
import { CoordinatePicker } from "@/components/travel-map";
import { AdminPlacePhotos } from "@/components/admin-place-photos";
import { catalogSections } from "@/lib/catalog";
type Section = keyof typeof catalogSections;
type Resource = Exclude<Section, "audit">;
type CatalogRecord = {
  id: string;
  name: string;
  slug: string;
  active?: boolean;
  published?: boolean;
  [field: string]: string | number | boolean | null | undefined;
};
type CatalogPage<T> = { items: T[]; nextOffset: number | null };
type ImportReport = {
  places: {
    total: number;
    published: number;
    drafts: number;
    withPrimaryPhoto: number;
    missingPrimaryPhoto: number;
  };
  photos: number;
  geography: { countries: number; cities: number; categories: number };
  missingPhotoSamples: { id: string; name: string; slug: string }[];
};
type AuditRecord = {
  id: string;
  action: string;
  resource: string;
  actorId: string;
  targetId: string;
  createdAt: string;
};
const gateway = "/admin/places-catalog";
const queryKey = ["admin", "places-catalog"];

type Field = {
  name: string;
  label: string;
  required?: boolean;
  maxLength?: number;
  number?: { min: number; max: number; step: number | "any" };
  multiline?: boolean;
  relation?: Exclude<Resource, "places">;
  boolean?: boolean;
};
const nameAndSlug: Field[] = [
  { name: "name", label: "Name", required: true, maxLength: 160 },
  { name: "slug", label: "Slug", required: true, maxLength: 120 },
];
const description: Field = {
  name: "description",
  label: "Description",
  multiline: true,
  maxLength: 3000,
};
const displayOrder: Field = {
  name: "displayOrder",
  label: "Display order",
  number: { min: 0, max: 10000, step: 1 },
};
const active: Field = { name: "active", label: "Active", boolean: true };
const featured: Field = { name: "featured", label: "Featured", boolean: true };
const country: Field = {
  name: "countryId",
  label: "Country",
  relation: "countries",
  required: true,
};
const region: Field = {
  name: "regionId",
  label: "State / Region",
  relation: "states",
  required: true,
};
const coordinates: Field[] = [
  {
    name: "latitude",
    label: "Latitude",
    required: true,
    number: { min: -90, max: 90, step: "any" },
  },
  {
    name: "longitude",
    label: "Longitude",
    required: true,
    number: { min: -180, max: 180, step: "any" },
  },
];
const fieldsByResource: Record<Resource, Field[]> = {
  countries: [
    ...nameAndSlug,
    {
      name: "isoCode",
      label: "ISO country code",
      required: true,
      maxLength: 2,
    },
    active,
  ],
  states: [...nameAndSlug, country, description, displayOrder, active],
  cities: [
    ...nameAndSlug,
    country,
    region,
    ...coordinates,
    description,
    displayOrder,
    featured,
    active,
  ],
  categories: [
    ...nameAndSlug,
    description,
    { name: "icon", label: "Icon name", maxLength: 80 },
    { name: "color", label: "Color", maxLength: 20 },
    displayOrder,
    active,
  ],
  places: [
    ...nameAndSlug,
    country,
    region,
    { name: "cityId", label: "City", relation: "cities", required: true },
    {
      name: "categoryId",
      label: "Place category",
      relation: "categories",
      required: true,
    },
    ...coordinates,
    { name: "shortDescription", label: "Short description", maxLength: 500 },
    description,
    { name: "formattedAddress", label: "Address", maxLength: 500 },
    { name: "searchAliases", label: "Search aliases", maxLength: 600 },
    { name: "tags", label: "Tags (comma separated)", maxLength: 300 },
    { name: "openingHours", label: "Verified opening hours (local time)", maxLength: 600 },
    featured,
    { name: "published", label: "Published", boolean: true },
  ],
};

function ParentField({
  field,
  values,
  change,
}: {
  field: Field;
  values: Record<string, CatalogRecord[string]>;
  change: (value: string) => void;
}) {
  const id = useId();
  const [search, setSearch] = useState("");
  const [offset, setOffset] = useState(0);
  const resource = field.relation!;
  const parentFilter =
    resource === "states"
      ? values.countryId
      : resource === "cities"
        ? values.regionId
        : undefined;
  const parentField = resource === "states" ? "countryId" : "regionId";
  const records = useQuery({
    queryKey: [...queryKey, resource, "options", search, offset],
    retry: false,
    queryFn: ({ signal }) =>
      authFetch<CatalogPage<CatalogRecord>>(
        `${gateway}/${resource}?${new URLSearchParams({ ...(search ? { q: search } : {}), offset: String(offset), limit: "100" })}`,
        { signal },
      ),
  });
  const candidates = records.data?.items ?? [];
  const selected = candidates.find((row) => row.id === values[field.name]);
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{field.label}</Label>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            id={id}
            type="button"
            variant="outline"
            className="w-full justify-between"
          >
            {selected?.name ??
              (values[field.name]
                ? "Selected record"
                : `Choose ${field.label.toLowerCase()}`)}{" "}
            <ChevronDown aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent className="max-h-72 w-64 overflow-y-auto">
          <Input
            aria-label={`Find ${field.label.toLowerCase()}`}
            value={search}
            maxLength={100}
            onKeyDown={(event) => event.stopPropagation()}
            onChange={(event) => {
              setSearch(event.target.value.trimStart());
              setOffset(0);
            }}
          />
          {records.isPending && (
            <p role="status" className="p-2 text-sm text-muted-foreground">
              Loading records…
            </p>
          )}
          {records.error && (
            <p role="alert" className="p-2 text-sm text-destructive">
              {records.error.message}
            </p>
          )}
          {candidates
            .filter((row) => !parentFilter || row[parentField] === parentFilter)
            .map((row) => (
              <DropdownMenuItem key={row.id} onSelect={() => change(row.id)}>
                {row.name}
              </DropdownMenuItem>
            ))}
          <div className="flex flex-wrap gap-1 px-1 py-1">
            {offset > 0 && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setOffset(Math.max(0, offset - 100))}
              >
                Previous
              </Button>
            )}
            {records.data?.nextOffset != null && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setOffset(records.data!.nextOffset!)}
              >
                Next
              </Button>
            )}
          </div>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

function CatalogEditor({
  resource,
  record,
  close,
}: {
  resource: Resource;
  record: CatalogRecord | null;
  close: () => void;
}) {
  const client = useQueryClient();
  const fields = fieldsByResource[resource];
  const [values, setValues] = useState<Record<string, CatalogRecord[string]>>(
    record ?? { active: true, published: false, featured: false },
  );
  const edit = useMutation({
    mutationFn: (changes: Record<string, unknown>) =>
      authFetch(`${gateway}/${resource}${record ? `/${record.id}` : ""}`, {
        method: record ? "PATCH" : "POST",
        body: JSON.stringify({ record: changes }),
      }),
    onSuccess() {
      void client.invalidateQueries({ queryKey });
      close();
    },
  });
  function change(name: string, value: CatalogRecord[string]) {
    setValues((previous) => ({
      ...previous,
      [name]: value,
      ...(name === "countryId"
        ? { regionId: undefined, cityId: undefined }
        : {}),
      ...(name === "regionId" ? { cityId: undefined } : {}),
    }));
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const changes: Record<string, unknown> = {};
    for (const field of fields) {
      const value = values[field.name];
      if (value === undefined) continue;
      const normalized = typeof value === "string" ? value.trim() : value;
      if (!record || normalized !== record[field.name])
        changes[field.name] = normalized;
    }
    if (Object.keys(changes).length) edit.mutate(changes);
  }
  const missingField = fields.some(
    (field) =>
      field.required &&
      (values[field.name] == null || values[field.name] === ""),
  );
  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open && !edit.isPending) close();
      }}
    >
      <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-lg">
        <SheetHeader>
          <SheetTitle>
            {record ? "Edit catalog record" : "Create catalog record"}
          </SheetTitle>
          <SheetDescription>
            {record?.name ?? catalogSections[resource]}
          </SheetDescription>
        </SheetHeader>
        <form onSubmit={submit} className="space-y-4 px-5">
          {fields.map((field) => {
            if (field.relation)
              return (
                <ParentField
                  key={field.name}
                  field={field}
                  values={values}
                  change={(value) => change(field.name, value)}
                />
              );
            const value = values[field.name];
            if (field.boolean)
              return (
                <Button
                  key={field.name}
                  type="button"
                  variant="outline"
                  className="me-2"
                  aria-pressed={Boolean(value)}
                  onClick={() => change(field.name, !value)}
                >
                  {field.label}{" "}
                  <span className="text-muted-foreground">
                    {value ? "On" : "Off"}
                  </span>
                </Button>
              );
            const id = `catalog-${field.name}`;
            return (
              <div key={field.name} className="space-y-2">
                <Label htmlFor={id}>{field.label}</Label>
                {field.multiline ? (
                  <Textarea
                    id={id}
                    maxLength={field.maxLength}
                    value={String(value ?? "")}
                    onChange={(event) =>
                      change(field.name, event.target.value || null)
                    }
                  />
                ) : (
                  <Input
                    id={id}
                    maxLength={field.maxLength}
                    required={field.required}
                    type={field.number ? "number" : "text"}
                    {...field.number}
                    value={String(value ?? "")}
                    onChange={(event) =>
                      change(
                        field.name,
                        field.number
                          ? event.target.value
                            ? Number(event.target.value)
                            : undefined
                          : field.name === "isoCode"
                            ? event.target.value.toUpperCase()
                            : event.target.value,
                      )
                    }
                  />
                )}
              </div>
            );
          })}
          {(resource === "places" || resource === "cities") && (
            <CoordinatePicker
              latitude={
                typeof values.latitude === "number"
                  ? values.latitude
                  : undefined
              }
              longitude={
                typeof values.longitude === "number"
                  ? values.longitude
                  : undefined
              }
              onPick={({ latitude, longitude }) =>
                setValues((previous) => ({ ...previous, latitude, longitude }))
              }
            />
          )}
          {edit.error && (
            <p role="alert" className="text-sm text-destructive">
              {edit.error.message}
            </p>
          )}
          <SheetFooter className="flex-row justify-end border-t px-0">
            <Button
              type="button"
              variant="outline"
              disabled={edit.isPending}
              onClick={close}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={edit.isPending || missingField}>
              {edit.isPending ? "Saving…" : "Save record"}
            </Button>
          </SheetFooter>
        </form>
        {resource === "places" && record && (
          <AdminPlacePhotos placeId={record.id} />
        )}
      </SheetContent>
    </Sheet>
  );
}

export function AdminPlacesCatalog({ section }: { section: Section }) {
  const [input, setInput] = useState("");
  const [search, setSearch] = useState("");
  const [offset, setOffset] = useState(0);
  const [edit, setEdit] = useState<CatalogRecord | null | undefined>();
  const isAudit = section === "audit";
  const health = useQuery({
    queryKey: [...queryKey, "health"],
    retry: false,
    queryFn: ({ signal }) =>
      authFetch<{ status: string }>(`${gateway}/health`, { signal }),
  });
  const records = useQuery({
    queryKey: [...queryKey, section, search, offset],
    retry: false,
    queryFn: ({ signal }) =>
      authFetch<CatalogPage<CatalogRecord | AuditRecord>>(
        `${gateway}/${section}?${new URLSearchParams({ ...(search ? { q: search } : {}), offset: String(offset) })}`,
        { signal },
      ),
  });
  const forbidden =
    records.error instanceof ApiError && records.error.status === 403;
  const report = useQuery({
    queryKey: [...queryKey, "import-report"],
    retry: false,
    enabled: section === "places" && !forbidden,
    queryFn: ({ signal }) =>
      authFetch<ImportReport>(`${gateway}/import-report`, { signal }),
  });
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 space-y-5 px-4 py-6 sm:px-8">
      <Button asChild variant="ghost" size="sm" className="-ms-2">
        <Link href="/admin">← Admin overview</Link>
      </Button>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold tracking-tight">
          {catalogSections[section]}
        </h1>
        {health.data && <Badge variant="outline">Catalog ready</Badge>}
      </header>
      <nav
        className="flex flex-wrap gap-1 border-b pb-3"
        aria-label="Catalog sections"
      >
        {Object.entries(catalogSections).map(([key, label]) => (
          <Button
            key={key}
            asChild
            size="sm"
            variant={key === section ? "secondary" : "ghost"}
          >
            <Link
              href={`${gateway}/${key}`}
              aria-current={key === section ? "page" : undefined}
            >
              {label}
            </Link>
          </Button>
        ))}
      </nav>
      {section === "places" && report.data && (
        <Card className="gap-4 p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-semibold">Import readiness</h2>
              <p className="text-sm text-muted-foreground">
                The reviewed CLI remains the importer; this verifies what
                landed in the catalog.
              </p>
            </div>
            <Badge
              variant={
                report.data.places.missingPrimaryPhoto > 0
                  ? "secondary"
                  : "outline"
              }
            >
              {report.data.places.missingPrimaryPhoto > 0
                ? `${report.data.places.missingPrimaryPhoto} need photos`
                : "All published places have photos"}
            </Badge>
          </div>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              [
                "Published",
                `${report.data.places.published} / ${report.data.places.total}`,
              ],
              ["Drafts", report.data.places.drafts],
              ["Catalog photos", report.data.photos],
              [
                "Geography",
                `${report.data.geography.countries} countries · ${report.data.geography.cities} cities`,
              ],
            ].map(([label, value]) => (
              <div
                key={label}
                className="rounded-lg border border-border px-3 py-2"
              >
                <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  {label}
                </dt>
                <dd className="mt-1 font-semibold tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
          {report.data.missingPhotoSamples.length > 0 && (
            <div className="space-y-1">
              <h3 className="text-sm font-semibold">
                Published places without a primary photo
              </h3>
              <ul className="flex flex-wrap gap-x-3 gap-y-1 text-sm text-muted-foreground">
                {report.data.missingPhotoSamples.map((place) => (
                  <li key={place.id}>{place.name}</li>
                ))}
              </ul>
            </div>
          )}
        </Card>
      )}
      {section === "places" && report.error && !forbidden && (
        <p role="alert" className="text-sm text-destructive">
          Import readiness could not load: {report.error.message}
        </p>
      )}
      {!isAudit && !forbidden && (
        <div className="flex flex-wrap justify-between gap-2">
          <form
            className="flex min-w-0 flex-wrap gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              setSearch(input.trim());
              setOffset(0);
            }}
          >
            <Input
              className="w-56"
              aria-label="Search catalog records"
              value={input}
              onChange={(event) => setInput(event.target.value)}
              maxLength={120}
            />
            <Button type="submit" variant="outline">
              <Search /> Search
            </Button>
          </form>
          <Button
            type="button"
            onClick={() => setEdit(null)}
            disabled={!health.data}
          >
            <Plus /> New record
          </Button>
        </div>
      )}
      <Card className="gap-0 overflow-hidden py-0">
        {records.isPending ? (
          <p className="p-5 text-sm text-muted-foreground" role="status">
            Loading catalog…
          </p>
        ) : records.error ? (
          <div className="flex items-center justify-between gap-3 p-5">
            <p role="alert">{records.error.message}</p>
            {!forbidden && (
              <Button
                variant="outline"
                onClick={() => {
                  void records.refetch();
                  void health.refetch();
                }}
              >
                Retry
              </Button>
            )}
          </div>
        ) : !records.data?.items.length ? (
          <p className="p-5 text-sm text-muted-foreground">No records found.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{isAudit ? "Action" : "Name"}</TableHead>
                <TableHead>{isAudit ? "Actor and record" : "Slug"}</TableHead>
                <TableHead>{isAudit ? "Time" : "Status"}</TableHead>
                <TableHead>
                  <span className="sr-only">Manage</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {records.data.items.map((item) => {
                if (isAudit) {
                  const row = item as AuditRecord;
                  return (
                    <TableRow key={row.id}>
                      <TableCell>
                        {row.resource} · {row.action}
                      </TableCell>
                      <TableCell className="text-xs">
                        {row.actorId}
                        <br />
                        {row.targetId}
                      </TableCell>
                      <TableCell>
                        {new Date(row.createdAt).toLocaleString()}
                      </TableCell>
                      <TableCell />
                    </TableRow>
                  );
                }
                const row = item as CatalogRecord;
                return (
                  <TableRow key={row.id}>
                    <TableCell className="font-medium">{row.name}</TableCell>
                    <TableCell>{row.slug}</TableCell>
                    <TableCell>
                      <Badge variant="outline">
                        {section === "places"
                          ? row.published
                            ? "Published"
                            : "Draft"
                          : row.active
                            ? "Active"
                            : "Inactive"}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        size="sm"
                        variant="outline"
                        type="button"
                        onClick={() => setEdit(row)}
                        aria-label={`Edit ${row.name}`}
                      >
                        <Pencil /> Edit
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </Card>
      {(offset > 0 || records.data?.nextOffset != null) && (
        <div className="flex gap-2">
          <Button
            variant="outline"
            disabled={!offset}
            onClick={() => setOffset(Math.max(0, offset - 40))}
          >
            Previous
          </Button>
          <Button
            variant="outline"
            disabled={records.data?.nextOffset == null}
            onClick={() => setOffset(records.data!.nextOffset!)}
          >
            Next
          </Button>
        </div>
      )}
      {edit !== undefined && section !== "audit" && (
        <CatalogEditor
          resource={section}
          record={edit}
          close={() => setEdit(undefined)}
        />
      )}
    </main>
  );
}
