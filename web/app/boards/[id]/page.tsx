import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cookies } from "next/headers";
import { BoardDetailView } from "@/components/board-detail";
import { ApiError, fetchBoard } from "@/lib/api";
import { getCachedBoardMetadata } from "@/lib/cached";

// Cache Components: the board fetch streams at request time behind the
// segment's loading.tsx Suspense boundary; metadata streams with it.
// The metadata itself comes from the public cache (`use cache`) — only the
// fields every visitor may see are cached, never the viewer's role.

/** Cookie header forwarded to the API so it can authorize private boards. */
async function requestCookieHeader(): Promise<string> {
  const store = await cookies();
  return store
    .getAll()
    .map((cookie) => `${cookie.name}=${cookie.value}`)
    .join("; ");
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  // Public metadata only — a private board has none, and the fallback keeps
  // the title generic instead of leaking that the board exists.
  const metadata = await getCachedBoardMetadata(id);
  if (!metadata) {
    return { title: "Board" };
  }
  return {
    title: metadata.title,
    description: metadata.description ?? undefined,
  };
}

export default async function BoardPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  let board;
  try {
    board = await fetchBoard(id, await requestCookieHeader());
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      notFound();
    }
    throw error; // other failures land in app/error.tsx
  }

  return <BoardDetailView initialBoard={board} />;
}