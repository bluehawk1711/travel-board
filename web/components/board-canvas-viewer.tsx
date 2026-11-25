"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { Maximize2, Minus, Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { BoardDetail, BoardItem, BoardSection } from "@/lib/board-types";

/** Card size in world units (mirrors the mobile canvas geometry). */
const NODE_W = 220;
const NODE_H = 150;
const MIN_SCALE = 0.2;
const MAX_SCALE = 2;

interface NodeBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Default slot for a card that has never been placed on the canvas. */
function defaultSlot(index: number): { x: number; y: number } {
  const columns = 5;
  const col = index % columns;
  const row = Math.floor(index / columns);
  return { x: 80 + col * (NODE_W + 40), y: 80 + row * (NODE_H + 40) };
}

function itemBox(item: BoardItem, index: number): NodeBox {
  return {
    x: item.canvasX ?? defaultSlot(index).x,
    y: item.canvasY ?? defaultSlot(index).y,
    w: item.canvasW ?? NODE_W,
    h: item.canvasH ?? NODE_H,
  };
}

function frameBox(section: BoardSection): NodeBox | null {
  if (
    section.canvasX == null ||
    section.canvasY == null ||
    section.canvasW == null ||
    section.canvasH == null
  ) {
    return null;
  }
  return {
    x: section.canvasX,
    y: section.canvasY,
    w: section.canvasW,
    h: section.canvasH,
  };
}

/**
 * Read-only canvas view of a freeform board (EDITOR_V2_PLAN.md Phase 5 —
 * "read-only canvas viewer").
 *
 * The canvas is stored in world coordinates; this component only pans and
 * zooms the same geometry the mobile editor writes.
 */
export function BoardCanvasViewer({ board }: { board: BoardDetail }) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(0.6);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const drag = useRef<{ x: number; y: number; ox: number; oy: number } | null>(
    null,
  );

  const items = useMemo(
    () => board.sections.flatMap((section) => section.items),
    [board.sections],
  );

  const boxes = useMemo(
    () => items.map((item, index) => ({ item, box: itemBox(item, index) })),
    [items],
  );

  const frames = useMemo(
    () =>
      board.sections
        .map((section) => ({ section, box: frameBox(section) }))
        .filter((entry): entry is { section: BoardSection; box: NodeBox } =>
          entry.box !== null,
        ),
    [board.sections],
  );

  /** Fit every card and frame into the visible area. */
  const fit = useCallback(() => {
    const container = containerRef.current;
    if (!container) return;
    const all = [
      ...boxes.map((entry) => entry.box),
      ...frames.map((entry) => entry.box),
    ];
    if (all.length === 0) return;
    const minX = Math.min(...all.map((box) => box.x));
    const minY = Math.min(...all.map((box) => box.y));
    const maxX = Math.max(...all.map((box) => box.x + box.w));
    const maxY = Math.max(...all.map((box) => box.y + box.h));
    const width = Math.max(maxX - minX, 1);
    const height = Math.max(maxY - minY, 1);
    const next = Math.min(
      MAX_SCALE,
      Math.max(
        MIN_SCALE,
        Math.min(container.clientWidth / width, container.clientHeight / height) *
          0.9,
      ),
    );
    setScale(next);
    setOffset({
      x: (container.clientWidth - width * next) / 2 - minX * next,
      y: (container.clientHeight - height * next) / 2 - minY * next,
    });
  }, [boxes, frames]);

  const zoomBy = (factor: number) => {
    const container = containerRef.current;
    if (!container) return;
    const next = Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale * factor));
    // Keep the centre of the viewport stable while zooming.
    const cx = container.clientWidth / 2;
    const cy = container.clientHeight / 2;
    const ratio = next / scale;
    setOffset({
      x: cx - (cx - offset.x) * ratio,
      y: cy - (cy - offset.y) * ratio,
    });
    setScale(next);
  };

  if (items.length === 0) {
    return (
      <div className="mt-8 rounded-2xl border border-dashed border-zinc-300 py-16 text-center dark:border-zinc-700">
        <p className="text-zinc-500 dark:text-zinc-400">
          This canvas is empty — add cards from the mobile app.
        </p>
      </div>
    );
  }

  return (
    <div className="mt-8">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">
          Canvas
        </h2>
        <div className="flex items-center gap-1">
          <Button
            variant="outline"
            size="icon-sm"
            className="cursor-pointer"
            aria-label="Zoom out"
            onClick={() => zoomBy(1 / 1.25)}
          >
            <Minus className="size-4" />
          </Button>
          <Button
            variant="outline"
            size="icon-sm"
            className="cursor-pointer"
            aria-label="Zoom in"
            onClick={() => zoomBy(1.25)}
          >
            <Plus className="size-4" />
          </Button>
          <Button
            variant="outline"
            size="icon-sm"
            className="cursor-pointer"
            aria-label="Fit to screen"
            onClick={fit}
          >
            <Maximize2 className="size-4" />
          </Button>
        </div>
      </div>

      <div
        ref={containerRef}
        className="relative h-[520px] w-full cursor-grab overflow-hidden rounded-2xl border border-border bg-muted/30 active:cursor-grabbing"
        onPointerDown={(event) => {
          drag.current = {
            x: event.clientX,
            y: event.clientY,
            ox: offset.x,
            oy: offset.y,
          };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          const state = drag.current;
          if (!state) return;
          setOffset({
            x: state.ox + (event.clientX - state.x),
            y: state.oy + (event.clientY - state.y),
          });
        }}
        onPointerUp={(event) => {
          drag.current = null;
          event.currentTarget.releasePointerCapture(event.pointerId);
        }}
        onPointerCancel={() => {
          drag.current = null;
        }}
      >
        <div
          className="absolute left-0 top-0 origin-top-left"
          style={{
            transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale})`,
          }}
        >
          {/* Day frames */}
          {frames.map(({ section, box }) => (
            <div
              key={section.id}
              className="pointer-events-none absolute rounded-2xl border-2 border-dashed border-border"
              style={{
                left: box.x,
                top: box.y,
                width: box.w,
                height: box.h,
              }}
            >
              <span className="absolute -top-6 left-2 rounded-full bg-background px-2 py-0.5 text-xs font-semibold text-muted-foreground">
                {section.title}
              </span>
            </div>
          ))}

          {/* Cards */}
          {boxes.map(({ item, box }) => (
            <div
              key={item.id}
              className={cn(
                "absolute overflow-hidden rounded-2xl border border-border bg-card p-3 shadow-lg",
              )}
              style={{
                left: box.x,
                top: box.y,
                width: box.w,
                height: box.h,
                transform: item.rotation ? `rotate(${item.rotation}deg)` : undefined,
              }}
            >
              {item.imageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={item.imageUrl}
                  alt={item.title}
                  className="mb-2 h-20 w-full rounded-lg object-cover"
                />
              ) : null}
              <p className="line-clamp-2 text-sm font-semibold">{item.title}</p>
              {item.description ? (
                <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                  {item.description}
                </p>
              ) : null}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
