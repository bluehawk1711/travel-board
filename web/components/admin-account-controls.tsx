"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError, authFetch } from "@/lib/api";
import { useMe } from "@/lib/queries";

export type AccountControlsRecord = {
  id: string;
  suspendedAt: string | null;
  adminStaff: boolean;
  bootstrapAdmin: boolean;
};

type Operation = "suspend" | "restore" | "grant" | "revoke" | "delete";
const labels: Record<Operation, string> = {
  suspend: "Suspend account",
  restore: "Restore account",
  grant: "Grant staff access",
  revoke: "Revoke staff access",
  delete: "Permanently delete account",
};

export function AdminAccountControls({
  account,
  disabled,
  onDelete,
}: {
  account: AccountControlsRecord;
  disabled: boolean;
  onDelete: () => void;
}) {
  const client = useQueryClient();
  const { data: me } = useMe();
  const [intent, setIntent] = useState<Operation>();
  const [confirmation, setConfirmation] = useState("");
  const capability = useQuery({
    queryKey: ["admin", "capabilities"],
    queryFn: ({ signal }) =>
      authFetch<{ manageStaff: boolean }>("/admin/capabilities", { signal }),
    retry: false,
    gcTime: 0,
  });
  const mutation = useMutation({
    mutationFn: (operation: Operation) => {
      const path = `/admin/accounts/${account.id}`;
      if (operation === "delete") {
        return authFetch(`${path}/delete`, {
          method: "POST",
          body: JSON.stringify({ confirmId: confirmation.trim() }),
        });
      }
      if (operation === "grant" || operation === "revoke") {
        return authFetch(`${path}/staff`, {
          method: "PATCH",
          body: JSON.stringify({
            role: operation === "grant" ? "STAFF" : "MEMBER",
          }),
        });
      }
      return authFetch(`${path}/state`, {
        method: "PATCH",
        body: JSON.stringify({
          state: operation === "suspend" ? "SUSPENDED" : "ACTIVE",
        }),
      });
    },
    onSuccess: async (_, operation) => {
      setIntent(undefined);
      setConfirmation("");
      if (operation === "delete") onDelete();
      await client.invalidateQueries({ queryKey: ["admin"] });
    },
  });

  const editable =
    Boolean(me) && me?.id !== account.id && !account.bootstrapAdmin;
  const canManageState = editable && !account.adminStaff;
  const canManageStaff =
    editable && !!capability.data?.manageStaff && !account.suspendedAt;
  const busy = disabled || mutation.isPending;

  return (
    <section
      className="space-y-3 border-t border-border pt-4"
      aria-label="Account status and permissions"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">Status and permissions</h3>
        <Badge variant="secondary">
          {account.bootstrapAdmin
            ? "Deployment admin"
            : account.adminStaff
              ? "Staff"
              : account.suspendedAt
                ? "Suspended"
                : "Active"}
        </Badge>
      </div>
      {intent ? (
        <div className="space-y-3 rounded-xl bg-muted p-4">
          {intent === "delete" ? (
            <>
              <p className="text-sm">
                Deletion permanently removes this account and its owned boards,
                including their contents. Enter the account ID to confirm.
              </p>
              <Label htmlFor={`confirm-${account.id}`}>Account ID</Label>
              <p className="break-all font-mono text-xs">{account.id}</p>
              <Input
                id={`confirm-${account.id}`}
                value={confirmation}
                disabled={busy}
                autoComplete="off"
                onChange={(event) => setConfirmation(event.target.value)}
              />
            </>
          ) : (
            <p className="text-sm">{labels[intent]}?</p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant={
                intent === "delete" || intent === "suspend"
                  ? "destructive"
                  : "default"
              }
              disabled={
                busy ||
                (intent === "delete" && confirmation.trim() !== account.id)
              }
              onClick={() => mutation.mutate(intent)}
            >
              {labels[intent]}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() => {
                setIntent(undefined);
                setConfirmation("");
                mutation.reset();
              }}
            >
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {canManageState && (
            <>
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => {
                  mutation.reset();
                  setIntent(account.suspendedAt ? "restore" : "suspend");
                }}
              >
                {account.suspendedAt ? labels.restore : labels.suspend}
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => {
                  mutation.reset();
                  setIntent("delete");
                }}
              >
                Delete account
              </Button>
            </>
          )}
          {canManageStaff && (
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => {
                mutation.reset();
                setIntent(account.adminStaff ? "revoke" : "grant");
              }}
            >
              {account.adminStaff ? labels.revoke : labels.grant}
            </Button>
          )}
        </div>
      )}
      {mutation.error && (
        <p role="alert" className="text-sm text-destructive">
          {mutation.error instanceof ApiError
            ? mutation.error.message
            : "The account change could not be saved."}
        </p>
      )}
    </section>
  );
}
