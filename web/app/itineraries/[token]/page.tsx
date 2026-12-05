import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ItineraryPresentation } from "@travel-board/shared";
import { ItineraryPresentationView } from "@/components/travel-workspace/itinerary-presentation";
import { API_URL } from "@/lib/api";

export const metadata: Metadata = { title: "Shared itinerary · Outscout", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default async function SharedItineraryPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[A-Za-z0-9_-]{32}$/.test(token)) notFound();
  const response = await fetch(new URL("/itineraries/" + token, API_URL), { cache: "no-store" });
  if (response.status === 404) notFound();
  if (!response.ok) throw new Error("The shared itinerary is temporarily unavailable.");
  const presentation = await response.json() as ItineraryPresentation;
  return <ItineraryPresentationView presentation={presentation} />;
}
