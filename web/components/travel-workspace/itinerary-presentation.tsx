"use client";

import { useState } from "react";
import { CalendarDays, Copy, Printer, Users } from "lucide-react";
import { MapPin } from "@/components/ui/brand-icons";
import { formatMinor, itinerarySummary, type ItineraryPresentation } from "@travel-board/shared";
import { Button } from "@/components/ui/button";
import { TravelMap } from "@/components/travel-map";
import { useWorkspaceTheme } from "@/hooks/use-workspace-theme";
import { PhotoAttribution, WorkspacePhoto, actionClass, formatWorkspaceDate, panelClass } from "./workspace-ui";

export function ItineraryPresentationView({ presentation }: { presentation: ItineraryPresentation }) {
  useWorkspaceTheme();
  const [copied, setCopied] = useState(false);
  const [showText, setShowText] = useState(false);
  const { title, description, destination, coverCredit, budget, travelers, days, entries, places } = presentation;
  const date = [formatWorkspaceDate(presentation.startDate), formatWorkspaceDate(presentation.endDate)].filter(Boolean).join(" – ");
  return (
    <main className="itinerary-print mx-auto w-full max-w-5xl flex-1 space-y-6 px-4 py-5 sm:space-y-8 sm:px-6 sm:py-8 print:max-w-none print:space-y-4 print:p-0">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="text-sm font-semibold">Outscout</div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => void navigator.clipboard.writeText(itinerarySummary(presentation)).then(() => setCopied(true), () => setShowText(true))}>
            <Copy /> {copied ? "Copied" : "Copy summary"}
          </Button>
          <Button type="button" className={actionClass} size="sm" onClick={() => window.print()}><Printer /> Print / Save PDF</Button>
        </div>
      </div>
      {showText && <textarea readOnly aria-label="Itinerary summary" value={itinerarySummary(presentation)} className="min-h-32 w-full rounded-xl border bg-card p-3 text-sm print:hidden" onFocus={(event) => event.target.select()} />}
      <article className="space-y-6 print:space-y-4">
        <header className="relative isolate flex min-h-64 items-end overflow-hidden rounded-[1.6rem] bg-[#1a3a2c] p-5 text-white sm:min-h-[340px] sm:p-8 print:min-h-0 print:break-inside-avoid print:bg-white print:p-0 print:text-black">
          <div className="print:hidden"><WorkspacePhoto src={presentation.coverImageUrl ?? "/board-cover.webp"} sizes="(max-width: 768px) 100vw, 1000px" eager />
            <div className="absolute inset-0 bg-linear-to-t from-black/85 via-black/35 to-black/5" /></div>
          <div className="relative z-10 min-w-0 space-y-2">
            <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-white/90 print:text-black">{destination && <><MapPin className="size-4" />{destination}</>}</p>
            <h1 className="max-w-3xl text-4xl font-bold tracking-tight sm:text-5xl print:text-3xl">{title}</h1>
            {description && <p className="max-w-xl text-sm text-white/90 print:text-black">{description}</p>}
            <p className="flex flex-wrap items-center gap-2 pt-1 text-sm"><CalendarDays className="size-4" /> {[date, days.length + (days.length === 1 ? " day" : " days")].filter(Boolean).join(" · ")}</p>
          </div>
          <div className="absolute bottom-3 right-3 print:hidden"><PhotoAttribution credit={coverCredit} overlay /></div>
        </header>
        {coverCredit && <p className="hidden text-xs print:block">Cover photo · {coverCredit.attribution} · <a href={coverCredit.sourceUrl}>Source</a> · <a href={coverCredit.licenseUrl}>License</a></p>}
        {(travelers.length > 0 || budget) && <div className="flex flex-wrap gap-3">
          {travelers.length > 0 && <div className={panelClass + " flex-1 space-y-1 px-4 py-3 print:break-inside-avoid"}><p className="flex items-center gap-2 font-semibold"><Users className="size-4" /> Travelers</p><p className="text-sm">{travelers.map(({ name }) => name).join(", ")}</p></div>}
          {budget && <div className={panelClass + " flex-1 space-y-1 px-4 py-3 print:break-inside-avoid"}><p className="font-semibold">Trip budget</p>
            <p className="text-sm">{formatMinor(budget.estimate, budget.currency)} estimated · {formatMinor(budget.actual, budget.currency)} spent</p></div>}
        </div>}
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] print:block">
          <aside className="space-y-3 lg:sticky lg:top-24 lg:self-start print:hidden">
            <h2 className="text-lg font-semibold">Trip overview</h2>
            <ol className="space-y-2 text-sm">{days.map((day, index) => <li key={index}>
              <a href={"#itinerary-day-" + index} className="flex items-center gap-3 rounded-lg border bg-card px-3 py-2 hover:bg-muted">
                <span className="grid size-6 place-items-center rounded-full bg-[#1a3a2c] text-xs text-white">{index + 1}</span>
                <span className="min-w-0 truncate">{day.title}</span>
              </a>
            </li>)}</ol>
            {places.length > 0 && <div className="flex h-[280px] flex-col"><TravelMap workspace points={places.map((place, index) => ({ ...place, id: String(index) }))} /></div>}
          </aside>
          <div className="space-y-4">
            {days.map((day, index) => <section key={index} id={"itinerary-day-" + index} className={panelClass + " scroll-mt-24 overflow-hidden print:border-0"}>
              <h2 className="border-b bg-muted/45 px-4 py-3 font-bold print:break-after-avoid print:bg-white print:px-0">
                <span className="mr-2 text-xs text-muted-foreground">Day {index + 1}</span>{day.title}
                {day.date && <span className="ml-2 text-xs font-normal text-muted-foreground">{formatWorkspaceDate(day.date)}</span>}
              </h2>
              <div className="space-y-3 p-4 print:px-0">
                {day.accommodation && <p className="text-sm"><strong>Stay</strong> · {day.accommodation}</p>}
                {day.notes && <p className="whitespace-pre-wrap text-sm">{day.notes}</p>}
                {day.spendingMinor != null && day.spendingCurrency && <p className="text-sm">{formatMinor(day.spendingMinor, day.spendingCurrency)} planned</p>}
                <ol className="space-y-3">
                  {entries.filter((entry) => entry.day === index).map(({ entry }, entryIndex) =>
                    <li key={entryIndex} className="flex items-start gap-3 border-b pb-3 last:border-0 print:break-inside-avoid">
                      <time className="w-12 shrink-0 pt-1 font-mono text-xs">{entry.startTime ?? "—"}</time>
                      {entry.imageUrl && <div className="relative size-14 shrink-0 overflow-hidden rounded-lg print:size-11"><WorkspacePhoto src={entry.imageUrl} sizes="80px" /></div>}
                      <div className="min-w-0"><h3 className="font-semibold">{entry.title}</h3>
                        {entry.durationMinutes && <p className="text-xs text-muted-foreground">{entry.durationMinutes} min</p>}
                        {entry.notes && <p className="text-sm text-muted-foreground">{entry.notes}</p>}
                        {entry.photoCredit && <><div className="print:hidden"><PhotoAttribution credit={entry.photoCredit} /></div>
                          <p className="hidden text-[9px] print:block">{entry.photoCredit.attribution} · <a href={entry.photoCredit.sourceUrl}>Source</a> · <a href={entry.photoCredit.licenseUrl}>License</a></p></>}
                      </div>
                    </li>,
                  )}
                </ol>
              </div>
            </section>)}
          </div>
        </div>
      </article>
      <footer className="border-t pt-4 text-xs text-muted-foreground">Planned with Outscout</footer>
      <style jsx global>{`
        @media print {
          @page { margin: 17mm; }
          body:has(.itinerary-print) { background: white !important; color: black !important; }
          body:has(.itinerary-print) header:not(.itinerary-print header),
          body:has(.itinerary-print) nav:not(.itinerary-print nav),
          body:has(.itinerary-print) footer:not(.itinerary-print footer) { display: none !important; }
          .itinerary-print {
            color-scheme: light;
            --background: white;
            --card: white;
            --foreground: black;
            --muted-foreground: #484848;
            --border: #d8d8d8;
          }
        }
      `}</style>
    </main>
  );
}
