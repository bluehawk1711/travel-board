"use client";

import Link from "next/link";
import Image from "next/image";
import { useState, type FormEvent } from "react";
import {
  AnimatePresence,
  LayoutGroup,
  MotionConfig,
  motion,
  useReducedMotion,
} from "motion/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, Flag, RefreshCw, ShieldCheck, Tags, Users, Map, Globe } from "lucide-react";
import { ArrowUpRight, Compass, LayoutGrid, MessageSquare, Search, MapPin } from "@/components/ui/brand-icons";
import { AdminActivity } from "@/components/admin-activity";
import { AdminAudit } from "@/components/admin-audit";
import type { AccountControlsRecord } from "@/components/admin-account-controls";
import { AdminComments } from "@/components/admin-comments";
import { AdminRecordEditor } from "@/components/admin-record-editor";
import { AdminReports } from "@/components/admin-reports";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useSignedIn } from "@/hooks/use-signed-in";
import { ApiError, authFetch } from "@/lib/api";
import { useMe } from "@/lib/queries";
import { initials } from "@/lib/utils";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  ONBOARDING_INTEREST_LABELS,
  ONBOARDING_PLAN_LABELS,
  type OnboardingInterest,
  type OnboardingPlan,
} from "@travel-board/shared";

type Overview = {
  accounts: number;
  trips: number;
  publicTrips: number;
  stops: number;
};
type Catalog = "boards" | "accounts" | "staff";
type AccountRow = AccountControlsRecord & {
  name: string;
  bio: string | null;
  onboardingPlan: string | null;
  onboardingInterests: string[];
  onboardingCompletedAt: string | null;
  createdAt: string;
};
type BoardRow = {
  id: string;
  title: string;
  description: string | null;
  destination: string | null;
  boardType: "ITINERARY" | "FREEFORM";
  visibility: "PUBLIC" | "PRIVATE";
  createdAt: string;
};
type CatalogResult =
  | { catalog: "accounts"; rows: AccountRow[]; hasNext: boolean }
  | { catalog: "boards"; rows: BoardRow[]; hasNext: boolean };

const metrics = [
  ["trips", "Trip boards", Map],
  ["accounts", "Accounts", Users],
  ["publicTrips", "Public boards", Globe],
  ["stops", "Board items", MapPin],
] as const;

function formatDate(date: string) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(
    new Date(date),
  );
}

