import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cookies } from "next/headers";
import { cache } from "react";
import { BoardDetailView } from "@/components/board-detail";
import { BoardSessionDetail } from "@/components/board-session-detail";
import { ApiError, fetchBoard } from "@/lib/api";

// Cache Components: the board fetch streams at request time behind the
// segment's loading.tsx Suspense boundary; metadata streams with it.
const loadBoard = cache(fetchBoard);
export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  // Public metadata only — a private board has none, and the fallback keeps
  // the title generic instead of leaking that the board exists.
  const board = await loadBoard(id).catch(() => null);
  if (!board) {
    return { title: "Board" };
  }
  return {
    title: board.title,
    description: board.description ?? undefined,
    openGraph: board.coverImageUrl ? { images: [board.coverImageUrl] } : undefined,
  };
}

export default async function BoardPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const session = await cookies();
  const access = session.get("tb_access_token");
  let board;
  try {
    board = await loadBoard(id, access ? `${access.name}=${access.value}` : undefined);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      if (session.has("tb_auth")) return <BoardSessionDetail id={id} />;
      notFound();
    }
    throw error; // other failures land in app/error.tsx
  }

  if (!board.role && session.has("tb_auth")) {
    return <BoardSessionDetail id={id} fallback={board} />;
  }
  return <BoardDetailView initialBoard={board} />;
}
