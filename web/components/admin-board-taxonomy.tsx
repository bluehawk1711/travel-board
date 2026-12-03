"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Pencil, Trash2 } from "lucide-react";
import { Plus } from "@/components/ui/brand-icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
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
import { ApiError } from "@/lib/api";
import {
  createBoardCategory,
  deleteBoardCategory,
  fetchAdminBoardCategories,
  updateBoardCategory,
  type BoardCategory,
} from "@/lib/taxonomy";

const QUERY_KEY = ["admin", "board-taxonomy"] as const;

type Draft = {
  id?: string;
  name: string;
  slug: string;
  description: string;
  icon: string;
  color: string;
  displayOrder: number;
  active: boolean;
};

const EMPTY: Draft = {
  name: "",
  slug: "",
  description: "",
  icon: "",
  color: "",
  displayOrder: 0,
  active: true,
};

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function draftFrom(category: BoardCategory): Draft {
  return {
    id: category.id,
    name: category.name,
    slug: category.slug,
    description: category.description ?? "",
    icon: category.icon ?? "",
    color: category.color ?? "",
    displayOrder: category.displayOrder,
    active: category.active,
  };
}

export function AdminBoardTaxonomy() {
  const client = useQueryClient();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [slugEdited, setSlugEdited] = useState(false);

  const list = useQuery({
    queryKey: QUERY_KEY,
    queryFn: fetchAdminBoardCategories,
    staleTime: 0,
    retry: false,
  });

  const invalidate = async () => {
    await client.invalidateQueries({ queryKey: QUERY_KEY });
    await client.invalidateQueries({ queryKey: ["board-categories"] });
    await client.invalidateQueries({ queryKey: ["explore"] });
  };

  const save = useMutation({
    mutationFn: (value: Draft) => {
      const payload = {
        name: value.name.trim(),
        slug: value.slug.trim(),
        description: value.description.trim() || null,
        icon: value.icon.trim() || null,
        color: value.color.trim() || null,
        displayOrder: Number(value.displayOrder) || 0,
        active: value.active,
      };
      return value.id
        ? updateBoardCategory(value.id, payload)
        : createBoardCategory(payload);
    },
    onSuccess: async () => {
      setDraft(null);
      setFormError(null);
      await invalidate();
    },
    onError: (error: Error) => setFormError(error.message),
  });

  const remove = useMutation({
    mutationFn: deleteBoardCategory,
    onSuccess: invalidate,
  });

  function openCreate() {
    setDraft({ ...EMPTY });
    setSlugEdited(false);
    setFormError(null);
  }

  function openEdit(category: BoardCategory) {
    setDraft(draftFrom(category));
    setSlugEdited(true);
    setFormError(null);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || save.isPending) return;
    if (!draft.name.trim() || !draft.slug.trim()) return;
    setFormError(null);
    save.mutate(draft);
  }

  function confirmDelete(category: BoardCategory) {
    if (
      window.confirm(
        `Delete “${category.name}”? Boards keep their content but lose this theme.`,
      )
    ) {
      remove.mutate(category.id);
    }
  }

  const records = list.data ?? [];

  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <Button asChild variant="ghost" size="sm" className="-ml-2 mb-2">
            <Link href="/admin">
              <ArrowLeft aria-hidden /> Admin
            </Link>
          </Button>
          <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">
            Trip taxonomy
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Curate the themes boards can use. Active themes appear in board
            pickers, cards and the explore filter; hidden themes stop accepting
            new boards but stay attached to existing ones.
          </p>
        </div>
        <Button onClick={openCreate}>
          <Plus /> New theme
        </Button>
      </div>

      <Card className="gap-0 overflow-hidden py-0">
        {list.isPending ? (
          <p role="status" className="p-6 text-sm text-muted-foreground">
            Loading taxonomy…
          </p>
        ) : list.isError ? (
          <div className="flex flex-wrap items-center gap-4 p-6">
            <p role="alert" className="text-sm">
              {list.error instanceof ApiError && list.error.status === 403
                ? "Admin access is required."
                : "The taxonomy couldn't load."}
            </p>
            <Button variant="outline" size="sm" onClick={() => void list.refetch()}>
              Retry
            </Button>
          </div>
        ) : records.length === 0 ? (
          <p role="status" className="p-6 text-sm text-muted-foreground">
            No trip themes yet. Add the first one.
          </p>
        ) : (
          <>
            {/* Small screens: the five-column table cannot fit, so each theme
                becomes a stacked row with its actions in reach. */}
            <ul className="divide-y divide-border sm:hidden">
              {records.map((category) => (
                <li key={category.id} className="space-y-3 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-semibold">{category.name}</p>
                      {category.description && (
                        <p className="mt-1 text-xs text-muted-foreground">
                          {category.description}
                        </p>
                      )}
                    </div>
                    <Badge
                      variant={category.active ? "secondary" : "outline"}
                      className="shrink-0"
                    >
                      {category.active ? "Active" : "Hidden"}
                    </Badge>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className="font-mono text-xs text-muted-foreground">
                      {category.slug} · #{category.displayOrder}
                    </span>
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => openEdit(category)}
                        aria-label={`Edit ${category.name}`}
                      >
                        <Pencil /> Edit
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => confirmDelete(category)}
                        disabled={remove.isPending}
                        aria-label={`Delete ${category.name}`}
                      >
                        <Trash2 />
                      </Button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
            <div className="hidden sm:block">
              <Table aria-label="Trip taxonomy">
                <TableHeader className="bg-muted/60">
              <TableRow className="border-border [&>*]:px-4">
                <TableHead scope="col">Theme</TableHead>
                <TableHead scope="col">Slug</TableHead>
                <TableHead scope="col">Order</TableHead>
                <TableHead scope="col">Status</TableHead>
                <TableHead scope="col">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {records.map((category) => (
                <TableRow
                  key={category.id}
                  className="border-border [&>*]:px-4 [&>*]:py-3"
                >
                  <TableCell className="max-w-72 whitespace-normal">
                    <span className="font-semibold">{category.name}</span>
                    {category.description && (
                      <p className="mt-1 text-xs text-muted-foreground">
                        {category.description}
                      </p>
                    )}
                  </TableCell>
                  <TableCell className="font-mono text-xs">
                    {category.slug}
                  </TableCell>
                  <TableCell className="tabular-nums">
                    {category.displayOrder}
                  </TableCell>
                  <TableCell>
                    <Badge variant={category.active ? "secondary" : "outline"}>
                      {category.active ? "Active" : "Hidden"}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => openEdit(category)}
                        aria-label={`Edit ${category.name}`}
                      >
                        <Pencil /> Edit
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => confirmDelete(category)}
                        disabled={remove.isPending}
                        aria-label={`Delete ${category.name}`}
                      >
                        <Trash2 />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
                </TableBody>
              </Table>
            </div>
          </>
        )}
      </Card>
      {remove.isError && (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {remove.error.message}
        </p>
      )}

      <Sheet
        open={draft !== null}
        onOpenChange={(open) => {
          if (!open && !save.isPending) setDraft(null);
        }}
      >
        <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-lg">
          <SheetHeader>
            <SheetTitle>{draft?.id ? "Edit theme" : "New theme"}</SheetTitle>
            <SheetDescription>
              Themes are shared across web and mobile board pickers.
            </SheetDescription>
          </SheetHeader>
          {draft && (
            <form className="space-y-4 px-4 pb-5" onSubmit={submit}>
              <div className="space-y-2">
                <Label htmlFor="taxonomy-name">Name</Label>
                <Input
                  id="taxonomy-name"
                  required
                  maxLength={60}
                  value={draft.name}
                  onChange={(event) => {
                    const name = event.target.value;
                    setDraft({
                      ...draft,
                      name,
                      slug: slugEdited ? draft.slug : slugify(name),
                    });
                  }}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="taxonomy-slug">Slug</Label>
                <Input
                  id="taxonomy-slug"
                  required
                  maxLength={80}
                  pattern="[a-z0-9]+(-[a-z0-9]+)*"
                  value={draft.slug}
                  onChange={(event) => {
                    setSlugEdited(true);
                    setDraft({ ...draft, slug: event.target.value });
                  }}
                />
                <p className="text-xs text-muted-foreground">
                  Lowercase letters, numbers and hyphens. Used in feed links.
                </p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="taxonomy-description">Description</Label>
                <Textarea
                  id="taxonomy-description"
                  maxLength={300}
                  rows={3}
                  value={draft.description}
                  onChange={(event) =>
                    setDraft({ ...draft, description: event.target.value })
                  }
                />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="taxonomy-order">Display order</Label>
                  <Input
                    id="taxonomy-order"
                    type="number"
                    min={0}
                    max={10000}
                    value={draft.displayOrder}
                    onChange={(event) =>
                      setDraft({
                        ...draft,
                        displayOrder: Number(event.target.value),
                      })
                    }
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="taxonomy-color">Chip colour</Label>
                  <Input
                    id="taxonomy-color"
                    placeholder="#e58b68"
                    maxLength={7}
                    pattern="#[0-9a-fA-F]{6}"
                    value={draft.color}
                    onChange={(event) =>
                      setDraft({ ...draft, color: event.target.value })
                    }
                  />
                </div>
              </div>
              <fieldset className="space-y-2">
                <legend className="mb-2 text-sm font-medium">Status</legend>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    aria-pressed={draft.active}
                    variant={draft.active ? "secondary" : "outline"}
                    onClick={() => setDraft({ ...draft, active: true })}
                    className="shadow-none"
                  >
                    Active
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    aria-pressed={!draft.active}
                    variant={!draft.active ? "secondary" : "outline"}
                    onClick={() => setDraft({ ...draft, active: false })}
                    className="shadow-none"
                  >
                    Hidden
                  </Button>
                </div>
              </fieldset>
              {formError && (
                <p role="alert" className="text-sm text-destructive">
                  {formError}
                </p>
              )}
              <SheetFooter className="px-0">
                <Button
                  type="button"
                  variant="ghost"
                  disabled={save.isPending}
                  onClick={() => setDraft(null)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={save.isPending || !draft.name.trim() || !draft.slug.trim()}
                >
                  {save.isPending ? "Saving…" : draft.id ? "Save changes" : "Create theme"}
                </Button>
              </SheetFooter>
            </form>
          )}
        </SheetContent>
      </Sheet>
    </main>
  );
}
