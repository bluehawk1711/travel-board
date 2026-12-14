"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, CalendarDays, CheckCircle2, Copy, FileText, ListChecks, ListOrdered, Lock, Map, Megaphone, MoreHorizontal, Pencil, Trash2, Users, WalletCards } from "lucide-react";
import { Bookmark, Heart, LayoutGrid, MapPin, MessageSquare as MessagesSquare, Plus, Share2 } from "@/components/ui/brand-icons";
import { BOARD_READ_ONLY, canEditBoard, insertVisit, isDestination, tripStatus, visitingOrder, type VisitPlacement } from "@travel-board/shared";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useSignedIn } from "@/hooks/use-signed-in";
import { useWorkspaceTheme } from "@/hooks/use-workspace-theme";
import { ApiError, collaborationApi, copyBoard, deleteBoard, fetchBoard, fetchBoardMembers, toggleBoardLike, toggleBoardSave } from "@/lib/api";
import { applyBoardChange, itemMetadata, type BoardChangeEvent, type BoardDetail, type BoardItem, type BoardSection } from "@/lib/board-types";
import { moveBoardItem, updateBoard, updateCanvasPositions, type CanvasPositionPatch, type CreateBoardPayload } from "@/lib/boards";
import type { CatalogPlace } from "@/lib/catalog";
import { queryKeys, useMe } from "@/lib/queries";
import { getBoardSocket } from "@/lib/socket";
import { cn, initials } from "@/lib/utils";
import { BoardChat } from "./board-chat";
import { BoardChecklists } from "./board-checklists";
import { BoardAnnouncements } from "./board-announcements";
import { BoardNotes } from "./board-notes";
import { BoardDetailsForm } from "./board-details-form";
import { BoardItinerary } from "./board-itinerary";
import { BoardMembers } from "./board-members";
import { BoardReport } from "./board-report";
import { SaveToBoardButton } from "./save-to-board";
import { TripJournal } from "./trip-journal";
import { AddDaySheet, AddDestinationSheet, TripRecommendations, VisitDetailsSheet } from "./travel-workspace/destinations";
import { VisitingList } from "./travel-workspace/visiting-list";
import { DesktopTripDays, DesktopVisitInspector, TripOverview } from "./travel-workspace/trip-overview";
import { PhotoAttribution, WorkspacePhoto, WorkspaceEmpty, WorkspaceLoading, actionClass, formatWorkspaceDate, panelClass } from "./travel-workspace/workspace-ui";

const SpatialBoard = dynamic(() => import("./travel-workspace/spatial-board"), { ssr: false, loading: () => <WorkspaceLoading label="Opening the spatial board" /> });
const BudgetWorkspace = dynamic(() => import("./travel-workspace/budget-workspace"), { loading: () => <WorkspaceLoading label="Loading budget" /> });
const ItineraryWorkspace = dynamic(() => import("./travel-workspace/itinerary-workspace"), { loading: () => <WorkspaceLoading label="Loading itinerary" /> });
const TripMapWorkspace = dynamic(() => import("./travel-workspace/trip-map-workspace"), { ssr: false, loading: () => <WorkspaceLoading label="Opening the map" /> });

const workspaces = [
  { id: "board", label: "Board", icon: LayoutGrid },
  { id: "itinerary", label: "Itinerary", icon: CalendarDays },
  { id: "budget", label: "Budget", icon: WalletCards },
  { id: "map", label: "Map", icon: Map },
] as const;
type Workspace = (typeof workspaces)[number]["id"];
type Panel =
  | { name: "add"; dayId: string | null; place?: CatalogPlace }
  | { name: "visit"; itemId: string }
  | { name: "day" | "share" | "details" | "chat" | "members" | "complete" | "checklist" | "announcements" | "notes" };

