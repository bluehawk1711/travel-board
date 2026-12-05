"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Background, BaseEdge, Handle, MarkerType, MiniMap, Position, ReactFlow, ReactFlowProvider,
  getBezierPath, useReactFlow, useNodesInitialized,
  type Edge, type EdgeProps, type Node, type NodeProps, type OnNodeDrag, type Viewport,
} from "@xyflow/react";
import "@xyflow/react/style.css";
import {
  ArrowLeft, BedDouble, Check, Coffee, Focus, Landmark, LayoutGrid, Maximize2, Minimize2, Minus, MoreHorizontal, Redo2, RotateCcw, Undo2,
} from "lucide-react";
import { Plus } from "@/components/ui/brand-icons";
import {
  arrangeTravelBoard, defaultTravelPosition, isDestination, TRAVEL_CARD, visitConnections, visitingOrder,
  type TravelLayout,
} from "@travel-board/shared";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { BoardDetail, BoardItem } from "@/lib/board-types";
import type { CanvasPositionPatch } from "@/lib/boards";
import { cn } from "@/lib/utils";
import { WorkspaceEmpty, WorkspacePhoto, actionClass, panelClass } from "./workspace-ui";

type DestinationNode = Node<{
  item: BoardItem;
  number?: number;
  day: string;
  last?: boolean;
  open: (itemId: string) => void;
}, "destination">;

type JourneyEdge = Edge<{ crossDay: boolean }, "journey">;
type Geometry = { id: string; x: number | null; y: number | null };
type LayoutChange = { before: Geometry[]; after: Geometry[] };

const layoutOptions: { key: TravelLayout; label: string }[] = [
  { key: "horizontal", label: "Horizontal journey" },
  { key: "vertical", label: "Vertical journey" },
  { key: "day-grouped", label: "Group by day" },
  { key: "compact", label: "Compact" },
];

const DestinationCard = memo(function DestinationCard({ data: { item, number, day, last, open }, selected, dragging }: NodeProps<DestinationNode>) {
  const locality = [item.visit?.city, item.visit?.country].filter(Boolean).join(", ");
  const details = [day, item.startTime?.slice(0, 5), item.visit?.durationMinutes ? item.visit.durationMinutes + " min" : null].filter(Boolean).join(" · ");
  const Category = item.type === "HOTEL" ? BedDouble : item.type === "RESTAURANT" ? Coffee : Landmark;
  const stage = item.visit?.status === "visited" ? "Visited" : number === 1 ? "Start" : last ? "Finish" : !number ? "Unscheduled" : null;
  return (
    <div data-destination-card={item.id} className={cn("group overflow-hidden rounded-2xl border bg-card shadow-md motion-safe:transition-shadow", !number && "border-dashed", selected && "ring-2 ring-[#74a64f]", dragging && "cursor-grabbing shadow-lg")}>
      <Handle type="target" position={Position.Left} isConnectable={false} className="pointer-events-none opacity-0" />
      <div className="relative h-[88px] overflow-hidden bg-muted">
        <WorkspacePhoto src={item.imageUrl} sizes="220px" />
        <span className="absolute left-2 top-2 grid min-w-7 place-items-center rounded-full bg-[#1a3a2c] px-1.5 py-1 text-xs font-bold tabular-nums text-white">
          {number ?? "–"}
        </span>
        {stage && <span className="absolute bottom-2 left-2 flex items-center gap-1 rounded-full bg-black/75 px-2 py-0.5 text-[10px] font-semibold text-white">{stage === "Visited" && <Check className="size-3" />}{stage}</span>}
        <Button type="button" size="icon-sm" variant="ghost" aria-label={"Actions for visit " + item.title}
          onClick={() => open(item.id)} className="nodrag absolute right-2 top-2 size-7 rounded-lg bg-black/65 text-white hover:bg-black/85 hover:text-white"><MoreHorizontal /></Button>
      </div>
      <div className="px-3 pb-2.5 pt-1.5">
        <Button type="button" variant="ghost" className="nodrag block h-auto w-full truncate rounded-md px-0 py-1 text-left font-bold"
          aria-label={"Visit details for " + item.title} onClick={() => open(item.id)}>{item.title}</Button>
        <p className="flex items-center gap-1 text-[11px] text-muted-foreground"><Category aria-hidden className="size-3 shrink-0" /><span className="truncate">{[locality, item.placeCategory].filter(Boolean).join(" · ") || "Destination"}</span></p>
        <p className="mt-1 truncate text-[11px] font-semibold">{details}</p>
      </div>
      <Handle type="source" position={Position.Right} isConnectable={false} className="pointer-events-none opacity-0" />
    </div>
  );
});

