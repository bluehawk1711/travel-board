"use client";

import Link from "next/link";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { DISCOVERY_BANNER_ICONS, type DiscoveryBanner } from "@travel-board/shared";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authFetch } from "@/lib/api";
import { listCatalogLabels } from "@/lib/catalog";

const selectStyle = "h-10 w-full rounded-md border border-input bg-background px-3 text-sm";
type Draft = Omit<DiscoveryBanner, "id">;
const empty: Draft = { title: "", description: "", imageUrl: "", badge: "", icon: "adventure", citySlug: "", position: 0, active: false };
const route = "/admin/discovery-banners";

export function AdminDiscoveryBanners() {
  const client = useQueryClient();
  const [selected, setSelected] = useState<DiscoveryBanner | null>(null);
  const [draft, setDraft] = useState<Draft>(empty);
  const banners = useQuery({ queryKey: [route], queryFn: () => authFetch<DiscoveryBanner[]>(route), retry: false });
  const cities = useQuery({ queryKey: ["catalog", "banner-cities"], queryFn: ({ signal }) => listCatalogLabels("cities", signal), enabled: banners.isSuccess });
  const reset = () => { setSelected(null); setDraft(empty); };
  const save = useMutation({
    mutationFn: ({ id, body }: { id?: string; body: Draft }) => authFetch<DiscoveryBanner>(id ? `${route}/${id}` : route, {
      method: id ? "PATCH" : "POST",
      body: JSON.stringify(body),
    }),
    onSuccess: () => { reset(); void client.invalidateQueries({ queryKey: [route] }); },
  });
  const options = cities.data?.items ?? [];

  return (
    <main className="mx-auto grid w-full max-w-5xl gap-5 px-4 py-8">
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="outline" asChild><Link href="/admin">Admin</Link></Button>
        <h1 className="text-2xl font-semibold">Discovery banners</h1>
      </div>
      {banners.isPending ? <p>Loading banners…</p> : null}
      {banners.error ? <p role="alert">{banners.error.message}</p> : null}
      {banners.isSuccess ? (
        <div className="grid items-start gap-4 md:grid-cols-2">
          <Card>
            <CardHeader><CardTitle>Search carousel</CardTitle></CardHeader>
            <CardContent className="grid gap-2">
              {banners.data.length === 0 ? <p className="text-sm text-muted-foreground">Create a banner to start the carousel.</p> : null}
              {banners.data.map((banner) => (
                <Button key={banner.id} variant="outline" className="h-auto min-h-12 justify-between whitespace-normal text-left" onClick={() => {
                  const { id, ...fields } = banner;
                  setSelected({ id, ...fields }); setDraft(fields); save.reset();
                }}>
                  <span>{banner.title}</span><span className="text-muted-foreground">{banner.active ? "Published" : "Draft"}</span>
                </Button>
              ))}
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>{selected ? "Edit banner" : "New banner"}</CardTitle></CardHeader>
            <CardContent>
              <form className="grid gap-4" onSubmit={(event) => {
                event.preventDefault();
                save.mutate({ id: selected?.id, body: draft });
              }}>
                {([['title', 'Title', 70], ['description', 'Description', 160], ['badge', 'Collection label', 32], ['imageUrl', 'HTTPS image URL', 2048]] as const).map(([key, label, maxLength]) => (
                  <div key={key} className="grid gap-1.5">
                    <Label htmlFor={`banner-${key}`}>{label}</Label>
                    <Input id={`banner-${key}`} type={key === "imageUrl" ? "url" : "text"} value={draft[key]} maxLength={maxLength} required={key === "title" || key === "imageUrl"} onChange={(event) => setDraft({ ...draft, [key]: event.target.value })} />
                  </div>
                ))}
                <div className="grid gap-1.5">
                  <Label htmlFor="banner-icon">Pagination icon</Label>
                  <select id="banner-icon" className={selectStyle} value={draft.icon} onChange={(event) => setDraft({ ...draft, icon: event.target.value as Draft["icon"] })}>
                    {DISCOVERY_BANNER_ICONS.map((icon) => <option key={icon} value={icon}>{icon}</option>)}
                  </select>
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="banner-destination">Destination</Label>
                  <select id="banner-destination" className={selectStyle} required value={draft.citySlug} onChange={(event) => setDraft({ ...draft, citySlug: event.target.value })}>
                    <option value="">Select a destination</option>
                    {options.map(({ slug, name }) => <option key={slug} value={slug}>{name}</option>)}
                  </select>
                  {cities.isError ? <Button type="button" variant="outline" onClick={() => void cities.refetch()}>Retry destinations</Button> : null}
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="banner-position">Display order</Label>
                  <Input id="banner-position" type="number" min={0} max={999} value={draft.position} onChange={(event) => setDraft({ ...draft, position: Number(event.target.value) })} />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="banner-status">Status</Label>
                  <select id="banner-status" className={selectStyle} value={draft.active ? "published" : "draft"} onChange={(event) => setDraft({ ...draft, active: event.target.value === "published" })}>
                    <option value="draft">Draft</option>
                    <option value="published">Published</option>
                  </select>
                </div>
                {save.error ? <p role="alert" className="text-sm text-destructive">{save.error.message}</p> : null}
                <div className="flex flex-wrap gap-2">
                  <Button type="submit" disabled={save.isPending || !draft.citySlug}>{save.isPending ? "Saving…" : "Save banner"}</Button>
                  {selected ? <Button type="button" variant="outline" onClick={() => { reset(); save.reset(); }}>New banner</Button> : null}
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      ) : null}
    </main>
  );
}