function Directory({
  recent = false,
  onViewDirectory,
}: {
  recent?: boolean;
  onViewDirectory?: () => void;
}) {
  const [catalog, setCatalog] = useState<Catalog>("boards");
  const [input, setInput] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const params = new URLSearchParams({
    catalog,
    q: search,
    page: String(page),
  });
  const result = useQuery({
    queryKey: ["admin", "catalog", catalog, search, page],
    queryFn: ({ signal }) =>
      authFetch<CatalogResult>(`/admin/catalog?${params}`, { signal }),
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSearch(input.trim());
    setPage(1);
  }

  return (
    <section aria-labelledby="directory-heading" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 id="directory-heading" className="text-xl font-bold tracking-tight">
          {recent ? "Latest trip boards" : "Directory"}
        </h2>
        {recent ? (
          <Button variant="ghost" size="sm" onClick={onViewDirectory}>
            View directory <ArrowUpRight />
          </Button>
        ) : (
          <div
            role="group"
            aria-label="Directory type"
            className="flex gap-1 rounded-full bg-muted p-1"
          >
            {(["boards", "accounts", "staff"] as const).map((value) => (
              <Button
                key={value}
                aria-pressed={catalog === value}
                size="sm"
                variant={catalog === value ? "outline" : "ghost"}
                onClick={() => {
                  if (catalog === value) return;
                  setCatalog(value);
                  setInput("");
                  setSearch("");
                  setPage(1);
                }}
              >
                {value === "boards"
                  ? "Boards"
                  : value === "staff"
                    ? "Staff"
                    : "Accounts"}
              </Button>
            ))}
          </div>
        )}
      </div>
      <Card className="gap-0 overflow-hidden py-0">
        {!recent && (
          <form
            onSubmit={submit}
            className="flex gap-2 border-b border-border p-4"
          >
            <Input
              value={input}
              onChange={(event) => setInput(event.target.value)}
              maxLength={100}
              aria-label={
                catalog === "boards"
                  ? "Board title, destination or ID"
                  : "Account name or ID"
              }
              placeholder={
                catalog === "boards"
                  ? "Title, destination or ID"
                  : "Account name or ID"
              }
              className="h-11 min-w-0 max-w-sm"
            />
            <Button type="submit" variant="secondary">
              <Search /> Search
            </Button>
          </form>
        )}
        {result.isPending ? (
          <p role="status" className="p-6 text-sm text-muted-foreground">
            Loading directory…
          </p>
        ) : result.isError ? (
          <div className="flex flex-wrap items-center gap-4 p-6">
            <p role="alert" className="text-sm">
              {result.error instanceof ApiError && result.error.status === 403
                ? "Admin access is required."
                : "The directory couldn't load."}
            </p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void result.refetch()}
            >
              Retry
            </Button>
          </div>
        ) : result.data?.rows.length ? (
          <Table
            aria-label={
              catalog === "boards" ? "Board directory" : "Account directory"
            }
          >
            <TableHeader className="bg-muted/60">
              <TableRow className="border-border [&>*]:px-4">
                <TableHead scope="col">
                  {catalog === "boards" ? "Board" : "Account"}
                </TableHead>
                {catalog === "boards" ? (
                  <TableHead scope="col">Visibility</TableHead>
                ) : null}
                <TableHead scope="col">Created</TableHead>
                <TableHead scope="col">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(recent ? result.data.rows.slice(0, 5) : result.data.rows).map(
                (row) => (
                  <TableRow
                    key={row.id}
                    className="border-border [&>*]:px-4 [&>*]:py-3"
                  >
                    {"title" in row ? (
                      <>
                        <TableCell className="max-w-64 whitespace-normal">
                          {row.visibility === "PUBLIC" ? (
                            <Link
                              href={`/boards/${row.id}`}
                              className="font-semibold hover:underline"
                            >
                              {row.title}
                            </Link>
                          ) : (
                            <span className="font-semibold">{row.title}</span>
                          )}
                          <p className="mt-1 text-xs text-muted-foreground">
                            {[
                              row.destination,
                              row.boardType === "ITINERARY"
                                ? "Itinerary"
                                : "Canvas",
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </p>
                        </TableCell>
                        <TableCell>
                          <Badge variant="secondary">
                            {row.visibility === "PUBLIC" ? "Public" : "Private"}
                          </Badge>
                        </TableCell>
                      </>
                    ) : (
                      <TableCell className="whitespace-normal">
                        <Link
                          href={`/u/${row.id}`}
                          className="font-semibold hover:underline"
                        >
                          {row.name}
                        </Link>
                        <p className="mt-1 break-all text-xs text-muted-foreground">
                          {row.id}
                        </p>
                        <p className="mt-2 text-xs text-muted-foreground">
                          Onboarding plan: {row.onboardingPlan
                            ? ONBOARDING_PLAN_LABELS[row.onboardingPlan as OnboardingPlan] ?? row.onboardingPlan
                            : "Not selected"}
                        </p>
                        <p className="mt-1 whitespace-normal text-xs text-muted-foreground">
                          Interests: {row.onboardingInterests.length
                            ? row.onboardingInterests
                                .map((interest) => ONBOARDING_INTEREST_LABELS[interest as OnboardingInterest] ?? interest)
                                .join(", ")
                            : "Not selected"}
                        </p>
                        {row.onboardingCompletedAt ? (
                          <p className="mt-1 text-xs text-muted-foreground">
                            Onboarding completed {formatDate(row.onboardingCompletedAt)}
                          </p>
                        ) : null}
                        {(row.bootstrapAdmin ||
                          row.adminStaff ||
                          row.suspendedAt) && (
                          <Badge variant="secondary" className="mt-1">
                            {row.bootstrapAdmin
                              ? "Deployment admin"
                              : row.adminStaff
                                ? "Staff"
                                : "Suspended"}
                          </Badge>
                        )}
                      </TableCell>
                    )}
                    <TableCell className="text-muted-foreground tabular-nums">
                      {formatDate(row.createdAt)}
                    </TableCell>
                    <TableCell className="text-right">
                      <AdminRecordEditor
                        record={
                          "title" in row
                            ? { kind: "boards", ...row }
                            : { kind: "accounts", ...row }
                        }
                      />
                    </TableCell>
                  </TableRow>
                ),
              )}
            </TableBody>
          </Table>
        ) : (
          <p role="status" className="p-6 text-sm text-muted-foreground">
            {search
              ? "No entries match your search."
              : "No entries on this page."}
          </p>
        )}
        {!recent && (
          <nav
            aria-label="Directory pages"
            className="flex items-center justify-between gap-2 border-t border-border px-4 py-3"
          >
            <Button
              variant="outline"
              size="sm"
              disabled={page === 1 || result.isFetching}
              onClick={() => setPage(page - 1)}
            >
              <ArrowLeft /> Previous
            </Button>
            <span className="text-xs text-muted-foreground tabular-nums">
              Page {page}
            </span>
            <Button
              variant="outline"
              size="sm"
              disabled={
                !result.data?.hasNext || page >= 1000 || result.isFetching
              }
              onClick={() => setPage(page + 1)}
            >
              Next <ArrowRight />
            </Button>
          </nav>
        )}
      </Card>
    </section>
  );
}

const sections = [
  {
    id: "overview",
    label: "Overview",
    icon: LayoutGrid,
    title: "Platform overview",
  },
  {
    id: "directory",
    label: "Directory",
    icon: Users,
    title: "Boards and accounts",
  },
  { id: "reports", label: "Reports", icon: Flag, title: "Report moderation" },
  {
    id: "comments",
    label: "Comments",
    icon: MessageSquare,
    title: "Comment moderation",
  },
  {
    id: "audit",
    label: "Audit history",
    icon: ShieldCheck,
    title: "Admin audit history",
  },
] as const;

type View = (typeof sections)[number]["id"];

function AdminOverview({
  totals,
  onDirectory,
}: {
  totals: Overview;
  onDirectory: () => void;
}) {
  const publicShare = totals.trips
    ? (totals.publicTrips / totals.trips) * 100
    : 0;
  const reduced = useReducedMotion();
  return (
    <div className="grid min-w-0 content-start gap-5 lg:grid-cols-[minmax(0,1.8fr)_minmax(250px,1fr)]">
      <div className="grid grid-cols-2 gap-3 min-[620px]:grid-cols-4 lg:col-span-2">
        {metrics.map(([key, label, Icon], index) => (
          <motion.div
            key={key}
            initial={reduced ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: reduced ? 0 : index * 0.035 }}
            className={
              index === 0
                ? "rounded-2xl bg-[#84341f] p-4 text-white sm:p-5"
                : "rounded-2xl border border-border bg-card p-4 sm:p-5"
            }
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span
                className={
                  index === 0
                    ? "text-sm text-[#ffe5dc]"
                    : "text-sm text-muted-foreground"
                }
              >
                {label}
              </span>
              <span
                className={
                  index === 0
                    ? "rounded-lg bg-white/15 p-2"
                    : "rounded-lg bg-secondary p-2"
                }
              >
                <Icon className="size-4" aria-hidden />
              </span>
            </div>
            <p className="mt-3 text-2xl font-bold tracking-tight tabular-nums sm:text-3xl">
              {totals[key].toLocaleString()}
            </p>
          </motion.div>
        ))}
      </div>
      <AdminActivity />
      <section
        aria-labelledby="visibility-heading"
        className="rounded-2xl border border-border bg-card p-5"
      >
        <h2 id="visibility-heading" className="font-bold tracking-tight">
          Board visibility
        </h2>
        <div className="mx-auto my-5 grid size-36 place-items-center">
          <svg
            viewBox="0 0 100 100"
            className="col-start-1 row-start-1 w-full -rotate-90"
            aria-hidden="true"
          >
            <circle
              cx="50"
              cy="50"
              r="40"
              fill="none"
              stroke="var(--secondary)"
              strokeWidth="10"
            />
            <motion.circle
              cx="50"
              cy="50"
              r="40"
              fill="none"
              stroke="var(--success)"
              strokeWidth="10"
              strokeLinecap="round"
              initial={reduced ? false : { pathLength: 0 }}
              animate={{ pathLength: publicShare / 100 }}
              transition={{ duration: reduced ? 0 : 0.65 }}
              opacity={publicShare > 0 ? 1 : 0}
            />
          </svg>
          <div className="col-start-1 row-start-1 text-center">
            <p className="text-2xl font-bold tabular-nums">
              {Math.round(publicShare)}%
            </p>
            <p className="text-xs text-muted-foreground">Public</p>
          </div>
        </div>
        <dl className="space-y-2 border-t border-border pt-4 text-sm">
          <div className="flex justify-between gap-2">
            <dt className="flex items-center gap-2">
              <span className="size-2 rounded-full bg-success" />
              Public boards
            </dt>
            <dd className="font-semibold tabular-nums">
              {totals.publicTrips.toLocaleString()}
            </dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="flex items-center gap-2">
              <span className="size-2 rounded-full bg-muted-foreground" />
              Private boards
            </dt>
            <dd className="font-semibold tabular-nums">
              {(totals.trips - totals.publicTrips).toLocaleString()}
            </dd>
          </div>
        </dl>
      </section>
      <div className="min-w-0 lg:col-span-2">
        <Directory recent onViewDirectory={onDirectory} />
      </div>
    </div>
  );
}