function JourneyConnector(props: EdgeProps<JourneyEdge>) {
  const [path] = getBezierPath(props);
  return <BaseEdge id={props.id} path={path} markerEnd={props.markerEnd}
    style={{ stroke: props.data?.crossDay ? "#a47743" : "#6d8976", strokeWidth: 2, strokeDasharray: props.data?.crossDay ? "7 5" : undefined }} />;
}

const nodeTypes = { destination: DestinationCard };
const edgeTypes = { journey: JourneyConnector };
const minZoom = 0.18;
const maxZoom = 2.25;
function readViewport(key: string): Viewport | undefined {
  try {
    const stored = JSON.parse(localStorage.getItem(key) ?? "null") as (Viewport & { browserWidth?: number }) | null;
    return stored && [stored.x, stored.y, stored.zoom].every(Number.isFinite) && stored.zoom >= minZoom && stored.zoom <= maxZoom
      && (!stored.browserWidth || Math.abs(window.innerWidth - stored.browserWidth) < 160) ? stored : undefined;
  } catch { return undefined; }
}

interface SpatialBoardProps {
  board: BoardDetail;
  editable: boolean;
  onOpen: (itemId: string) => void;
  onSelect: (itemId: string) => void;
  onAdd: () => void;
  onCommit: (positions: CanvasPositionPatch[]) => Promise<void>;
  viewerId?: string;
}

export default function SpatialBoard(props: SpatialBoardProps) {
  return <ReactFlowProvider><SpatialBoardContent {...props} /></ReactFlowProvider>;
}

