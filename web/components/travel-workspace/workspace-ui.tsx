import Image from "next/image";
import type { ComponentProps, ReactNode } from "react";
import { Image as ImageIcon, Info } from "lucide-react";
import type { TripCoverCredit } from "@travel-board/shared";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

export const actionClass = "bg-[#1a3a2c] text-white shadow-none hover:bg-[#28523f] dark:bg-[#b7f633] dark:text-[#17210c] dark:hover:bg-[#c8fb65]";
export const panelClass = "rounded-2xl border border-border bg-card";

export function WorkspacePhoto({ src, sizes, className, eager = false }: {
  src: string | null | undefined; sizes: string; className?: string; eager?: boolean;
}) {
  if (!src) return <div aria-hidden className={cn("absolute inset-0 grid place-items-center bg-muted text-muted-foreground", className)}><ImageIcon className="size-5" /></div>;
  // Travel photography includes app uploads and licensed remote catalog photos.
  // Browser loading also preserves access to loopback assets in local development.
  return <Image src={src} alt="" fill className={cn("object-cover", className)} sizes={sizes} unoptimized={src.startsWith("http")} loading={eager ? "eager" : "lazy"} />;
}

export function PhotoAttribution({ credit, overlay = false }: { credit: TripCoverCredit | null | undefined; overlay?: boolean }) {
  if (!credit) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" aria-label="Photo credit" title="Photo credit" variant="ghost" size="icon-sm"
          className={overlay ? "bg-black/60 text-white hover:bg-black/80 hover:text-white" : "text-muted-foreground"}>
          <Info aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-w-[min(20rem,85vw)] space-y-2 p-3 text-xs">
        <p>{credit.attribution}</p>
        <div className="flex flex-wrap gap-3">
          <a className="underline underline-offset-4" href={credit.sourceUrl} target="_blank" rel="noreferrer">Photo source</a>
          <a className="underline underline-offset-4" href={credit.licenseUrl} target="_blank" rel="noreferrer">License</a>
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function WorkspaceSelect({ className, children, ...props }: ComponentProps<"select">) {
  return (
    <select {...props} className={cn("h-10 min-w-0 rounded-xl border border-input bg-card px-3 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-60", className)}>
      {children}
    </select>
  );
}

export function WorkspaceEmpty({ icon, title, children, action }: { icon: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="grid min-h-44 place-content-center justify-items-center gap-2 px-5 py-8 text-center">
      <span className="mb-1 grid size-11 place-items-center rounded-xl bg-muted text-foreground">{icon}</span>
      <h3 className="font-semibold tracking-tight">{title}</h3>
      {children && <div className="max-w-sm text-sm leading-relaxed text-muted-foreground">{children}</div>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function WorkspaceLoading({ label }: { label: string }) {
  return <div role="status" className={cn(panelClass, "space-y-4 p-5")}>
    <span className="sr-only">{label}</span>
    <div className="h-4 w-1/3 animate-pulse rounded-md bg-muted motion-reduce:animate-none" />
    <div className="h-32 animate-pulse rounded-xl bg-muted motion-reduce:animate-none" />
    <div className="h-4 w-1/2 animate-pulse rounded-md bg-muted motion-reduce:animate-none" />
  </div>;
}

export function formatWorkspaceDate(value: string | null | undefined, options: Intl.DateTimeFormatOptions = { weekday: "short", month: "short", day: "numeric" }) {
  if (!value) return null;
  const date = new Date(value.slice(0, 10));
  return Number.isNaN(date.valueOf()) ? null : new Intl.DateTimeFormat(undefined, { ...options, timeZone: "UTC" }).format(date);
}
