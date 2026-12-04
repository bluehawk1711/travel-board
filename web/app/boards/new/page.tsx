"use client";

import { useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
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
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-8">
      <header className="mb-8 space-y-2">
        <h1 className="text-3xl font-bold tracking-tight">Create new trip</h1>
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