function Operations() {
  const [view, setView] = useState<View>("overview");
  const reduced = useReducedMotion();
  const client = useQueryClient();
  const { data: me } = useMe();
  const overview = useQuery({
    queryKey: ["admin", "overview"],
    queryFn: ({ signal }) => authFetch<Overview>("/admin/overview", { signal }),
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
  const active = sections.find(({ id }) => id === view)!;
  if (!overview.data || overview.isError) {
    return (
      <main className="mx-auto w-full max-w-lg space-y-4 px-5 py-16">
        <h1 className="text-2xl font-bold">Outscout Admin</h1>
        {overview.isFetching ? (
          <p role="status">Checking admin access…</p>
        ) : overview.error instanceof ApiError &&
          overview.error.status === 403 ? (
          <p role="alert">
            Your account needs admin access to open this workspace.
          </p>
        ) : (
          <>
            <p role="alert">The workspace could not load.</p>
            <Button variant="outline" onClick={() => void overview.refetch()}>
              Retry
            </Button>
          </>
        )}
      </main>
    );
  }
  const totals = overview.data;

  return (
    <MotionConfig
      reducedMotion="user"
      transition={{ duration: 0.22, ease: "easeOut" }}
    >
      <div className="min-h-dvh bg-[#f4f1eb] text-foreground sm:p-4 lg:p-5">
        <div className="mx-auto grid min-h-[calc(100dvh-2.5rem)] max-w-[96rem] grid-cols-[minmax(0,1fr)] overflow-hidden border-border bg-background sm:rounded-[1.6rem] sm:border lg:grid-cols-[13rem_minmax(0,1fr)]">
          <aside className="border-b border-border bg-[#eee9df] px-4 py-4 lg:flex lg:flex-col lg:border-r lg:border-b-0 lg:px-4 lg:py-6">
            <div className="mb-4 flex items-center gap-3 lg:mb-10">
              <Image
                src="/brand/logos/symbol-dark.svg"
                width={34}
                height={34}
                alt=""
                className="rounded-lg"
              />
              <span className="font-extrabold tracking-tight">
                Outscout{" "}
                <span className="block text-xs font-medium text-muted-foreground">
                  Admin workspace
                </span>
              </span>
            </div>
            <LayoutGroup id="admin-navigation">
              <nav
                aria-label="Admin sections"
                className="flex flex-wrap gap-1 lg:grid lg:gap-2"
              >
                {sections.map(({ id, label, icon: Icon }) => (
                  <Button
                    key={id}
                    variant="ghost"
                    size="sm"
                    aria-current={view === id ? "page" : undefined}
                    className="relative justify-start rounded-xl px-3 lg:h-11"
                    onClick={() => setView(id)}
                  >
                    {view === id && (
                      <motion.span
                        layoutId={reduced ? undefined : "active-section"}
                        className="absolute inset-0 rounded-xl bg-[#273e34]"
                      />
                    )}
                    <span
                      className={
                        view === id
                          ? "relative flex items-center gap-2 text-white"
                          : "relative flex items-center gap-2"
                      }
                    >
                      <Icon aria-hidden />
                      {label}
                    </span>
                  </Button>
                ))}
                <Button asChild variant="ghost" size="sm" className="justify-start lg:h-11">
                  <Link href="/admin/places-catalog/places"><Compass aria-hidden /> Places catalog</Link>
                </Button>
                <Button asChild variant="ghost" size="sm" className="justify-start lg:h-11">
                  <Link href="/admin/board-taxonomy"><Tags aria-hidden /> Trip taxonomy</Link>
                </Button>
                <Button variant="ghost" size="sm" asChild><Link href="/admin/discovery-banners">Discovery banners</Link></Button>
              </nav>
            </LayoutGroup>
            <Button
              asChild
              variant="ghost"
              size="sm"
              className="mt-3 justify-start lg:mt-auto"
            >
              <Link href="/">
                <Compass /> Open Outscout{" "}
                <ArrowUpRight className="size-3" />
              </Link>
            </Button>
          </aside>

          <main className="min-w-0">
            <header className="flex min-h-16 flex-wrap items-center justify-between gap-3 border-b border-border bg-card px-4 py-3 sm:px-7">
              <span className="text-sm font-semibold">{active.label}</span>
              <div className="flex items-center gap-2 sm:gap-4">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={overview.isFetching}
                  onClick={() => {
                    void overview.refetch();
                    void client.invalidateQueries({ queryKey: ["admin"] });
                  }}
                >
                  <RefreshCw
                    className={
                      overview.isFetching
                        ? "motion-safe:animate-spin"
                        : undefined
                    }
                  />{" "}
                  Refresh
                </Button>
                {me && (
                  <div className="flex items-center gap-2 text-sm font-semibold">
                    <Avatar className="size-8">
                      <AvatarImage src={me.avatarUrl ?? undefined} alt="" />
                      <AvatarFallback>{initials(me.name)}</AvatarFallback>
                    </Avatar>
                    <span className="hidden max-w-36 truncate sm:inline">
                      {me.name}
                    </span>
                  </div>
                )}
              </div>
            </header>
            <div className="px-4 py-5 sm:px-7 sm:py-7">
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={view}
                  initial={reduced ? false : { opacity: 0, y: 7 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reduced ? undefined : { opacity: 0, y: -3 }}
                  className="space-y-5"
                >
                  <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">
                    {active.title}
                  </h1>
                  {view === "overview" ? (
                    <AdminOverview
                      totals={totals}
                      onDirectory={() => setView("directory")}
                    />
                  ) : view === "directory" ? (
                    <Directory />
                  ) : view === "reports" ? (
                    <AdminReports />
                  ) : view === "comments" ? (
                    <AdminComments />
                  ) : (
                    <AdminAudit />
                  )}
                </motion.div>
              </AnimatePresence>
            </div>
          </main>
        </div>
      </div>
    </MotionConfig>
  );
}

export function AdminConsole() {
  const signedIn = useSignedIn();
  return signedIn ? (
    <Operations />
  ) : (
    <main className="mx-auto w-full max-w-lg space-y-4 px-5 py-16">
      <h1 className="text-2xl font-bold">Outscout Admin</h1>
      <Button asChild variant="outline">
        <Link href="/login?next=%2Fadmin">Sign in to continue</Link>
      </Button>
    </main>
  );
}