function SpatialBoardContent({ board, editable, onOpen, onSelect, onAdd, onCommit, viewerId }: SpatialBoardProps) {
  const flow = useReactFlow<DestinationNode, JourneyEdge>();
  const initialized = useNodesInitialized();
  const host = useRef<HTMLDivElement>(null);
  const dragging = useRef<Geometry[] | null>(null);
  const requestPending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [past, setPast] = useState<LayoutChange[]>([]);
  const [future, setFuture] = useState<LayoutChange[]>([]);
  const [error, setError] = useState<string | null>(null);
  const viewportKey = "outscout:trip-viewport:" + (viewerId ?? "public") + ":" + board.id;
  const [viewport] = useState(() => readViewport(viewportKey));
  const initialFit = useRef(false);
  const sequence = useMemo(() => visitingOrder(board.sections), [board.sections]);
  const nodes = useMemo<DestinationNode[]>(() => {
    const numbered = new Map(sequence.map(({ item, number }) => [item.id, number]));
    return board.sections.flatMap((section) => section.items.filter(isDestination).map((item) => ({ item, day: section.title })))
      .map(({ item, day }, index) => ({
        id: item.id, type: "destination",
        position: item.canvasX !== null && item.canvasY !== null ? { x: item.canvasX, y: item.canvasY } : defaultTravelPosition(index),
        width: TRAVEL_CARD.width, height: TRAVEL_CARD.height, ariaLabel: item.title,
        data: { item, day, number: numbered.get(item.id), last: numbered.get(item.id) === sequence.length, open: onOpen },
      }));
  }, [board.sections, sequence, onOpen]);
  const edges = useMemo<JourneyEdge[]>(() => visitConnections(board.sections).map(({ id, source, target, crossDay }) => ({
    id, source, target, type: "journey", data: { crossDay },
    markerEnd: { type: MarkerType.ArrowClosed, color: crossDay ? "#a47743" : "#6d8976", width: 16, height: 16 },
  })), [board.sections]);
  const saved = useMemo(() => new Map(nodes.map(({ data: { item } }) => [item.id, { id: item.id, x: item.canvasX, y: item.canvasY }])), [nodes]);
  const restoreNodes = useCallback(() => {
    if (dragging.current || requestPending.current) return;
    flow.setNodes((current) => {
      const selection = new Set(current.filter((node) => node.selected).map(({ id }) => id));
      return nodes.map((node) => ({ ...node, selected: selection.has(node.id) }));
    });
  }, [flow, nodes]);

  useEffect(restoreNodes, [restoreNodes, busy]);
  useEffect(() => {
    if (initialized && !initialFit.current) {
      initialFit.current = true;
      if (!viewport) void flow.fitView({ padding: 0.18, maxZoom: 1 });
    }
  }, [flow, initialized, viewport]);

  useEffect(() => {
    const element = host.current;
    if (!element || !initialized) return;
    let lastWidth = element.clientWidth;
    const observer = new ResizeObserver(([record]) => {
      const width = record.contentRect.width;
      if (!width) return;
      if (Math.abs(width - lastWidth) > 100) void flow.fitView({ padding: 0.14, maxZoom: 1.1 });
      lastWidth = width;
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [flow, initialized]);

  useEffect(() => {
    if (!expanded) return;
    const previous = document.body.style.overflow;
    function close(event: KeyboardEvent) {
      if (event.key === "Escape") setExpanded(false);
    }
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", close);
    host.current?.focus();
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener("keydown", close);
    };
  }, [expanded]);

  const persist = async (after: Geometry[], before: Geometry[]) => {
    if (requestPending.current || !after.length) return false;
    if (after.length > 100) {
      setError("Arrange up to 100 destinations at a time.");
      return false;
    }
    const desired = new Map(after.map((geometry) => [geometry.id, geometry]));
    const previous = new Map(before.map((geometry) => [geometry.id, geometry]));
    setError(null);
    setBusy(true);
    requestPending.current = true;
    flow.setNodes((current) => current.map((node) => {
      const next = desired.get(node.id);
      return next?.x != null && next.y != null ? { ...node, position: { x: next.x, y: next.y } } : node;
    }));
    try {
      await onCommit(after.map((node) => ({
        ...node, expectedX: previous.get(node.id)?.x ?? null, expectedY: previous.get(node.id)?.y ?? null,
      })));
      return true;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save the layout.");
      return false;
    } finally {
      requestPending.current = false;
      setBusy(false);
    }
  };

  async function record(after: Geometry[], before: Geometry[]) {
    const changed = after.filter((next) => before.some((prior) => prior.id === next.id && (prior.x !== next.x || prior.y !== next.y)));
    const previous = before.filter((prior) => changed.some(({ id }) => id === prior.id));
    if (await persist(changed, previous)) {
      setPast((entries) => [...entries.slice(-19), { before: previous, after: changed }]);
      setFuture([]);
    }
  }
  const handleDragStart: OnNodeDrag<DestinationNode> = (_, node, moved) => {
    dragging.current = (moved.length ? moved : [node]).flatMap(({ id }) => saved.get(id) ?? []);
  };
  const handleDragStop: OnNodeDrag<DestinationNode> = (_, node, moved) => {
    const before = dragging.current ?? [];
    dragging.current = null;
    const after = (moved.length ? moved : [node]).map(({ id, position }) => ({ id, x: position.x, y: position.y }));
    void record(after, before);
  };
  async function rewind(direction: "undo" | "redo") {
    const backward = direction === "undo";
    const entry = (backward ? past : future).at(-1);
    if (!entry) return;
    if (await persist(backward ? entry.before : entry.after, backward ? entry.after : entry.before)) {
      if (backward) { setPast(past.slice(0, -1)); setFuture([...future, entry]); }
      else { setFuture(future.slice(0, -1)); setPast([...past, entry]); }
    }
  }
  async function arrange(layout: TravelLayout | "reset") {
    const next = layout === "reset"
      ? nodes.map(({ id }, index) => ({ id, ...defaultTravelPosition(index) }))
      : arrangeTravelBoard(board.sections, layout);
    await record(next, [...saved.values()]);
    void flow.fitView({ padding: 0.14, maxZoom: 1 });
  }
  const fit = () => void flow.fitView({ padding: 0.14, maxZoom: 1.2 });
  return (
    <section aria-label="Spatial board" data-canvas-expanded={expanded ? "true" : undefined} tabIndex={-1} ref={host} className={cn(panelClass, "isolate min-w-0 overflow-hidden",
      expanded && "fixed inset-0 z-40 flex flex-col rounded-none border-0 bg-background pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]")}>
      <header className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3 sm:px-5">
        <div className="flex min-w-0 items-center gap-2">
          {expanded && <Button type="button" size="icon-sm" variant="ghost" aria-label="Back to trip" onClick={() => setExpanded(false)}><ArrowLeft /></Button>}
          <div className="min-w-0"><h2 className="truncate font-semibold tracking-tight">{expanded ? board.title : "Spatial board"}</h2><p className="text-xs text-muted-foreground">{nodes.length} {nodes.length === 1 ? "destination" : "destinations"}</p></div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5" aria-label="Canvas tools">
          {editable && nodes.length > 0 && (
            <>
              <Button type="button" size="icon-sm" variant="ghost" aria-label="Undo layout" title="Undo layout" disabled={busy || !past.length} onClick={() => void rewind("undo")}><Undo2 /></Button>
              <Button type="button" size="icon-sm" variant="ghost" aria-label="Redo layout" title="Redo layout" disabled={busy || !future.length} onClick={() => void rewind("redo")}><Redo2 /></Button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild><Button type="button" size="sm" variant="outline" disabled={busy} aria-label="Arrange destinations"><LayoutGrid /> <span className="hidden sm:inline">Arrange</span></Button></DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {layoutOptions.map(({ key, label }) => <DropdownMenuItem key={key} onSelect={() => void arrange(key)}>{label}</DropdownMenuItem>)}
                  <DropdownMenuItem onSelect={() => void arrange("reset")}><RotateCcw /> Reset layout</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </>
          )}
          {editable && <Button type="button" size="sm" className={actionClass} aria-label="Add destination on canvas" onClick={onAdd}><Plus /><span className="hidden sm:inline">Add place</span></Button>}
          {!expanded && <Button type="button" size="icon-sm" variant="outline" aria-label="Open fullscreen canvas" onClick={() => setExpanded(true)}><Maximize2 /></Button>}
          {expanded && <Button type="button" size="icon-sm" variant="outline" aria-label="Exit fullscreen" onClick={() => setExpanded(false)}><Minimize2 /></Button>}
        </div>
      </header>
      {error && <p className="border-b px-4 py-2 text-sm text-destructive" role="alert">{error}</p>}
      <div className={cn("relative min-h-0 bg-[#f4f3ed] dark:bg-[#202420]", expanded ? "flex-1" : "h-[22rem] sm:h-[30rem]")}>
        <ReactFlow<DestinationNode, JourneyEdge>
          aria-label="Drag destinations on the canvas"
          defaultNodes={nodes} edges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes}
          defaultViewport={viewport} onMoveEnd={(_, next) => {
            try { localStorage.setItem(viewportKey, JSON.stringify({ ...next, browserWidth: window.innerWidth })); } catch { /* Private browsing can disable storage. */ }
          }}
          minZoom={minZoom} maxZoom={maxZoom} nodeExtent={[[-50_000, -50_000], [50_000, 50_000]]}
          nodesDraggable={editable && !busy} nodesConnectable={false} deleteKeyCode={null}
          onNodeDragStart={handleDragStart} onNodeDragStop={handleDragStop} onNodeClick={(_, node) => onSelect(node.id)} onNodeDoubleClick={(_, node) => onOpen(node.id)}
          panOnDrag zoomOnPinch zoomOnScroll={expanded} preventScrolling={expanded}
          onlyRenderVisibleElements={nodes.length > 50} disableKeyboardA11y
        >
          <Background gap={21} size={1.25} color="#96a395" />
          {nodes.length > 1 && <MiniMap className="!hidden rounded-xl border !bg-card md:!block" pannable zoomable nodeColor="#a4bc9e" maskColor="rgb(117 136 116 / 16%)" ariaLabel="Canvas overview" />}
        </ReactFlow>
        {nodes.length === 0 && (
          <div className="pointer-events-none absolute inset-0 grid place-items-center">
            <div className="pointer-events-auto max-w-md rounded-2xl border bg-card/95">
              <WorkspaceEmpty icon={<LayoutGrid className="size-5" />} title="Make room for your next stop"
                action={editable ? <Button className={actionClass} onClick={onAdd}><Plus /> Add destination</Button> : undefined}>
                Places appear here when they’re added to the trip.
              </WorkspaceEmpty>
            </div>
          </div>
        )}
        {nodes.length > 0 && <div className="absolute bottom-3 left-3 flex gap-1 rounded-full border bg-card p-1 shadow-sm">
          <Button type="button" variant="ghost" size="icon-sm" aria-label="Zoom out" onClick={() => void flow.zoomOut()}><Minus /></Button>
          <Button type="button" variant="ghost" size="icon-sm" aria-label="Zoom in" onClick={() => void flow.zoomIn()}><Plus /></Button>
          <Button type="button" variant="ghost" size="icon-sm" aria-label="Fit destinations" onClick={fit}><Focus /></Button>
        </div>}
      </div>
      {expanded && nodes.length > 0 && <details className="border-t bg-card px-4 pt-1.5">
        <summary className="cursor-pointer py-2 text-sm font-semibold">Destinations</summary>
        <ul className="max-h-[28dvh] overflow-auto pb-2">{nodes.map(({ id, data }) => <li key={id}>
          <Button type="button" variant="ghost" size="sm" className="w-full justify-start" onClick={() => onOpen(id)}>{data.number ?? "–"} <span className="truncate">{data.item.title}</span></Button>
        </li>)}</ul>
      </details>}
      {nodes.length > 0 && <footer className="flex flex-wrap justify-between gap-x-4 gap-y-1 border-t px-4 py-2.5 text-xs text-muted-foreground">
        <span aria-live="polite">{busy ? "Saving layout…" : error ? "Layout change failed" : editable ? "Layout synced" : "Pan to explore the board"}</span>
        {edges.some((edge) => edge.data?.crossDay) && <span className="inline-flex items-center gap-2"><span className="w-5 border-t border-dashed border-[#a47743]" /> Between days</span>}
      </footer>}
    </section>
  );
}
