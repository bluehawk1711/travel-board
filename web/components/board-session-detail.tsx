"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { BoardDetailView } from "@/components/board-detail";
import { useSignedIn } from "@/hooks/use-signed-in";
import {
  getAccessToken,
  notifyAuthChanged,
  refreshAccessToken,
} from "@/lib/auth";
import { ApiError, fetchBoard } from "@/lib/api";
import type { BoardDetail } from "@/lib/board-types";
import { queryKeys } from "@/lib/queries";

export function BoardSessionDetail({
  id,
  fallback,
}: {
  id: string;
  fallback?: BoardDetail;
}) {
  const signedIn = useSignedIn();
  const [restoring, setRestoring] = useState(true);
  useEffect(() => {
    let active = true;
    const existing = getAccessToken();
    const pending = existing ? Promise.resolve(existing) : refreshAccessToken();
    void pending.then((token) => {
      if (active) setRestoring(false);
      if (token && !existing) notifyAuthChanged("login");
    });
    return () => {
      active = false;
    };
  }, []);
  const result = useQuery({
    queryKey: queryKeys.board(id),
    queryFn: () => fetchBoard(id),
    enabled: signedIn,
    retry: (count, error) =>
      !(error instanceof ApiError && error.status === 404) && count < 1,
  });
  if (result.data && signedIn && !result.isError)
    return <BoardDetailView initialBoard={result.data} />;
  if (fallback && !restoring && !signedIn)
    return <BoardDetailView initialBoard={fallback} />;
  if (restoring || (signedIn && result.isPending)) {
    return (
      <main
        role="status"
        className="mx-auto w-full max-w-5xl flex-1 px-4 py-10"
      >
        Loading board…
      </main>
    );
  }
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col items-start gap-4 px-4 py-10">
      <h1 className="text-2xl font-bold">Board unavailable</h1>
      {!signedIn ? (
        <Button asChild>
          <Link href={`/login?next=${encodeURIComponent(`/boards/${id}`)}`}>
            Sign in
          </Link>
        </Button>
      ) : (
        <Button variant="outline" onClick={() => void result.refetch()}>
          Try again
        </Button>
      )}
      <Button variant="ghost" asChild>
        <Link href="/boards">My boards</Link>
      </Button>
    </main>
  );
}
