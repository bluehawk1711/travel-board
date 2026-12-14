import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache, Suspense } from "react";
import { ArrowLeft, Clock3, Compass, ExternalLink, MapPin, Sparkles } from "lucide-react";
import { ApiError } from "@/lib/api";
import { fetchCatalogPhotos, fetchCatalogPlace, isLocalCatalogPhoto, nearbyCatalogPlaces } from "@/lib/catalog";
import { Button } from "@/components/ui/button";
import { TravelMapButton } from "@/components/travel-map";
import { SaveToBoardButton } from "@/components/save-to-board";
import { SavePlaceButton } from "@/components/save-place-button";
import { PlacePlanning } from "@/components/place-planning";
import { PlaceDetailHero } from "@/components/place-detail-hero";

const getPlace = cache(async (id: string) => {
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) notFound();
  try {
    return await fetchCatalogPlace(id);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  }
});

export async function generateMetadata({ params }: PageProps<"/places/[id]">): Promise<Metadata> {
  const place = await getPlace((await params).id);
  return {
    title: place.name,
    description: place.shortDescription ?? undefined,
    openGraph: place.primaryImageUrl ? { images: [place.primaryImageUrl] } : undefined,
  };
}

function QuickAction({ href, label, icon }: { href: string; label: string; icon: React.ReactNode }) {
  return <a href={href} target="_blank" rel="noreferrer" className="group flex min-w-0 flex-1 flex-col items-center gap-1.5 rounded-2xl border border-border bg-card px-2 py-3 text-center text-[11px] font-semibold transition-colors hover:border-foreground/20 hover:bg-muted/50"><span className="grid size-8 place-items-center rounded-full bg-muted text-foreground transition-colors group-hover:bg-primary group-hover:text-primary-foreground">{icon}</span>{label}</a>;
}

