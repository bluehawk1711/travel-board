"use client";

import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError, authFetch } from "@/lib/api";

type Role = "VIEWER" | "EDITOR";
type Page = {
  ownerId: string;
  rows: { id: string; name: string; role: Role | "OWNER" }[];
  hasNext: boolean;
};
const roles = { VIEWER: "Viewer", EDITOR: "Editor", OWNER: "Owner" };

export function AdminCollaborators({ boardId }: { boardId: string }) {
  const [page, setPage] = useState(1);
  const [accountId, setAccountId] = useState("");
  const [role, setRole] = useState<Role>("VIEWER");
  const [removeId, setRemoveId] = useState<string>();
  const client = useQueryClient();
  const path = `/admin/boards/${boardId}/collaborators`;
  const key = ["admin", "collaborators", boardId];
  const members = useQuery({
    queryKey: [...key, page],
    queryFn: ({ signal }) =>
      authFetch<Page>(`${path}?page=${page}`, { signal }),
    retry: false,
    gcTime: 0,
  });
  const change = useMutation({
    mutationFn: ({ id, next }: { id: string; next: Role | null }) =>
      authFetch(
        `${path}/${encodeURIComponent(id)}`,
        next
          ? { method: "PATCH", body: JSON.stringify({ role: next }) }
          : { method: "DELETE" },
      ),
    onSuccess: async () => {
      setRemoveId(undefined);
      setAccountId("");
      await Promise.all([
        client.invalidateQueries({ queryKey: key }),
        client.invalidateQueries({ queryKey: ["admin", "audit"] }),
      ]);
    },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (accountId.trim() && !change.isPending)
      change.mutate({ id: accountId.trim(), next: role });
  }

  return (
    <section
      className="space-y-3 border-t border-border pt-4"
      aria-label="Board collaborators"
    >
      <h3 className="font-semibold">Collaborators</h3>
      {members.isPending && (
        <p role="status" className="text-sm text-muted-foreground">
          Loading collaborators…
        </p>
      )}
      {members.isError && (
        <Button
          size="sm"
          variant="outline"
          onClick={() => void members.refetch()}
        >
          Retry loading collaborators
        </Button>
      )}
      {members.data && (
        <>
          {members.data.rows.length ? (
            <ul className="divide-y divide-border rounded-xl border border-border px-3">
              {members.data.rows.map((member) => {
                const owner =
                  member.id === members.data?.ownerId ||
                  member.role === "OWNER";
                return (
                  <li key={member.id} className="space-y-2 py-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-medium">{member.name}</span>
                      <Badge variant="secondary">{roles[member.role]}</Badge>
                    </div>
                    {!owner &&
                      (removeId === member.id ? (
                        <div className="flex flex-wrap gap-2">
                          <Button
                            variant="destructive"
                            size="sm"
                            disabled={change.isPending}
                            onClick={() =>
                              change.mutate({ id: member.id, next: null })
                            }
                          >
                            Confirm removal
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={change.isPending}
                            onClick={() => setRemoveId(undefined)}
                          >
                            Cancel
                          </Button>
                        </div>
                      ) : (
                        <div className="flex flex-wrap gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={change.isPending}
                            onClick={() =>
                              change.mutate({
                                id: member.id,
                                next:
                                  member.role === "EDITOR"
                                    ? "VIEWER"
                                    : "EDITOR",
                              })
                            }
                          >
                            Make{" "}
                            {member.role === "EDITOR" ? "viewer" : "editor"}
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={change.isPending}
                            onClick={() => {
                              change.reset();
                              setRemoveId(member.id);
                            }}
                          >
                            Remove
                          </Button>
                        </div>
                      ))}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">
              No collaborators on this page.
            </p>
          )}
          {(page > 1 || members.data.hasNext) && (
            <nav aria-label="Collaborator pages" className="flex gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={page === 1 || change.isPending}
                onClick={() => {
                  setRemoveId(undefined);
                  setPage(page - 1);
                }}
              >
                Previous
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={
                  !members.data.hasNext || page >= 1000 || change.isPending
                }
                onClick={() => {
                  setRemoveId(undefined);
                  setPage(page + 1);
                }}
              >
                Next
              </Button>
            </nav>
          )}
        </>
      )}
      <form className="space-y-2" onSubmit={submit}>
        <Label htmlFor={`collaborator-${boardId}`}>Add an account by ID</Label>
        <Input
          id={`collaborator-${boardId}`}
          value={accountId}
          maxLength={36}
          required
          disabled={change.isPending}
          onChange={(event) => setAccountId(event.target.value)}
        />
        <div
          className="flex flex-wrap gap-2"
          role="group"
          aria-label="Collaborator permission"
        >
          {(["VIEWER", "EDITOR"] as const).map((value) => (
            <Button
              key={value}
              type="button"
              size="sm"
              aria-pressed={role === value}
              variant={role === value ? "secondary" : "outline"}
              onClick={() => setRole(value)}
              disabled={change.isPending}
            >
              {roles[value]}
            </Button>
          ))}
          <Button
            type="submit"
            size="sm"
            disabled={!accountId.trim() || change.isPending}
          >
            Save collaborator
          </Button>
        </div>
      </form>
      {change.error && (
        <p role="alert" className="text-sm text-destructive">
          {change.error instanceof ApiError
            ? change.error.message
            : "The collaborator change could not be saved."}
        </p>
      )}
    </section>
  );
}
