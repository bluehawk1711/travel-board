"use client";

import { useState, type FormEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { Flag } from "lucide-react";
import { REPORT_REASONS, UI_MESSAGES, type ReportReason } from "@travel-board/shared";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { useSignedIn } from "@/hooks/use-signed-in";
import { authFetch } from "@/lib/api";

export function BoardReport({ boardId }: { boardId: string }) {
  const signedIn = useSignedIn();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState("");
  const report = useMutation({
    mutationFn: () => authFetch("/board-reports", {
      method: "POST",
      body: JSON.stringify({ boardId, reason, details }),
    }),
  });

  const messages = UI_MESSAGES.REPORTS;
  function submit(event: FormEvent) {
    event.preventDefault();
    if (reason && !report.isPending) report.mutate();
  }

  if (!signedIn) return null;

  return (
    <Sheet open={open} onOpenChange={(next) => {
      if (report.isPending) return;
      setOpen(next);
      if (next) {
        setReason(null);
        setDetails("");
        report.reset();
      }
    }}>
      <SheetTrigger asChild>
        <Button size="sm" variant="ghost"><Flag /> {messages.TITLE}</Button>
      </SheetTrigger>
      <SheetContent className="w-full overflow-y-auto p-6 sm:max-w-md">
        <SheetTitle className="pr-6 text-xl">{messages.TITLE}</SheetTitle>
        <SheetDescription>{messages.DESCRIPTION}</SheetDescription>
        {report.isSuccess ? (
          <p role="status" className="rounded-lg bg-success-container p-4 text-sm text-success">{messages.SENT}</p>
        ) : (
          <form onSubmit={submit} className="space-y-5">
            <fieldset className="space-y-2">
              <legend className="mb-2 text-sm font-semibold">{messages.REASON}</legend>
              {(Object.entries(REPORT_REASONS) as [ReportReason, string][]).map(([value, label]) => (
                <Button key={value} type="button" size="sm" className="mr-2" aria-pressed={reason === value}
                  variant={reason === value ? "default" : "outline"} onClick={() => setReason(value)}>
                  {label}
                </Button>
              ))}
            </fieldset>
            <div className="space-y-2">
              <Label htmlFor="board-report-details">{messages.DETAILS}</Label>
              <Textarea id="board-report-details" maxLength={1000} value={details} onChange={(event) => setDetails(event.target.value)} />
            </div>
            {report.isError ? <p role="alert" className="text-sm text-destructive">{messages.SEND_FAILED}</p> : null}
            <Button disabled={!reason || report.isPending} type="submit">{messages.SEND}</Button>
          </form>
        )}
      </SheetContent>
    </Sheet>
  );
}
