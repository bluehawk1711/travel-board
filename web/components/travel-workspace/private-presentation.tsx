"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { getAccessToken, refreshAccessToken } from "@/lib/auth";
import { workspaceApi } from "@/lib/boards";
import { ItineraryPresentationView } from "./itinerary-presentation";

export function PrivatePresentation({ id }: { id: string }) {
  const result = useQuery({
    queryKey: ["board", id, "private-presentation"],
    queryFn: async () => {
      if (!getAccessToken()) await refreshAccessToken();
      return workspaceApi.presentation(id);
    },
    retry: false,
  });
  if (result.data) return <ItineraryPresentationView presentation={result.data} />;
  return <main className="mx-auto w-full max-w-4xl space-y-3 px-5 py-8">
    {result.isPending ? <p role="status">Preparing presentation…</p> : <h1 className="text-xl font-semibold">Presentation unavailable</h1>}
    <Button asChild variant="outline"><Link href={"/boards/" + id + "?tab=itinerary"}>Back to trip</Link></Button>
  </main>;
}
