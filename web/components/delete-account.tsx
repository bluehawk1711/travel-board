"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { deleteMyAccount } from "@/lib/api";
import { clearTokens, logoutSession, notifyAuthChanged } from "@/lib/auth";

export function DeleteAccount({ email }: { email: string }) {
  const [open, setOpen] = useState(false);
  const [confirmation, setConfirmation] = useState("");
  const [password, setPassword] = useState("");
  const router = useRouter();
  const client = useQueryClient();
  const deletion = useMutation({
    mutationFn: () =>
      deleteMyAccount(confirmation.trim(), password || undefined),
    onSuccess: async () => {
      try {
        await logoutSession();
      } catch {
        clearTokens();
        notifyAuthChanged("logout");
      }
      client.clear();
      setOpen(false);
      router.replace("/");
      router.refresh();
    },
  });
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (deletion.isPending) return;
        setOpen(next);
        setConfirmation("");
        setPassword("");
        deletion.reset();
      }}
    >
      <SheetTrigger asChild>
        <Button type="button" variant="outline" className="text-destructive">
          Delete account
        </Button>
      </SheetTrigger>
      <SheetContent className="w-full overflow-y-auto sm:max-w-md">
        <SheetHeader>
          <SheetTitle>Delete your Outscout account</SheetTitle>
          <SheetDescription>
            Your profile and boards you own will be removed. This action is
            permanent.
          </SheetDescription>
        </SheetHeader>
        <form
          className="space-y-4 px-5"
          onSubmit={(event) => {
            event.preventDefault();
            deletion.mutate();
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="confirm-delete-email">
              Confirm your email address
            </Label>
            <Input
              id="confirm-delete-email"
              autoComplete="email"
              type="email"
              required
              value={confirmation}
              onChange={(event) => setConfirmation(event.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="confirm-delete-password">
              Current password, if you use one
            </Label>
            <Input
              id="confirm-delete-password"
              autoComplete="current-password"
              type="password"
              maxLength={72}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </div>
          {deletion.error && (
            <p role="alert" className="text-sm text-destructive">
              {deletion.error.message}
            </p>
          )}
          <SheetFooter className="px-0">
            <Button
              variant="destructive"
              type="submit"
              disabled={
                deletion.isPending ||
                confirmation.trim().toLowerCase() !== email.toLowerCase()
              }
            >
              {deletion.isPending
                ? "Deleting account…"
                : "Permanently delete account"}
            </Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}
