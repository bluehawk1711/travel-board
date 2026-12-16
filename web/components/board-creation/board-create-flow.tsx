"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useMemo, useState, type CSSProperties, type ReactNode } from "react";
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Camera,
  Car,
  Check,
  Coffee,
  Compass,
  Film,
  Frame,
  Gamepad2,
  ImagePlus,
  Landmark,
  Lock,
  MapPin,
  Moon,
  Mountain,
  Music,
  Palette,
  Plus,
  Search,
  ShoppingBag,
  Sparkles,
  Sun,
  Trees,
  Trophy,
  Utensils,
  Wand2,
  Waves,
  X,
  type LucideIcon,
} from "lucide-react";
import {
  buildChecklistTemplate,
  EXPERIENCE_ACTIVITIES,
  EXPERIENCE_THEMES,
  EXPERIENCE_TYPES,
  MAX_TRIP_DAYS,
  tripDateCount,
  type ExperienceType,
  type TripCoverCredit,
} from "@travel-board/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { TripCoverPicker } from "@/components/trip-cover-picker";
import { TripMemberPicker } from "@/components/trip-member-picker";
import { applyChecklistTemplate } from "@/lib/board-checklists";
import { createBoard, type CreateBoardPayload } from "@/lib/boards";
import { listCatalogLabels, nearbyCatalogPlaces, searchProviderSuggestions } from "@/lib/catalog";
import { queryKeys } from "@/lib/queries";
import type { SearchUser } from "@/lib/types";

type Stage = 0 | 1 | 2 | 3 | 4 | 5;
type LocationMode = "city" | "multi" | "anywhere" | "later";
type ScheduleMode = "range" | "single" | "later";

const STAGES = [
  { label: "Experience", heading: "What are we planning?", copy: "Every great memory starts with a plan." },
  { label: "Board", heading: "How do you want to plan?", copy: "Choose a workspace that feels right for you." },
  { label: "Location", heading: "Where are we going?", copy: "Pick one city, build a multi-city route, or decide later." },
  { label: "Vibe", heading: "What's the vibe?", copy: "Choose the things you'd love to do." },
  { label: "Timing", heading: "When are we going?", copy: "Set the dates, or keep them flexible." },
  { label: "Personalize", heading: "Make it yours.", copy: "A cover, a title, and the people you want with you." },
] as const;

const POPULAR_CITIES = ["Jodhpur", "Jaipur", "Udaipur", "Delhi", "Mumbai", "Manali", "Goa"];

const ACTIVITY_ICONS: Record<string, LucideIcon> = {
  Sightseeing: Camera, Heritage: Landmark, Beaches: Waves, Mountains: Mountain,
  Museums: Landmark, "Road trips": Car, Shopping: ShoppingBag, "Local food": Utensils,
  Photography: Camera, Resorts: Sun, Adventure: Compass, "Cultural experiences": Landmark,
  "Gaming zones": Gamepad2, Bowling: Sparkles, Arcades: Gamepad2, Cafes: Coffee,
  Movies: Film, "Escape rooms": Lock, "Amusement parks": Sparkles,
  "Water parks": Waves, Karaoke: Music, Sports: Trophy, "Board game cafes": Sparkles,
  "Go-karting": Car, "Trampoline parks": Sparkles, Picnics: Sun,
  "Creative workshops": Palette, "Romantic restaurants": Utensils, "Cozy cafes": Coffee,
  "Rooftop dining": Sun, "Sunset points": Sun, "Scenic drives": Car,
  "Pottery workshops": Palette, "Art galleries": Frame, Bookstores: Landmark,
  "Dessert cafes": Coffee, Stargazing: Moon, "Cooking together": Utensils,
  "Live music": Music, "Long walks": Compass, Trekking: Mountain, Camping: Trees,
  Waterfalls: Waves, "Forest trails": Trees, "Mountain trails": Mountain,
  "Sunrise hikes": Sun, Wildlife: Camera, "Nature walks": Trees,
  "Scenic viewpoints": Camera, "Rooftop lounges": Sun, "Night markets": ShoppingBag,
  "Late-night cafes": Coffee, "Street food": Utensils, "Night drives": Car,
  "Comedy shows": Music, "Nightlife venues": Music, "Late-night gaming": Gamepad2,
};

function experienceImage(type: ExperienceType) {
  return `/experience/${EXPERIENCE_THEMES[type].image}`;
}

