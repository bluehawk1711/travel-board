"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ExternalLink, LocateFixed, Map as MapIcon } from "lucide-react";
import type { GeoJSONSource, Map as MapLibreMap } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";

const STYLE = "https://tiles.openfreemap.org/styles/liberty";
const SOURCE = "outcasts-places";
const DRIVE = "outscout-drive";

export interface TravelMapPoint {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  href?: string;
  sequence?: number;
}

export interface TravelMapBounds {
  west: number;
  south: number;
  east: number;
  north: number;
}

type Coordinates = { latitude: number; longitude: number };
type DriveLine = [number, number][];

function routeGeometry(line?: DriveLine) {
  return {
    type: "FeatureCollection" as const,
    features: line ? [{
      type: "Feature" as const,
      geometry: { type: "LineString" as const, coordinates: line },
      properties: {},
    }] : [],
  };
}

function geoJson(points: TravelMapPoint[]) {
  return {
    type: "FeatureCollection" as const,
    features: points.map((point) => ({
      type: "Feature" as const,
      id: point.id,
      geometry: {
        type: "Point" as const,
        coordinates: [point.longitude, point.latitude],
      },
      properties: { id: point.id, sequence: point.sequence ?? "" },
    })),
  };
}

function fitMap(map: MapLibreMap, points: TravelMapPoint[]) {
  if (points.length === 0) return;
  if (points.length === 1) {
    map.jumpTo({ center: [points[0].longitude, points[0].latitude], zoom: 12 });
    return;
  }
  const west = Math.min(...points.map((point) => point.longitude));
  const east = Math.max(...points.map((point) => point.longitude));
  const south = Math.min(...points.map((point) => point.latitude));
  const north = Math.max(...points.map((point) => point.latitude));
  map.fitBounds(
    [
      [west, south],
      [east, north],
    ],
    { padding: 56, maxZoom: 13, duration: 0 },
  );
}

function wrapLongitude(value: number) {
  return ((((value + 180) % 360) + 360) % 360) - 180;
}