function previewMove(board: BoardDetail, item: BoardItem, placement: VisitPlacement): BoardDetail {
  const initial = board.sections;
  const unscheduled = initial.find((section) => section.isUnscheduled);
  const target = placement.sectionId ?? unscheduled?.id ?? "pending-unscheduled";
  const sections: BoardSection[] = target === "pending-unscheduled" ? [...initial, {
    id: target, isUnscheduled: true, title: "Unscheduled", position: 100_001, items: [], boardId: board.id,
    color: null, canvasX: null, canvasY: null, canvasW: null, canvasH: null, createdAt: "",
  }] : initial;
  return {
    ...board,
    sections: sections.map((section) => {
      if (section.id === target) {
        return { ...section, items: insertVisit(section.items, { ...item, sectionId: section.id }, placement.beforeId) ?? section.items };
      }
      if (section.id !== item.sectionId) return section;
      return { ...section, items: section.items.filter((stop) => stop.id !== item.id).map((stop, position) => ({ ...stop, position })) };
    }),
  };
}

function PlanOption({ icon, title, copy, destructive = false, onSelect }: { icon: ReactNode; title: string; copy: string; destructive?: boolean; onSelect: () => void }) {
  return (
    <DropdownMenuItem onSelect={onSelect} className={`gap-2.5 rounded-xl p-2 ${destructive ? "text-destructive focus:text-destructive" : ""}`}>
      <span className={`grid size-8 shrink-0 place-items-center rounded-full ${destructive ? "bg-destructive/10" : "bg-muted"} [&>svg]:size-4`}>{icon}</span>
      <span className="min-w-0"><span className="block text-[13px] font-semibold leading-tight">{title}</span><span className="mt-0.5 block text-[10px] font-normal leading-tight text-muted-foreground">{copy}</span></span>
    </DropdownMenuItem>
  );
}

function TypedBlock({ item }: { item: BoardItem }) {
  const reservation = itemMetadata(item, "RESERVATION");
  const expense = itemMetadata(item, "EXPENSE");
  const checklist = itemMetadata(item, "CHECKLIST");
  if (!reservation && !expense && !checklist) return null;
  return <div className="space-y-1 text-xs text-muted-foreground">
    {reservation && <p>{["Booking", reservation.provider, reservation.confirmation, reservation.from, reservation.to].filter(Boolean).join(" · ")}</p>}
    {expense && <p>{["Expense", expense.amount === null ? null : expense.amount + " " + expense.currency, expense.category].filter(Boolean).join(" · ")}</p>}
    {checklist && <ul>{checklist.items.map((entry) => <li key={entry.id} className={entry.done ? "line-through" : ""}>{entry.text}</li>)}</ul>}
  </div>;
}

