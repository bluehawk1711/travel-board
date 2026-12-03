"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useSignedIn } from "@/hooks/use-signed-in";
import { acceptBoardInvitation } from "@/lib/api";
import { queryKeys } from "@/lib/queries";
import { Button } from "@/components/ui/button";

const STORAGE_KEY = "outcasts.pending-board-invitation";

export default function BoardInvitePage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const signedIn = useSignedIn();
  const readLink = useRef(false);
  const [token, setToken] = useState<string | null | undefined>();

  useEffect(() => {
    if (readLink.current) return;
    readLink.current = true;
    const fromLink = new URLSearchParams(window.location.hash.slice(1)).get(
      "token",
    );
    const secret = fromLink ?? sessionStorage.getItem(STORAGE_KEY);
    const valid = secret && /^[a-f0-9]{64}$/.test(secret) ? secret : null;
    if (valid) sessionStorage.setItem(STORAGE_KEY, valid);
    if (fromLink)
      window.history.replaceState(null, "", window.location.pathname);
    queueMicrotask(() => setToken(valid));
  }, []);

  const accept = useMutation({
    mutationFn: acceptBoardInvitation,
    onSuccess: ({ boardId }) => {
      sessionStorage.removeItem(STORAGE_KEY);
      void queryClient.invalidateQueries({ queryKey: queryKeys.myBoards });
      router.replace(`/boards/${boardId}`);
    },
  });

  return (
    <main className="mx-auto w-full max-w-md flex-1 space-y-4 px-5 py-16">
      <h1 className="text-3xl font-bold tracking-tight">Board invitation</h1>
      {token === undefined ? (
        <p role="status" className="text-muted-foreground">
          Opening invitation…
        </p>
      ) : !token ? (
        <p className="text-muted-foreground">
          Open the invitation link from your email.
        </p>
      ) : !signedIn ? (
        <>
          <p className="text-muted-foreground">
            Use the account for the email address that received this invitation.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button asChild>
              <Link href="/login?next=%2Fboards%2Finvite">Sign in</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/signup?next=%2Fboards%2Finvite">Create account</Link>
            </Button>
          </div>
        </>
      ) : (
        <Button
          disabled={accept.isPending}
          onClick={() => accept.mutate(token)}
        >
          {accept.isPending ? "Joining…" : "Accept invitation"}
        </Button>
      )}
      {accept.error && (
        <p role="alert" className="text-sm text-destructive">
          {accept.error.message}
        </p>
      )}
    </main>
  );
}
