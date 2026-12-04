"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, Images, MessagesSquare, Pencil, Trash2, Users } from "lucide-react";
import { Bookmark, Home } from "@/components/ui/brand-icons";
import { UI_MESSAGES } from "@travel-board/shared";
import { copyBoard, deleteBoard, fetchBoard, isLocalUpload, toggleBoardLike, toggleBoardSave, uploadImage } from "@/lib/api";
import { isLocalCatalogPhoto } from "@/lib/catalog";
import { getAccessToken } from "@/lib/auth";
import { useSignedIn } from "@/hooks/use-signed-in";
import { updateBoard, type CreateBoardPayload } from "@/lib/boards";
import {
  applyBoardChange,
  itemMetadata,
  type BoardChangeEvent,
  type BoardDetail,
  type BoardItem,
  type BoardPresenceEvent,
} from "@/lib/board-types";
import { getBoardSocket } from "@/lib/socket";
import { queryKeys } from "@/lib/queries";
import { cn, initials } from "@/lib/utils";
import AnimatedLikeButton from "@/components/shadcn-space/button/button-20";
import EventCard from "@/components/shadcn-space/card/card-24";
import CalendarWithEvents from "@/components/shadcn-space/calendar/calendar-08";
import {
  AppleDock,
  AppleDockIcon,
} from "@/components/shadcn-space/apple-dock/apple-dock-01";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { BoardDetailsForm } from "./board-details-form";
import { BoardChat } from "./board-chat";
import { BoardMembers } from "./board-members";
import { BoardItinerary } from "./board-itinerary";
import { BoardReport } from "./board-report";
import { TravelMapButton } from "./travel-map";
import { TripDrive } from "./trip-drive";
import { TripJournal } from "./trip-journal";
import { SaveToBoardButton } from "./save-to-board";

