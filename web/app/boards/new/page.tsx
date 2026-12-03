"use client";

import { useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { UI_MESSAGES } from "@travel-board/shared";
import { BoardDetailsForm } from "@/components/board-details-form";
import { createBoard } from "@/lib/boards";
import { queryKeys } from "@/lib/queries";

export default function NewBoardPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const create = useMutation({
    mutationFn: createBoard,
    onSuccess: (board) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.myBoards });
      router.push(`/boards/${board.id}`);
    },
  });

  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-10">
      <header className="mb-8 space-y-2">
        <h1 className="text-3xl font-bold tracking-tight">New board</h1>
        <p className="text-sm text-muted-foreground">{UI_MESSAGES.BOARDS.NEW_TAGLINE}</p>
      </header>
      <BoardDetailsForm
        pending={create.isPending}
        error={create.error?.message}
        onSubmit={(values) => create.mutate(values)}
        onCancel={() => router.back()}
      />
    </main>
  );
}
