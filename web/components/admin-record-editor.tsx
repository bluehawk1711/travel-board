"use client";

import { useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { ApiError, authFetch } from "@/lib/api";
import {
  AdminAccountControls,
  type AccountControlsRecord,
} from "@/components/admin-account-controls";
import { AdminCollaborators } from "@/components/admin-collaborators";

export type AdminRecord =
  | ({
      kind: "accounts";
      name: string;
      bio: string | null;
    } & AccountControlsRecord)
  | {
      kind: "boards";
      id: string;
      title: string;
      destination: string | null;
      description: string | null;
      visibility: "PUBLIC" | "PRIVATE";
    };

export function AdminRecordEditor({ record }: { record: AdminRecord }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [destination, setDestination] = useState("");
  const [hideBoard, setHideBoard] = useState(false);
  const [confirmRevoke, setConfirmRevoke] = useState(false);
  const isBoard = record.kind === "boards";
  const path = `/admin/${record.kind}/${record.id}`;

  const save = useMutation({
    mutationFn: () =>
      authFetch(path, {
        method: "PATCH",
        body: JSON.stringify(
          isBoard
            ? {
                title: name,
                destination,
                description,
                ...(hideBoard ? { visibility: "PRIVATE" } : {}),
              }
            : { name, bio: description },
        ),
      }),
    onSuccess: async () => {
      setOpen(false);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["admin", "catalog"] }),
        queryClient.invalidateQueries({ queryKey: ["admin", "overview"] }),
        queryClient.invalidateQueries({ queryKey: ["admin", "reports"] }),
      ]);
    },
  });

  const revoke = useMutation({
    mutationFn: () =>
      authFetch<{ revoked: number }>(`${path}/revoke-sessions`, {
        method: "POST",
      }),
    onSuccess: () => setConfirmRevoke(false),
  });
  const busy = save.isPending || revoke.isPending;
  const error = save.error ?? revoke.error;
  const label = isBoard ? record.title : record.name;

  function changeOpen(next: boolean) {
    if (busy) return;
    if (next) {
      setName(label);
      setDescription((isBoard ? record.description : record.bio) ?? "");
      setDestination(isBoard ? (record.destination ?? "") : "");
      setHideBoard(false);
      setConfirmRevoke(false);
      save.reset();
      revoke.reset();
    }
    setOpen(next);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!busy && name.trim()) save.mutate();
  }

  return (
    <Sheet open={open} onOpenChange={changeOpen}>
      <SheetTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-label={`Manage ${label}`}
        >
          <Pencil /> Manage
        </Button>
      </SheetTrigger>
      <SheetContent className="w-full overflow-y-auto p-6 sm:max-w-md">
        <SheetTitle className="pr-6 text-xl">
          {isBoard ? "Manage board" : "Manage account"}
        </SheetTitle>
        <SheetDescription className="break-words">{label}</SheetDescription>
        <form className="space-y-4" onSubmit={submit}>
          <div className="space-y-2">
            <Label htmlFor={`name-${record.id}`}>
              {isBoard ? "Title" : "Display name"}
            </Label>
            <Input
              id={`name-${record.id}`}
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
              maxLength={isBoard ? 120 : 60}
              disabled={busy}
            />
          </div>
          {isBoard ? (
            <div className="space-y-2">
              <Label htmlFor={`destination-${record.id}`}>Destination</Label>
              <Input
                id={`destination-${record.id}`}
                value={destination}
                onChange={(event) => setDestination(event.target.value)}
                maxLength={200}
                disabled={busy}
              />
            </div>
          ) : null}
          <div className="space-y-2">
            <Label htmlFor={`description-${record.id}`}>
              {isBoard ? "Description" : "Bio"}
            </Label>
            <Textarea
              id={`description-${record.id}`}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              maxLength={isBoard ? 2000 : 300}
              disabled={busy}
            />
          </div>
          {isBoard && record.visibility === "PUBLIC" ? (
            <div className="space-y-2 rounded-xl bg-muted p-4">
              <p className="text-sm text-muted-foreground">
                Saving as private removes the board from public discovery.
                Collaborators keep access.
              </p>
              <Button
                type="button"
                size="sm"
                variant={hideBoard ? "secondary" : "outline"}
                aria-pressed={hideBoard}
                onClick={() => setHideBoard(!hideBoard)}
                disabled={busy}
              >
                Make private on save
              </Button>
            </div>
          ) : null}
          <Button type="submit" disabled={busy || !name.trim()}>
            {save.isPending ? "Saving…" : "Save changes"}
          </Button>
        </form>
        {!isBoard ? (
          <section className="space-y-3 border-t border-border pt-4">
            <h3 className="font-semibold">Account sessions</h3>
            <p className="text-sm text-muted-foreground">
              Revoking refresh sessions requires this account to sign in again
              after its current access token expires.
            </p>
            {confirmRevoke ? (
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="destructive"
                  size="sm"
                  disabled={busy}
                  onClick={() => revoke.mutate()}
                >
                  Confirm revocation
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={busy}
                  onClick={() => setConfirmRevoke(false)}
                >
                  Cancel
                </Button>
              </div>
            ) : (
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => setConfirmRevoke(true)}
              >
                Revoke refresh sessions
              </Button>
            )}
            {revoke.data ? (
              <p role="status" className="text-sm text-success">
                {revoke.data.revoked} refresh sessions revoked.
              </p>
            ) : null}
          </section>
        ) : null}
        {open &&
          (record.kind === "accounts" ? (
            <AdminAccountControls
              account={record}
              disabled={busy}
              onDelete={() => setOpen(false)}
            />
          ) : (
            <AdminCollaborators boardId={record.id} />
          ))}
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error instanceof ApiError
              ? error.message
              : "The change could not be saved."}
          </p>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