/** Money of an expense block — falls back to the raw amount + code. */
function formatMoney(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${amount.toFixed(2)} ${currency}`;
  }
}

/**
 * Read-only preview of a typed block (booking / expense / checklist).
 * Typed metadata stays intact when editing generic item fields.
 */
function BlockPreview({ item }: { item: BoardItem }) {
  const reservation = itemMetadata(item, "RESERVATION");
  const expense = itemMetadata(item, "EXPENSE");
  const checklist = itemMetadata(item, "CHECKLIST");

  if (!reservation && !expense && !checklist) {
    return null;
  }

  return (
    <div className="mt-2 space-y-1 text-xs text-zinc-600 dark:text-zinc-300">
      {reservation ? (
        <p>
          <span className="font-medium">{UI_MESSAGES.BOARDS.BLOCK_BOOKING}</span>
          {reservation.provider ? ` · ${reservation.provider}` : ""}
          {reservation.from && reservation.to
            ? ` · ${reservation.from} → ${reservation.to}`
            : ""}
          {reservation.confirmation ? ` · #${reservation.confirmation}` : ""}
        </p>
      ) : null}
      {expense ? (
        <p>
          <span className="font-medium">{UI_MESSAGES.BOARDS.BLOCK_EXPENSE}</span>
          {typeof expense.amount === "number"
            ? ` · ${formatMoney(expense.amount, expense.currency)}`
            : ""}
          {expense.category ? ` · ${expense.category}` : ""}
        </p>
      ) : null}
      {checklist ? (
        <div>
          <span className="font-medium">{UI_MESSAGES.BOARDS.BLOCK_CHECKLIST}</span>
          <ul className="mt-1 space-y-0.5">
            {checklist.items.map((entry) => (
              <li
                key={entry.id}
                className={entry.done ? "line-through opacity-60" : undefined}
              >
                {entry.text}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

function ItemCard({ item }: { item: BoardItem }) {
  return (
    <div className="break-inside-avoid rounded-xl border border-zinc-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900">
      {item.imageUrl && (
        <div className="relative mb-2 aspect-video w-full overflow-hidden rounded-lg bg-zinc-100 dark:bg-zinc-800">
          <Image
            src={item.imageUrl}
            alt={item.title}
            fill
            sizes="(max-width: 640px) 90vw, 600px"
            className="object-cover"
          />
        </div>
      )}
      <h4 className="font-medium text-zinc-900 dark:text-zinc-50">
        {item.title}
      </h4>
      {(item.date || item.startTime) && (
        <p className="mt-1 text-xs text-zinc-400 dark:text-zinc-500">
          {[item.date, item.startTime].filter(Boolean).join(" · ")}
        </p>
      )}
      {item.description && (
        <p className="mt-1 text-sm leading-relaxed text-zinc-500 dark:text-zinc-400">
          {item.description}
        </p>
      )}
      <BlockPreview item={item} />
      {item.url && (
        <a
          href={item.url}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-2 inline-block text-sm font-medium text-emerald-600 hover:underline dark:text-emerald-400"
        >
          {item.url.replace(/^https?:\/\//, "").slice(0, 40)}
        </a>
      )}
    </div>
  );
}

function formatTripDate(iso: string | null): { month: string; day: string } | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return {
    month: date
      .toLocaleString("en-US", { month: "short" })
      .toUpperCase(),
    day: String(date.getDate()),
  };
}

export function BoardDetailView({
  initialBoard,
}: {
  initialBoard: BoardDetail;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const boardKey = useMemo(() => queryKeys.board(initialBoard.id), [initialBoard.id]);
  const signedIn = useSignedIn();

  // Board detail lives in the React Query cache; socket events, comments and
  // the like/save mutations all write through it, so every surface (stats row,
  // dock, cards) reads one source of truth.
  const { data: board } = useQuery({
    queryKey: boardKey,
    queryFn: () => fetchBoard(initialBoard.id),
    initialData: initialBoard,
  });

  /** Write-through cache setter (accepts a value or an updater function). */
  const setBoard = useCallback(
    (update: BoardDetail | ((prev: BoardDetail) => BoardDetail)) => {
      queryClient.setQueryData<BoardDetail>(boardKey, (prev) =>
        prev ? (typeof update === "function" ? update(prev) : update) : prev,
      );
    },
    [queryClient, boardKey],
  );

  const [joined, setJoined] = useState(false);
  const [editors, setEditors] = useState<string[]>([]);
  const [deleted, setDeleted] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [membersOpen, setMembersOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const editDetails = useMutation({
    mutationFn: (values: CreateBoardPayload) => updateBoard(board.id, {
      ...values,
      startDate: values.startDate ?? null,
      endDate: values.endDate ?? null,
    }),
    onSuccess: (updated) => {
      setBoard(updated);
      setDetailsOpen(false);
      void queryClient.invalidateQueries({ queryKey: queryKeys.myBoards });
    },
  });
  // Like/save/cover/delete are mutations that write through the cache, with an
  // optimistic flip on like/save and rollback if the request fails.
  const likeMutation = useMutation({
    mutationFn: () => toggleBoardLike(board.id),
    onMutate: () => {
      const previous = queryClient.getQueryData<BoardDetail>(boardKey);
      if (previous) {
        setBoard({
          ...previous,
          liked: !previous.liked,
          likeCount: Math.max(
            0,
            previous.likeCount + (previous.liked ? -1 : 1),
          ),
        });
      }
      return { previous };
    },
    onError: (_error, _vars, context) => {
      if (context?.previous) {
        setBoard(context.previous);
      }
    },
    onSuccess: (result) => {
      setBoard((prev) => ({
        ...prev,
        liked: result.liked,
        likeCount: result.likeCount,
      }));
    },
  });

  const saveMutation = useMutation({
    mutationFn: () => toggleBoardSave(board.id),
    onMutate: () => {
      const previous = queryClient.getQueryData<BoardDetail>(boardKey);
      if (previous) {
        setBoard({
          ...previous,
          saved: !previous.saved,
          saveCount: Math.max(
            0,
            previous.saveCount + (previous.saved ? -1 : 1),
          ),
        });
      }
      return { previous };
    },
    onError: (_error, _vars, context) => {
      if (context?.previous) {
        setBoard(context.previous);
      }
    },
    onSuccess: (result) => {
      setBoard((prev) => ({
        ...prev,
        saved: result.saved,
        saveCount: result.saveCount,
      }));
    },
  });

  const coverMutation = useMutation({
    mutationFn: async (file: File) => {
      const { url } = await uploadImage(file);
      await updateBoard(board.id, { coverImageUrl: url });
      return url;
    },
    onSuccess: (url) => {
      setBoard((prev) => ({ ...prev, coverImageUrl: url, coverCredit: null }));
      void queryClient.invalidateQueries({ queryKey: queryKeys.myBoards });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: () => deleteBoard(board.id),
    onSuccess: () => {
      setDeleted(true);
      void queryClient.invalidateQueries({ queryKey: queryKeys.myBoards });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.followingFeed,
      });
    },
  });

  // "Copy board" — non-members duplicate a public board into their own boards
  // (the copy starts private). Redirects to the fresh copy for editing.
  const copyMutation = useMutation({
    mutationFn: () => copyBoard(board.id),
    onSuccess: (copy) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.myBoards });
      router.push(`/boards/${copy.id}`);
    },
  });

  const handleCopy = () => {
    if (!getAccessToken()) {
      router.push("/login");
      return;
    }
    copyMutation.mutate();
  };

  const liked = board.liked;
  const likeCount = board.likeCount;
  const saved = board.saved;
  const saveCount = board.saveCount;
  const uploadingCover = coverMutation.isPending;

  useEffect(() => {
    if (!signedIn) return;
    let cancelled = false;
    let cleanup: (() => void) | undefined;

    getBoardSocket()
      .then((socket) => {
        if (cancelled) {
          return;
        }
        const join = () => {
          socket.timeout(5_000).emit(
            "board:join",
            { boardId: board.id },
            (error: Error | null, res?: { ok: boolean }) => {
              if (cancelled) return;
              setJoined(!error && Boolean(res?.ok));
              if (!error && res?.ok) {
                void queryClient.invalidateQueries({ queryKey: boardKey, exact: true });
              }
            },
          );
        };
        const disconnect = () => {
          setJoined(false);
          setEditors([]);
        };

        const onChange = (event: BoardChangeEvent) => {
          if (event.boardId !== board.id) return;
          if (event.type === "board:removed") {
            setDeleted(true);
            return;
          }
          if (
            event.type === "board:updated" ||
            event.type === "section:created" ||
            event.type === "items:removed" ||
            event.type === "items:moved" ||
            event.type === "item:moved"
          ) {
            void queryClient.invalidateQueries({ queryKey: boardKey });
            return;
          }
          setBoard((prev) => applyBoardChange(prev, event));
        };
        const onPresence = (payload: BoardPresenceEvent) => {
          if (payload.boardId === board.id) setEditors(payload.activeUserIds);
        };

        socket.on("board:change", onChange);
        socket.on("board:presence", onPresence);
        socket.on("connect", join);
        socket.on("disconnect", disconnect);
        if (socket.connected) join();
        cleanup = () => {
          if (socket.connected) socket.emit("board:leave", { boardId: board.id });
          socket.off("board:change", onChange);
          socket.off("board:presence", onPresence);
          socket.off("connect", join);
          socket.off("disconnect", disconnect);
        };
      })
      .catch(() => {
        // Not signed in (or socket rejected) — static view is fine.
      });

    return () => {
      cancelled = true;
      cleanup?.();
    };
  }, [boardKey, board.id, queryClient, setBoard, signedIn]);

  const handleLike = () => {
    // Optimistic flip lives inside the mutation; the animated button reflects
    // the cached board so it stays in sync with the stats row.
    likeMutation.mutate();
  };

  const handleSave = () => {
    saveMutation.mutate();
  };

  const handleDelete = () => {
    if (
      !window.confirm(
        "Are you sure you want to delete this board? This cannot be undone.",
      )
    ) {
      return;
    }
    deleteMutation.mutate();
  };

  const handleCoverUpload = useCallback(
    (file: File) => {
      coverMutation.mutate(file);
    },
    [coverMutation],
  );

  const tripStart = formatTripDate(board.startDate);
  const tripDays =
    board.startDate && board.endDate
      ? Math.max(
          1,
          Math.round(
            (new Date(board.endDate).getTime() -
              new Date(board.startDate).getTime()) /
              86_400_000,
          ) + 1,
        )
      : null;

  const calendarEvents = useMemo(() => {
    const events: {
      title: string;
      from: string;
      to: string;
      color: "teal" | "orange";
    }[] = [];
    if (board.startDate) {
      events.push({
        title: "Trip starts",
        from: board.startDate,
        to: board.startDate,
        color: "teal",
      });
    }
    if (board.endDate) {
      events.push({
        title: "Trip ends",
        from: board.endDate,
        to: board.endDate,
        color: "orange",
      });
    }
    return events;
  }, [board.startDate, board.endDate]);

  if (deleted) {
    return (
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-20 text-center">
        <h1 className="text-2xl font-semibold text-zinc-900 dark:text-zinc-50">
          This board was deleted
        </h1>
        <p className="mt-2 text-sm text-zinc-500 dark:text-zinc-400">
          It was removed by a collaborator while you were viewing it.
        </p>
      </main>
    );
  }

  const stats = [
    { label: "items", value: board.itemCount },
    { label: "likes", value: likeCount },
    { label: "saves", value: saveCount },
    { label: "members", value: board.memberCount },
  ];

  const showTripWidgets = Boolean(
    calendarEvents.length > 0 || board.boardType === "ITINERARY",
  );

  return (
    <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-8 pb-28">
      {board.archivedAt && (
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          <span className="font-medium">Archived trip</span>
          <span className="text-amber-800/80 dark:text-amber-200/80">
            It is hidden from Explore and public links. Choose “Active” in the
            board details to restore it.
          </span>
        </div>
      )}
      {/* Cover */}
      <div
        className="group relative h-56 w-full overflow-hidden rounded-2xl bg-gradient-to-br from-emerald-400 via-teal-500 to-cyan-600 sm:h-72"
        onDragOver={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          const file = e.dataTransfer.files[0];
          if (file && file.type.startsWith("image/")) {
            void handleCoverUpload(file);
          }
        }}
      >
          <Image
            src={board.coverImageUrl ?? "/board-cover.webp"}
            alt={board.coverImageUrl ? board.title : ""}
            fill
            priority
            sizes="(max-width: 1024px) 100vw, 896px"
            className="object-cover"
            unoptimized={Boolean(board.coverImageUrl && (isLocalCatalogPhoto(board.coverImageUrl) || isLocalUpload(board.coverImageUrl)))}
          />
        {/* Cover upload overlay */}
        {(board.role === "OWNER" || board.role === "EDITOR") && (
          <label
            className={`absolute inset-0 z-10 flex cursor-pointer items-center justify-center bg-black/0 transition-colors hover:bg-black/20 ${
              uploadingCover ? "pointer-events-none" : ""
            }`}
          >
            <span className="flex items-center gap-2 rounded-full bg-black/60 px-3 py-1.5 text-xs font-medium text-white opacity-0 backdrop-blur transition-opacity group-hover:opacity-100">
              <Images className="size-3.5" />
              {uploadingCover ? "Uploading…" : "Change cover"}
            </span>
            <input
              type="file"
              accept="image/*"
              className="hidden"
              disabled={uploadingCover}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleCoverUpload(file);
              }}
            />
          </label>
        )}
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/60 to-transparent p-4">
          <h1 className="text-2xl font-semibold text-white sm:text-3xl">
            {board.title}
          </h1>
          {board.destination && (
            <p className="text-sm text-white/80">{board.destination}</p>
          )}
        </div>
        <div className="absolute right-3 top-3 flex gap-2">
          {board.category ? (
            <span className="rounded-full bg-black/60 px-2.5 py-1 text-xs font-medium text-white backdrop-blur">
              {board.category.name}
            </span>
          ) : (
            board.boardType === "ITINERARY" && (
              <span className="rounded-full bg-black/60 px-2.5 py-1 text-xs font-medium text-white backdrop-blur">
                Itinerary
              </span>
            )
          )}
          {board.visibility === "PRIVATE" && (
            <span className="rounded-full bg-black/60 px-2.5 py-1 text-xs font-medium text-white backdrop-blur">
              Private
            </span>
          )}
        </div>
      </div>

      {board.coverCredit ? (
        <p className="mt-2 text-xs text-muted-foreground">
          Cover photo by <a className="underline" href={board.coverCredit.sourceUrl} target="_blank" rel="noreferrer">{board.coverCredit.attribution}</a>
          {" · "}<a className="underline" href={board.coverCredit.licenseUrl} target="_blank" rel="noreferrer">License</a>
        </p>
      ) : null}

      {/* Meta */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-full bg-zinc-200 text-xs font-semibold text-zinc-700 dark:bg-zinc-700 dark:text-zinc-200">
            {board.owner.avatarUrl ? (
              <Image
                src={board.owner.avatarUrl}
                alt={board.owner.name}
                width={36}
                height={36}
                className="h-full w-full object-cover"
              />
            ) : (
              initials(board.owner.name)
            )}
          </span>
          <div>
            <p className="text-sm font-medium text-zinc-900 dark:text-zinc-50">
              {board.owner.name}
            </p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {board.role
                ? UI_MESSAGES.BOARDS.yourRole(board.role)
                : UI_MESSAGES.BOARDS.PUBLIC_BOARD_LABEL}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-4 text-sm text-zinc-600 dark:text-zinc-300">
          {stats.map((s) => (
            <span key={s.label} className="text-center">
              <span className="block font-semibold">{s.value}</span>
              <span className="text-xs text-zinc-400 dark:text-zinc-500">
                {s.label}
              </span>
            </span>
          ))}
          <AnimatedLikeButton
            liked={liked}
            count={likeCount}
            onToggle={() => handleLike()}
            label={`Like ${board.title}`}
          />
        </div>
      </div>

      {/* Live indicator + copy feedback */}
      <div className="mt-4 flex min-h-6 flex-wrap items-center gap-2">
        {joined && (
          <>
            <span className="relative flex h-2.5 w-2.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" />
            </span>
            <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
              {editors.length > 0
                ? `Live · ${editors.length} ${editors.length === 1 ? "person" : "people"} viewing`
                : "Live"}
            </span>
          </>
        )}
        {copyMutation.isPending && (
          <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
            Copying board…
          </span>
        )}
        {copyMutation.isError && (
          <span role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
            {copyMutation.error.message}
          </span>
        )}
        {board.visibility === "PUBLIC" && board.role !== "OWNER" ? (
          <div className="ml-auto"><BoardReport key={board.id} boardId={board.id} /></div>
        ) : null}
      </div>

      {/* Description */}
      {board.description && (
        <p className="mt-2 leading-relaxed text-zinc-600 dark:text-zinc-300">
          {board.description}
        </p>
      )}

      {/* Trip at a glance: itinerary summary + calendar */}
      {showTripWidgets && (
        <div className="mt-8 grid gap-4 sm:grid-cols-2">
          <EventCard
            className="sm:max-w-none"
            category={board.boardType === "ITINERARY" ? "Itinerary" : "Collection"}
            title={board.destination ?? board.title}
            description={board.description ?? undefined}
            image={board.coverImageUrl ?? undefined}
            month={tripStart?.month}
            day={tripStart?.day}
            time={
              tripDays
                ? `${tripDays} ${tripDays === 1 ? "day" : "days"} · ${board.startDate ? new Date(board.startDate).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : ""}${board.endDate ? ` – ${new Date(board.endDate).toLocaleDateString("en-US", { month: "short", day: "numeric" })}` : ""}`
                : undefined
            }
            location={board.destination ?? undefined}
            attendees={[]}
            attendeeCount={board.memberCount}
            ctaLabel="Members"
          />
          <div className="rounded-2xl border border-border bg-card p-4">
            <CalendarWithEvents
              events={calendarEvents}
              initialDate={
                board.startDate ? new Date(board.startDate) : undefined
              }
            />
          </div>
        </div>
      )}

      <div className="mt-6 flex flex-wrap gap-2">
        {board.boardType === "ITINERARY" ? <TripJournal board={board} /> : null}
        {(board.role === "OWNER" || board.role === "EDITOR") && (
          <Button variant="outline" className="shadow-none" onClick={() => { editDetails.reset(); setDetailsOpen(true); }}>
            <Pencil aria-hidden /> Edit board
          </Button>
        )}
        {board.boardType === "ITINERARY" ? <TripDrive board={board} /> :
          board.sections.some((section) => section.items.some((item) => item.lat !== null && item.lng !== null)) && (
          <TravelMapButton
            title="Trip map"
            points={board.sections.flatMap((section) => section.items.flatMap((item) => (
              item.lat !== null && item.lng !== null ? [{
                id: item.id,
                name: item.title,
                latitude: item.lat,
                longitude: item.lng,
                href: item.placeCategory && item.placeId ? `/places/${encodeURIComponent(item.placeId)}` : undefined,
              }] : []
            )))}
          />
        )}
      </div>
      <Sheet open={detailsOpen} onOpenChange={(open) => { if (!editDetails.isPending) setDetailsOpen(open); }}>
        <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-5xl">
          <SheetHeader>
            <SheetTitle>Edit board</SheetTitle>
            <SheetDescription>Update the trip details and visibility.</SheetDescription>
          </SheetHeader>
          <div className="px-4 pb-5">
            <BoardDetailsForm
              initial={board}
              pending={editDetails.isPending}
              error={editDetails.error?.message}
              onSubmit={(values) => editDetails.mutate(values)}
              onCancel={() => setDetailsOpen(false)}
            />
          </div>
        </SheetContent>
      </Sheet>
      {board.role === "OWNER" || board.role === "EDITOR" ? (
        <BoardItinerary board={board} renderDetails={(item) => <BlockPreview item={item} />} />
      ) : board.sections.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-dashed border-zinc-300 py-16 text-center dark:border-zinc-700">
          <p className="text-zinc-500 dark:text-zinc-400">
            This board has no sections yet.
          </p>
        </div>
      ) : (
        <div className="mt-8 space-y-8">
          {board.sections.map((section) => (
            <section key={section.id}>
              <h2 className="mb-3 text-lg font-semibold text-zinc-900 dark:text-zinc-50">
                {section.title}
              </h2>
              {section.items.length === 0 ? (
                <p className="text-sm text-zinc-400 dark:text-zinc-500">
                  No items in this section.
                </p>
              ) : (
                <div className="columns-1 gap-4 sm:columns-2">
                  {section.items.map((item) => (
                    <div key={item.id} className="mb-4">
                      <ItemCard item={item} />
                      <div className="mt-2">
                        <SaveToBoardButton source={{ kind: "item", itemId: item.id, title: item.title }} variant="ghost" />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          ))}
        </div>
      )}

      <p className="mt-10 text-center text-xs text-zinc-400 dark:text-zinc-600">
        <Link href="/" className="underline">
          ← Back to explore
        </Link>
      </p>

      {/* Quick actions dock */}
      <div className="fixed bottom-5 left-1/2 z-40 -translate-x-1/2">
        <AppleDock iconMagnification={52} iconDistance={120}>
          <AppleDockIcon
            className="bg-sky-500/10 text-sky-500"
            aria-label="Back to explore"
            onClick={() => router.push("/")}
          >
            <Home className="size-5" />
          </AppleDockIcon>
          <AppleDockIcon
            className={cn(
              "bg-amber-400/10",
              saved ? "text-amber-400" : "text-amber-400/70",
            )}
            aria-label={saved ? "Unsave board" : "Save board"}
            onClick={() => void handleSave()}
          >
            <Bookmark
              className="size-5"
              fill={saved ? "currentColor" : "none"}
            />
          </AppleDockIcon>
          {!board.role && (
            <AppleDockIcon
              className="bg-rose-400/10 text-rose-400/80"
              aria-label="Copy board to my boards"
              onClick={() => void handleCopy()}
            >
              <Copy className="size-5" />
            </AppleDockIcon>
          )}
          {board.role && (
            <AppleDockIcon
              className={cn(
                "bg-teal-400/10",
                chatOpen ? "text-teal-400" : "text-teal-400/70",
              )}
              aria-label="Open trip chat"
              onClick={() => setChatOpen(true)}
            >
              <MessagesSquare className="size-5" />
            </AppleDockIcon>
          )}
          {board.role && (
            <AppleDockIcon
              className={cn(
                "bg-sky-400/10",
                membersOpen ? "text-sky-400" : "text-sky-400/70",
              )}
              aria-label="Board members"
              onClick={() => setMembersOpen(true)}
            >
              <Users className="size-5" />
            </AppleDockIcon>
          )}
          {board.role === "OWNER" && (
            <AppleDockIcon
              className="bg-red-500/10 text-red-500/70"
              aria-label="Delete board"
              onClick={() => void handleDelete()}
            >
              <Trash2 className="size-5" />
            </AppleDockIcon>
          )}
        </AppleDock>
      </div>

      {/* Board chat (board members only) */}
      <Sheet open={chatOpen} onOpenChange={setChatOpen}>
        <SheetContent side="right" className="p-0" showCloseButton={false}>

          <SheetTitle className="sr-only">Trip chat</SheetTitle>
          {board.role && (
            <BoardChat board={board} onClose={() => setChatOpen(false)} />
          )}
        </SheetContent>
      </Sheet>

      {/* Board members management */}
      <BoardMembers
        boardId={board.id}
        isOwner={board.role === "OWNER"}
        open={membersOpen}
        onOpenChange={setMembersOpen}
      />
    </main>
  );
}
