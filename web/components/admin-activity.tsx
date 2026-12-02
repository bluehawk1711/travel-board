"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { motion, useReducedMotion } from "motion/react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { authFetch } from "@/lib/api";

const series = {
  accounts: { label: "New accounts", color: "var(--success)" },
  trips: { label: "Boards created", color: "var(--primary)" },
  reports: { label: "Reports submitted", color: "var(--brand-deep)" },
} as const;
type Metric = keyof typeof series;
type Point = { day: string } & Record<Metric, number>;
const metrics = Object.keys(series) as Metric[];
const dateFormat = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});
const dateLabel = (day: string) => dateFormat.format(new Date(day));

export function AdminActivity() {
  const reduced = useReducedMotion();
  const [days, setDays] = useState(30);
  const [metric, setMetric] = useState<Metric>("trips");
  const [selected, setSelected] = useState<string>();
  const query = useQuery({
    queryKey: ["admin", "analytics", days],
    queryFn: ({ signal }) =>
      authFetch<Point[]>(`/admin/analytics?days=${days}`, { signal }),
    retry: false,
    staleTime: 0,
    gcTime: 0,
  });
  const points = query.data ?? [];
  const selectedIndex = points.findIndex((point) => point.day === selected);
  const activeIndex = selectedIndex < 0 ? points.length - 1 : selectedIndex;
  const active = points[activeIndex];
  const max = Math.max(2, ...points.map((point) => point[metric]));
  const step = Math.ceil(max / 4);
  const ceiling = step * 4;
  const width = 720;
  const height = 182;
  const plotWidth = width - 54;
  const plotHeight = height - 36;
  const interval = plotWidth / Math.max(1, points.length);
  const color = series[metric].color;
  const total = points.reduce((sum, point) => sum + point[metric], 0);
  const labels = [
    ...new Set([0, Math.floor((points.length - 1) / 2), points.length - 1]),
  ];

  return (
    <section
      aria-labelledby="activity-heading"
      className="min-w-0 space-y-4 rounded-2xl border border-border bg-card p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="activity-heading" className="text-xl font-bold tracking-tight">
          Platform activity
        </h2>
        <div
          role="group"
          aria-label="Activity range"
          className="flex gap-1 rounded-full bg-muted p-1"
        >
          {[7, 30, 90].map((range) => (
            <Button
              key={range}
              size="sm"
              variant={days === range ? "outline" : "ghost"}
              aria-pressed={days === range}
              onClick={() => {
                setDays(range);
                setSelected(undefined);
              }}
            >
              {range} days
            </Button>
          ))}
        </div>
      </div>
      <Card className="gap-4 overflow-hidden rounded-xl border-0 bg-secondary/60 p-3 shadow-none sm:p-4">
        <div
          role="group"
          aria-label="Activity measure"
          className="flex flex-wrap gap-2"
        >
          {metrics.map((key) => (
            <Button
              key={key}
              size="sm"
              variant={key === metric ? "secondary" : "ghost"}
              aria-pressed={key === metric}
              onClick={() => setMetric(key)}
            >
              <span
                className="size-2 rounded-full"
                style={{ backgroundColor: series[key].color }}
              />
              {series[key].label}
            </Button>
          ))}
        </div>
        {query.isError ? (
          <div className="flex items-center gap-3">
            <p role="alert" className="text-sm">
              Activity data could not load.
            </p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void query.refetch()}
            >
              Retry
            </Button>
          </div>
        ) : !active || query.isFetching ? (
          <p role="status" className="text-sm text-muted-foreground">
            Loading activity…
          </p>
        ) : (
          <figure className="space-y-3">
            <figcaption className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="flex flex-wrap items-baseline gap-x-2">
                <strong className="text-2xl tabular-nums">
                  {total.toLocaleString()}
                </strong>
                <span className="text-sm text-muted-foreground">
                  {series[metric].label.toLowerCase()} in {days} days
                </span>
              </span>
              <div className="flex items-center gap-1">
                <Button variant="ghost" size="icon-sm" aria-label="Previous day"
                  disabled={activeIndex === 0} onClick={() => setSelected(points[activeIndex - 1].day)}>
                  <ChevronLeft />
                </Button>
                <output className="text-xs text-muted-foreground tabular-nums">
                  {dateLabel(active.day)} UTC · {active[metric].toLocaleString()}
                </output>
                <Button variant="ghost" size="icon-sm" aria-label="Next day"
                  disabled={activeIndex === points.length - 1} onClick={() => setSelected(points[activeIndex + 1].day)}>
                  <ChevronRight />
                </Button>
              </div>
            </figcaption>
            <svg
              viewBox={`0 0 ${width} ${height}`}
              className="w-full"
              role="img"
              aria-label={`Daily ${series[metric].label.toLowerCase()} over ${days} days`}
            >
              {[0, 1, 2, 3, 4].map((tick) => {
                const y = 12 + plotHeight - (tick / 4) * plotHeight;
                return (
                  <g key={tick}>
                    <text
                      x="36"
                      y={y + 4}
                      textAnchor="end"
                      className="fill-muted-foreground text-xs"
                    >
                      {tick * step}
                    </text>
                    <line
                      x1="46"
                      x2={width - 8}
                      y1={y}
                      y2={y}
                      className="stroke-border"
                    />
                  </g>
                );
              })}
              {points.map((point, index) => {
                const barHeight = (point[metric] / ceiling) * plotHeight;
                const x = 46 + index * interval;
                return (
                  <g
                    key={point.day}
                    onPointerEnter={() => setSelected(point.day)}
                    onClick={() => setSelected(point.day)}
                  >
                    <title>
                      {dateLabel(point.day)} UTC · {point[metric]}
                    </title>
                    <rect
                      x={x}
                      y="12"
                      width={interval}
                      height={plotHeight}
                      fill="transparent"
                    />
                    {barHeight > 0 && (
                      <motion.rect
                        key={metric}
                        x={x + interval * 0.15}
                        y={12 + plotHeight - barHeight}
                        width={interval * 0.7}
                        height={barHeight}
                        rx="2"
                        fill={color}
                        style={{ transformBox: "fill-box", originY: 1 }}
                        initial={reduced ? false : { scaleY: 0 }}
                        animate={{
                          scaleY: 1,
                          opacity: point.day === active.day ? 1 : 0.71,
                        }}
                        transition={{
                          scaleY: {
                            duration: reduced ? 0 : 0.36,
                            delay: reduced ? 0 : Math.min(index * 0.012, 0.22),
                          },
                        }}
                      />
                    )}
                  </g>
                );
              })}
              {labels.map((index) => (
                <text
                  key={index}
                  x={46 + (index + 0.5) * interval}
                  y={height - 4}
                  textAnchor={
                    index === 0
                      ? "start"
                      : index === points.length - 1
                        ? "end"
                        : "middle"
                  }
                  className="fill-muted-foreground text-xs"
                >
                  {dateLabel(points[index].day)}
                </text>
              ))}
            </svg>
          </figure>
        )}
      </Card>
    </section>
  );
}
