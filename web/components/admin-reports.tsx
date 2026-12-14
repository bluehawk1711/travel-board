"use client";

import Link from "next/link";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { REPORT_REASONS, type ReportReason } from "@travel-board/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { ApiError, authFetch } from "@/lib/api";

const statusLabels = { OPEN: "Open", RESOLVED: "Resolved", DISMISSED: "Dismissed" } as const;
type Status = keyof typeof statusLabels;
type Outcome = Exclude<Status, "OPEN">;

type Report = {
  id: string;
  reportType: "BOARD" | "USER";
  boardId: string | null;
  boardTitle: string | null;
  boardVisibility: "PUBLIC" | "PRIVATE" | null;
  targetUserId: string | null;
  targetUserName: string | null;
  reason: ReportReason;
  details: string;
  createdAt: string;
  status: Status;
  reviewedBy: string | null;
  reviewedAt: string | null;
  reviewNote: string | null;
};
type Queue = { rows: Report[]; hasNext: boolean };

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

function ReviewReport({ report }: { report: Report }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const review = useMutation({
    mutationFn: (status: Outcome) => authFetch(`/admin/reports/${report.id}`, {
      method: "PATCH",
      body: JSON.stringify({ status, note }),
    }),
    onSuccess: async () => {
      setOpen(false);
      await queryClient.invalidateQueries({ queryKey: ["admin", "reports"] });
    },
  });

  return (
    <Sheet open={open} onOpenChange={(next) => {
      if (review.isPending) return;
      setOpen(next);
      if (next) {
        setNote("");
        review.reset();
      }
    }}>
      <SheetTrigger asChild><Button size="sm" variant="outline">Review</Button></SheetTrigger>
      <SheetContent className="w-full overflow-y-auto p-6 sm:max-w-md">
        <SheetTitle className="pr-6 text-xl">Review {report.reportType.toLowerCase()} report</SheetTitle>
        <SheetDescription>{report.boardTitle ?? "Deleted board"} · {REPORT_REASONS[report.reason]}</SheetDescription>
        {report.details ? <p className="whitespace-pre-wrap break-words rounded-xl bg-muted p-4 text-sm">{report.details}</p> : null}
        <div className="space-y-2">
          <Label htmlFor={`review-${report.id}`}>Decision note</Label>
          <Textarea id={`review-${report.id}`} value={note} maxLength={1000}
            placeholder="Record what you reviewed and why you chose this outcome."
            onChange={(event) => setNote(event.target.value)} />
        </div>
        <p className="text-sm text-muted-foreground">The outcome closes this report and saves the reviewer and decision note.</p>
        {review.isError ? (
          <p role="alert" className="text-sm text-destructive">
            {review.error instanceof ApiError ? review.error.message : "The decision could not be saved."}
          </p>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Button disabled={!note.trim() || review.isPending} onClick={() => review.mutate("RESOLVED")}>Mark resolved</Button>
          <Button variant="outline" disabled={!note.trim() || review.isPending} onClick={() => review.mutate("DISMISSED")}>Dismiss report</Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}

export function AdminReports() {
  const [status, setStatus] = useState<Status>("OPEN");
  const [page, setPage] = useState(1);
  const queue = useQuery({
    queryKey: ["admin", "reports", status, page],
    queryFn: ({ signal }) => authFetch<Queue>(`/admin/reports?status=${status}&page=${page}`, { signal }),
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });

  return (
    <section aria-labelledby="reports-heading" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 id="reports-heading" className="text-xl font-bold tracking-tight">Reports</h2>
        <div role="group" aria-label="Report status" className="flex flex-wrap gap-1 rounded-full bg-muted p-1">
          {(Object.entries(statusLabels) as [Status, string][]).map(([value, label]) => (
            <Button key={value} size="sm" aria-pressed={status === value}
              variant={status === value ? "outline" : "ghost"}
              onClick={() => { if (value !== status) { setStatus(value); setPage(1); } }}>
              {label}
            </Button>
          ))}
        </div>
      </div>
      <Card className="gap-0 overflow-hidden py-0">
        {queue.isFetching ? (
          <p role="status" className="p-6 text-sm text-muted-foreground">Loading reports…</p>
        ) : queue.isError ? (
          <div className="flex flex-wrap items-center gap-4 p-6">
            <p role="alert" className="text-sm">The report queue could not load.</p>
            <Button variant="outline" size="sm" onClick={() => void queue.refetch()}>Retry</Button>
          </div>
        ) : queue.data?.rows.length ? (
          <ul className="divide-y divide-border">
            {queue.data.rows.map((report) => (
              <li key={report.id} className="space-y-3 p-4 sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <Badge variant="secondary">{REPORT_REASONS[report.reason]}</Badge>
                    <h3 className="break-words font-bold">
                      {report.reportType === "USER" ? (
                        report.targetUserId && report.targetUserName ? <Link className="hover:underline" href={`/u/${report.targetUserId}`}>{report.targetUserName}</Link> : "Deleted account"
                      ) : report.boardId && report.boardVisibility === "PUBLIC" ? (
                        <Link className="hover:underline" href={`/boards/${report.boardId}`}>{report.boardTitle}</Link>
                      ) : report.boardTitle ?? "Deleted board"}
                    </h3>
                    <time className="text-xs text-muted-foreground" dateTime={report.createdAt}>{dateFormat.format(new Date(report.createdAt))}</time>
                  </div>
                  {report.status === "OPEN" ? <ReviewReport report={report} /> : null}
                </div>
                {report.details ? <p className="whitespace-pre-wrap break-words text-sm">{report.details}</p> : null}
                {report.reviewedAt ? (
                  <div className="space-y-1 rounded-lg bg-muted p-3 text-sm">
                    <p className="font-semibold">{statusLabels[report.status]} · {dateFormat.format(new Date(report.reviewedAt))}</p>
                    {report.reviewNote ? <p className="whitespace-pre-wrap break-words">{report.reviewNote}</p> : null}
                    {report.reviewedBy ? <Link className="break-all text-xs text-muted-foreground hover:underline" href={`/u/${report.reviewedBy}`}>Reviewer {report.reviewedBy}</Link> : null}
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        ) : <p role="status" className="p-6 text-sm text-muted-foreground">No {statusLabels[status].toLowerCase()} reports on this page.</p>}
        <nav aria-label="Report pages" className="flex items-center justify-between gap-2 border-t border-border px-4 py-3">
          <Button variant="outline" size="sm" disabled={page === 1 || queue.isFetching} onClick={() => setPage(page - 1)}><ArrowLeft /> Previous</Button>
          <span className="text-xs text-muted-foreground tabular-nums">Page {page}</span>
          <Button variant="outline" size="sm" disabled={!queue.data?.hasNext || page >= 1000 || queue.isFetching} onClick={() => setPage(page + 1)}>Next <ArrowRight /></Button>
        </nav>
      </Card>
    </section>
  );
}