async function PlaceArticle({ params }: { params: PageProps<"/places/[id]">["params"] }) {
  const { id } = await params;
  const place = await getPlace(id);
  const [photos, nearby] = await Promise.all([
    fetchCatalogPhotos(id).catch(() => []),
    nearbyCatalogPlaces(place.latitude, place.longitude).catch(() => ({ items: [] })),
  ]);
  const orderedPhotos = [...photos].sort((a, b) => Number(b.primary) - Number(a.primary));
  const photoUrls = orderedPhotos.map((photo) => photo.publicUrl);
  const locality = [place.city.name, place.region.name, place.country.name].filter(Boolean).join(", ");
  const nearbyPlaces = nearby.items.filter((item) => item.id !== place.id).slice(0, 4);
  return (
    <article className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_310px] lg:items-start">
      <div className="min-w-0 space-y-7">
        <PlaceDetailHero placeId={place.id} name={place.name} category={place.category.name} locality={locality} address={place.formattedAddress} photoUrls={photoUrls} photos={orderedPhotos} />

        <div className="flex items-stretch gap-1.5 sm:gap-2">
          <QuickAction href={place.navigationUrl} label="Directions" icon={<Compass className="size-4" />} />
          {place.sourceUrl && <QuickAction href={place.sourceUrl} label="Website" icon={<ExternalLink className="size-4" />} />}
          <div className="flex-1 [&>button]:h-full [&>button]:w-full [&>button]:flex-col [&>button]:justify-center [&>button]:gap-1.5 [&>button]:rounded-2xl [&>button]:border-border [&>button]:bg-card [&>button]:px-2 [&>button]:text-[11px] [&>button]:font-semibold [&>button]:shadow-none"><TravelMapButton title={place.name} points={[place]} /></div>
          <div className="min-w-0 flex-1 [&>button]:h-full [&>button]:w-full [&>button]:flex-col [&>button]:justify-center [&>button]:gap-1.5 [&>button]:rounded-2xl [&>button]:border-border [&>button]:bg-card [&>button]:px-2 [&>button]:text-[11px] [&>button]:font-semibold [&>button]:shadow-none"><SavePlaceButton placeId={place.id} /></div>
        </div>

        <section className="space-y-2">
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-primary">About this place</p>
          <p className="max-w-[68ch] text-[15px] leading-7 text-foreground/90">
            {place.description || place.shortDescription || `${place.name} is a ${place.category.name.toLowerCase()} in ${place.city.name}. Add it to a plan and build the day around it.`}
          </p>
          {place.tags?.length ? <div className="flex flex-wrap gap-1.5 pt-1">{place.tags.map((tag) => <span key={tag} className="rounded-full bg-muted px-2.5 py-1 text-[11px] font-semibold text-muted-foreground">{tag}</span>)}</div> : null}
          {place.formattedAddress && <p className="flex items-start gap-1.5 pt-1 text-xs leading-relaxed text-muted-foreground"><MapPin className="mt-0.5 size-3.5 shrink-0" />{place.formattedAddress}</p>}
        </section>

        <details className="group rounded-2xl border border-border bg-card p-4 open:bg-muted/20">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3">
            <span className="flex items-center gap-2.5"><span className="grid size-9 place-items-center rounded-full bg-muted"><Clock3 className="size-4" /></span><span><span className="block text-sm font-bold">Opening hours</span><span className="mt-0.5 block text-[11px] text-muted-foreground">{place.openingHours ? place.openingHours.split("\n")[0] : "Add this place and confirm hours before you go."}</span></span></span>
            <span className="text-lg leading-none text-muted-foreground transition-transform group-open:rotate-45">+</span>
          </summary>
          <p className="mt-4 whitespace-pre-wrap border-t border-border pt-3 text-sm leading-6 text-muted-foreground">{place.openingHours ?? "Verified opening hours are unavailable from this provider. Check with the venue before visiting."}</p>
        </details>

        {nearbyPlaces.length > 0 && (
          <section className="space-y-3">
            <div className="flex items-end justify-between gap-3"><div><p className="text-[11px] font-bold uppercase tracking-[0.16em] text-primary">Keep exploring</p><h2 className="mt-1 text-xl font-bold tracking-tight">Nearby places</h2></div><Link href={`/places?city=${encodeURIComponent(place.city.slug)}`} className="text-xs font-bold text-primary">See all</Link></div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{nearbyPlaces.map((item) => (
              <Link key={item.id} href={`/places/${item.id}`} className="group overflow-hidden rounded-2xl border border-border bg-card">
                <div className="relative aspect-[4/3] bg-muted">{item.primaryImageUrl ? <Image src={item.primaryImageUrl} alt="" fill sizes="180px" className="object-cover transition-transform duration-500 group-hover:scale-[1.03]" unoptimized={isLocalCatalogPhoto(item.primaryImageUrl)} /> : <MapPin className="absolute inset-0 m-auto size-6 text-muted-foreground" />}</div>
                <div className="p-2.5"><p className="line-clamp-1 text-xs font-bold">{item.name}</p><p className="mt-0.5 line-clamp-1 text-[10px] text-muted-foreground">{item.category.name} · {item.city.name}</p></div>
              </Link>
            ))}</div>
          </section>
        )}

        <PlacePlanning id={id} />
      </div>

      <aside className="hidden lg:sticky lg:top-24 lg:block">
        <div className="space-y-4 rounded-[24px] border border-border bg-card p-4 shadow-card">
          <div className="flex items-center gap-3"><span className="grid size-10 place-items-center rounded-full bg-primary-container text-primary"><Sparkles className="size-5" /></span><div><p className="text-sm font-bold">Plan around this place</p><p className="text-[11px] text-muted-foreground">Add it to a new or existing board.</p></div></div>
          <SaveToBoardButton source={{ kind: "place", place }} variant="brand" className="w-full" />
          <Button asChild variant="outline" className="w-full"><Link href="/boards/new"><MapPin /> Create a new board</Link></Button>
          <div className="border-t border-border pt-3 text-[11px] leading-relaxed text-muted-foreground"><p className="font-semibold text-foreground">Good to know</p><p className="mt-1">Directions and map details come from the place provider. Confirm hours and entry details before you travel.</p></div>
        </div>
        <div className="mt-4 rounded-[20px] border border-border bg-muted/40 p-4"><p className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground">Part of a bigger plan?</p><p className="mt-1 text-sm font-semibold">Save this place now, choose the board later.</p><div className="mt-3"><SavePlaceButton placeId={place.id} /></div></div>
      </aside>

      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background/95 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] backdrop-blur lg:hidden">
        <div className="mx-auto flex max-w-lg items-center gap-2"><SavePlaceButton placeId={place.id} iconOnly /><SaveToBoardButton source={{ kind: "place", place }} variant="brand" className="flex-1" /></div>
      </div>
    </article>
  );
}

export default function PlacePage({ params }: PageProps<"/places/[id]">) {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-28 pt-3 sm:px-6 sm:pt-5">
      <Button variant="ghost" size="sm" asChild className="mb-2"><Link href="/places"><ArrowLeft /> Places</Link></Button>
      <Suspense fallback={<div role="status" className="aspect-[4/3] animate-pulse rounded-[26px] bg-muted motion-reduce:animate-none"><span className="sr-only">Loading place</span></div>}>
        <PlaceArticle params={params} />
      </Suspense>
    </main>
  );
}
