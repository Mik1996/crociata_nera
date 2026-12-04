import { ErrorHandler, inject } from '@angular/core';
import { NavigationError } from '@angular/router';

/** Messages of a failed dynamic import in Chromium, Firefox and Safari. */
const CHUNK_LOAD_FAILURE =
  /Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed/i;

/** sessionStorage key: the last page reloaded because its code could not be loaded. */
export const CHUNK_RELOAD_KEY = 'crociata-nera.chunk-reload';
/** A second failure on the same page within this time is not reloaded again (no reload loop). */
const RELOAD_GUARD_MS = 10_000;
/**
 * After `beforeunload` the page counts as being left for this long: the user may still stay (a
 * "leave the page?" prompt), so it is not for ever.
 */
const LEAVING_MS = 5_000;

/** Until when each window counts as being left (`Infinity` once hidden by `pagehide`). */
const leaving = new WeakMap<Window, number>();

/**
 * Notes when the user leaves the page (reload, another site, closing the tab). The browser then
 * stops the downloads still running, code included: those failures are no sign of a new version,
 * and loading the page again would cancel where the user is going (Firefox does).
 */
export function watchPageExit(win: Window): void {
  if (leaving.has(win)) return;
  leaving.set(win, 0);
  win.addEventListener('beforeunload', () =>
    leaving.set(win, Math.max(leaving.get(win) ?? 0, Date.now() + LEAVING_MS)),
  );
  win.addEventListener('pagehide', () => leaving.set(win, Infinity));
  // Back from the browser's page cache: in use again.
  win.addEventListener('pageshow', () => leaving.set(win, 0));
}

/** Whether the user is leaving the page (see {@link watchPageExit}). */
export function isLeavingPage(win: Window): boolean {
  return (leaving.get(win) ?? 0) > Date.now();
}

export function isChunkLoadError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? '');
  return CHUNK_LOAD_FAILURE.test(message);
}

/**
 * Navigation error handler: the code of a page could not be downloaded, typically because a
 * deploy replaced the files of the version this tab is running. Loading the page again brings the
 * new version. Offline there is nothing to gain, and a page that keeps failing is not reloaded twice.
 */
export function reloadOnChunkLoadError(event: NavigationError, win: Window = window): boolean {
  return reloadForChunkLoadError(event.error, event.url, win);
}

/**
 * Navigation error handler of the app (`withNavigationErrorHandler`, with the router's
 * `resolveNavigationPromiseOnError`, so a failed navigation is reported here only): code that could
 * not be downloaded loads the page again ({@link reloadOnChunkLoadError}); while the user is leaving
 * the page nothing happens; any other error goes to Angular's `ErrorHandler`.
 */
export function handleNavigationError(
  event: NavigationError,
  win: Window = window,
  errors: ErrorHandler = inject(ErrorHandler),
): void {
  if (reloadOnChunkLoadError(event, win) || isLeavingPage(win)) return;
  errors.handleError(event.error);
}

/**
 * Loads `url` again from the server when `error` is a failed download of code (see
 * {@link reloadOnChunkLoadError}); also for dynamic imports made outside the router. Returns whether
 * the page is being reloaded: `false` for other errors, offline, a page that already failed, or
 * while the user is leaving the page.
 */
export function reloadForChunkLoadError(
  error: unknown,
  url: string,
  win: Window = window,
): boolean {
  if (!isChunkLoadError(error) || !win.navigator.onLine || isLeavingPage(win)) return false;
  const now = Date.now();
  try {
    const last = JSON.parse(win.sessionStorage.getItem(CHUNK_RELOAD_KEY) ?? 'null') as {
      url: string;
      at: number;
    } | null;
    if (last?.url === url && now - last.at < RELOAD_GUARD_MS) return false;
    win.sessionStorage.setItem(CHUNK_RELOAD_KEY, JSON.stringify({ url, at: now }));
  } catch {
    // sessionStorage unavailable: reload anyway, the browser keeps the user on the page.
  }
  win.location.assign(url);
  return true;
}
