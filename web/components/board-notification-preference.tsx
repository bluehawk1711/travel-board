"use client";

import { useId } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { BoardNotificationSettings } from "@travel-board/shared";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { collaborationApi } from "@/lib/api";

export function BoardNotificationPreference({
  boardId,
  viewerId,
}: {
  boardId: string;
  viewerId: string;
}) {
  const id = useId();
  const client = useQueryClient();
  const key = ["board-notifications", boardId, viewerId] as const;
  const query = useQuery({
    queryKey: key,
    queryFn: () => collaborationApi.boardNotifications(boardId),
  });
  const save = useMutation({
    mutationFn: (muted: boolean) =>
      collaborationApi.updateBoardNotifications(boardId, muted),
    onMutate: async (muted) => {
      await client.cancelQueries({ queryKey: key });
      const previous = client.getQueryData<BoardNotificationSettings>(key);
      client.setQueryData(key, { muted });
      return previous;
    },
    onError: (_, __, previous) => client.setQueryData(key, previous),
    onSettled: () => client.invalidateQueries({ queryKey: key }),
  });
  if (query.isPending)
    return (
      <Skeleton className="h-14" aria-label="Loading notification settings" />
    );
  if (query.isError)
    return (
      <Button variant="outline" onClick={() => void query.refetch()}>
        Retry notification settings
      </Button>
    );
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-4">
        <div className="space-y-1">
          <Label htmlFor={id}>Mute board push alerts</Label>
          <p className="text-sm text-muted-foreground">
            Messages and in-app updates stay available.
          </p>
        </div>
        <Button
          id={id}
          type="button"
          role="switch"
          aria-checked={query.data.muted}
          variant={query.data.muted ? "default" : "outline"}
          disabled={save.isPending}
          onClick={() => save.mutate(!query.data.muted)}
        >
          {query.data.muted ? "Muted" : "On"}
        </Button>
      </div>
      {save.error ? (
        <p role="alert" className="text-sm text-destructive">
          {save.error.message}
        </p>
      ) : null}
    </div>
  );
}
