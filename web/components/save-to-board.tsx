"use client";

// The section-selection and submit-state flow is adapted from TravelPlanner's
// AddToItineraryDialog. Copyright (c) 2026 George Papadakis. MIT.
// See docs/THIRD_PARTY_NOTICES.md for the original notice and license.

import { useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown } from "lucide-react";
import { canEditBoard } from "@travel-board/shared";
import { Bookmark } from "@/components/ui/brand-icons";
import { useSignedIn } from "@/hooks/use-signed-in";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { ApiError, fetchBoard } from "@/lib/api";
import {
  createBoard,
  createBoardItem,
  createBoardSection,
  fetchMyBoards,
  saveBoardItem,
} from "@/lib/boards";
import { fetchCatalogPhotos, type CatalogPlace } from "@/lib/catalog";
import { queryKeys } from "@/lib/queries";

type Source =
  | { kind: "place"; place: CatalogPlace }
  | { kind: "item"; itemId: string; title: string };
type Status = "idle" | "submitting" | "error";

function TargetSelect({
  options,
  label,
  value,
  onChange,
  disabled,
}: {
  options: { id: string; title: string }[];
  label: string;
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
}) {
  const selected = options.find((option) => option.id === value);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          disabled={disabled}
          className="w-full justify-between shadow-none"
        >
          <span className="truncate">{selected?.title ?? label}</span>
          <ChevronDown aria-hidden className="text-muted-foreground" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        className="max-h-64 w-[var(--radix-dropdown-menu-trigger-width)] overflow-y-auto"
      >
        <DropdownMenuRadioGroup value={value} onValueChange={onChange}>
          {options.map((option) => (
            <DropdownMenuRadioItem key={option.id} value={option.id}>
              {option.title}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function SaveToBoardButton({
  source,
  variant = "outline",
  iconOnly = false,
  label,
  className,
}: {
  source: Source;
  variant?: "outline" | "ghost" | "brand";
  iconOnly?: boolean;
  /** Compact label for dense cards; defaults to “Save to board”. */
  label?: string;
  className?: string;
}) {
  const signedIn = useSignedIn();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [boardId, setBoardId] = useState("");
  const [sectionId, setSectionId] = useState("");
  const [newName, setNewName] = useState("");
  const [status, setStatus] = useState<Status>("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [added, setAdded] = useState<{
    boardId: string;
    section: string;
  } | null>(null);
  const boardList = useQuery({
    queryKey: queryKeys.myBoards,
    queryFn: fetchMyBoards,
    enabled: open && signedIn,
  });
  const board = useQuery({
    queryKey: queryKeys.board(boardId),
    queryFn: () => fetchBoard(boardId),
    enabled: open && signedIn && !!boardId && boardId !== "new",
  });
  const editableBoards = (boardList.data ?? []).filter(canEditBoard);
  const editable = canEditBoard(board.data);
  const selectedSection = board.data?.sections.find(
    (section) => section.id === sectionId,
  );
  const canSubmit =
    status !== "submitting" &&
    ((boardId === "new" && Boolean(newName.trim())) ||
      (editable &&
        (Boolean(selectedSection) || board.data?.sections.length === 0)));

  async function onConfirm() {
    if (!canSubmit) return;
    setStatus("submitting");
    setErrorMessage(null);
    try {
      const title = source.kind === "place" ? source.place.name : source.title;
      const target =
        boardId === "new"
          ? await createBoard({
              title: newName.trim(),
              boardType: "ITINERARY",
              visibility: "PRIVATE",
              destination:
                source.kind === "place" ? source.place.city.name : undefined,
            })
          : { id: boardId };
      const madeBoard = boardId === "new";
      if (madeBoard) {
        setBoardId(target.id);
        void queryClient.invalidateQueries({ queryKey: queryKeys.myBoards });
      }
      const section =
        selectedSection ??
        (await createBoardSection(target.id, {
          title: "Day 1",
          position: 0,
        }));
      setSectionId(section.id);
      if (!selectedSection)
        void queryClient.invalidateQueries({
          queryKey: queryKeys.board(target.id),
          exact: true,
        });

      if (source.kind === "place") {
        const { place } = source;
        const photos = place.providerReference ? [] : await fetchCatalogPhotos(place.id).catch(() => []);
        const photo = photos.find(({ primary, publicUrl }) => primary || publicUrl === place.primaryImageUrl);
        const position =
          (selectedSection?.items ?? []).reduce(
            (last, item) => Math.max(last, item.position),
            -1,
          ) + 1;
        await createBoardItem(target.id, {
          sectionId: section.id,
          type: "PLACE",
          title,
          position,
          placeId: place.id,
          placeCategory: place.category.slug,
          description: place.shortDescription,
          imageUrl: photo?.publicUrl,
          visit: {
            city: place.city.name || null, country: place.country.name || null,
            providerAttribution: place.attribution?.join(", ") ?? null,
            photoCredit: photo ? { sourceUrl: photo.sourceUrl, licenseUrl: photo.licenseUrl, attribution: photo.attribution } : null,
          },
          lat: place.latitude,
          lng: place.longitude,
        });
      } else {
        await saveBoardItem(source.itemId, target.id, section.id);
      }
      setAdded({ boardId: target.id, section: section.title });
      setStatus("idle");
      await queryClient.invalidateQueries({
        queryKey: queryKeys.board(target.id),
        exact: true,
      });
      void queryClient.invalidateQueries({ queryKey: queryKeys.myBoards });
    } catch (error) {
      setStatus("error");
      if (error instanceof ApiError && error.status === 403) {
        setErrorMessage(
          "You do not have permission to add items to this board.",
        );
      } else if (error instanceof ApiError && error.status === 404) {
        setErrorMessage("This board or section is no longer available.");
      } else {
        setErrorMessage(
          error instanceof ApiError
            ? error.message
            : "Could not save this item. Try again.",
        );
      }
    }
  }

  const title = source.kind === "place" ? source.place.name : source.title;
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (status === "submitting") return;
        if (next) {
          setBoardId("");
          setSectionId("");
          setNewName("");
          setStatus("idle");
          setAdded(null);
          setErrorMessage(null);
        }
        setOpen(next);
      }}
    >
      <SheetTrigger asChild>
        <Button
          variant={variant}
          size={iconOnly ? "icon-sm" : variant === "ghost" ? "sm" : "default"}
          aria-label={iconOnly ? "Save " + title + " to a board" : undefined}
          className={className ?? "shadow-none"}
        >
          <Bookmark aria-hidden /> {!iconOnly && (label ?? "Save to board")}
        </Button>
      </SheetTrigger>
      <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-md">
        <SheetHeader>
          <SheetTitle>Save to board</SheetTitle>
          <SheetDescription>{title}</SheetDescription>
        </SheetHeader>
        <div className="space-y-4 px-5 pb-6">
          {!signedIn ? (
            <Button asChild>
              <Link href="/login">Sign in to save</Link>
            </Button>
          ) : added ? (
            <div className="space-y-3" role="status">
              <p>Saved to {added.section}.</p>
              <Button asChild>
                <Link href={`/boards/${added.boardId}?editor=1`}>Open board</Link>
              </Button>
            </div>
          ) : boardList.isError && !boardList.data ? (
            <div role="alert" className="space-y-3">
              <p>Could not load your boards.</p>
              <Button
                variant="outline"
                onClick={() => void boardList.refetch()}
              >
                Try again
              </Button>
            </div>
          ) : (
            <>
              <TargetSelect
                label={
                  boardList.isPending ? "Loading boards…" : "Select a board"
                }
                options={[
                  ...editableBoards,
                  { id: "new", title: "Create a new board" },
                ]}
                value={boardId}
                disabled={status === "submitting"}
                onChange={(value) => {
                  setBoardId(value);
                  setSectionId("");
                  setErrorMessage(null);
                }}
              />
              {boardId === "new" && (
                <div className="space-y-2">
                  <Label htmlFor="save-board-name">Board name</Label>
                  <Input
                    id="save-board-name"
                    value={newName}
                    maxLength={120}
                    onChange={(event) => setNewName(event.target.value)}
                  />
                </div>
              )}
              {editable && !!board.data?.sections.length && (
                <TargetSelect
                  label="Select a section"
                  options={board.data.sections}
                  value={sectionId}
                  onChange={setSectionId}
                  disabled={status === "submitting"}
                />
              )}
              {boardId && boardId !== "new" && board.isPending && (
                <p role="status" className="text-sm">
                  Loading sections…
                </p>
              )}
              {board.isError && boardId && boardId !== "new" && (
                <p role="alert" className="text-sm text-destructive">
                  Could not load sections for this board.
                </p>
              )}
              {status === "error" && errorMessage && (
                <p role="alert" className="text-sm text-destructive">
                  {errorMessage}
                </p>
              )}
              <Button
                className="w-full"
                disabled={!canSubmit}
                onClick={() => void onConfirm()}
              >
                {status === "submitting" ? "Saving…" : "Save item"}
              </Button>
            </>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
