"use client";

import Link from "next/link";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ApiError, authFetch } from "@/lib/api";

type PublicComment = {
  id: string;
  body: string;
  boardId: string;
  boardTitle: string;
  author: string;
  createdAt: string;
};
type CommentPage = { rows: PublicComment[]; hasNext: boolean };
const dateFormat = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
});

export function AdminComments() {
  const [page, setPage] = useState(1);
  const [confirmation, setConfirmation] = useState<string>();
  const client = useQueryClient();
  const comments = useQuery({
    queryKey: ["admin", "comments", page],
    queryFn: ({ signal }) =>
      authFetch<CommentPage>(`/admin/comments?page=${page}`, { signal }),
    retry: false,
    staleTime: 0,
    gcTime: 0,
  });
  const remove = useMutation({
    mutationFn: (id: string) =>
      authFetch(`/admin/comments/${id}`, { method: "DELETE" }),
    onSuccess: async () => {
      setConfirmation(undefined);
      await client.invalidateQueries({ queryKey: ["admin", "comments"] });
    },
  });

  return (
    <section aria-labelledby="comments-heading" className="space-y-4">
      <h2 id="comments-heading" className="text-xl font-bold tracking-tight">
        Public board comments
      </h2>
      <Card className="gap-0 overflow-hidden py-0">
        {comments.isFetching ? (
          <p role="status" className="p-5 text-sm text-muted-foreground">
            Loading comments…
          </p>
        ) : comments.isError ? (
          <div className="flex flex-wrap items-center gap-3 p-5">
            <p role="alert" className="text-sm">
              Comments could not load.
            </p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void comments.refetch()}
            >
              Retry
            </Button>
          </div>
        ) : comments.data?.rows.length ? (
          <ul className="divide-y divide-border">
            {comments.data.rows.map((comment) => (
              <li key={comment.id} className="space-y-3 p-5">
                <div className="flex flex-wrap justify-between gap-2 text-sm">
                  <p className="min-w-0 break-words">
                    <strong>{comment.author}</strong> on{" "}
                    <Link
                      href={`/boards/${comment.boardId}`}
                      className="font-semibold text-primary hover:underline"
                    >
                      {comment.boardTitle}
                    </Link>
                  </p>
                  <time
                    className="text-muted-foreground"
                    dateTime={comment.createdAt}
                  >
                    {dateFormat.format(new Date(comment.createdAt))}
                  </time>
                </div>
                <p className="whitespace-pre-wrap break-words text-sm">
                  {comment.body}
                </p>
                {confirmation === comment.id ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      variant="destructive"
                      disabled={remove.isPending}
                      onClick={() => remove.mutate(comment.id)}
                    >
                      Permanently remove
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={remove.isPending}
                      onClick={() => {
                        setConfirmation(undefined);
                        remove.reset();
                      }}
                    >
                      Cancel
                    </Button>
                    {remove.isError ? (
                      <p role="alert" className="text-sm text-destructive">
                        {remove.error instanceof ApiError
                          ? remove.error.message
                          : "The comment could not be removed."}
                      </p>
                    ) : null}
                  </div>
                ) : (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={remove.isPending}
                    onClick={() => {
                      remove.reset();
                      setConfirmation(comment.id);
                    }}
                  >
                    Remove comment
                  </Button>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="p-5 text-sm text-muted-foreground">
            No public comments on this page.
          </p>
        )}
        <nav
          aria-label="Comment pages"
          className="flex items-center justify-between gap-2 border-t border-border px-4 py-3"
        >
          <Button
            variant="outline"
            size="sm"
            disabled={page === 1 || comments.isFetching || remove.isPending}
            onClick={() => {
              setConfirmation(undefined);
              setPage(page - 1);
            }}
          >
            Previous
          </Button>
          <span className="text-xs text-muted-foreground">Page {page}</span>
          <Button
            variant="outline"
            size="sm"
            disabled={
              !comments.data?.hasNext ||
              page >= 1000 ||
              comments.isFetching ||
              remove.isPending
            }
            onClick={() => {
              setConfirmation(undefined);
              setPage(page + 1);
            }}
          >
            Next
          </Button>
        </nav>
      </Card>
    </section>
  );
}
