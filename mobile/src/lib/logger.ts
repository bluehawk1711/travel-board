import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

/**
 * On-device diagnostics logger.
 *
 * Every entry is (1) printed in full to the native console — visible via
 * `adb logcat` / Metro in release builds too — and (2) kept in a bounded,
 * AsyncStorage-persisted buffer shown in Settings → Diagnostics → Logs
 * (with export to the device's files/Downloads via the share sheet).
 *
 * Captured automatically:
 * - failed / unreachable API requests (see `lib/api.ts`),
 * - uncaught JS exceptions (global handler chain, debug + release).
 */

export type LogLevel = 'info' | 'warn' | 'error';

export interface LogEntry {
  /** Epoch ms. */
  ts: number;
  level: LogLevel;
  /** Short source tag: 'api' | 'uncaught' | 'app' … */
  tag: string;
  /** Full detail — may include newlines (stack traces, response bodies). */
  message: string;
}

const LOGS_KEY = 'diagnostics.logs';
const MAX_ENTRIES = 300;
const FLUSH_DELAY_MS = 600;

let entries: LogEntry[] = [];
let hydrated = false;
let flushTimer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of listeners) listener();
}

function scheduleFlush(): void {
  if (flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    AsyncStorage.setItem(LOGS_KEY, JSON.stringify(entries)).catch(() => {});
  }, FLUSH_DELAY_MS);
}

function describe(error: unknown): string {
  if (error instanceof Error) {
    return `${error.name}: ${error.message}${error.stack ? `\n${error.stack}` : ''}`;
  }
  try {
    return typeof error === 'string' ? error : JSON.stringify(error);
  } catch {
    return String(error);
  }
}

function formatTs(ts: number): string {
  return new Date(ts).toISOString();
}

function push(level: LogLevel, tag: string, message: string): void {
  const entry: LogEntry = { ts: Date.now(), level, tag, message };
  entries = [...entries, entry].slice(-MAX_ENTRIES);
  notify();
  scheduleFlush();

  const line = `[${formatTs(entry.ts)}] ${level.toUpperCase()} ${tag}: ${message}`;
  // React Native's development console turns console.error into a full-screen
  // error overlay even when the request error is caught and handled by UI.
  // Keep the entry classified as an error in Diagnostics, while printing
  // handled API failures as warnings during development.
  if (level === 'error' && !__DEV__) console.error(line);
  else if (level === 'warn' || level === 'error') console.warn(line);
  else console.log(line);
}

export const logger = {
  info: (tag: string, message: string): void => push('info', tag, message),
  warn: (tag: string, message: string): void => push('warn', tag, message),
  error: (tag: string, message: string, error?: unknown): void =>
    push('error', tag, error === undefined ? message : `${message}\n${describe(error)}`),
};

async function hydrateLogs(): Promise<void> {
  if (hydrated) return;
  try {
    const raw = await AsyncStorage.getItem(LOGS_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const restored = parsed.filter(
          (item): item is LogEntry =>
            !!item &&
            typeof item === 'object' &&
            typeof (item as LogEntry).message === 'string' &&
            typeof (item as LogEntry).ts === 'number',
        );
        // Keep anything already logged before hydration finished (newest).
        entries = [...restored, ...entries].slice(-MAX_ENTRIES);
      }
    }
  } catch {
    // Corrupt/missing buffer — start fresh.
  }
  hydrated = true;
  notify();
}

/** Wipe every stored entry (Settings → Logs → Clear). */
export function clearLogs(): void {
  entries = [];
  notify();
  AsyncStorage.removeItem(LOGS_KEY).catch(() => {});
}

/** Newest-first snapshot for the viewer. */
export function getLogEntries(): LogEntry[] {
  return entries;
}

/** Live subscription used by the logs screen. */
export function useLogEntries(): LogEntry[] {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getLogEntries,
    getLogEntries,
  );
}

type GlobalErrorHandler = (error: unknown, isFatal?: boolean) => void;
type ErrorUtilsShape = {
  setGlobalHandler?: (handler: GlobalErrorHandler) => void;
  getGlobalHandler?: () => GlobalErrorHandler | undefined;
};

let installed = false;

/**
 * Start persistence + chain the JS global error handler (debug and release).
 * The previous handler still runs afterwards, so dev redboxes / default
 * crash reporting behavior is preserved.
 */
export function installLogger(): void {
  if (installed) return;
  installed = true;
  void hydrateLogs();

  const errorUtils = (globalThis as { ErrorUtils?: ErrorUtilsShape }).ErrorUtils;
  if (!errorUtils?.setGlobalHandler) return;
  const previous = errorUtils.getGlobalHandler?.() ?? null;
  errorUtils.setGlobalHandler((error, isFatal) => {
    logger.error('uncaught', isFatal ? 'Fatal JS error' : 'Uncaught JS error', error);
    if (previous) previous(error, isFatal);
  });
}