function formatDate(value: string) {
  if (!value) return "";
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function dateSummary(start: string, end: string, mode: ScheduleMode) {
  if (mode === "later" || !start) return "Dates open";
  if (mode === "single" || !end || start === end) return formatDate(start);
  const days = tripDateCount(start, end);
  return `${formatDate(start)} – ${formatDate(end)}${days ? ` · ${days} ${days === 1 ? "day" : "days"}` : ""}`;
}

function cleanDestination(value: string) {
  return [...new Set(value.split(",").map((part) => part.trim()).filter(Boolean))].join(", ");
}

export function BoardCreateFlow() {
  const router = useRouter();
  const reduceMotion = useReducedMotion();
  const queryClient = useQueryClient();
  const [stage, setStage] = useState<Stage>(0);
  const [direction, setDirection] = useState(1);
  const [experienceType, setExperienceType] = useState<ExperienceType>("TRIP");
  const [boardType, setBoardType] = useState<"ITINERARY" | "FREEFORM">("ITINERARY");
  const [destination, setDestination] = useState("");
  const [locationMode, setLocationMode] = useState<LocationMode>("city");
  const [locationQuery, setLocationQuery] = useState("");
  const [locating, setLocating] = useState(false);
  const [locationMessage, setLocationMessage] = useState("");
  const [activities, setActivities] = useState<string[]>([]);
  const [customActivity, setCustomActivity] = useState("");
  const [scheduleMode, setScheduleMode] = useState<ScheduleMode>("range");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [visibility, setVisibility] = useState<"PUBLIC" | "PRIVATE">("PRIVATE");
  const [members, setMembers] = useState<SearchUser[]>([]);
  const [cover, setCover] = useState<string | undefined>(experienceImage("TRIP"));
  const [coverCredit, setCoverCredit] = useState<TripCoverCredit | null>(null);
  const [coverTouched, setCoverTouched] = useState(false);
  const [coverPending, setCoverPending] = useState(false);
  const [templateKeys, setTemplateKeys] = useState<string[]>([]);
  const [created, setCreated] = useState<{ id: string; checklistFailed: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const theme = EXPERIENCE_THEMES[experienceType];
  const dateCount = tripDateCount(startDate, endDate);
  const requestedDays = dateCount ?? 7;
  const customActivities = activities.filter((activity) => !EXPERIENCE_ACTIVITIES[experienceType].includes(activity));
  const availableActivities = [...EXPERIENCE_ACTIVITIES[experienceType], ...customActivities];
  const templateGroups = useMemo(
    () => buildChecklistTemplate(experienceType, activities),
    [experienceType, activities],
  );
  const citiesQuery = useQuery({
    queryKey: ["catalog", "cities", "creation"],
    queryFn: ({ signal }) => listCatalogLabels("cities", signal),
    staleTime: 30 * 60_000,
    retry: false,
    enabled: stage === 2,
  });
  const providerCitiesQuery = useQuery({
    queryKey: ["provider-places", "city-suggestions", locationQuery.trim()],
    queryFn: ({ signal }) => searchProviderSuggestions(locationQuery.trim(), { maxResults: 10 }, signal),
    enabled: stage === 2 && locationQuery.trim().length >= 2,
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
  const cityNames = useMemo(() => {
    const catalog = citiesQuery.data?.items.map((city) => city.name) ?? [];
    const providerCities = providerCitiesQuery.data?.response.items
      .filter((place) => place.reference.providerType === "area")
      .map((place) => place.name) ?? [];
    return [...new Set([...providerCities, ...POPULAR_CITIES, ...catalog])].filter((city) =>
      city.toLowerCase().includes(locationQuery.trim().toLowerCase()),
    ).slice(0, 12);
  }, [citiesQuery.data, providerCitiesQuery.data, locationQuery]);
  const destinationChips = destination.split(",").map((part) => part.trim()).filter(Boolean);

  const create = useMutation({
    mutationFn: async () => {
      const payload: CreateBoardPayload = {
        title: (title.trim() || theme.defaultTitle).slice(0, 120),
        description: description.trim(),
        destination: cleanDestination(destination),
        experienceType,
        activityPreferences: activities,
        boardType: "ITINERARY",
        visibility,
        categoryId: null,
        startDate: scheduleMode === "later" ? null : startDate || null,
        endDate: scheduleMode === "range" ? endDate || startDate || null : scheduleMode === "single" ? startDate || null : null,
        dayCount: Math.min(MAX_TRIP_DAYS, Math.max(1, scheduleMode === "range" ? requestedDays : scheduleMode === "single" ? 1 : 7)),
        coverImageUrl: cover,
        coverCredit,
        reminderDays: 3,
        memberIds: members.map((member) => member.id),
      };
      const board = await createBoard(payload);
      let checklistFailed = false;
      if (templateKeys.length > 0) {
        try {
          await applyChecklistTemplate(board.id, templateKeys);
        } catch {
          checklistFailed = true;
        }
      }
      return { id: board.id, checklistFailed };
    },
    onSuccess: (board) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.myBoards });
      setCreated(board);
      window.setTimeout(() => router.push(`/boards/${board.id}?editor=1`), board.checklistFailed ? 1800 : 1000);
    },
    onError: (failure: Error) => setError(failure.message || "Could not create this plan."),
  });

  function go(next: Stage) {
    setError(null);
    setDirection(next > stage ? 1 : -1);
    setStage(next);
    window.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" });
  }

  function next() {
    if (stage < 5) go((stage + 1) as Stage);
  }

  function back() {
    if (stage === 0) router.push("/boards");
    else go((stage - 1) as Stage);
  }

  function chooseExperience(type: ExperienceType) {
    setExperienceType(type);
    setActivities([]);
    if (!coverTouched) setCover(experienceImage(type));
    const nextMode: ScheduleMode = type === "TRIP" || type === "HIKING" ? "range" : "single";
    setScheduleMode(nextMode);
    setStartDate("");
    setEndDate("");
    setTemplateKeys([]);
  }

  function selectCity(city: string) {
    if (locationMode === "multi") {
      setDestination((current) =>
        cleanDestination(current ? `${current}, ${city}` : city),
      );
    } else {
      setDestination(city);
      setLocationMode("city");
    }
    setLocationMessage("");
  }

  function removeDestination(city: string) {
    setDestination((current) =>
      current.split(",").map((part) => part.trim()).filter((part) => part && part !== city).join(", "),
    );
  }

  async function useCurrentCity() {
    if (!navigator.geolocation) {
      setLocationMessage("Location is not available in this browser. Search for a city instead.");
      return;
    }
    setLocating(true);
    setLocationMessage("");
    navigator.geolocation.getCurrentPosition(async ({ coords }) => {
      try {
        const nearby = await nearbyCatalogPlaces(coords.latitude, coords.longitude);
        const city = nearby.items[0]?.city.name;
        if (city) {
          setDestination(city);
          setLocationMode("city");
          setLocationMessage(`Using ${city}. You can change it anytime.`);
        } else {
          setLocationMessage("We could not match your location to a city. Search instead.");
        }
      } catch {
        setLocationMessage("We could not read nearby places. Search for a city instead.");
      } finally {
        setLocating(false);
      }
    }, () => {
      setLocating(false);
      setLocationMessage("Location permission was not granted. Search for a city instead.");
    }, { timeout: 8000, maximumAge: 60_000 });
  }

  function toggleActivity(activity: string) {
    setActivities((current) =>
      current.includes(activity)
        ? current.filter((item) => item !== activity)
        : [...current, activity],
    );
  }

  function addCustomActivity() {
    const value = customActivity.trim();
    if (!value) return;
    setActivities((current) => current.includes(value) ? current : [...current, value]);
    setCustomActivity("");
  }

  function surpriseMe() {
    const possible = EXPERIENCE_ACTIVITIES[experienceType].filter((activity) => !activities.includes(activity));
    const picked = [...possible].sort(() => Math.random() - 0.5).slice(0, 3);
    if (picked.length > 0) setActivities((current) => [...current, ...picked]);
  }

  function selectScheduleMode(mode: ScheduleMode) {
    setScheduleMode(mode);
    if (mode === "later") {
      setStartDate("");
      setEndDate("");
    }
  }

  function finishSetup() {
    setTemplateKeys(templateGroups.map((group) => group.key));
    go(5);
  }

  if (created) {
    return <CreationSuccess themeType={experienceType} boardId={created.id} checklistFailed={created.checklistFailed} />;
  }

  return (
    <main
      className="relative isolate min-h-[calc(100dvh-3.5rem)] overflow-hidden"
      style={{
        "--xp-accent": theme.accent,
        "--xp-soft": theme.soft,
        "--xp-surface": theme.surface,
        "--xp-ink": theme.ink,
        "--xp-highlight": theme.highlight,
        "--xp-on-accent": theme.onAccent,
      } as CSSProperties}
    >
      <AnimatePresence mode="sync">
        <motion.div
          key={theme.label}
          aria-hidden
          className="pointer-events-none absolute inset-0 -z-10"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduceMotion ? 0 : 0.45, ease: [0.22, 1, 0.36, 1] }}
          style={{
            background: theme.dark
              ? `radial-gradient(circle at 82% 8%, ${theme.accent}36 0%, transparent 34%), linear-gradient(150deg, ${theme.surface} 0%, #0f0e1a 100%)`
              : `radial-gradient(circle at 88% 2%, ${theme.soft}88 0%, transparent 38%), linear-gradient(155deg, ${theme.surface} 0%, var(--background) 62%)`,
          }}
        />
      </AnimatePresence>
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 opacity-[0.035] [background-image:radial-gradient(currentColor_1px,transparent_1px)] [background-size:18px_18px]" />

      <div className="mx-auto grid w-full max-w-6xl gap-8 px-4 pb-20 pt-4 sm:px-6 lg:grid-cols-[248px_minmax(0,1fr)] lg:pt-8">
        <CreationAside stage={stage} experienceType={experienceType} destination={destination} dateLabel={dateSummary(startDate, endDate, scheduleMode)} activityCount={activities.length} onStep={(step) => step < stage && go(step as Stage)} />

        <section className="min-w-0">
          <div className="mb-5 flex items-center gap-3">
            <Button type="button" size="icon-sm" variant="outline" aria-label={stage === 0 ? "Close creation" : "Back"} onClick={back} className="border-[var(--xp-ink)]/15 bg-white/70 backdrop-blur dark:bg-white/10">
              {stage === 0 ? <X /> : <ArrowLeft />}
            </Button>
            <div className="min-w-0 flex-1">
              <div className="mb-1 flex items-center justify-between text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--xp-ink)]/60">
                <span>{STAGES[stage].label}</span>
                <span className="tabular-nums">{stage + 1} / 6</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-[var(--xp-ink)]/10">
                <motion.div
                  className="h-full rounded-full bg-[var(--xp-accent)]"
                  initial={false}
                  animate={{ width: `${((stage + 1) / 6) * 100}%` }}
                  transition={{ duration: reduceMotion ? 0 : 0.35, ease: [0.22, 1, 0.36, 1] }}
                />
              </div>
            </div>
            <Button asChild variant="ghost" size="sm" className="hidden text-[var(--xp-ink)] hover:bg-black/5 sm:inline-flex">
              <Link href="/boards">Save & exit</Link>
            </Button>
          </div>

          <div className="overflow-hidden rounded-[28px] border border-white/60 bg-card/95 shadow-[0_24px_80px_-32px_rgba(25,25,25,0.28)] backdrop-blur-xl dark:border-white/10">
            <AnimatePresence mode="wait" custom={direction} initial={false}>
              <motion.div
                key={stage}
                custom={direction}
                initial={{ opacity: 0, x: reduceMotion ? 0 : direction * 24 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: reduceMotion ? 0 : direction * -18 }}
                transition={{ duration: reduceMotion ? 0 : 0.24, ease: [0.22, 1, 0.36, 1] }}
                className="p-5 sm:p-7"
              >
                <StepHeading stage={stage} themeType={experienceType} />

                {stage === 0 && <ExperienceStep selected={experienceType} onSelect={chooseExperience} onNext={next} />}
                {stage === 1 && <BoardTypeStep selected={boardType} onSelect={setBoardType} onNext={next} onBack={back} />}
                {stage === 2 && (
                  <LocationStep
                    mode={locationMode}
                    destination={destination}
                    onMode={(mode) => { setLocationMode(mode); if (mode === "anywhere" || mode === "later") setDestination(""); }}
                    onDestination={setDestination}
                    query={locationQuery}
                    onQuery={setLocationQuery}
                    cities={cityNames}
                    onCity={selectCity}
                    onRemoveCity={removeDestination}
                    onCurrentCity={useCurrentCity}
                    locating={locating}
                    message={locationMessage}
                    onBack={back}
                    onNext={next}
                    chips={destinationChips}
                  />
                )}
                {stage === 3 && (
                  <ActivitiesStep
                    activities={activities}
                    available={availableActivities}
                    custom={customActivity}
                    onCustom={setCustomActivity}
                    onAddCustom={addCustomActivity}
                    onToggle={toggleActivity}
                    onSurprise={surpriseMe}
                    onSkip={() => { setActivities([]); next(); }}
                    onBack={back}
                    onNext={next}
                  />
                )}
                {stage === 4 && (
                  <ScheduleStep
                    mode={scheduleMode}
                    onMode={selectScheduleMode}
                    start={startDate}
                    end={endDate}
                    onStart={setStartDate}
                    onEnd={setEndDate}
                    experienceType={experienceType}
                    onBack={back}
                    onNext={finishSetup}
                  />
                )}
                {stage === 5 && (
                  <PersonalizeStep
                    title={title}
                    setTitle={setTitle}
                    description={description}
                    setDescription={setDescription}
                    cover={cover}
                    onCover={(url, credit) => { setCover(url); setCoverCredit(credit); setCoverTouched(true); }}
                    coverPending={coverPending}
                    setCoverPending={setCoverPending}
                    visibility={visibility}
                    setVisibility={setVisibility}
                    members={members}
                    setMembers={setMembers}
                    templateGroups={templateGroups}
                    templateKeys={templateKeys}
                    setTemplateKeys={setTemplateKeys}
                    onBack={back}
                    onCreate={() => create.mutate()}
                    pending={create.isPending}
                    error={error}
                    experienceType={experienceType}
                    summary={`${theme.label}${destination ? ` · ${destination}` : ""}${startDate ? ` · ${dateSummary(startDate, endDate, scheduleMode)}` : ""}`}
                  />
                )}
              </motion.div>
            </AnimatePresence>
          </div>
        </section>
      </div>
    </main>
  );
}

