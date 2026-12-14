"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import {
  ArrowRight,
  Bookmark,
  CalendarDays,
  Check,
  Flag,
  LayoutGrid,
  Link2,
  Loader2,
  LockKeyhole,
  MapPin,
  MessagesSquare,
  MoreHorizontal,
  Plus,
  Search,
  Settings,
  ShieldBan,
  Trash2,
  UserPlus,
  X,
} from "lucide-react";
import {
  EXPERIENCE_THEMES,
  REPORT_REASONS,
  UI_MESSAGES,
  tripDateCount,
  type ExperienceType,
  type ReportReason,
} from "@travel-board/shared";
import {
  blockUser,
  fetchMyFollowRequests,
  fetchProfile,
  fetchUserBoards,
  fetchUserFollowers,
  fetchUserFollowing,
  isLocalUpload,
  removeFollower,
  reportUser,
  respondToFollowRequest,
  toggleFollowUser,
  unblockUser,
} from "@/lib/api";
import { getAccessToken } from "@/lib/auth";
import type { MyBoard } from "@/lib/boards";
import { useMe, useMyBoards, useSavedBoards } from "@/lib/queries";
import { fetchSavedPlaces, unsavePlace, type SavedPlace } from "@/lib/saved-places";
import { initials } from "@/lib/utils";
import type {
  FollowListResult,
  PublicProfile,
  SearchUser,
  UserBoardFeedItem,
  UserBoardsResult,
} from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";

type ProfileTab = "boards" | "places" | "saved";
type BoardFilter = "all" | "public" | "private" | "collaborative" | "completed";
type ConnectionTab = "followers" | "following";

interface ProfileCardModel {
  id: string;
  title: string;
  coverImageUrl: string | null;
  destination: string | null;
  experienceType: ExperienceType | null;
  label: string;
  itemCount: number;
  startDate: string | null;
  endDate: string | null;
  visibility: "PUBLIC" | "PRIVATE" | null;
  completedAt?: string | null;
  archivedAt?: string | null;
  memberCount?: number;
}

const FILTERS: { key: BoardFilter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "public", label: "Public" },
  { key: "private", label: "Private" },
  { key: "collaborative", label: "Collaborative" },
  { key: "completed", label: "Completed" },
];

function joinedLabel(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Member";
  return `Joined ${date.toLocaleDateString("en-US", { month: "long", year: "numeric" })}`;
}

