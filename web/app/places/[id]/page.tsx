import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache, Suspense } from "react";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { MapPin } from "@/components/ui/brand-icons";
import { ApiError } from "@/lib/api";
import { fetchCatalogPhotos, fetchCatalogPlace, isLocalCatalogPhoto } from "@/lib/catalog";
import { Button } from "@/components/ui/button";
import { TravelMapButton } from "@/components/travel-map";
import { SaveToBoardButton } from "@/components/save-to-board";
import { PlacePlanning } from "@/components/place-planning";

const getPlace = cache(async (id: string) => {
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) notFound();
  try {
    return await fetchCatalogPlace(id);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  }
});

export async function generateMetadata({
  params,
}: PageProps<"/places/[id]">): Promise<Metadata> {
  const place = await getPlace((await params).id);
  return {
    title: place.name,
    description: place.shortDescription ?? undefined,
    openGraph: place.primaryImageUrl
      ? { images: [place.primaryImageUrl] }
      : undefined,
  };
}

async function PlaceArticle({
  params,
}: {
  params: PageProps<"/places/[id]">["params"];
}) {
  const { id } = await params;
  const [place, photos] = await Promise.all([
    getPlace(id),
    fetchCatalogPhotos(id).catch(() => []),
  ]);
  const photo = photos.find(
    (item) => item.primary && item.publicUrl === place.primaryImageUrl,
  );
  return (
    <article className="space-y-6">
      <div className="space-y-3">
        <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-muted-foreground">
          <MapPin aria-hidden className="size-4" />
          <Link
            className="underline-offset-4 hover:underline"
            href={`/destinations/${place.city.slug}`}
          >
            {place.city.name}
          </Link>
          <span aria-hidden>·</span>
          {place.region.name}, {place.country.name}
        </p>
        <h1 className="text-balance text-4xl font-extrabold tracking-[-0.035em] sm:text-6xl">
          {place.name}
        </h1>
      </div>
      {photo && (
        <figure className="space-y-2">
          <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl bg-muted sm:aspect-[2/1]">
            <Image
              src={photo.publicUrl}
              unoptimized={isLocalCatalogPhoto(photo.publicUrl)}
              alt={place.name}
              fill
              sizes="(min-width: 1024px) 960px, 100vw"
              className="object-cover"
              preload
            />
          </div>
          <figcaption className="text-xs leading-relaxed text-muted-foreground">
            Photo by {photo.creator} ·{" "}
            <a href={photo.sourceUrl} className="underline underline-offset-2">
              Source
            </a>{" "}
            ·{" "}
            <a href={photo.licenseUrl} className="underline underline-offset-2">
              {photo.licenseId}
            </a>
            {" · Resized and converted to WebP"}
          </figcaption>
        </figure>
      )}
      <div className="space-y-4">
        <p className="text-sm font-semibold text-muted-foreground">
          {place.category.name}
        </p>
        {(place.description || place.shortDescription) && (
          <p className="max-w-[68ch] leading-relaxed">
            {place.description || place.shortDescription}
          </p>
        )}
        {place.formattedAddress && (
          <p className="text-sm text-muted-foreground">
            {place.formattedAddress}
          </p>
        )}
        {place.tags?.length ? <p className="text-sm font-semibold text-muted-foreground">{place.tags.join(" · ")}</p> : null}
        <section className="space-y-1">
          <h2 className="text-base font-bold">Opening hours</h2>
          <p className="whitespace-pre-wrap text-sm text-muted-foreground">{place.openingHours ?? "Verified opening hours are unavailable."}</p>
        </section>
        <div className="flex flex-wrap gap-2">
          <Button asChild>
            <a href={place.navigationUrl} target="_blank" rel="noreferrer">
              Get directions <ExternalLink aria-hidden />
            </a>
          </Button>
          <TravelMapButton title={place.name} points={[place]} />
          <SaveToBoardButton source={{ kind: "place", place }} />
        </div>
      </div>
      <PlacePlanning id={id} />
    </article>
  );
}

export default function PlacePage({ params }: PageProps<"/places/[id]">) {
  return (
    <main className="mx-auto w-full max-w-5xl flex-1 space-y-7 px-4 pb-12 pt-5 sm:px-6 sm:pt-10">
      <Button variant="ghost" asChild>
        <Link href="/places">
          <ArrowLeft aria-hidden /> Places
        </Link>
      </Button>
      <Suspense
        fallback={
          <div
            role="status"
            className="aspect-[2/1] animate-pulse rounded-2xl bg-muted motion-reduce:animate-none"
          >
            <span className="sr-only">Loading place</span>
          </div>
        }
      >
        <PlaceArticle params={params} />
      </Suspense>
    </main>
  );
}