function StepHeading({ stage, themeType }: { stage: Stage; themeType: ExperienceType }) {
  const theme = EXPERIENCE_THEMES[themeType];
  return (
    <header className="mb-6">
      <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.16em] text-[var(--xp-accent)]">
        <span className="inline-block size-1.5 rounded-full bg-current" />
        {theme.label}
      </p>
      <h1 className={`text-[2rem] font-bold leading-[1.08] tracking-[-0.045em] text-foreground sm:text-[2.6rem] ${stage === 0 && theme.editorial ? "font-serif" : ""}`}>
        {STAGES[stage].heading}
      </h1>
      <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted-foreground">{STAGES[stage].copy}</p>
    </header>
  );
}

function CreationAside({ stage, experienceType, destination, dateLabel, activityCount, onStep }: {
  stage: Stage;
  experienceType: ExperienceType;
  destination: string;
  dateLabel: string;
  activityCount: number;
  onStep: (step: number) => void;
}) {
  const theme = EXPERIENCE_THEMES[experienceType];
  return (
    <aside className="hidden lg:block">
      <div className="sticky top-24 space-y-4">
        <div className="overflow-hidden rounded-[24px] border border-white/60 bg-white/70 p-2 shadow-card backdrop-blur-xl dark:border-white/10 dark:bg-white/5">
          <div className="relative aspect-[4/3] overflow-hidden rounded-[18px]">
            <Image src={experienceImage(experienceType)} alt="" fill sizes="230px" className="object-cover" />
            <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" />
            <div className="absolute inset-x-3 bottom-3 text-white">
              <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-white/70">{theme.label}</p>
              <p className={`text-lg font-semibold leading-tight ${theme.editorial ? "font-serif" : ""}`}>{theme.kicker}</p>
            </div>
            <div className="absolute right-3 top-3 flex gap-1 rounded-full bg-black/35 p-1 backdrop-blur">
              {[theme.accent, theme.soft, theme.surface].map((color) => <span key={color} className="size-2.5 rounded-full ring-1 ring-white/40" style={{ backgroundColor: color }} />)}
            </div>
          </div>
          <dl className="space-y-1 px-2 py-3 text-[12px]">
            <div className="flex items-start justify-between gap-3 py-1"><dt className="text-muted-foreground">Where</dt><dd className="text-right font-medium">{destination || "Decide later"}</dd></div>
            <div className="flex items-start justify-between gap-3 py-1"><dt className="text-muted-foreground">When</dt><dd className="text-right font-medium">{dateLabel}</dd></div>
            <div className="flex items-start justify-between gap-3 py-1"><dt className="text-muted-foreground">Vibe</dt><dd className="text-right font-medium">{activityCount ? `${activityCount} selected` : "Open"}</dd></div>
          </dl>
        </div>

        <ol className="space-y-1 rounded-[20px] border border-white/60 bg-white/55 p-2 backdrop-blur-xl dark:border-white/10 dark:bg-white/5">
          {STAGES.map((item, index) => {
            const active = index === stage;
            const done = index < stage;
            return (
              <li key={item.label}>
                <button type="button" disabled={!done} onClick={() => onStep(index)} className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[12px] transition-colors ${active ? "bg-[var(--xp-accent)] text-[var(--xp-on-accent,white)]" : done ? "hover:bg-black/5" : "opacity-55"}`}>
                  <span className={`grid size-5 shrink-0 place-items-center rounded-full border text-[10px] font-bold ${active ? "border-current" : done ? "border-[var(--xp-accent)] bg-[var(--xp-accent)] text-white" : "border-muted-foreground/30"}`}>
                    {done ? <Check className="size-3" /> : index + 1}
                  </span>
                  <span className="font-semibold">{item.label}</span>
                </button>
              </li>
            );
          })}
        </ol>
        <p className="px-2 text-[11px] leading-relaxed text-muted-foreground">Your draft stays on this device while you move between steps.</p>
      </div>
    </aside>
  );
}

function StepActions({ children, onBack, backLabel = "Back", className = "" }: { children: ReactNode; onBack?: () => void; backLabel?: string; className?: string }) {
  return (
    <div className={`mt-7 flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-5 ${className}`}>
      {onBack ? <Button type="button" variant="ghost" onClick={onBack}><ArrowLeft /> {backLabel}</Button> : <span />}
      <div className="ml-auto flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

function ExperienceStep({ selected, onSelect, onNext }: { selected: ExperienceType; onSelect: (type: ExperienceType) => void; onNext: () => void }) {
  const reduceMotion = useReducedMotion();
  return (
    <>
      <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-3">
        {EXPERIENCE_TYPES.map((type, index) => {
          const theme = EXPERIENCE_THEMES[type];
          const active = selected === type;
          return (
            <motion.button
              key={type}
              type="button"
              aria-pressed={active}
              aria-label={`${theme.label}: ${theme.kicker}. ${theme.description}`}
              onClick={() => onSelect(type)}
              initial={reduceMotion ? false : { opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: reduceMotion ? 0 : index * 0.04, duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
              whileHover={reduceMotion ? undefined : { y: -2 }}
              whileTap={reduceMotion ? undefined : { scale: 0.985 }}
              className={`group relative h-40 overflow-hidden rounded-[18px] text-left outline-none transition-[box-shadow,transform] duration-200 focus-visible:ring-2 focus-visible:ring-[var(--xp-accent)] focus-visible:ring-offset-2 sm:h-48 ${active ? "ring-2 ring-[var(--xp-accent)] ring-offset-2 ring-offset-card shadow-[0_16px_36px_-18px_rgba(0,0,0,0.45)]" : "ring-1 ring-black/5 hover:shadow-[0_14px_30px_-20px_rgba(0,0,0,0.4)]"}`}
            >
              <Image src={experienceImage(type)} alt="" fill sizes="(max-width: 640px) 50vw, 360px" className={`object-cover transition-transform duration-500 ${active ? "scale-[1.045]" : "group-hover:scale-[1.02]"}`} />
              <div className="absolute inset-0" style={{ background: type === "DATE" ? "linear-gradient(to top, rgba(53,39,43,0.92) 0%, rgba(53,39,43,0.46) 52%, rgba(53,39,43,0.04) 100%)" : type === "NIGHT_OUT" ? "linear-gradient(to top, rgba(23,21,37,0.94) 0%, rgba(23,21,37,0.48) 55%, rgba(23,21,37,0.05) 100%)" : "linear-gradient(to top, rgba(20,22,20,0.86) 0%, rgba(20,22,20,0.34) 55%, transparent 100%)" }} />
              <div className="absolute inset-0 flex flex-col justify-between p-3.5">
                <div className="flex items-start justify-between gap-2">
                  <span className="rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.12em]" style={{ backgroundColor: type === "NIGHT_OUT" ? "rgba(255,255,255,0.9)" : "rgba(255,255,255,0.92)", color: theme.ink }}>{theme.label}</span>
                  <AnimatePresence>
                    {active && (
                      <motion.span initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.4, opacity: 0 }} className="grid size-6 place-items-center rounded-full bg-[var(--xp-accent)] text-white shadow">
                        <Check className="size-3.5" strokeWidth={3} />
                      </motion.span>
                    )}
                  </AnimatePresence>
                </div>
                <div className="text-white">
                  <p className={`font-semibold leading-tight ${type === "DATE" ? "font-serif text-xl" : "text-base sm:text-lg"}`}>{theme.kicker}</p>
                  <p className="mt-0.5 line-clamp-1 text-[11px] leading-snug text-white/75">{theme.description}</p>
                </div>
              </div>
            </motion.button>
          );
        })}
      </div>
      <StepActions>
        <Button type="button" variant="brand" onClick={onNext}>Continue <ArrowRight /></Button>
      </StepActions>
    </>
  );
}

function MockCanvas() {
  return (
    <div className="relative aspect-[16/9] overflow-hidden rounded-xl border border-border bg-[#f7f6f2]">
      <div className="absolute inset-0 opacity-50 [background-image:radial-gradient(#9d9b92_0.7px,transparent_0.7px)] [background-size:12px_12px]" />
      <div className="absolute left-[12%] top-[22%] w-[30%] overflow-hidden rounded-lg border bg-white shadow-sm">
        <div className="h-12 bg-[#c9d6c1]" />
        <div className="space-y-1 p-2"><span className="block h-1.5 w-4/5 rounded bg-zinc-300" /><span className="block h-1.5 w-1/2 rounded bg-zinc-200" /></div>
      </div>
      <div className="absolute left-[44%] top-[46%] w-[28%] overflow-hidden rounded-lg border bg-white shadow-sm">
        <div className="h-11 bg-[#e7cdb5]" />
        <div className="space-y-1 p-2"><span className="block h-1.5 w-3/4 rounded bg-zinc-300" /><span className="block h-1.5 w-2/5 rounded bg-zinc-200" /></div>
      </div>
      <div className="absolute right-[9%] top-[16%] grid size-6 place-items-center rounded-full bg-[#496B57] text-[9px] font-bold text-white ring-2 ring-white">1</div>
      <div className="absolute right-[20%] top-[56%] grid size-6 place-items-center rounded-full bg-[#496B57] text-[9px] font-bold text-white ring-2 ring-white">2</div>
      <svg className="absolute inset-0 h-full w-full" viewBox="0 0 100 56" fill="none" aria-hidden>
        <path d="M25 22 C34 29, 38 39, 52 40" stroke="#9b9a90" strokeWidth="0.7" strokeDasharray="2 1.7" />
      </svg>
    </div>
  );
}

function MockFreeform() {
  return (
    <div className="relative aspect-[16/9] overflow-hidden rounded-xl border border-border bg-[#eeeae3]">
      <div className="absolute left-[11%] top-[16%] h-[54%] w-[24%] rotate-[-7deg] rounded-sm bg-white p-1.5 shadow"><div className="h-[70%] bg-[#b9cbb5]" /><div className="mt-1 h-1 w-3/4 bg-zinc-300" /></div>
      <div className="absolute left-[39%] top-[10%] h-[45%] w-[24%] rotate-[5deg] rounded-sm bg-[#fff6c9] p-2 shadow"><div className="space-y-1"><div className="h-1 w-full bg-amber-700/20" /><div className="h-1 w-4/5 bg-amber-700/20" /><div className="h-1 w-3/5 bg-amber-700/20" /></div></div>
      <div className="absolute left-[43%] top-[58%] h-[26%] w-[28%] -rotate-2 rounded-md border-2 border-dashed border-rose-300 bg-rose-50/70" />
      <div className="absolute right-[9%] top-[18%] flex gap-1 rounded-full bg-white/90 p-1.5 shadow"><span className="size-3 rounded-full bg-[#9272DD]" /><span className="size-3 rounded-full bg-[#C99A4A]" /><span className="size-3 rounded-full bg-[#713849]" /></div>
      <div className="absolute inset-x-[18%] bottom-2 flex items-center justify-center gap-2 rounded-full bg-white/90 py-1.5 shadow"><span className="size-2 rounded-full bg-zinc-300" /><span className="size-2 rounded-full bg-zinc-300" /><span className="size-2 rounded-full bg-zinc-300" /><span className="size-2 rounded-full bg-zinc-300" /></div>
    </div>
  );
}

function BoardTypeStep({ selected, onSelect, onNext, onBack }: { selected: "ITINERARY" | "FREEFORM"; onSelect: (type: "ITINERARY" | "FREEFORM") => void; onNext: () => void; onBack: () => void }) {
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        <button type="button" aria-pressed={selected === "ITINERARY"} onClick={() => onSelect("ITINERARY")} className={`group rounded-[20px] border p-3 text-left transition-all ${selected === "ITINERARY" ? "border-[var(--xp-accent)] bg-[var(--xp-soft)]/30 shadow-card" : "border-border hover:border-[var(--xp-accent)]/40"}`}>
          <MockCanvas />
          <div className="mt-3 flex items-start justify-between gap-2">
            <div><p className="text-base font-bold">Standard Board</p><p className="mt-1 text-xs leading-relaxed text-muted-foreground">A structured visual workspace for places, days and planning together.</p></div>
            <span className="rounded-full bg-success-container px-2 py-1 text-[10px] font-bold text-success">Ready</span>
          </div>
        </button>
        <button type="button" disabled aria-disabled className="group rounded-[20px] border border-border p-3 text-left opacity-80">
          <MockFreeform />
          <div className="mt-3 flex items-start justify-between gap-2">
            <div><p className="flex items-center gap-2 text-base font-bold">Freeform Board</p><p className="mt-1 text-xs leading-relaxed text-muted-foreground">A creative space for polaroids, notes and ideas, your way.</p></div>
            <span className="shrink-0 rounded-full bg-muted px-2 py-1 text-[10px] font-bold text-muted-foreground">Coming soon</span>
          </div>
        </button>
      </div>
      <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground"><Lock className="size-3.5" /> Standard boards are the only workspace available for new plans right now.</p>
      <StepActions onBack={onBack}>
        <Button type="button" variant="brand" onClick={onNext}>Continue with Standard <ArrowRight /></Button>
      </StepActions>
    </>
  );
}

function LocationStep({
  mode, destination, onMode, onDestination, query, onQuery, cities, onCity, onRemoveCity, onCurrentCity, locating, message, onBack, onNext, chips,
}: {
  mode: LocationMode;
  destination: string;
  onMode: (mode: LocationMode) => void;
  onDestination: (value: string) => void;
  query: string;
  onQuery: (value: string) => void;
  cities: string[];
  onCity: (city: string) => void;
  onRemoveCity: (city: string) => void;
  onCurrentCity: () => void;
  locating: boolean;
  message: string;
  onBack: () => void;
  onNext: () => void;
  chips: string[];
}) {
  const options: { value: LocationMode; title: string; copy: string; icon: ReactNode }[] = [
    { value: "city", title: "Choose a city", copy: "One place, one clear plan.", icon: <MapPin /> },
    { value: "multi", title: "Multiple destinations", copy: "Build a route across cities.", icon: <Compass /> },
    { value: "anywhere", title: "Anywhere", copy: "A flexible plan with no fixed city.", icon: <Mountain /> },
    { value: "later", title: "Decide later", copy: "Start the plan and add a place when you know.", icon: <CalendarDays /> },
  ];
  return (
    <>
      <div className="grid grid-cols-2 gap-2">
        {options.map((option) => {
          const active = mode === option.value;
          return (
            <button key={option.value} type="button" aria-pressed={active} onClick={() => onMode(option.value)} className={`rounded-2xl border p-3 text-left transition-all ${active ? "border-[var(--xp-accent)] bg-[var(--xp-soft)]/35" : "border-border hover:border-[var(--xp-accent)]/40"}`}>
              <span className={`mb-2 grid size-8 place-items-center rounded-full ${active ? "bg-[var(--xp-accent)] text-white" : "bg-muted text-muted-foreground"}`}><span className="[&>svg]:size-4">{option.icon}</span></span>
              <p className="text-sm font-bold">{option.title}</p>
              <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">{option.copy}</p>
            </button>
          );
        })}
      </div>

      {mode !== "anywhere" && mode !== "later" && (
        <div className="mt-4 space-y-3 rounded-2xl border border-border p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-bold uppercase tracking-[0.12em] text-muted-foreground">Find a city</p>
            <Button type="button" size="xs" variant="ghost" disabled={locating} onClick={onCurrentCity}><Compass /> {locating ? "Finding you…" : "Use my location"}</Button>
          </div>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={query} onChange={(event) => onQuery(event.target.value)} placeholder="Search Jodhpur, Jaipur, Udaipur…" aria-label="Search cities" className="pl-9" />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {cities.map((city) => <button key={city} type="button" onClick={() => onCity(city)} className="rounded-full border border-border bg-card px-3 py-1.5 text-xs font-semibold transition-colors hover:border-[var(--xp-accent)] hover:bg-[var(--xp-soft)]/30">{city}</button>)}
            {cities.length === 0 && <p className="text-xs text-muted-foreground">No matching city. Type the destination below.</p>}
          </div>
          <div className="space-y-1">
            <Label htmlFor="creation-destination">Or type it yourself</Label>
            <Input id="creation-destination" value={destination} onChange={(event) => onDestination(event.target.value)} placeholder={mode === "multi" ? "Jodhpur, Jaipur, Udaipur" : "e.g. Jaipur, Rajasthan"} maxLength={200} />
          </div>
          {chips.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {chips.map((city) => <span key={city} className="inline-flex items-center gap-1 rounded-full bg-[var(--xp-soft)]/60 px-2.5 py-1 text-xs font-semibold"><MapPin className="size-3" />{city}<button type="button" onClick={() => onRemoveCity(city)} aria-label={`Remove ${city}`} className="rounded-full p-0.5 hover:bg-black/10"><X className="size-3" /></button></span>)}
            </div>
          )}
          {message && <p role="status" className="text-xs text-muted-foreground">{message}</p>}
        </div>
      )}
      {mode === "anywhere" && <p className="mt-4 rounded-2xl bg-[var(--xp-soft)]/30 p-4 text-sm text-muted-foreground">You can add places from anywhere. The board will stay flexible until you choose a home base.</p>}
      {mode === "later" && <p className="mt-4 rounded-2xl bg-[var(--xp-soft)]/30 p-4 text-sm text-muted-foreground">No problem. Add a destination from the board whenever the plan takes shape.</p>}

      <StepActions onBack={onBack}>
        <Button type="button" variant="brand" onClick={onNext}>Continue <ArrowRight /></Button>
      </StepActions>
    </>
  );
}

function ActivitiesStep({
  activities, available, custom, onCustom, onAddCustom, onToggle, onSurprise, onSkip, onBack, onNext,
}: {
  activities: string[];
  available: string[];
  custom: string;
  onCustom: (value: string) => void;
  onAddCustom: () => void;
  onToggle: (activity: string) => void;
  onSurprise: () => void;
  onSkip: () => void;
  onBack: () => void;
  onNext: () => void;
}) {
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-bold uppercase tracking-[0.12em] text-muted-foreground">{activities.length} selected</p>
        <Button type="button" size="xs" variant="ghost" onClick={onSurprise}><Wand2 /> Surprise me</Button>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
        {available.map((activity) => {
          const active = activities.includes(activity);
          const Icon = ACTIVITY_ICONS[activity] ?? Sparkles;
          return (
            <motion.button
              key={activity}
              type="button"
              aria-pressed={active}
              onClick={() => onToggle(activity)}
              whileTap={{ scale: 0.98 }}
              className={`group flex min-h-12 items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left text-[13px] font-semibold transition-colors ${active ? "border-[var(--xp-accent)] bg-[var(--xp-soft)] text-[var(--xp-ink)] shadow-sm" : "border-border bg-card text-foreground hover:border-[var(--xp-accent)]/45 hover:bg-[var(--xp-soft)]/30"}`}
            >
              <span className={`grid size-8 shrink-0 place-items-center rounded-lg transition-colors ${active ? "bg-[var(--xp-accent)] text-[var(--xp-on-accent,white)]" : "bg-muted text-muted-foreground group-hover:text-[var(--xp-accent)]"}`}>
                <Icon className="size-4" aria-hidden />
              </span>
              <span className="min-w-0 flex-1 leading-tight">{activity}</span>
              {active && <Check className="size-4 shrink-0" strokeWidth={3} style={{ color: "var(--xp-accent)" }} />}
            </motion.button>
          );
        })}
      </div>
      <div className="mt-5 flex gap-2">
        <Input value={custom} onChange={(event) => onCustom(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); onAddCustom(); } }} placeholder="Add your own activity" aria-label="Custom activity" maxLength={40} />
        <Button type="button" variant="outline" onClick={onAddCustom} disabled={!custom.trim()}><Plus /> Add</Button>
      </div>
      <StepActions onBack={onBack}>
        <Button type="button" variant="ghost" onClick={onSkip}>Skip</Button>
        <Button type="button" variant="brand" onClick={onNext}>Continue <ArrowRight /></Button>
      </StepActions>
    </>
  );
}

function ScheduleStep({
  mode, onMode, start, end, onStart, onEnd, experienceType, onBack, onNext,
}: {
  mode: ScheduleMode;
  onMode: (mode: ScheduleMode) => void;
  start: string;
  end: string;
  onStart: (value: string) => void;
  onEnd: (value: string) => void;
  experienceType: ExperienceType;
  onBack: () => void;
  onNext: () => void;
}) {
  const theme = EXPERIENCE_THEMES[experienceType];
  const range = experienceType === "TRIP" || experienceType === "HIKING";
  const summary = dateSummary(start, end, mode);
  const invalid = mode === "range" && start && end && !tripDateCount(start, end);
  return (
    <>
      <div className="flex flex-wrap gap-2">
        {range && <Button type="button" size="sm" variant={mode === "range" ? "brand" : "outline"} onClick={() => onMode("range")}>Date range</Button>}
        <Button type="button" size="sm" variant={mode === "single" ? "brand" : "outline"} onClick={() => onMode("single")}>{experienceType === "NIGHT_OUT" ? "One evening" : "One day"}</Button>
        <Button type="button" size="sm" variant={mode === "later" ? "brand" : "outline"} onClick={() => onMode("later")}>Flexible</Button>
      </div>

      {mode !== "later" ? (
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div className="space-y-1"><Label htmlFor="creation-start">{mode === "range" ? "Start date" : experienceType === "NIGHT_OUT" ? "Evening of" : "Date"}</Label><Input id="creation-start" type="date" value={start} onChange={(event) => onStart(event.target.value)} /></div>
          {mode === "range" && <div className="space-y-1"><Label htmlFor="creation-end">End date</Label><Input id="creation-end" type="date" min={start || undefined} value={end} onChange={(event) => onEnd(event.target.value)} /></div>}
        </div>
      ) : (
        <div className="mt-4 rounded-2xl bg-[var(--xp-soft)]/30 p-4 text-sm text-muted-foreground">Keep the dates open for now. You can add them later without losing the plan.</div>
      )}

      {mode !== "later" && (
        <div className="mt-4 flex items-center justify-between gap-3 rounded-2xl border border-[var(--xp-accent)]/20 bg-[var(--xp-soft)]/25 p-3.5">
          <div><p className="text-xs font-bold uppercase tracking-[0.12em] text-muted-foreground">{theme.label} timing</p><p className="mt-1 font-semibold">{summary || "Choose a date"}</p></div>
          <span className="grid size-10 place-items-center rounded-full bg-[var(--xp-accent)] text-white"><CalendarDays className="size-5" /></span>
        </div>
      )}
      {experienceType === "NIGHT_OUT" && <p className="mt-3 text-xs leading-relaxed text-muted-foreground">One evening stays grouped together. Exact start and end times can be added to each stop later, including after midnight.</p>}
      {experienceType === "DATE" && <p className="mt-3 text-xs leading-relaxed text-muted-foreground">The time of day is yours. Add a sunset, dinner or late-evening stop that fits the mood.</p>}
      {invalid && <p role="alert" className="mt-3 text-sm text-destructive">Choose an end date on or after the start date.</p>}

      <StepActions onBack={onBack}>
        <Button type="button" variant="brand" disabled={Boolean(invalid)} onClick={onNext}>Continue <ArrowRight /></Button>
      </StepActions>
    </>
  );
}

function PersonalizeStep({
  title, setTitle, description, setDescription, cover, onCover, coverPending, setCoverPending, visibility, setVisibility, members, setMembers, templateGroups, templateKeys, setTemplateKeys,   onBack, onCreate, pending, error, summary, experienceType,
}: {
  title: string;
  setTitle: (value: string) => void;
  description: string;
  setDescription: (value: string) => void;
  cover?: string;
  onCover: (url: string, credit: TripCoverCredit | null) => void;
  coverPending: boolean;
  setCoverPending: (pending: boolean) => void;
  visibility: "PUBLIC" | "PRIVATE";
  setVisibility: (value: "PUBLIC" | "PRIVATE") => void;
  members: SearchUser[];
  setMembers: (members: SearchUser[]) => void;
  templateGroups: ReturnType<typeof buildChecklistTemplate>;
  templateKeys: string[];
  setTemplateKeys: (keys: string[]) => void;
  onBack: () => void;
  onCreate: () => void;
  pending: boolean;
  error: string | null;
  summary: string;
  experienceType: ExperienceType;
}) {
  const theme = EXPERIENCE_THEMES[experienceType];
  return (
    <>
      <div className="grid gap-5 lg:grid-cols-[1.05fr_0.95fr]">
        <div className="space-y-4">
          <div className="space-y-2"><Label><ImagePlus className="size-4" /> Cover</Label><TripCoverPicker value={cover} onChange={onCover} onPending={setCoverPending} /></div>
        </div>
        <div className="space-y-4">
          <div className="space-y-1"><Label htmlFor="creation-title">Board title</Label><Input id="creation-title" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={120} placeholder={theme.defaultTitle || "Name your plan"} /></div>
          <div className="space-y-1"><Label htmlFor="creation-description">A short note <span className="font-normal text-muted-foreground">(optional)</span></Label><Textarea id="creation-description" rows={3} value={description} onChange={(event) => setDescription(event.target.value)} maxLength={2000} placeholder="What should people know before they open this plan?" /></div>
          <fieldset className="space-y-2">
            <legend className="text-sm font-semibold">Privacy</legend>
            {([["PRIVATE", "Shared", "Only you and invited travelers can open it."], ["PUBLIC", "Public", "Anyone can discover it in Explore."]] as const).map(([value, label, copy]) => (
              <button key={value} type="button" aria-pressed={visibility === value} onClick={() => setVisibility(value)} className={`flex w-full items-start gap-3 rounded-2xl border p-3 text-left transition-colors ${visibility === value ? "border-[var(--xp-accent)] bg-[var(--xp-soft)]/25" : "border-border hover:border-[var(--xp-accent)]/40"}`}>
                <span className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border ${visibility === value ? "border-[var(--xp-accent)] bg-[var(--xp-accent)] text-white" : "border-muted-foreground/30"}`}>{visibility === value && <Check className="size-3" strokeWidth={3} />}</span>
                <span><span className="block text-sm font-semibold">{label}</span><span className="mt-0.5 block text-xs text-muted-foreground">{copy}</span></span>
              </button>
            ))}
          </fieldset>
          <div className="rounded-2xl border border-border p-3"><TripMemberPicker selected={members} onChange={setMembers} /></div>
        </div>
      </div>

      {templateGroups.length > 0 && (
        <section className="mt-5 space-y-2 rounded-2xl border border-border p-3.5">
          <div className="flex items-center justify-between gap-2"><p className="text-sm font-semibold">Starter checklist</p><span className="text-[11px] text-muted-foreground">Optional</span></div>
          <div className="grid gap-1.5 sm:grid-cols-2">
            {templateGroups.map((group) => {
              const active = templateKeys.includes(group.key);
              return (
                <button key={group.key} type="button" aria-pressed={active} onClick={() => setTemplateKeys(active ? templateKeys.filter((key) => key !== group.key) : [...templateKeys, group.key])} className={`flex items-start gap-2 rounded-xl border p-2.5 text-left text-xs transition-colors ${active ? "border-[var(--xp-accent)]/50 bg-[var(--xp-soft)]/20" : "border-border"}`}>
                  <span className={`mt-0.5 grid size-4 shrink-0 place-items-center rounded border ${active ? "border-[var(--xp-accent)] bg-[var(--xp-accent)] text-white" : "border-muted-foreground/30"}`}>{active && <Check className="size-2.5" strokeWidth={3} />}</span>
                  <span><span className="block font-semibold">{group.title}</span><span className="mt-0.5 block text-[11px] text-muted-foreground">{group.tasks.length} tasks</span></span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      <div className="mt-5 flex items-center gap-2 rounded-2xl bg-[var(--xp-soft)]/30 px-3.5 py-3 text-xs text-muted-foreground"><Sparkles className="size-4 shrink-0 text-[var(--xp-accent)]" /> {summary}</div>
      {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
      <StepActions onBack={onBack}>
        <Button type="button" variant="brand" onClick={onCreate} disabled={pending || coverPending}>
          {pending ? "Creating…" : "Create Board"} {!pending && <ArrowRight />}
        </Button>
      </StepActions>
    </>
  );
}

function CreationSuccess({ themeType, boardId, checklistFailed }: { themeType: ExperienceType; boardId: string; checklistFailed: boolean }) {
  const theme = EXPERIENCE_THEMES[themeType];
  const reduceMotion = useReducedMotion();
  return (
    <main className="relative isolate flex min-h-[calc(100dvh-3.5rem)] items-center justify-center overflow-hidden px-4 py-12" style={{ background: theme.dark ? theme.surface : theme.surface }}>
      <div className="absolute inset-0 opacity-20"><Image src={experienceImage(themeType)} alt="" fill className="object-cover" /></div>
      <motion.div initial={reduceMotion ? false : { opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="relative w-full max-w-md rounded-[28px] bg-card/95 p-7 text-center shadow-[0_30px_90px_-30px_rgba(0,0,0,0.4)] backdrop-blur-xl">
        <motion.span initial={reduceMotion ? false : { scale: 0.4, rotate: -12 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 260, damping: 18 }} className="mx-auto grid size-16 place-items-center rounded-full text-white" style={{ backgroundColor: theme.accent }}>
          <Check className="size-8" strokeWidth={3} />
        </motion.span>
        <p className="mt-5 text-[11px] font-bold uppercase tracking-[0.16em]" style={{ color: theme.accent }}>{theme.label} is ready</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight">{theme.success}</h1>
        <p className="mt-2 text-sm text-muted-foreground">Opening your board so you can start adding places.</p>
        {checklistFailed && <p className="mt-3 rounded-xl bg-muted p-3 text-xs text-muted-foreground">The board was created, but the starter checklist could not be added. You can add it from Board options.</p>}
        <div className="mt-5 flex justify-center"><Button asChild variant="brand"><Link href={`/boards/${boardId}?editor=1`}>Open board <ArrowRight /></Link></Button></div>
      </motion.div>
    </main>
  );
}