function dateLabel(start: string | null, end: string | null) {
  if (!start) return "Dates open";
  const startDate = new Date(`${start.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(startDate.getTime())) return "Dates open";
  const days = tripDateCount(start, end);
  const startText = startDate.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  if (!end || start === end) return startText;
  const endDate = new Date(`${end.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(endDate.getTime())) return startText;
  return `${startText} – ${endDate.toLocaleDateString("en-US", { month: "short", day: "numeric" })}${days ? ` · ${days}d` : ""}`;
}

function fromMyBoard(board: MyBoard): ProfileCardModel {
  return {
    id: board.id,
    title: board.title,
    coverImageUrl: board.coverImageUrl,
    destination: board.destination,
    experienceType: board.experienceType,
    label: EXPERIENCE_THEMES[board.experienceType]?.label ?? "Plan",
    itemCount: board.itemCount,
    startDate: board.startDate,
    endDate: board.endDate,
    visibility: board.visibility,
    completedAt: board.completedAt,
    archivedAt: board.archivedAt,
    memberCount: board.memberCount,
  };
}

function fromPublicBoard(board: UserBoardFeedItem): ProfileCardModel {
  return {
    id: board.id,
    title: board.title,
    coverImageUrl: board.coverImageUrl,
    destination: board.destination,
    experienceType: null,
    label: board.category?.name ?? (board.boardType === "ITINERARY" ? "Plan" : "Freeform"),
    itemCount: board.itemCount,
    startDate: null,
    endDate: null,
    visibility: "PUBLIC",
  };
}

function ProfileBoardCard({ board }: { board: ProfileCardModel }) {
  const theme = board.experienceType ? EXPERIENCE_THEMES[board.experienceType] : null;
  return (
    <Link href={`/boards/${board.id}`} className="group block min-w-0">
      <article className="overflow-hidden rounded-[20px] border border-border bg-card shadow-[0_8px_28px_-22px_rgba(25,25,25,0.4)] transition-all duration-300 hover:-translate-y-0.5 hover:shadow-[0_18px_40px_-24px_rgba(25,25,25,0.45)] motion-reduce:transform-none">
        <div className="relative aspect-[4/5] overflow-hidden bg-muted">
          <Image
            src={board.coverImageUrl ?? "/board-cover.webp"}
            alt={board.coverImageUrl ? board.title : ""}
            fill
            sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
            className="object-cover transition-transform duration-500 group-hover:scale-[1.035] motion-reduce:transition-none"
            unoptimized={Boolean(board.coverImageUrl && isLocalUpload(board.coverImageUrl))}
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/78 via-black/12 to-transparent" />
          <div className="absolute inset-x-2.5 top-2.5 flex items-start justify-between gap-2">
            <span className="rounded-full px-2 py-1 text-[9px] font-extrabold uppercase tracking-[0.12em] text-white shadow-sm backdrop-blur" style={{ backgroundColor: theme ? `${theme.accent}dd` : "rgba(25,25,25,0.62)" }}>{board.label}</span>
            <span className="flex items-center gap-1">
              {board.completedAt && <span className="rounded-full bg-success px-2 py-1 text-[9px] font-bold text-white">Completed</span>}
              {!board.completedAt && board.archivedAt && <span className="rounded-full bg-black/55 px-2 py-1 text-[9px] font-bold text-white backdrop-blur">Archived</span>}
              {board.visibility === "PRIVATE" && <span className="grid size-6 place-items-center rounded-full bg-black/45 text-white backdrop-blur" aria-label="Private board"><LockKeyhole className="size-3" /></span>}
            </span>
          </div>
          <div className="absolute inset-x-2.5 bottom-2.5 text-white">
            <h3 className="line-clamp-2 text-[15px] font-bold leading-snug drop-shadow-sm">{board.title}</h3>
            {board.destination && <p className="mt-0.5 flex items-center gap-1 truncate text-[11px] font-medium text-white/75"><MapPin className="size-3 shrink-0" />{board.destination}</p>}
          </div>
        </div>
        <div className="flex items-center justify-between gap-2 px-3 py-2.5 text-[10px] font-semibold text-muted-foreground">
          <span className="truncate">{board.itemCount} {board.itemCount === 1 ? "place" : "places"}</span>
          <span className="truncate">{dateLabel(board.startDate, board.endDate)}</span>
        </div>
      </article>
    </Link>
  );
}

function EmptyState({ icon, title, copy, action }: { icon: React.ReactNode; title: string; copy: string; action?: React.ReactNode }) {
  return (
    <div className="col-span-full rounded-[24px] border border-dashed border-border bg-card/60 px-5 py-12 text-center">
      <span className="mx-auto grid size-12 place-items-center rounded-full bg-muted text-muted-foreground">{icon}</span>
      <p className="mt-3 text-base font-bold">{title}</p>
      <p className="mx-auto mt-1 max-w-sm text-sm leading-relaxed text-muted-foreground">{copy}</p>
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}

function SavedPlaceCard({ place, onRemove, removing }: { place: SavedPlace; onRemove: () => void; removing: boolean }) {
  const { snapshot } = place;
  return (
    <article className="group relative overflow-hidden rounded-[18px] border border-border bg-card shadow-card">
      <div className="relative aspect-[4/3] overflow-hidden bg-muted">
        {snapshot.primaryImageUrl ? (
          <Image src={snapshot.primaryImageUrl} alt="" fill sizes="(max-width: 640px) 50vw, 25vw" className="object-cover transition-transform duration-500 group-hover:scale-[1.03]" />
        ) : <MapPin className="absolute inset-0 m-auto size-7 text-muted-foreground" />}
        <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-transparent" />
        <button type="button" disabled={removing} onClick={onRemove} aria-label={`Remove ${snapshot.name} from saved places`} className="absolute right-2 top-2 grid size-7 place-items-center rounded-full bg-black/45 text-white backdrop-blur transition-colors hover:bg-destructive disabled:opacity-60"><Trash2 className="size-3.5" /></button>
        <p className="absolute inset-x-3 bottom-2.5 text-sm font-bold leading-snug text-white">{snapshot.name}</p>
      </div>
      <div className="px-3 py-2.5">
        <p className="truncate text-[11px] font-medium text-muted-foreground">{snapshot.city.name} · {snapshot.category.name}</p>
        <Link href={`/places/${place.placeId}`} className="mt-1 inline-flex items-center gap-1 text-[11px] font-bold text-primary">View place <ArrowRight className="size-3" /></Link>
      </div>
    </article>
  );
}

function ConnectionSheet({
  open,
  tab,
  onTab,
  onClose,
  profile,
  handle,
  canRemove,
  onRemove,
  removing,
  error,
}: {
  open: boolean;
  tab: ConnectionTab;
  onTab: (tab: ConnectionTab) => void;
  onClose: () => void;
  profile: PublicProfile;
  handle: string;
  canRemove: boolean;
  onRemove: (user: SearchUser) => void;
  removing: boolean;
  error: string | null;
}) {
  const [query, setQuery] = useState("");
  const viewerScope = profile.id;
  const followers = useQuery({
    queryKey: ["user", profile.id, "followers", viewerScope],
    queryFn: () => fetchUserFollowers(profile.id),
    enabled: open && profile.canViewContent,
  });
  const following = useQuery({
    queryKey: ["user", profile.id, "following", viewerScope],
    queryFn: () => fetchUserFollowing(profile.id),
    enabled: open && profile.canViewContent,
  });
  const data: FollowListResult<SearchUser> | undefined = tab === "followers" ? followers.data : following.data;
  const items = (data?.items ?? []).filter((user) => `${user.name} ${user.email}`.toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <Sheet open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <SheetContent side="right" className="w-full gap-0 p-0 sm:max-w-md">
        <SheetHeader className="border-b border-border px-5 pb-3 pt-5">
          <SheetTitle className="text-lg">@{handle}</SheetTitle>
          <SheetDescription>People connected to this profile.</SheetDescription>
        </SheetHeader>
        <div className="border-b border-border px-5">
          <div className="grid grid-cols-2">
            {(["followers", "following"] as const).map((value) => {
              const active = tab === value;
              return (
                <button key={value} type="button" onClick={() => onTab(value)} className={`relative py-3 text-sm font-semibold capitalize transition-colors ${active ? "text-foreground" : "text-muted-foreground"}`}>
                  {value} <span className="ml-1 text-xs text-muted-foreground">{value === "followers" ? profile.followerCount ?? 0 : profile.followingCount ?? 0}</span>
                  {active && <span className="absolute inset-x-5 bottom-0 h-0.5 rounded-full bg-primary" />}
                </button>
              );
            })}
          </div>
        </div>
        <div className="px-5 py-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search people" aria-label={`Search ${tab}`} className="pl-9" />
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-6">
          {(tab === "followers" ? followers : following).isPending && <div className="flex justify-center py-10"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div>}
          {(tab === "followers" ? followers : following).isError && <p role="alert" className="px-3 py-6 text-sm text-destructive">Could not load this list.</p>}
          {items.map((user) => (
            <div key={user.id} className="flex items-center gap-3 rounded-2xl p-2.5 transition-colors hover:bg-muted/70">
              <Link href={`/u/${user.id}`} onClick={onClose} className="flex min-w-0 flex-1 items-center gap-3">
                <span className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-full bg-muted text-xs font-bold">{user.avatarUrl ? <Image src={user.avatarUrl} alt="" width={44} height={44} className="h-full w-full object-cover" /> : initials(user.name)}</span>
                <span className="min-w-0"><span className="block truncate text-sm font-semibold">{user.name}</span><span className="block truncate text-[11px] text-muted-foreground">@{user.email.split("@")[0]}</span></span>
              </Link>
              {canRemove && <Button type="button" size="xs" variant="outline" disabled={removing} onClick={() => onRemove(user)}>Remove</Button>}
            </div>
          ))}
          {data && items.length === 0 && <p className="px-3 py-12 text-center text-sm text-muted-foreground">{query ? "No matching people." : `No ${tab} yet.`}</p>}
          {error && <p role="alert" className="px-3 py-2 text-xs text-destructive">{error}</p>}
        </div>
      </SheetContent>
    </Sheet>
  );
}

export function UserProfileView({ initialProfile, initialBoards }: { initialProfile: PublicProfile; initialBoards: UserBoardsResult }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const searchParams = useSearchParams();
  const [tab, setTab] = useState<ProfileTab>("boards");
  const [filter, setFilter] = useState<BoardFilter>("all");
  const [connectionsOpen, setConnectionsOpen] = useState(searchParams.get("tab") === "followers" || searchParams.get("tab") === "following");
  const [connectionTab, setConnectionTab] = useState<ConnectionTab>(searchParams.get("tab") === "following" ? "following" : "followers");
  const [removeTarget, setRemoveTarget] = useState<SearchUser | null>(null);
  const [requestsOpen, setRequestsOpen] = useState(searchParams.get("tab") === "requests");
  const [blockConfirmOpen, setBlockConfirmOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState<ReportReason | null>(null);
  const [reportDetails, setReportDetails] = useState("");
  const [socialMessage, setSocialMessage] = useState<string | null>(null);
  const signedIn = Boolean(getAccessToken());
  const meQuery = useMe();
  const viewerScope = meQuery.data?.id ?? "anonymous";

  const profileQuery = useQuery({
    queryKey: ["user", initialProfile.id, "profile", viewerScope],
    queryFn: () => fetchProfile(initialProfile.id),
    initialData: initialProfile,
    enabled: !signedIn || Boolean(meQuery.data?.id),
  });
  const profile = profileQuery.data ?? initialProfile;
  const myBoardsQuery = useMyBoards();
  const publicBoardsQuery = useQuery({
    queryKey: ["user", profile.id, "boards", viewerScope],
    queryFn: () => fetchUserBoards(profile.id, 24, 0),
    initialData: initialBoards,
    enabled: profile.canViewContent && !profile.isMe,
  });
  const savedBoardsQuery = useSavedBoards();
  const savedPlacesQuery = useQuery({
    queryKey: ["me", viewerScope, "saved-places", "profile"],
    queryFn: () => fetchSavedPlaces(0, 12),
    enabled: profile.isMe && signedIn && tab === "places",
  });
  const requestsQuery = useQuery({
    queryKey: ["me", viewerScope, "follow-requests"],
    queryFn: fetchMyFollowRequests,
    enabled: profile.isMe && signedIn,
  });

  const followMutation = useMutation({
    mutationFn: () => toggleFollowUser(profile.id, Boolean(profile.isFollowing || profile.followRequestPending)),
    onSuccess: (result) => {
      queryClient.setQueryData<PublicProfile>(["user", initialProfile.id, "profile", viewerScope], (prev) => ({
        ...(prev ?? profile), isFollowing: result.following, followRequestPending: result.requested, followerCount: result.followerCount,
      }));
      void queryClient.invalidateQueries({ queryKey: ["user"] });
    },
  });
  const blockMutation = useMutation({
    mutationFn: () => profile.blockedByMe ? unblockUser(profile.id) : blockUser(profile.id),
    onSuccess: async () => {
      setBlockConfirmOpen(false);
      setSocialMessage(profile.blockedByMe ? UI_MESSAGES.SOCIAL.UNBLOCKED : UI_MESSAGES.SOCIAL.BLOCKED);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["user", profile.id] }),
        queryClient.invalidateQueries({ queryKey: ["chat"] }),
      ]);
    },
  });
  const reportMutation = useMutation({
    mutationFn: () => reportUser(profile.id, reportReason!, reportDetails),
    onSuccess: () => { setReportOpen(false); setReportReason(null); setReportDetails(""); setSocialMessage(UI_MESSAGES.SOCIAL.REPORT_SENT); },
  });
  const requestMutation = useMutation({
    mutationFn: ({ requesterId, accept }: { requesterId: string; accept: boolean }) => respondToFollowRequest(requesterId, accept),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["me", viewerScope, "follow-requests"] }),
        queryClient.invalidateQueries({ queryKey: ["user", profile.id] }),
      ]);
    },
  });
  const removeFollowerMutation = useMutation({
    mutationFn: removeFollower,
    onSuccess: async () => {
      setRemoveTarget(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["user", profile.id, "followers"] }),
        queryClient.invalidateQueries({ queryKey: ["user", profile.id, "profile"] }),
      ]);
    },
  });
  const unsaveMutation = useMutation({
    mutationFn: unsavePlace,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["me", viewerScope, "saved-places"] });
    },
  });

  const allBoards = useMemo<ProfileCardModel[]>(() => {
    if (profile.isMe) return (myBoardsQuery.data ?? []).map(fromMyBoard);
    return (publicBoardsQuery.data?.items ?? []).map(fromPublicBoard);
  }, [profile.isMe, myBoardsQuery.data, publicBoardsQuery.data]);
  const savedBoards = useMemo<ProfileCardModel[]>(() => (savedBoardsQuery.data ?? []).map(fromMyBoard), [savedBoardsQuery.data]);
  const filteredBoards = useMemo(() => allBoards.filter((board) => {
    if (filter === "public") return board.visibility === "PUBLIC";
    if (filter === "private") return board.visibility === "PRIVATE";
    if (filter === "collaborative") return (board.memberCount ?? 1) > 1;
    if (filter === "completed") return Boolean(board.completedAt);
    return true;
  }), [allBoards, filter]);

  const handleFollow = () => {
    if (!signedIn) { router.push("/login"); return; }
    followMutation.mutate();
  };
  const openConnections = (next: ConnectionTab) => { setConnectionTab(next); setConnectionsOpen(true); };
  const shareProfile = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/u/${profile.id}`);
      setSocialMessage("Profile link copied");
    } catch {
      setSocialMessage("Copy the profile URL from your address bar.");
    }
  };

  const handle = profile.isMe
    ? meQuery.data?.email?.split("@")[0] ?? profile.name.toLowerCase().replace(/\s+/g, "")
    : profile.name.toLowerCase().replace(/\s+/g, "");
  const counts = {
    boards: profile.isMe ? allBoards.length : profile.publicBoardCount ?? allBoards.length,
    places: savedPlacesQuery.data?.items.length ?? 0,
    saved: savedBoards.length,
    followers: profile.followerCount ?? 0,
    following: profile.followingCount ?? 0,
  };

  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-4 pb-16 pt-5 sm:px-6 sm:pt-8">
      <header className="overflow-hidden rounded-[28px] border border-border bg-card shadow-[0_18px_60px_-45px_rgba(25,25,25,0.55)]">
        <div className="relative h-28 overflow-hidden sm:h-36">
          {profile.bannerUrl ? <Image src={profile.bannerUrl} unoptimized={isLocalUpload(profile.bannerUrl)} alt="" fill sizes="(max-width: 1024px) 100vw, 1024px" className="object-cover" /> : <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_15%,#f7d8cc_0%,transparent_35%),radial-gradient(circle_at_82%_8%,#d9e4d8_0%,transparent_38%),linear-gradient(125deg,#f3eee6,#fbfaf6)]" />}
          <div className="absolute inset-0 bg-gradient-to-t from-card via-card/15 to-transparent" />
          <div className="absolute inset-x-4 top-3 flex items-center justify-between gap-2 sm:inset-x-6">
            <p className="rounded-full bg-black/25 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur">@{handle}</p>
            <div className="flex items-center gap-1.5">
              {profile.isMe ? (
                <>
                  <Button asChild size="icon-sm" variant="outline" className="border-white/30 bg-white/25 text-white backdrop-blur hover:bg-white/35 hover:text-white"><Link href="/settings" aria-label="Profile settings"><Settings /></Link></Button>
                  <Button type="button" size="icon-sm" variant="outline" aria-label="Share profile" className="border-white/30 bg-white/25 text-white backdrop-blur hover:bg-white/35 hover:text-white" onClick={() => void shareProfile()}><Link2 /></Button>
                  <Button asChild size="icon-sm" aria-label="New board" className="bg-white text-foreground hover:bg-white/90"><Link href="/boards/new"><Plus /></Link></Button>
                </>
              ) : (
                <>
                  <Button type="button" size="icon-sm" variant="outline" aria-label="Share profile" className="border-white/30 bg-white/25 text-white backdrop-blur hover:bg-white/35 hover:text-white" onClick={() => void shareProfile()}><Link2 /></Button>
                  {signedIn && !profile.blockedByMe && <Button type="button" size="icon-sm" variant="outline" aria-label="Profile options" className="border-white/30 bg-white/25 text-white backdrop-blur hover:bg-white/35 hover:text-white" onClick={() => setReportOpen(true)}><MoreHorizontal /></Button>}
                </>
              )}
            </div>
          </div>
        </div>

        <div className="relative px-4 pb-5 sm:px-6">
          <div className="-mt-11 flex flex-wrap items-end gap-4 sm:-mt-14">
            <span className="relative flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-full border-4 border-card bg-muted text-2xl font-bold text-muted-foreground shadow-sm sm:size-24">
              {profile.avatarUrl ? <Image src={profile.avatarUrl} alt={profile.name} width={96} height={96} className="h-full w-full object-cover" /> : initials(profile.name)}
            </span>
            <div className="min-w-0 flex-1 pb-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-bold tracking-[-0.035em] sm:text-[1.8rem]">{profile.name}</h1>
                {profile.isPrivateProfile && <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-bold text-muted-foreground">Private</span>}
              </div>
              <p className="mt-0.5 text-sm text-muted-foreground">@{handle}</p>
            </div>
            {!profile.isMe && !profile.blockedByMe && (
              <div className="flex w-full gap-2 pb-1 sm:w-auto">
                <Button type="button" size="sm" variant={profile.isFollowing || profile.followRequestPending ? "outline" : "brand"} onClick={() => void handleFollow()} disabled={followMutation.isPending} className="min-w-32 flex-1 sm:flex-none">
                  {profile.isFollowing ? <><Check /> Following</> : profile.followRequestPending ? "Requested" : profile.isPrivateProfile ? <><LockKeyhole /> Request to follow</> : <><UserPlus /> Follow</>}
                </Button>
                {signedIn && <Button asChild size="sm" variant="outline"><Link href={`/chat?user=${encodeURIComponent(profile.id)}`}><MessagesSquare /> Message</Link></Button>}
              </div>
            )}
          </div>

          {profile.bio && <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted-foreground">{profile.bio}</p>}
          <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1"><CalendarDays className="size-3.5" /> {joinedLabel(profile.createdAt)}</span>
            {profile.isMe && <span className="inline-flex items-center gap-1"><MapPin className="size-3.5" /> Plan your next memory</span>}
          </div>

          {profile.canViewContent && (
            <dl className="mt-5 flex items-center gap-6 border-t border-border pt-4">
              <div><dt className="text-[10px] font-bold uppercase tracking-[0.12em] text-muted-foreground">Boards</dt><dd className="mt-0.5 text-xl font-bold tabular-nums">{counts.boards}</dd></div>
              <button type="button" className="text-left" onClick={() => openConnections("followers")}><dt className="text-[10px] font-bold uppercase tracking-[0.12em] text-muted-foreground">Followers</dt><dd className="mt-0.5 text-xl font-bold tabular-nums hover:text-primary">{counts.followers}</dd></button>
              <button type="button" className="text-left" onClick={() => openConnections("following")}><dt className="text-[10px] font-bold uppercase tracking-[0.12em] text-muted-foreground">Following</dt><dd className="mt-0.5 text-xl font-bold tabular-nums hover:text-primary">{counts.following}</dd></button>
              {profile.isMe && <Button type="button" size="sm" variant="outline" className="ml-auto" onClick={() => setRequestsOpen(true)}>Requests{requestsQuery.data?.total ? ` · ${requestsQuery.data.total}` : ""}</Button>}
            </dl>
          )}

          {profile.isMe && (
            <div className="mt-4 flex flex-wrap gap-2">
              <Button asChild size="sm" variant="outline"><Link href="/settings"><Settings /> Edit profile</Link></Button>
              <Button type="button" size="sm" variant="outline" onClick={() => void shareProfile()}><Link2 /> Share profile</Button>
            </div>
          )}
        </div>
      </header>

      {profile.isMe ? (
        <nav aria-label="Profile sections" className="mt-6 flex items-center gap-5 border-b border-border">
          {([["boards", `My Boards${counts.boards ? ` · ${counts.boards}` : ""}`], ["places", "Saved Places"], ["saved", "Saved Boards"]] as const).map(([value, label]) => {
            const active = tab === value;
            return <button key={value} type="button" onClick={() => setTab(value)} className={`relative shrink-0 pb-3 text-sm font-semibold transition-colors ${active ? "text-foreground" : "text-muted-foreground hover:text-foreground"}`}>{label}{active && <span className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-primary" />}</button>;
          })}
        </nav>
      ) : (
        <div className="mt-6 flex items-end justify-between border-b border-border pb-3">
          <div><h2 className="text-lg font-bold">Public boards</h2><p className="mt-0.5 text-xs text-muted-foreground">{profile.canViewContent ? `${counts.boards} ${counts.boards === 1 ? "plan" : "plans"} shared with the community` : "This account keeps its plans private"}</p></div>
        </div>
      )}

      {profile.isMe && tab === "boards" && (
        <div role="group" aria-label="Filter boards" className="mt-4 flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {FILTERS.map((item) => {
            const active = filter === item.key;
            return <button key={item.key} type="button" aria-pressed={active} onClick={() => setFilter(item.key)} className={`shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors ${active ? "border-foreground bg-foreground text-background" : "border-border bg-card text-muted-foreground hover:border-foreground/30 hover:text-foreground"}`}>{item.label}</button>;
          })}
          <Button asChild size="xs" variant="brand" className="ml-auto shrink-0"><Link href="/boards/new"><Plus /> New</Link></Button>
        </div>
      )}

      <div className="mt-4">
        {(!profile.canViewContent && !profile.isMe) ? (
          <div className="rounded-[26px] border border-border bg-card px-6 py-14 text-center">
            <span className="mx-auto grid size-14 place-items-center rounded-full bg-muted"><LockKeyhole className="size-6 text-muted-foreground" /></span>
            <h2 className="mt-4 text-lg font-bold">This account is private</h2>
            <p className="mx-auto mt-1 max-w-sm text-sm leading-relaxed text-muted-foreground">{profile.followRequestPending ? "Your follow request is pending. This profile will open once it is accepted." : "Follow this account to see their public boards, shared outings and plans."}</p>
            {!profile.followRequestPending && <Button type="button" variant="brand" className="mt-4" onClick={() => void handleFollow()}><UserPlus /> {profile.isPrivateProfile ? "Request to follow" : "Follow"}</Button>}
          </div>
        ) : tab === "places" && profile.isMe ? (
          savedPlacesQuery.isPending ? <div className="flex justify-center py-16"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div> :
          savedPlacesQuery.isError ? <p role="alert" className="rounded-2xl border border-destructive/30 p-5 text-sm text-destructive">Could not load saved places.</p> :
          (savedPlacesQuery.data?.items.length ?? 0) === 0 ? <div className="grid"><EmptyState icon={<Bookmark />} title="No saved places yet" copy="Tap the bookmark on any place to build a private shortlist for later." action={<Button asChild variant="brand"><Link href="/places">Browse places</Link></Button>} /></div> :
          <>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">{savedPlacesQuery.data!.items.map((place) => <SavedPlaceCard key={place.placeId} place={place} removing={unsaveMutation.isPending} onRemove={() => unsaveMutation.mutate(place.placeId)} />)}</div>
            <div className="mt-5 flex justify-center"><Button asChild variant="outline"><Link href="/saved-places">See all saved places <ArrowRight /></Link></Button></div>
          </>
        ) : tab === "saved" && profile.isMe ? (
          savedBoardsQuery.isPending ? <div className="flex justify-center py-16"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div> :
          savedBoards.length === 0 ? <div className="grid"><EmptyState icon={<Bookmark />} title="No saved boards yet" copy="Save plans you love from Explore and they will wait for you here." action={<Button asChild variant="brand"><Link href="/">Explore plans</Link></Button>} /></div> :
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">{savedBoards.map((board) => <ProfileBoardCard key={board.id} board={board} />)}</div>
        ) : profile.isMe && tab === "boards" && myBoardsQuery.isPending ? (
          <div className="flex justify-center py-16"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div>
        ) : filteredBoards.length === 0 ? (
          <div className="grid"><EmptyState icon={<LayoutGrid />} title={filter === "all" ? "No boards yet" : "No boards match this filter"} copy={filter === "all" ? "Start with a trip, a hangout, a date, or anything you want to remember." : "Try another filter to see more of your plans."} action={filter === "all" ? <Button asChild variant="brand"><Link href="/boards/new"><Plus /> Create your first board</Link></Button> : <Button type="button" variant="outline" onClick={() => setFilter("all")}>Show all boards</Button>} /></div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">{filteredBoards.map((board) => <ProfileBoardCard key={board.id} board={board} />)}</div>
        )}
      </div>

      <ConnectionSheet
        open={connectionsOpen}
        tab={connectionTab}
        onTab={setConnectionTab}
        onClose={() => setConnectionsOpen(false)}
        profile={profile}
        handle={handle}
        canRemove={profile.isMe}
        onRemove={setRemoveTarget}
        removing={removeFollowerMutation.isPending}
        error={removeFollowerMutation.error?.message ?? null}
      />

      <Sheet open={requestsOpen} onOpenChange={setRequestsOpen}>
        <SheetContent side="right" className="w-full gap-0 p-0 sm:max-w-md">
          <SheetHeader className="border-b border-border px-5 py-5"><SheetTitle>Follow requests</SheetTitle><SheetDescription>Approve people before they can view your private profile.</SheetDescription></SheetHeader>
          <div className="min-h-0 flex-1 overflow-y-auto p-3">
            {requestsQuery.isPending && <div className="flex justify-center py-12"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div>}
            {requestsQuery.data?.items.map((request) => (
              <div key={request.id} className="flex items-center gap-3 rounded-2xl p-2.5">
                <Link href={`/u/${request.id}`} onClick={() => setRequestsOpen(false)} className="flex min-w-0 flex-1 items-center gap-3">
                  <span className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-full bg-muted text-xs font-bold">{request.avatarUrl ? <Image src={request.avatarUrl} alt="" width={44} height={44} className="h-full w-full object-cover" /> : initials(request.name)}</span>
                  <span className="truncate text-sm font-semibold">{request.name}</span>
                </Link>
                <Button size="xs" disabled={requestMutation.isPending} onClick={() => requestMutation.mutate({ requesterId: request.id, accept: true })}><Check /> Accept</Button>
                <Button size="icon-xs" variant="outline" aria-label={`Decline ${request.name}`} disabled={requestMutation.isPending} onClick={() => requestMutation.mutate({ requesterId: request.id, accept: false })}><X /></Button>
              </div>
            ))}
            {requestsQuery.isSuccess && requestsQuery.data.items.length === 0 && <p className="px-3 py-12 text-center text-sm text-muted-foreground">No pending requests.</p>}
            {requestMutation.error && <p role="alert" className="p-3 text-xs text-destructive">{requestMutation.error.message}</p>}
          </div>
        </SheetContent>
      </Sheet>

      <Sheet open={Boolean(removeTarget)} onOpenChange={(open) => { if (!open) setRemoveTarget(null); }}>
        <SheetContent side="bottom" className="mx-auto w-full rounded-t-[24px] p-5 sm:max-w-md">
          <SheetTitle>Remove follower?</SheetTitle>
          <SheetDescription>{removeTarget?.name} will no longer follow you. They can request to follow again.</SheetDescription>
          <div className="mt-4 flex gap-2"><Button type="button" variant="outline" className="flex-1" onClick={() => setRemoveTarget(null)}>Cancel</Button><Button type="button" variant="destructive" className="flex-1" disabled={removeFollowerMutation.isPending} onClick={() => removeTarget && removeFollowerMutation.mutate(removeTarget.id)}>Remove</Button></div>
        </SheetContent>
      </Sheet>

      <Sheet open={reportOpen} onOpenChange={setReportOpen}>
        <SheetContent side="right" className="w-full gap-0 overflow-y-auto p-5 sm:max-w-md">
          <SheetTitle>Profile options</SheetTitle>
          <SheetDescription>Share this profile with others or manage how you interact with it.</SheetDescription>
          <div className="mt-5 space-y-2">
            <Button type="button" variant="outline" className="w-full justify-start" onClick={() => void shareProfile()}><Link2 /> Share profile</Button>
            {!profile.isMe && signedIn && !profile.blockedByMe && <Button type="button" variant="outline" className="w-full justify-start text-destructive hover:text-destructive" onClick={() => { setReportOpen(false); setBlockConfirmOpen(true); }}><ShieldBan /> Block profile</Button>}
          </div>
          <div className="mt-5 space-y-2 border-t border-border pt-4">
            <Label>Something else?</Label>
            <div className="flex flex-wrap gap-1.5">{(Object.entries(REPORT_REASONS) as [ReportReason, string][]).map(([value, label]) => <Button key={value} type="button" size="xs" variant={reportReason === value ? "brand" : "outline"} onClick={() => setReportReason(value)}>{label}</Button>)}</div>
            <Textarea value={reportDetails} maxLength={1000} onChange={(event) => setReportDetails(event.target.value)} placeholder="Optional details for the moderation team" />
          </div>
          <div className="mt-4 flex justify-end gap-2"><Button type="button" variant="destructive" disabled={!reportReason || reportMutation.isPending} onClick={() => reportMutation.mutate()}><Flag /> Send report</Button></div>
          <div className="mt-4 border-t border-border pt-4"><Button type="button" variant="destructive" className="w-full" onClick={() => setBlockConfirmOpen(true)}><ShieldBan /> Block this account</Button></div>
        </SheetContent>
      </Sheet>

      <Sheet open={blockConfirmOpen} onOpenChange={setBlockConfirmOpen}>
        <SheetContent side="bottom" className="mx-auto w-full rounded-t-[24px] p-5 sm:max-w-md">
          <SheetTitle>{UI_MESSAGES.SOCIAL.BLOCK_TITLE}</SheetTitle>
          <SheetDescription>{UI_MESSAGES.SOCIAL.BLOCK_DESCRIPTION}</SheetDescription>
          <div className="mt-4 flex gap-2"><Button type="button" variant="outline" className="flex-1" onClick={() => setBlockConfirmOpen(false)}>{UI_MESSAGES.COMMON.CANCEL}</Button><Button type="button" variant="destructive" className="flex-1" disabled={blockMutation.isPending} onClick={() => blockMutation.mutate()}><ShieldBan /> {UI_MESSAGES.SOCIAL.BLOCK}</Button></div>
        </SheetContent>
      </Sheet>

      {socialMessage && <p role="status" className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-full bg-foreground px-4 py-2 text-xs font-semibold text-background shadow-lg">{socialMessage}</p>}
    </main>
  );
}
