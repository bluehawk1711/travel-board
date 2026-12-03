import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache, Suspense } from "react";
import { ArrowLeft } from "lucide-react";
import { PlacesBrowser, PlacesGridSkeleton } from "@/components/places-browser";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/api";
import { fetchCatalogCity } from "@/lib/catalog";

const getCity = cache(async (slug: string) => {
  try {
    return await fetchCatalogCity(slug);
  } catch (error) {
    if (error instanceof ApiError && error.status < 500) notFound();
    throw error;
  }
});

export async function generateMetadata({
  params,
}: PageProps<"/destinations/[slug]">): Promise<Metadata> {
  const city = await getCity((await params).slug);
  return {
    title: `Places in ${city.name}`,
    description: city.description ?? undefined,
  };
}

async function DestinationContent({
  params,
}: {
  params: PageProps<"/destinations/[slug]">["params"];
}) {
  const city = await getCity((await params).slug);
  return (
    <>
      <div className="space-y-3">
        <h1 className="text-balance text-4xl font-extrabold tracking-[-0.035em] sm:text-5xl">
          Places in {city.name}
        </h1>
        {city.description && (
          <p className="max-w-[65ch] leading-relaxed text-muted-foreground">
            {city.description}
          </p>
        )}
      </div>
      <PlacesBrowser citySlug={city.slug} />
    </>
  );
}

export default function DestinationPage({
  params,
}: PageProps<"/destinations/[slug]">) {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 space-y-7 px-4 pb-12 pt-5 sm:px-6 sm:pt-10">
      <Button variant="ghost" asChild>
        <Link href="/places">
          <ArrowLeft aria-hidden /> Places
        </Link>
      </Button>
      <Suspense fallback={<PlacesGridSkeleton />}>
        <DestinationContent params={params} />
      </Suspense>
    </main>
  );
}
