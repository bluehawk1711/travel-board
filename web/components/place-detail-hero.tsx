"use client";

import Image from "next/image";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ChevronLeft, ChevronRight, MapPin, Share2, X } from "lucide-react";
import type { CatalogPhoto } from "@/lib/catalog";
import { isLocalCatalogPhoto } from "@/lib/catalog";
import { Button } from "@/components/ui/button";
import { SavePlaceButton } from "@/components/save-place-button";

export function PlaceDetailHero({
  placeId,
  name,
  category,
  locality,
  address,
  photoUrls,
  photos,
}: {
  placeId: string;
  name: string;
  category: string;
  locality: string;
  address: string | null;
  photoUrls: string[];
  photos: CatalogPhoto[];
}) {
  const router = useRouter();
  const [index, setIndex] = useState(0);
  const [fullscreen, setFullscreen] = useState(false);
  const [shared, setShared] = useState(false);
  const urls = photoUrls.length > 0 ? photoUrls : [];
  const current = urls[index];

  const step = useCallback((delta: number) => {
    if (urls.length < 2) return;
    setIndex((currentIndex) => (currentIndex + delta + urls.length) % urls.length);
  }, [urls.length]);

  useEffect(() => {
    if (!fullscreen) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setFullscreen(false);
      if (event.key === "ArrowRight") step(1);
      if (event.key === "ArrowLeft") step(-1);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [fullscreen, step]);

  async function share() {
    const url = window.location.href;
    try {
      if (navigator.share) await navigator.share({ title: name, url });
      else await navigator.clipboard.writeText(url);
      setShared(true);
      window.setTimeout(() => setShared(false), 1800);
    } catch {
      setShared(false);
    }
  }

  const activePhoto = photos.find((photo) => photo.publicUrl === current) ?? photos[index];

  return (
    <section aria-label={`${name} photos`} className="space-y-3">
      <div className="group relative aspect-[4/3] overflow-hidden rounded-[26px] bg-[#1a1a1a] sm:aspect-[16/9]">
        {current ? (
          <button type="button" onClick={() => setFullscreen(true)} className="absolute inset-0 cursor-zoom-in" aria-label="Open fullscreen photo">
            <Image src={current} alt={name} fill sizes="(min-width: 1024px) 960px, 100vw" className="object-cover transition-transform duration-700 group-hover:scale-[1.01]" unoptimized={isLocalCatalogPhoto(current)} priority />
          </button>
        ) : (
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,#52504a_0%,#191919_58%)]">
            <div className="absolute inset-0 flex flex-col items-center justify-center text-white/60"><MapPin className="size-9" /><p className="mt-2 text-sm font-semibold">{name}</p></div>
          </div>
        )}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/40 via-transparent to-black/55" />

        <div className="absolute inset-x-3 top-3 flex items-center justify-between gap-2 sm:inset-x-4 sm:top-4">
          <Button type="button" size="icon" variant="outline" aria-label="Back" onClick={() => router.back()} className="border-white/20 bg-black/35 text-white backdrop-blur hover:bg-black/55 hover:text-white"><ArrowLeft /></Button>
          <div className="flex items-center gap-1.5">
            <SavePlaceButton placeId={placeId} iconOnly variant="ghost" className="border border-white/20 bg-black/35 text-white backdrop-blur hover:bg-black/55 hover:text-white" />
            <Button type="button" size="icon" variant="outline" aria-label="Share place" onClick={() => void share()} className="border-white/20 bg-black/35 text-white backdrop-blur hover:bg-black/55 hover:text-white"><Share2 /></Button>
          </div>
        </div>

        {urls.length > 1 && (
          <>
            <button type="button" aria-label="Previous photo" onClick={() => step(-1)} className="absolute left-3 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-full bg-black/35 text-white opacity-0 backdrop-blur transition-opacity hover:bg-black/55 group-hover:opacity-100 focus-visible:opacity-100"><ChevronLeft className="size-5" /></button>
            <button type="button" aria-label="Next photo" onClick={() => step(1)} className="absolute right-3 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-full bg-black/35 text-white opacity-0 backdrop-blur transition-opacity hover:bg-black/55 group-hover:opacity-100 focus-visible:opacity-100"><ChevronRight className="size-5" /></button>
          </>
        )}

        <div className="absolute inset-x-3 bottom-3 flex items-end justify-between gap-3 sm:inset-x-5 sm:bottom-4">
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-white/75">{category}</p>
            <h1 className={`mt-1 text-balance text-3xl font-bold leading-[1.02] tracking-[-0.045em] text-white drop-shadow sm:text-5xl ${category.toLowerCase().includes("cafe") || category.toLowerCase().includes("restaurant") ? "font-serif" : ""}`}>{name}</h1>
            <p className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-white/80"><MapPin className="size-3.5 shrink-0" />{locality}</p>
          </div>
          {urls.length > 0 && <button type="button" onClick={() => setFullscreen(true)} className="shrink-0 rounded-full bg-black/45 px-2.5 py-1.5 text-[11px] font-bold tabular-nums text-white backdrop-blur">{index + 1} / {urls.length}</button>}
        </div>

        {shared && <p role="status" className="absolute left-1/2 top-4 -translate-x-1/2 rounded-full bg-white px-3 py-1.5 text-xs font-bold text-foreground shadow">Link copied</p>}
      </div>

      {activePhoto && <p className="text-[10px] leading-relaxed text-muted-foreground">Photo by {activePhoto.creator} · <a href={activePhoto.sourceUrl} className="underline underline-offset-2" target="_blank" rel="noreferrer">Source</a> · <a href={activePhoto.licenseUrl} className="underline underline-offset-2" target="_blank" rel="noreferrer">{activePhoto.licenseId}</a></p>}
      {address && <p className="sr-only">{address}</p>}

      {urls.length > 1 && (
        <div className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {urls.map((url, photoIndex) => (
            <button key={url} type="button" aria-label={`Show photo ${photoIndex + 1}`} aria-pressed={photoIndex === index} onClick={() => setIndex(photoIndex)} className={`relative size-14 shrink-0 overflow-hidden rounded-xl border-2 transition-opacity sm:size-16 ${photoIndex === index ? "border-primary" : "border-transparent opacity-65 hover:opacity-100"}`}>
              <Image src={url} alt="" fill sizes="64px" className="object-cover" unoptimized={isLocalCatalogPhoto(url)} />
            </button>
          ))}
        </div>
      )}

      {fullscreen && current && (
        <div role="dialog" aria-modal="true" aria-label="Photo gallery" className="fixed inset-0 z-[80] flex flex-col bg-black/95">
          <div className="flex items-center justify-between p-3 text-white"><span className="text-sm font-semibold tabular-nums">{index + 1} / {urls.length}</span><Button type="button" size="icon-sm" variant="ghost" aria-label="Close gallery" onClick={() => setFullscreen(false)} className="text-white hover:bg-white/15 hover:text-white"><X /></Button></div>
          <div className="relative min-h-0 flex-1"><Image src={current} alt={name} fill sizes="100vw" className="object-contain" unoptimized={isLocalCatalogPhoto(current)} /></div>
          {urls.length > 1 && <div className="flex justify-center gap-3 p-4"><Button type="button" size="icon" variant="outline" aria-label="Previous photo" onClick={() => step(-1)} className="border-white/20 bg-white/10 text-white hover:bg-white/20 hover:text-white"><ChevronLeft /></Button><Button type="button" size="icon" variant="outline" aria-label="Next photo" onClick={() => step(1)} className="border-white/20 bg-white/10 text-white hover:bg-white/20 hover:text-white"><ChevronRight /></Button></div>}
        </div>
      )}
    </section>
  );
}
