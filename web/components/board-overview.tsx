"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { overviewPreview, formatMinor, tripStatus, type BoardOverview } from "@travel-board/shared";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { PhotoAttribution, WorkspacePhoto, formatWorkspaceDate } from "@/components/travel-workspace/workspace-ui";
import { useSignedIn } from "@/hooks/use-signed-in";
import { copyBoard, fetchBoardOverview } from "@/lib/api";
import { getAccessToken, notifyAuthChanged, refreshAccessToken } from "@/lib/auth";
import { useMe } from "@/lib/queries";
import { initials } from "@/lib/utils";
import { useRouter } from "next/navigation";

export function BoardOverviewView({ id, initialOverview }: { id: string; initialOverview?: BoardOverview }) {
  const router = useRouter();
  const signedIn = useSignedIn();
  const { data: viewer } = useMe();
  const [restoring, setRestoring] = useState(true);
  useEffect(() => {
    let active = true;
    const existing = getAccessToken();
    void (existing ? Promise.resolve(existing) : refreshAccessToken()).then((token) => {
      if (active) setRestoring(false);
      if (token && !existing) notifyAuthChanged("login");
    });
    return () => { active = false; };
  }, []);
  const query = useQuery({
    queryKey: ["board-overview", id, signedIn ? viewer?.id ?? "session" : "public"],
    queryFn: () => fetchBoardOverview(id),
    initialData: initialOverview?.role ? undefined : initialOverview,
    enabled: !restoring,
    staleTime: 0,
    refetchOnMount: "always",
    refetchInterval: 30_000,
    retry: false,
  });
  const copy = useMutation({
    mutationFn: () => copyBoard(id),
    onSuccess: (board) => router.push(`/boards/${board.id}?editor=1`),
  });
  const board = query.data;
  const editor = (tab: string = "board") => `/boards/${encodeURIComponent(id)}?editor=1&tab=${tab}`;
  if (query.isError) return <main className="mx-auto w-full max-w-2xl p-6"><Card><CardHeader>
    <CardTitle>Board unavailable</CardTitle><CardDescription role="alert">{query.error.message}</CardDescription>
  </CardHeader><CardContent><Button onClick={() => void query.refetch()}>Try again</Button></CardContent></Card></main>;
  if (!board) return <main className="mx-auto w-full max-w-5xl space-y-4 p-6" aria-busy="true" aria-label="Loading board overview">
    <Skeleton className="h-72" /><Skeleton className="h-12 w-48" /><Skeleton className="h-40" />
  </main>;
  return <main className="mx-auto w-full max-w-5xl space-y-6 px-4 py-5 sm:px-6">
    <Button asChild variant="ghost"><Link href="/boards">My boards</Link></Button>
    <Card className="overflow-hidden p-0">
      <div className="relative flex min-h-72 items-end bg-muted sm:min-h-96">
        <WorkspacePhoto src={board.coverImageUrl} sizes="(max-width: 768px) 100vw, 960px" eager />
        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/10 to-transparent" />
        <div className="relative space-y-2 p-6 text-white sm:p-8">
          <p className="text-sm">{board.completedAt ? "Completed" : tripStatus(board.startDate, board.endDate)} · {board.visibility === "PRIVATE" ? "Private" : "Public"}</p>
          <h1 className="text-3xl font-bold sm:text-5xl">{board.title}</h1>
          {board.destination ? <p className="text-lg">{board.destination}</p> : null}
        </div>
        <div className="absolute right-3 top-3"><PhotoAttribution credit={board.coverCredit} overlay /></div>
      </div>
      <CardContent className="space-y-4 pb-6 pt-5">
        <p className="text-sm text-muted-foreground">{formatWorkspaceDate(board.startDate)}{board.startTime ? ` · ${board.startTime}` : ""}{board.endDate ? ` — ${formatWorkspaceDate(board.endDate)}${board.endTime ? ` · ${board.endTime}` : ""}` : ""}</p>
        <div className="flex flex-wrap gap-3">
          <Button asChild><Link href={editor()}>{board.role ? "Open board" : "View board"}</Link></Button>
          <Button asChild variant="outline"><Link href={editor("itinerary")}>View itinerary</Link></Button>
          {signedIn && (!board.role || board.completedAt) ? <Button variant="outline" disabled={copy.isPending} onClick={() => copy.mutate()}>{copy.isPending ? "Creating copy…" : board.role ? "Duplicate board" : "Use this plan"}</Button> : null}
        </div>
        {copy.error ? <p role="alert" className="text-sm text-destructive">{copy.error.message}</p> : null}
        {board.description ? <p className="whitespace-pre-wrap">{board.description}</p> : null}
        <div className="flex flex-wrap gap-6 text-sm font-semibold"><span>{board.days.length} days</span><span>{board.placeCount} places</span><span>{board.memberCount} travelers</span></div>
        {board.travelers.length > 0 ? <div className="flex -space-x-2">{board.travelers.map((person) => <Avatar key={person.id} className="border-2 border-background"><AvatarImage src={person.avatarUrl ?? undefined} alt={person.name} /><AvatarFallback>{initials(person.name)}</AvatarFallback></Avatar>)}</div> : null}
      </CardContent>
    </Card>
    <div className="grid gap-4 md:grid-cols-2">
      <Card><CardHeader><CardTitle>Itinerary</CardTitle><CardDescription>{board.scheduledCount} scheduled places{board.itineraryRevision ? ` · Revision ${board.itineraryRevision}` : ""}</CardDescription></CardHeader>
        <CardContent className="space-y-3">{board.days.slice(0, 7).map((day) => <div key={day.id} className="flex justify-between gap-3 text-sm"><span>{day.title}</span><span className="text-muted-foreground">{day.places} places</span></div>)}</CardContent>
      </Card>
      {board.budget ? <Card><CardHeader><CardTitle>Trip budget</CardTitle><CardDescription>{board.budget.limitMinor === null ? "Budget to be decided" : formatMinor(board.budget.limitMinor, board.budget.currency)}</CardDescription></CardHeader>
        <CardContent><Button asChild variant="outline"><Link href={editor("budget")}>Manage budget</Link></Button></CardContent></Card> : null}
      {board.checklist && board.checklist.total > 0 ? <Card><CardHeader><CardTitle>Checklist</CardTitle><CardDescription>{board.checklist.completed} of {board.checklist.total} tasks complete</CardDescription></CardHeader></Card> : null}
      {board.announcement ? <Card><CardHeader><CardTitle>{board.announcement.title}</CardTitle><CardDescription className="whitespace-pre-wrap">{board.announcement.content}</CardDescription></CardHeader></Card> : null}
    </div>
    {board.places.length > 0 ? <>
      <Card><CardHeader><CardTitle>Places in your plan</CardTitle></CardHeader><CardContent className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {board.places.map((place) => <div key={place.id} className="space-y-2"><Link href={editor()} className="block"><div className="relative aspect-[4/3] overflow-hidden rounded-xl"><WorkspacePhoto src={place.imageUrl} sizes="240px" /></div><p className="mt-2 text-sm font-medium">{place.title}</p></Link><PhotoAttribution credit={place.photoCredit} /></div>)}
      </CardContent></Card>
      <div className="grid gap-4 md:grid-cols-2">
        <Card><CardHeader><CardTitle>Board preview</CardTitle></CardHeader><CardContent><OverviewSketch board={board} mode="canvas" /></CardContent></Card>
        {board.places.some((place) => place.lat !== null && place.lng !== null) ? <Card><CardHeader><CardTitle>Map preview</CardTitle><CardDescription>Schematic connections</CardDescription></CardHeader>
          <CardContent><OverviewSketch board={board} mode="map" /><Button asChild variant="outline"><Link href={editor("map")}>View map</Link></Button></CardContent></Card> : null}
      </div>
    </> : <Card><CardHeader><CardTitle>Your plan starts here</CardTitle><CardDescription>Open the board to add your first place.</CardDescription></CardHeader></Card>}
  </main>;
}

function OverviewSketch({ board, mode }: { board: BoardOverview; mode: "canvas" | "map" }) {
  const points = overviewPreview(board.places, mode);
  const scheduled = points.filter((point) => point.sequence !== null);
  return <svg viewBox="0 0 280 160" role="img" aria-label={`${mode === "map" ? "Schematic geographic" : "Canvas"} preview of ${points.length} places`} className="mb-3 max-h-48 w-full rounded-xl bg-muted">
    {scheduled.slice(1).map((point, index) => point.sequence === scheduled[index].sequence! + 1 ? <line key={point.id} x1={scheduled[index].x} y1={scheduled[index].y} x2={point.x} y2={point.y} stroke="currentColor" strokeDasharray={mode === "map" ? "4 4" : undefined} className="text-muted-foreground" /> : null)}
    {points.map((point) => <g key={point.id}><circle cx={point.x} cy={point.y} r="13" className={point.sequence ? "fill-primary" : "fill-background stroke-border"} /><text x={point.x} y={point.y + 4} textAnchor="middle" fontSize="11" className={point.sequence ? "fill-primary-foreground" : "fill-foreground"}>{point.sequence ?? "·"}</text></g>)}
  </svg>;
}