export function BoardDetailView({ initialBoard }: { initialBoard: BoardDetail }) {
  useWorkspaceTheme();
  const router = useRouter();
  const params = useSearchParams();
  const client = useQueryClient();
  const signedIn = useSignedIn();
  const { data: profile } = useMe();
  const key = useMemo(() => queryKeys.board(initialBoard.id), [initialBoard.id]);
  const { data: board, error: boardError } = useQuery({ queryKey: key, queryFn: () => fetchBoard(initialBoard.id), initialData: initialBoard, retry: false });
  const tab = workspaces.find((workspace) => workspace.id === params.get("tab"))?.id ?? "board";
  const editable = canEditBoard(board);
  const admin = board.role === "OWNER";
  const [panel, setPanel] = useState<Panel>();
  const [selectedVisitId, setSelectedVisitId] = useState<string>();
  const [heroPassed, setHeroPassed] = useState(false);
  const hero = useRef<HTMLElement>(null);
  const [deleted, setDeleted] = useState(false);
  const [focusedId, setFocused] = useState<string | null>(null);
  const [mapOrigin, setMapOrigin] = useState("map");
  const [moving, setMoving] = useState<{ item: BoardItem; placement: VisitPlacement }>();
  const movePending = useRef(false);
  const [moveError, setMoveError] = useState("");
  const [shareFeedback, setShareFeedback] = useState("");
  const pendingBoard = moving ? previewMove(board, moving.item, moving.placement) : board;
  const identity = useQuery({
    queryKey: queryKeys.boardMembers(board.id), queryFn: () => fetchBoardMembers(board.id), enabled: Boolean(board.role && signedIn),
  });
  const travelers = identity.data?.map((entry) => entry.user) ?? [board.owner];
  const currentItem = panel?.name === "visit"
    ? pendingBoard.sections.flatMap((section) => section.items).find(({ id }) => id === panel.itemId) : null;
  const inspected = pendingBoard.sections.flatMap(({ items }) => items).find(({ id }) => id === selectedVisitId)
    ?? visitingOrder(pendingBoard.sections)[0]?.item;
  const openVisit = useCallback((itemId: string) => { setSelectedVisitId(itemId); setPanel({ name: "visit", itemId }); }, []);
  const addDestination = useCallback((dayId: string | null = null) => setPanel({ name: "add", dayId }), []);

  useEffect(() => {
    if (!hero.current) return;
    const observer = new IntersectionObserver(([entry]) => setHeroPassed(!entry.isIntersecting && entry.boundingClientRect.bottom <= (entry.rootBounds?.top ?? 110)), { rootMargin: "-110px 0px 0px" });
    observer.observe(hero.current);
    return () => observer.disconnect();
  }, []);

  const refresh = useCallback(async () => {
    await client.invalidateQueries({ queryKey: key });
  }, [client, key]);
  const apply = useCallback((event: Omit<BoardChangeEvent, "boardId" | "actorId" | "at">) => {
    client.setQueryData<BoardDetail>(key, (current) => current && applyBoardChange(current, {
      ...event, boardId: initialBoard.id, actorId: "", at: new Date().toISOString(),
    }));
  }, [client, initialBoard.id, key]);

  useEffect(() => {
    if (!signedIn) return;
    let disposed = false;
    let cleanup: (() => void) | undefined;
    void getBoardSocket().then((socket) => {
      if (disposed) return;
      function join() {
        socket.timeout(5000).emit("board:join", { boardId: initialBoard.id }, (error: Error | null, response?: { ok: boolean }) => {
          if (!disposed && !error && response?.ok) void refresh();
        });
      }
      function changed(event: BoardChangeEvent) {
        if (event.boardId !== initialBoard.id) return;
        if (event.type === "board:removed") { setDeleted(true); return; }
        if (event.type === "budget:changed") {
          void client.invalidateQueries({ queryKey: queryKeys.boardBudget(initialBoard.id) });
          void client.invalidateQueries({ queryKey: queryKeys.boardItinerary(initialBoard.id) });
          return;
        }
        if (event.type === "itinerary:changed") {
          void client.invalidateQueries({ queryKey: queryKeys.boardItinerary(initialBoard.id) });
          return;
        }
        if (event.type === "checklist:changed") {
          void client.invalidateQueries({ queryKey: queryKeys.boardChecklists(initialBoard.id) });
          return;
        }
        if (event.type === "announcement:changed") {
          void client.invalidateQueries({ queryKey: queryKeys.boardAnnouncements(initialBoard.id) });
          return;
        }
        if (event.type === "note:changed") {
          void client.invalidateQueries({ queryKey: queryKeys.boardNotes(initialBoard.id) });
          return;
        }
        if (["board:updated", "section:created", "item:moved", "items:moved", "items:removed"].includes(event.type)) {
          void refresh();
        } else {
          apply(event);
          if (event.type !== "canvas:nodes") void client.invalidateQueries({ queryKey: queryKeys.boardItinerary(initialBoard.id) });
        }
      }
      socket.on("connect", join);
      socket.on("board:change", changed);
      if (socket.connected) join();
      cleanup = () => {
        if (socket.connected) socket.emit("board:leave", { boardId: initialBoard.id });
        socket.off("connect", join);
        socket.off("board:change", changed);
      };
    }).catch(() => {});
    return () => { disposed = true; cleanup?.(); };
  }, [apply, client, initialBoard.id, refresh, signedIn]);

  function chooseTab(value: Workspace) {
    const url = new URL(window.location.href);
    url.searchParams.set("tab", value);
    window.history.replaceState(null, "", url);
  }

  async function move(item: BoardItem, placement: VisitPlacement) {
    if (movePending.current) return;
    movePending.current = true;
    setMoveError("");
    setMoving({ item, placement });
    try {
      await moveBoardItem(item.id, { ...placement, expectedSectionId: item.sectionId, expectedPosition: item.position });
      await refresh();
    } catch (failure) {
      setMoving(undefined);
      setMoveError(failure instanceof Error ? failure.message : "Could not move the destination.");
      await refresh();
      throw failure;
    } finally {
      setMoving(undefined);
      movePending.current = false;
    }
  }

  const saveLayout = useCallback(async (positions: CanvasPositionPatch[]) => {
    try {
      const { items } = await updateCanvasPositions(initialBoard.id, positions);
      apply({ type: "canvas:nodes", items });
    } catch (failure) {
      await refresh();
      throw failure;
    }
  }, [apply, initialBoard.id, refresh]);

  const social = useMutation({
    mutationFn: async (action: "like" | "save") => action === "like" ? toggleBoardLike(board.id) : toggleBoardSave(board.id),
    onSuccess: (fields) => client.setQueryData<BoardDetail>(key, (current) => current && { ...current, ...fields }),
  });
  const details = useMutation({
    mutationFn: (values: CreateBoardPayload) => updateBoard(board.id, {
      ...values, startDate: values.startDate ?? null, endDate: values.endDate ?? null,
    }),
    onSuccess: (value) => { client.setQueryData(key, value); setPanel(undefined); void refresh(); },
  });
  const duplicate = useMutation({
    mutationFn: () => copyBoard(board.id),
    onSuccess: (duplicate) => { void client.invalidateQueries({ queryKey: queryKeys.myBoards }); router.push("/boards/" + duplicate.id + "?editor=1"); },
  });
  const removal = useMutation({ mutationFn: () => deleteBoard(board.id), onSuccess: () => {
    setDeleted(true);
    void client.invalidateQueries({ queryKey: queryKeys.myBoards });
  } });
  const completion = useMutation({ mutationFn: () => collaborationApi.completeBoard(board.id), onSuccess: ({ completedAt }) => {
    client.setQueryData<BoardDetail>(key, (current) => current && { ...current, completedAt });
    setPanel(undefined);
    void refresh();
    void client.invalidateQueries({ queryKey: queryKeys.myBoards });
  } });
  const signIn = () => router.push("/login?next=" + encodeURIComponent("/boards/" + board.id));
  const protectedAction = (action: () => void) => { if (signedIn) action(); else signIn(); };
  const status = board.completedAt ? "Completed" : board.archivedAt ? "Archived" : tripStatus(board.startDate, board.endDate);
  const dateLabel = [formatWorkspaceDate(board.startDate, { month: "short", day: "numeric" }),
    board.endDate !== board.startDate ? formatWorkspaceDate(board.endDate, { month: "short", day: "numeric", year: "numeric" }) : null].filter(Boolean).join(" – ");
  const urlPath = "/boards/" + board.id;
  const onSaved = () => { setPanel(undefined); void refresh(); };

  if (deleted || boardError instanceof ApiError && boardError.status === 404) {
    return <main className="mx-auto max-w-xl px-4 py-12"><WorkspaceEmpty icon={<LayoutGrid />} title={deleted ? "This board was deleted" : "Board unavailable"}
      action={<Button asChild variant="outline"><Link href="/boards">My boards</Link></Button>} /></main>;
  }

  return (
    <main data-travel-workspace className="mx-auto w-full max-w-[100rem] flex-1 px-3 pb-14 pt-3 sm:px-6 sm:pt-5 xl:px-8">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <Button variant="ghost" size="sm" asChild><Link href={board.role ? "/boards" : "/"}><ArrowLeft /> {board.role ? "My boards" : "Explore"}</Link></Button>
        <div className="flex flex-wrap items-center gap-1.5">
          <Button type="button" size="icon-sm" variant="ghost" aria-label={board.liked ? "Unlike board" : "Like board"} aria-pressed={board.liked} disabled={social.isPending} onClick={() => protectedAction(() => social.mutate("like"))}><Heart fill={board.liked ? "currentColor" : "none"} /></Button>
          <Button type="button" size="icon-sm" variant="ghost" aria-label={board.saved ? "Unsave board" : "Save board"} aria-pressed={board.saved} disabled={social.isPending} onClick={() => protectedAction(() => social.mutate("save"))}><Bookmark fill={board.saved ? "currentColor" : "none"} /></Button>
          {board.role && <Button type="button" variant="ghost" size="icon-sm" aria-label="Trip chat" onClick={() => setPanel({ name: "chat" })}><MessagesSquare /></Button>}
          <Button type="button" variant="outline" size="sm" onClick={() => { setShareFeedback(""); setPanel({ name: "share" }); }}><Share2 /> Share</Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild><Button type="button" variant="outline" size="icon-sm" aria-label="Trip options"><MoreHorizontal /></Button></DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-72 rounded-[20px] p-2">
              <DropdownMenuLabel className="px-2 pb-1 pt-1 text-[10px] font-bold uppercase tracking-[0.16em] text-muted-foreground">Plan options</DropdownMenuLabel>
              {editable && <PlanOption icon={<Pencil />} title="Edit trip" copy="Cover, dates and the plan details" onSelect={() => { details.reset(); setPanel({ name: "details" }); }} />}
              {board.role && <PlanOption icon={<Users />} title="Travelers" copy="Invite people and manage roles" onSelect={() => setPanel({ name: "members" })} />}
              {board.role && <PlanOption icon={<ListChecks />} title="Board checklist" copy="Shared and personal lists" onSelect={() => setPanel({ name: "checklist" })} />}
              {board.role && <PlanOption icon={<Megaphone />} title="Announcements" copy="Pin an update for the group" onSelect={() => setPanel({ name: "announcements" })} />}
              {board.role && <PlanOption icon={<FileText />} title="Board notes" copy="Ideas, links and reminders" onSelect={() => setPanel({ name: "notes" })} />}
              <DropdownMenuSeparator className="my-1.5" />
              <PlanOption icon={<Copy />} title="Duplicate trip" copy="Start a fresh copy of this plan" onSelect={() => protectedAction(() => duplicate.mutate())} />
              {admin && !board.completedAt && <PlanOption icon={<CheckCircle2 />} title="Complete trip" copy="Make the board read-only" onSelect={() => { completion.reset(); setPanel({ name: "complete" }); }} />}
              {admin && <PlanOption destructive icon={<Trash2 />} title="Delete trip" copy="Permanently remove this board" onSelect={() => {
                if (window.confirm("Delete this trip and its contents?")) removal.mutate();
              }} />}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      {board.completedAt && <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-muted/50 px-4 py-2.5">
        <p className="flex items-center gap-2 text-sm"><Lock aria-hidden className="size-4 shrink-0" />{BOARD_READ_ONLY}</p>
        <Button size="sm" variant="outline" disabled={duplicate.isPending} onClick={() => protectedAction(() => duplicate.mutate())}><Copy /> Duplicate trip</Button>
      </div>}
      {(social.error || duplicate.error || removal.error || boardError) && <p role="alert" className="mb-3 text-sm text-destructive">{(social.error || duplicate.error || removal.error || boardError)?.message}</p>}
      <header ref={hero} className="relative isolate flex min-h-[242px] items-end overflow-hidden rounded-3xl bg-[#1a3a2c] p-4 text-white sm:min-h-[320px] sm:p-7 xl:min-h-[356px]">
        <WorkspacePhoto src={board.coverImageUrl ?? "/board-cover.webp"} sizes="(max-width: 768px) 100vw, 96vw" eager />
        <div className="absolute inset-0 bg-linear-to-t from-black/92 via-black/50 to-black/10 sm:bg-linear-to-r sm:from-black/83 sm:via-black/45 sm:to-black/15" />
        <div className="relative z-10 w-full space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            {board.destination && <p className="flex items-center gap-1.5 text-sm font-semibold text-white/90"><MapPin className="size-4" />{board.destination}</p>}
            <span className="rounded-full bg-[#b7f633] px-2.5 py-1 text-[11px] font-bold text-[#131f00]">{status}</span>
            {board.visibility === "PRIVATE" && !board.archivedAt && <span className="flex items-center gap-1 rounded-full bg-black/50 px-2.5 py-1 text-xs"><Lock className="size-3" />Private</span>}
          </div>
          <h1 className="max-w-4xl break-words text-[2.05rem] font-bold leading-tight tracking-[-0.05em] sm:text-5xl lg:text-[3.3rem]">{board.title}</h1>
          {board.description && <p className="line-clamp-3 max-w-2xl text-sm leading-relaxed text-white/90 sm:line-clamp-2">{board.description}</p>}
          <div className="flex flex-wrap items-center gap-2.5 pr-9 pt-1.5 text-xs font-semibold text-white/95 sm:gap-4 sm:text-sm">
            <span className="flex items-center gap-1.5"><CalendarDays className="size-4" /> {dateLabel || "Dates open"}</span>
            {board.role ? <Button type="button" variant="ghost" size="sm" className="gap-1.5 text-white hover:bg-black/40 hover:text-white" onClick={() => setPanel({ name: "members" })} aria-label="Manage travelers">
              <span className="flex -space-x-1.5">{travelers.slice(0, 4).map((person) => <Avatar key={person.id} className="size-6 border border-white/65 text-[9px]"><AvatarImage src={person.avatarUrl ?? undefined} /><AvatarFallback className="bg-[#254c39] text-white">{initials(person.name)}</AvatarFallback></Avatar>)}</span>
              {board.memberCount} {board.memberCount === 1 ? "traveler" : "travelers"}
            </Button> : <Link href={"/u/" + board.owner.id} className="flex items-center gap-2 underline-offset-4 hover:underline">
              <Avatar className="size-6 text-[9px]"><AvatarImage src={board.owner.avatarUrl ?? undefined} /><AvatarFallback>{initials(board.owner.name)}</AvatarFallback></Avatar>{board.owner.name}
            </Link>}
            {editable && <Button type="button" size="sm" variant="ghost" className="border border-white/40 bg-black/25 text-white hover:bg-black/45 hover:text-white" onClick={() => { details.reset(); setPanel({ name: "details" }); }}><Pencil /> Edit trip</Button>}
          </div>
        </div>
        <div className="absolute bottom-4 right-4 z-20 sm:bottom-6 sm:right-6"><PhotoAttribution credit={board.coverCredit} overlay /></div>
      </header>
      <TripOverview board={pendingBoard} onBudget={() => chooseTab("budget")} />
      {board.role && <BoardAnnouncements boardId={board.id} viewerId={profile?.id} editable={editable}
        completed={Boolean(board.completedAt)} open={panel?.name === "announcements"}
        onOpenChange={(open) => setPanel(open ? { name: "announcements" } : undefined)} />}
      {board.role && <BoardNotes boardId={board.id} viewerId={profile?.id} editable={editable}
        completed={Boolean(board.completedAt)} sections={board.sections} open={panel?.name === "notes"}
        onOpenChange={(open) => setPanel(open ? { name: "notes" } : undefined)} />}
      <Tabs value={tab} onValueChange={(value) => chooseTab(value as Workspace)} className="mt-3 gap-4">
        <div className="sticky top-[110px] z-30 flex items-center justify-between gap-2 border-b bg-background/95 py-2 backdrop-blur lg:top-[57px]">
          {heroPassed && <span className="hidden min-w-0 truncate font-semibold xl:block">{board.title}</span>}
          <TabsList aria-label="Travel workspace" className="grid h-11! w-full max-w-[29rem] grid-cols-4 rounded-full bg-muted/70 p-1">
            {workspaces.map(({ id, label, icon: Icon }) => <TabsTrigger key={id} value={id} className="gap-1 rounded-full px-1 text-xs sm:px-3 sm:text-sm data-[state=active]:bg-[#1a3a2c] data-[state=active]:text-white dark:data-[state=active]:bg-[#b7f633] dark:data-[state=active]:text-black">
              <Icon className="size-4" aria-hidden />{label}
            </TabsTrigger>)}
          </TabsList>
          {editable && (tab === "itinerary" || tab === "map") && <Button className={cn(actionClass, "hidden md:inline-flex")} onClick={() => addDestination()}><Plus /> Add destination</Button>}
        </div>
        <TabsContent value="board" className="space-y-4">
          <div className="grid min-w-0 gap-3 xl:grid-cols-[minmax(0,13rem)_minmax(0,1fr)_minmax(0,15.5rem)] 2xl:grid-cols-[minmax(0,15rem)_minmax(0,1fr)_minmax(0,17rem)]">
            <DesktopTripDays board={pendingBoard} />
            <SpatialBoard board={pendingBoard} viewerId={profile?.id} editable={editable} onOpen={openVisit} onSelect={setSelectedVisitId} onAdd={addDestination} onCommit={saveLayout} />
            <DesktopVisitInspector board={pendingBoard} selected={inspected} onOpen={openVisit} />
          </div>
          {moveError && <p role="alert" className="rounded-xl border border-destructive/30 p-3 text-sm text-destructive">{moveError}</p>}
          <VisitingList board={pendingBoard} editable={editable} busy={Boolean(moving)} onOpen={openVisit} onAdd={addDestination}
            onMove={(item, placement) => void move(item, placement).catch(() => {})} onDay={() => setPanel({ name: "day" })} />
          {editable && <TripRecommendations board={board} onPick={(place) => setPanel({ name: "add", dayId: null, place })} />}
          {!board.role && <div className="flex flex-wrap gap-2"><BoardReport boardId={board.id} /></div>}
        </TabsContent>
        <TabsContent value="itinerary">
          <ItineraryWorkspace board={board} onVisit={openVisit} legacy={editable ? <details className={panelClass + " p-4"}>
            <summary className="cursor-pointer font-semibold">Manage days and board items</summary>
            <BoardItinerary board={board} renderDetails={(item) => <TypedBlock item={item} />} />
            <div className="mt-3"><TripJournal board={board} /></div>
          </details> : board.sections.some((section) => section.items.some((item) => !isDestination(item))) && <div className={panelClass + " space-y-3 p-4"}>
            <h2 className="flex items-center gap-2 font-semibold"><ListOrdered className="size-4" /> Board items</h2>
            {board.sections.flatMap((section) => section.items.filter((item) => !isDestination(item))).map((item) => <div key={item.id} className="border-t pt-3">
              <p className="font-medium">{item.title}</p>{item.description && <p className="text-sm text-muted-foreground">{item.description}</p>}
              {item.imageUrl && <div className="relative mt-2 aspect-video w-full max-w-xs overflow-hidden rounded-xl"><WorkspacePhoto src={item.imageUrl} sizes="320px" /></div>}
              {item.type === "LINK" && item.url && /^https?:\/\//i.test(item.url) && <a href={item.url} rel="noreferrer" target="_blank" className="text-sm underline">Open link</a>}
              <TypedBlock item={item} />
              <SaveToBoardButton source={{ kind: "item", itemId: item.id, title: item.title }} variant="ghost" />
            </div>)}
          </div>} />
        </TabsContent>
        <TabsContent value="budget"><BudgetWorkspace board={board} /></TabsContent>
        <TabsContent value="map"><TripMapWorkspace key={mapOrigin} board={pendingBoard} focusedId={focusedId} onFocus={setFocused} onVisit={openVisit} /></TabsContent>
      </Tabs>
      {panel?.name === "add" && editable && <AddDestinationSheet board={board} dayId={panel.dayId} place={panel.place} onClose={() => setPanel(undefined)} onSaved={onSaved} />}
      {panel?.name === "day" && editable && <AddDaySheet board={board} onClose={() => setPanel(undefined)} onSaved={() => setPanel(undefined)} />}
      {currentItem && <VisitDetailsSheet board={board} item={currentItem} editable={editable} onMove={move}
        onClose={() => setPanel(undefined)} onSaved={onSaved} onMap={() => { setFocused(currentItem.id); setMapOrigin(currentItem.id); chooseTab("map"); setPanel(undefined); }} />}
      {panel?.name === "details" && editable && <Sheet open onOpenChange={(open) => { if (!open && !details.isPending) setPanel(undefined); }}>
        <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-5xl">
          <SheetHeader><SheetTitle>Edit trip</SheetTitle><SheetDescription>Update the trip details and dates.</SheetDescription></SheetHeader>
          <div className="px-4 pb-5"><BoardDetailsForm initial={board} pending={details.isPending} error={details.error?.message}
            onSubmit={(values) => details.mutate(values)} onCancel={() => setPanel(undefined)} /></div>
        </SheetContent>
      </Sheet>}
      {panel?.name === "complete" && admin && !board.completedAt && <Sheet open onOpenChange={(open) => { if (!open && !completion.isPending) setPanel(undefined); }}>
        <SheetContent className="w-full sm:max-w-md">
          <SheetHeader><SheetTitle>Complete this trip?</SheetTitle><SheetDescription>The board, itinerary and budget will become read-only. Travelers can keep chatting or duplicate the board to continue planning.</SheetDescription></SheetHeader>
          <div className="space-y-3 px-4">
            {completion.error && <p role="alert" className="text-sm text-destructive">{completion.error.message}</p>}
            <div className="flex gap-2">
              <Button variant="outline" disabled={completion.isPending} onClick={() => setPanel(undefined)}>Cancel</Button>
              <Button disabled={completion.isPending} onClick={() => completion.mutate()}>{completion.isPending ? "Completing…" : "Complete trip"}</Button>
            </div>
          </div>
        </SheetContent>
      </Sheet>}
      {panel?.name === "share" && <Sheet open onOpenChange={(open) => { if (!open) setPanel(undefined); }}>
        <SheetContent className="w-full sm:max-w-md">
          <SheetHeader><SheetTitle>Share trip</SheetTitle><SheetDescription>{board.visibility === "PRIVATE" ? "Invited travelers can open this trip." : "Share a link to this travel board."}</SheetDescription></SheetHeader>
          <div className="space-y-3 px-4">
            <Input aria-label="Trip link" readOnly value={new URL(urlPath, window.location.origin).href} onFocus={(event) => event.target.select()} />
            <Button className={actionClass} onClick={() => void navigator.clipboard.writeText(new URL(urlPath, window.location.origin).href)
              .then(() => setShareFeedback("Copied"), () => setShareFeedback("Select the link to copy it."))}>Copy trip link</Button>
            {shareFeedback && <p role="status" className="text-sm">{shareFeedback}</p>}
            {board.role && <Button asChild variant="outline"><Link href={urlPath + "/presentation"}>Itinerary presentation</Link></Button>}
          </div>
        </SheetContent>
      </Sheet>}
      {panel?.name === "chat" && board.role && <Sheet open onOpenChange={(open) => { if (!open) setPanel(undefined); }}>
        <SheetContent className="p-0" showCloseButton={false}><SheetTitle className="sr-only">Trip chat</SheetTitle>
          <SheetDescription className="sr-only">Messages from this board’s travelers</SheetDescription>
          <BoardChat board={board} onClose={() => setPanel(undefined)} />
        </SheetContent>
      </Sheet>}
      {board.role && <BoardChecklists boardId={board.id} viewerId={profile?.id}
        members={[{ id: board.owner.id, name: board.owner.name }, ...(identity.data ?? []).filter((entry) => entry.userId !== board.owner.id).map((entry) => ({ id: entry.userId, name: entry.user.name }))]}
        editable={editable} completed={Boolean(board.completedAt)}
        experienceType={board.experienceType} activityPreferences={board.activityPreferences}
        open={panel?.name === "checklist"}
        onOpenChange={(open) => setPanel(open ? { name: "checklist" } : undefined)} />}
      {board.role && <BoardMembers boardId={board.id} creatorId={board.owner.id} viewerId={profile?.id} canManage={admin && editable} open={panel?.name === "members"} onOpenChange={(open) => setPanel(open ? { name: "members" } : undefined)} />}
    </main>
  );
}
