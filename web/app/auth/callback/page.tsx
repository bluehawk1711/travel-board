"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { notifyAuthChanged, refreshAccessToken } from "@/lib/auth";
import { authReturnPath, GOOGLE_RETURN_PATH_KEY } from "@/lib/auth-return";
import { UI_MESSAGES } from "@travel-board/shared";

/**
 * Target of the API's Google OAuth redirect (`FRONTEND_URL/auth/callback`).
 *
 * The API sets httpOnly cookies for both tokens and redirects *without* a
 * token in the URL (query strings leak into history, logs and Referer
 * headers). We exchange the refresh cookie for an access token, keep it in
 * memory only, and continue into the app.
 */
export default function AuthCallbackPage() {
  const router = useRouter();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;

    void refreshAccessToken().then((token) => {
      if (cancelled) return;
      const returnPath = authReturnPath(sessionStorage.getItem(GOOGLE_RETURN_PATH_KEY));
      sessionStorage.removeItem(GOOGLE_RETURN_PATH_KEY);
      if (!token) {
        setFailed(true);
        router.replace(`/login?next=${encodeURIComponent(returnPath)}`);
        return;
      }
      notifyAuthChanged("login");
      router.replace(returnPath);
    });

    return () => {
      cancelled = true;
    };
  }, [router]);

  return (
    <main className="flex flex-1 items-center justify-center">
      <p className="text-sm text-zinc-500 dark:text-zinc-400">
        {failed ? UI_MESSAGES.AUTH.GOOGLE_FAILED : UI_MESSAGES.AUTH.SIGNING_IN}
      </p>
    </main>
  );
}