export function TravelMap({
  points,
  onSearchBounds,
  onPick,
  driveLine,
  schematic = false,
  focusedId,
  onFocus,
  workspace = false,
}: {
  points: TravelMapPoint[];
  onSearchBounds?: (bounds: TravelMapBounds) => void;
  onPick?: (coordinates: Coordinates) => void;
  driveLine?: DriveLine;
  schematic?: boolean;
  focusedId?: string | null;
  onFocus?: (id: string) => void;
  workspace?: boolean;
}) {
  const container = useRef<HTMLDivElement>(null);
  const liveMap = useRef<MapLibreMap | null>(null);
  const pointsRef = useRef(points);
  const onPickRef = useRef(onPick);
  const onFocusRef = useRef(onFocus);
  const driveLineRef = useRef(driveLine);
  const schematicRef = useRef(schematic);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [selected, setSelected] = useState<string | null>(null);
  const selectedId = focusedId === undefined ? selected : focusedId;
  const selectedPoint = points.find((point) => point.id === selectedId);

  useEffect(() => {
    onPickRef.current = onPick;
    onFocusRef.current = onFocus;
  }, [onPick, onFocus]);

  useEffect(() => {
    driveLineRef.current = driveLine;
    schematicRef.current = schematic;
    const map = liveMap.current;
    const source = map?.getSource<GeoJSONSource>(DRIVE);
    if (source) void source.setData(routeGeometry(driveLine));
    if (map?.getLayer("drive-line")) map.setPaintProperty("drive-line", "line-dasharray", schematic ? [2, 2] : [1, 0]);
    if (map?.getLayer("drive-line-casing")) map.setPaintProperty("drive-line-casing", "line-opacity", schematic ? 0 : 0.9);
  }, [driveLine, schematic]);

  useEffect(() => {
    pointsRef.current = points;
    const source = liveMap.current?.getSource<GeoJSONSource>(SOURCE);
    if (source) void source.setData(geoJson(points));
  }, [points]);

  useEffect(() => {
    let disposed = false;
    let map: MapLibreMap | null = null;
    const timeout = window.setTimeout(() => {
      if (!liveMap.current?.isStyleLoaded()) setState("failed");
    }, 12_000);
    void import("maplibre-gl")
      .then((maplibre) => {
        if (disposed || !container.current) return;
        maplibre.setWorkerUrl(
          new URL(
            "maplibre-gl/dist/maplibre-gl-worker.mjs",
            import.meta.url,
          ).toString(),
        );
        map = new maplibre.Map({
          container: container.current,
          style: document.documentElement.classList.contains("dark") ? "https://tiles.openfreemap.org/styles/dark" : STYLE,
          center: [78, 23],
          zoom: 4,
          cooperativeGestures: true,
          attributionControl: { compact: true },
        });
        liveMap.current = map;
        map.addControl(
          new maplibre.NavigationControl({ showCompass: false }),
          "top-right",
        );
        map.addControl(
          new maplibre.GeolocateControl({
            positionOptions: { enableHighAccuracy: false },
            trackUserLocation: false,
          }),
          "top-right",
        );
        const current = map;
        current.once("load", () => {
          if (disposed) return;
          window.clearTimeout(timeout);
          current.addSource(DRIVE, { type: "geojson", data: routeGeometry(driveLineRef.current) });
          current.addLayer({
            id: "drive-line-casing", source: DRIVE, type: "line",
            paint: { "line-color": "#fff", "line-width": 8, "line-opacity": schematicRef.current ? 0 : 0.9 },
            layout: { "line-cap": "round", "line-join": "round" },
          });
          current.addLayer({
            id: "drive-line", source: DRIVE, type: "line",
            paint: { "line-color": "#27739f", "line-width": 5, "line-dasharray": schematicRef.current ? [2, 2] : [1, 0] },
            layout: { "line-cap": "round", "line-join": "round" },
          });
          current.addSource(SOURCE, {
            type: "geojson",
            data: geoJson(pointsRef.current),
            cluster: true,
            clusterRadius: 36,
            clusterMaxZoom: 13,
          });
          current.addLayer({
            id: "place-clusters",
            source: SOURCE,
            type: "circle",
            filter: ["has", "point_count"],
            paint: {
              "circle-color": "#486552",
              "circle-radius": 17,
              "circle-stroke-color": "#fff",
              "circle-stroke-width": 2,
            },
          });
          current.addLayer({
            id: "place-cluster-count",
            source: SOURCE,
            type: "symbol",
            filter: ["has", "point_count"],
            layout: {
              "text-field": ["get", "point_count_abbreviated"],
              "text-size": 13,
            },
            paint: { "text-color": "#fff" },
          });
          current.addLayer({
            id: "place-points",
            source: SOURCE,
            type: "circle",
            filter: ["!", ["has", "point_count"]],
            paint: {
              "circle-color": "#C9714F",
              "circle-radius": ["case", ["!=", ["get", "sequence"], ""], 13, 8],
              "circle-stroke-color": "#fff",
              "circle-stroke-width": 2,
            },
          });
          current.addLayer({
            id: "place-sequence", source: SOURCE, type: "symbol",
            filter: ["!", ["has", "point_count"]],
            layout: { "text-field": ["to-string", ["get", "sequence"]], "text-size": 11, "text-allow-overlap": true },
            paint: { "text-color": "#fff" },
          });
          current.on("click", "place-points", (event) => {
            if (onPickRef.current) return;
            const id = event.features?.[0]?.properties?.id;
            if (typeof id === "string") {
              if (onFocusRef.current) onFocusRef.current(id);
              else setSelected(id);
            }
          });
          if (onPickRef.current) current.getCanvas().style.cursor = "crosshair";
          current.on("click", ({ lngLat }) => {
            onPickRef.current?.({
              latitude: lngLat.lat,
              longitude: wrapLongitude(lngLat.lng),
            });
          });
          current.on("click", "place-clusters", (event) => {
            const feature = event.features?.[0];
            const id = feature?.properties?.cluster_id;
            if (typeof id !== "number" || feature?.geometry.type !== "Point")
              return;
            const [longitude, latitude] = feature.geometry.coordinates;
            void current
              .getSource<GeoJSONSource>(SOURCE)
              ?.getClusterExpansionZoom(id)
              .then((zoom) => {
                if (!disposed)
                  current.easeTo({ center: [longitude, latitude], zoom });
              })
              .catch(() => {});
          });
          for (const layer of ["place-points", "place-clusters"]) {
            current.on("mouseenter", layer, () => {
              current.getCanvas().style.cursor = "pointer";
            });
            current.on("mouseleave", layer, () => {
              current.getCanvas().style.cursor = onPickRef.current
                ? "crosshair"
                : "";
            });
          }
          fitMap(current, pointsRef.current);
          setState("ready");
        });
      })
      .catch(() => {
        if (!disposed) setState("failed");
      });
    return () => {
      disposed = true;
      window.clearTimeout(timeout);
      liveMap.current = null;
      map?.remove();
    };
  }, []);

  useEffect(() => {
    const map = liveMap.current;
    if (state !== "ready" || !map?.getLayer("place-points")) return;
    map.setPaintProperty("place-points", "circle-radius", [
      "case",
      ["==", ["get", "id"], selectedId ?? ""],
      12,
      8,
    ]);
    if (focusedId && selectedPoint && workspace) {
      map.easeTo({ center: [selectedPoint.longitude, selectedPoint.latitude], zoom: Math.max(map.getZoom(), 12), duration: 260 });
    }
  }, [focusedId, selectedId, selectedPoint, state, workspace]);

  function searchBounds() {
    const bounds = liveMap.current?.getBounds();
    if (!bounds || !onSearchBounds) return;
    const fullWorld = bounds.getEast() - bounds.getWest() >= 360;
    onSearchBounds({
      west: fullWorld ? -180 : wrapLongitude(bounds.getWest()),
      east: fullWorld ? 180 : wrapLongitude(bounds.getEast()),
      south: Math.max(-90, bounds.getSouth()),
      north: Math.min(90, bounds.getNorth()),
    });
  }

  function select(point: TravelMapPoint) {
    setSelected(point.id);
    liveMap.current?.jumpTo({
      center: [point.longitude, point.latitude],
      zoom: 12,
    });
  }

  return (
    <div className={cn("space-y-3 px-4 pb-5", workspace && "flex min-h-0 flex-1 flex-col p-0")}>
      <div className={cn("relative overflow-hidden rounded-2xl border border-border bg-muted", workspace && "min-h-64 flex-1")}>
        <div
          ref={container}
          className={cn("h-[42dvh] min-h-56 w-full", workspace && "absolute inset-0 h-full")}
          aria-label="Interactive travel map"
        />
        {state !== "ready" && (
          <div
            role="status"
            className="absolute inset-0 grid place-items-center bg-muted px-4 text-center text-sm text-muted-foreground"
          >
            {state === "failed"
              ? onPick
                ? "The map is unavailable. Enter coordinates directly in the form."
                : "The map is unavailable. You can still open places from the list."
              : "Loading the map…"}
          </div>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={state !== "ready" || points.length === 0}
          onClick={() => liveMap.current && fitMap(liveMap.current, points)}
        >
          <LocateFixed aria-hidden /> Fit places
        </Button>
        {onSearchBounds && (
          <Button
            type="button"
            size="sm"
            disabled={state !== "ready"}
            onClick={searchBounds}
          >
            Search this area
          </Button>
        )}
      </div>
      {selectedPoint && !workspace && (
        <div
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border p-3"
          aria-live="polite"
        >
          <p className="font-semibold">{selectedPoint.name}</p>
          <Button asChild variant="ghost" size="sm">
            <a
              href={`https://www.google.com/maps/dir/?api=1&destination=${selectedPoint.latitude},${selectedPoint.longitude}`}
              target="_blank"
              rel="noreferrer"
            >
              Directions <ExternalLink aria-hidden />
            </a>
          </Button>
        </div>
      )}
      {!onPick && !workspace && (
        <ul aria-label="Places on map" className="max-h-40 overflow-y-auto">
          {points.map((point) => (
            <li
              key={point.id}
              className="flex items-center justify-between gap-2 border-b border-border py-1.5 last:border-b-0"
            >
              <Button
                variant="ghost"
                size="sm"
                aria-pressed={selectedId === point.id}
                onClick={() => select(point)}
                className="h-auto min-h-9 min-w-0 justify-start whitespace-normal px-2 text-left"
              >
                {point.name}
              </Button>
              {point.href && (
                <Link
                  href={point.href}
                  className="shrink-0 text-xs underline underline-offset-2"
                >
                  Details
                </Link>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function TravelMapButton({
  points,
  title,
  onSearchBounds,
  onPick,
}: {
  points: TravelMapPoint[];
  title: string;
  onSearchBounds?: (bounds: TravelMapBounds) => void;
  onPick?: (coordinates: Coordinates) => void;
}) {
  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button type="button" variant="outline" className="shadow-none">
          <MapIcon aria-hidden /> {onPick ? "Choose on map" : "Map"}
        </Button>
      </SheetTrigger>
      <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-xl">
        <SheetHeader>
          <SheetTitle>{title}</SheetTitle>
          <SheetDescription>
            {onPick
              ? "Tap the map to set latitude and longitude. You can also enter the coordinates directly."
              : "Choose a marker or a place from the list."}
          </SheetDescription>
        </SheetHeader>
        <TravelMap
          points={points}
          onSearchBounds={onSearchBounds}
          onPick={onPick}
        />
      </SheetContent>
    </Sheet>
  );
}

export function CoordinatePicker({
  latitude,
  longitude,
  onPick,
}: Partial<Coordinates> & { onPick: (coordinates: Coordinates) => void }) {
  const points =
    latitude !== undefined &&
    longitude !== undefined &&
    Math.abs(latitude) <= 90 &&
    Math.abs(longitude) <= 180
      ? [{ id: "pin", name: "Selected location", latitude, longitude }]
      : [];
  return (
    <TravelMapButton
      points={points}
      title="Choose a location"
      onPick={onPick}
    />
  );
}
