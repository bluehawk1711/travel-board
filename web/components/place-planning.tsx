"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { forecastCondition, type PlaceForecast, type PlaceReviews } from "@travel-board/shared";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useSignedIn } from "@/hooks/use-signed-in";
import { authFetch } from "@/lib/api";

export function PlacePlanning({ id }: { id: string }) {
  const path = `/places/catalog/places/${encodeURIComponent(id)}`;
  return (
    <>
      <Weather path={path} />
      <Reviews path={path} />
    </>
  );
}

function Weather({ path }: { path: string }) {
  const now = new Date();
  const today = new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
  const [pickedDate, setDate] = useState("");
  const date = pickedDate || today;
  const weather = useQuery({
    queryKey: [path, "weather", date],
    queryFn: ({ signal }) => authFetch<{ forecast: PlaceForecast | null }>(`${path}/weather?date=${date}`, { signal }),
    retry: false,
    staleTime: 30 * 60_000,
  });
  const forecast = weather.data?.forecast;
  return (
    <section className="space-y-3 rounded-2xl border bg-card p-4">
      <h2 className="text-xl font-bold">Weather for your visit</h2>
      <div className="max-w-48 space-y-2">
        <Label htmlFor="visit-date">Visit date</Label>
        <Input id="visit-date" type="date" min={today} value={date} onChange={(event) => setDate(event.target.value)} />
      </div>
      {weather.isPending && <p role="status" className="text-sm text-muted-foreground">Checking the forecast…</p>}
      {weather.isError && <Button variant="outline" onClick={() => void weather.refetch()}>Retry forecast</Button>}
      {forecast && (
        <div aria-live="polite">
          <p className="font-semibold">{forecastCondition(forecast.weatherCode)} · {Math.round(forecast.highC)}° / {Math.round(forecast.lowC)}°C</p>
          <p className="text-sm text-muted-foreground">{forecast.precipitationPercent}% chance of precipitation · Destination local time</p>
        </div>
      )}
      {weather.isSuccess && !forecast && <p className="text-sm text-muted-foreground">No forecast is available for that date. Check again closer to your visit.</p>}
    </section>
  );
}

function Reviews({ path }: { path: string }) {
  const signedIn = useSignedIn();
  const client = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [rating, setRating] = useState(0);
  const [body, setBody] = useState("");
  const reviews = useQuery({
    queryKey: [path, "reviews", signedIn],
    queryFn: ({ signal }) => authFetch<PlaceReviews>(`${path}/reviews`, { signal }),
  });
  const save = useMutation({
    mutationFn: (remove: boolean) => authFetch<void>(
      `${path}/reviews/me`,
      remove ? { method: "DELETE" } : { method: "PUT", body: JSON.stringify({ rating, body }) },
    ),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: [path, "reviews"] });
      setEditing(false);
    },
  });
  const data = reviews.data;
  return (
    <section className="space-y-3 rounded-2xl border bg-card p-4">
      <h2 className="text-xl font-bold">Traveler reviews</h2>
      {reviews.isPending && <p role="status" className="text-sm text-muted-foreground">Loading reviews…</p>}
      {reviews.isError && <Button variant="outline" onClick={() => void reviews.refetch()}>Retry reviews</Button>}
      {data && (
        <>
          <p className="text-sm text-muted-foreground">{data.count ? `${data.average?.toFixed(1)} / 5 · ${data.count} ratings` : "No reviews yet."}</p>
          {!signedIn && <Button variant="outline" asChild><Link href="/login">Sign in to write a review</Link></Button>}
          {signedIn && !editing && <Button variant="outline" onClick={() => {
            setRating(data.own?.rating ?? 0);
            setBody(data.own?.body ?? "");
            save.reset();
            setEditing(true);
          }}>{data.own ? "Edit your review" : "Write a review"}</Button>}
          {signedIn && editing && (
            <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); if (rating) save.mutate(false); }}>
              <fieldset className="space-y-2">
                <legend className="text-sm font-semibold">Your rating out of five</legend>
                <div className="flex flex-wrap gap-2">
                  {[1, 2, 3, 4, 5].map((value) => <Button key={value} type="button" variant={rating === value ? "default" : "outline"} aria-pressed={rating === value} onClick={() => setRating(value)}>{value}</Button>)}
                </div>
              </fieldset>
              <Label htmlFor="review-body">Your review</Label>
              <Textarea id="review-body" maxLength={800} value={body} onChange={(event) => setBody(event.target.value)} />
              <div className="flex flex-wrap gap-2">
                <Button type="submit" disabled={!rating || save.isPending}>Save review</Button>
                <Button type="button" variant="ghost" disabled={save.isPending} onClick={() => setEditing(false)}>Cancel</Button>
                {data.own && <Button type="button" variant="ghost" disabled={save.isPending} onClick={() => save.mutate(true)}>Remove review</Button>}
              </div>
              {save.isError && <p role="alert" className="text-sm text-destructive">{save.error.message}</p>}
            </form>
          )}
          {data.items.map((review) => (
            <article key={review.userId} className="space-y-1 border-t py-3">
              <p className="text-sm font-semibold">{review.name} · {review.rating}/5</p>
              {review.body && <p className="whitespace-pre-wrap text-sm">{review.body}</p>}
            </article>
          ))}
        </>
      )}
    </section>
  );
}
