import type { Metadata } from "next";
import { Suspense } from "react";
import { PlacesBrowser, PlacesGridSkeleton } from "@/components/places-browser";

export const metadata: Metadata = {
  title: "Places to visit",
  description: "Find places for your next trip by destination or category.",
};

async function PlacesContent({
  searchParams,
}: {
  searchParams: PageProps<"/places">["searchParams"];
}) {
  const { q } = await searchParams;
  const query = typeof q === "string" ? q.slice(0, 120) : "";
  return <PlacesBrowser key={query} initialQuery={query} />;
}

export default function PlacesPage({ searchParams }: PageProps<"/places">) {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-12 pt-9 sm:px-6 sm:pt-14">
      <h1 className="mb-6 text-4xl font-extrabold tracking-[-0.035em] sm:mb-8 sm:text-5xl">
        Places to visit
      </h1>
      <Suspense fallback={<PlacesGridSkeleton />}>
        <PlacesContent searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
