/**
 * Product analytics — a small, vendor-agnostic event catalogue
 * (EDITOR_V2_PLAN.md Phase 5).
 *
 * Event names follow the vocabulary validated against the reference app
 * (`click…` for interactions, `view…` for screens), so the catalogue reads
 * the same as the flows it describes:
 *
 * - `clickAddStop`, `clickSaveStopChanges`, `clickDeleteStop`
 * - `clickMenuMoveBlock` (move a stop to another day)
 * - `clickRearrangeSections` (reorder the days)
 * - `clickDuplicateDay`, `clickChangeColorIconButton`, `clickCollapseDay`
 * - `clickBatchMoveStops`, `clickBatchCopyStops`, `clickBatchDeleteStops`
 * - `clickReactionButton`, `clickCommentButton`, `clickSaveToBoard`
 * - `clickAddPlaceOnMap`, `clickOpenMap`, `clickOpenStop`
 * - `clickCanvasMoveNode`, `clickUndoCanvas`, `clickRedoCanvas`
 * - `clickAddReservation`, `clickAddExpense`, `clickAddChecklist`
 * - `clickOpenTripRoom`, `clickShareBoard`, `clickCreateBoard`
 * - `clickSearchPlaces`, `clickSearchUsers`, `clickOpenNotifications`
 * - `clickEmailLogin`, `clickGoogleLogin`, `clickCreateAccount`
 * - `viewBoard`, `viewCanvas`, `viewItinerary`, `viewTripRoom`, `viewMap`
 *
 * The tracker never throws and never blocks the UI: events are queued until
 * a sink is installed, and the queue is dropped when it grows too large.
 */

export type AnalyticsEvent =
  // Board lifecycle
  | 'clickCreateBoard'
  | 'clickSaveBoardDetails'
  | 'clickDeleteBoard'
  | 'clickShareBoard'
  | 'clickOpenBoard'
  // Stops
  | 'clickAddStop'
  | 'clickSaveStopChanges'
  | 'clickDeleteStop'
  | 'clickDuplicateStop'
  | 'clickMenuMoveBlock'
  | 'clickOpenStop'
  | 'clickSaveToBoard'
  | 'clickAddPlaceOnMap'
  | 'clickOpenMap'
  // Days
  | 'clickAddDay'
  | 'clickDuplicateDay'
  | 'clickRenameDay'
  | 'clickDeleteDay'
  | 'clickRearrangeSections'
  | 'clickChangeColorIconButton'
  | 'clickCollapseDay'
  // Bulk actions
  | 'clickBatchMoveStops'
  | 'clickBatchCopyStops'
  | 'clickBatchDeleteStops'
  // Typed blocks
  | 'clickAddReservation'
  | 'clickAddExpense'
  | 'clickAddChecklist'
  // Canvas
  | 'clickCanvasMoveNode'
  | 'clickCanvasResizeNode'
  | 'clickUndoCanvas'
  | 'clickRedoCanvas'
  | 'viewCanvas'
  // Social
  | 'clickReactionButton'
  | 'clickCommentButton'
  | 'clickOpenTripRoom'
  | 'clickOpenNotifications'
  // Auth
  | 'clickEmailLogin'
  | 'clickGoogleLogin'
  | 'clickCreateAccount'
  // Discovery
  | 'clickSearchPlaces'
  | 'clickSearchUsers'
  | 'viewBoard'
  | 'viewItinerary'
  | 'viewTripRoom'
  | 'viewMap';

/** Event payload — flat, primitive values only. */
export type AnalyticsParams = Record<
  string,
  string | number | boolean | undefined
>;

interface QueuedEvent {
  event: AnalyticsEvent;
  params?: AnalyticsParams;
}

type AnalyticsSink = (event: AnalyticsEvent, params?: AnalyticsParams) => void;

const MAX_QUEUE = 50;

let sink: AnalyticsSink | null = null;
let queue: QueuedEvent[] = [];

/**
 * Installs the real sink (PostHog, Segment, …). Queued events are flushed
 * immediately so nothing is lost when the SDK boots late.
 */
export function setAnalyticsSink(next: AnalyticsSink | null): void {
  sink = next;
  if (!sink) return;
  const pending = queue;
  queue = [];
  for (const entry of pending) {
    try {
      sink(entry.event, entry.params);
    } catch {
      // A broken sink must never break the app.
    }
  }
}

/**
 * Records an event. Safe to call from anywhere — failures are swallowed and
 * the payload is dropped when the queue is full.
 */
export function track(event: AnalyticsEvent, params?: AnalyticsParams): void {
  try {
    if (sink) {
      sink(event, params);
      return;
    }
    if (queue.length >= MAX_QUEUE) return;
    queue.push({ event, params });
    if (__DEV__) {
      console.log(`[analytics] ${event}`, params ?? {});
    }
  } catch {
    // Never let analytics break a user flow.
  }
}

/** Drops the queued events (sign-out, tests). */
export function resetAnalytics(): void {
  queue = [];
}
