import { NavigationError } from '@angular/router';
import { ErrorHandler } from '@angular/core';
import {
  CHUNK_RELOAD_KEY,
  handleNavigationError,
  isChunkLoadError,
  reloadOnChunkLoadError,
  watchPageExit,
} from './chunk-load-error';

describe('chunk load errors', () => {
  const failure = new TypeError(
    'Failed to fetch dynamically imported module: https://x/chunk-AB12CD34.js',
  );

  function fakeWindow(onLine = true) {
    const storage = new Map<string, string>();
    return Object.assign(new EventTarget(), {
      navigator: { onLine },
      location: { assign: vi.fn() },
      sessionStorage: {
        getItem: (key: string) => storage.get(key) ?? null,
        setItem: (key: string, value: string) => storage.set(key, value),
      },
    }) as unknown as Window & { location: { assign: ReturnType<typeof vi.fn> } };
  }

  const navigationError = (error: unknown, url = '/players') => new NavigationError(1, url, error);

  it('recognises the dynamic import failures of the main browsers', () => {
    expect(isChunkLoadError(failure)).toBe(true);
    expect(isChunkLoadError(new TypeError('error loading dynamically imported module'))).toBe(true);
    expect(isChunkLoadError(new TypeError('Importing a module script failed.'))).toBe(true);
    expect(isChunkLoadError(new Error('Cannot match any routes'))).toBe(false);
    expect(isChunkLoadError(undefined)).toBe(false);
  });

  it('loads the page again from the server, once', () => {
    const win = fakeWindow();
    reloadOnChunkLoadError(navigationError(failure), win);
    expect(win.location.assign).toHaveBeenCalledWith('/players');
    expect(win.sessionStorage.getItem(CHUNK_RELOAD_KEY)).toContain('/players');

    reloadOnChunkLoadError(navigationError(failure), win);
    expect(win.location.assign).toHaveBeenCalledTimes(1);

    reloadOnChunkLoadError(navigationError(failure, '/wars'), win);
    expect(win.location.assign).toHaveBeenLastCalledWith('/wars');
  });

  it('does nothing offline or for other navigation errors', () => {
    const offline = fakeWindow(false);
    reloadOnChunkLoadError(navigationError(failure), offline);
    expect(offline.location.assign).not.toHaveBeenCalled();

    const online = fakeWindow();
    reloadOnChunkLoadError(navigationError(new Error('Guard failed')), online);
    expect(online.location.assign).not.toHaveBeenCalled();
  });

  describe('while the user leaves the page', () => {
    afterEach(() => vi.useRealTimers());

    it('does not load the page again: the browser stopped the download, and is going elsewhere', () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      const win = fakeWindow();
      watchPageExit(win);

      win.dispatchEvent(new Event('beforeunload'));
      reloadOnChunkLoadError(navigationError(failure), win);
      expect(win.location.assign).not.toHaveBeenCalled();

      // The user stayed (a "leave the page?" prompt was refused): failures count again.
      vi.setSystemTime(Date.now() + 5_001);
      reloadOnChunkLoadError(navigationError(failure), win);
      expect(win.location.assign).toHaveBeenCalledTimes(1);

      win.dispatchEvent(new Event('pagehide'));
      vi.setSystemTime(Date.now() + 60_000);
      reloadOnChunkLoadError(navigationError(failure, '/wars'), win);
      expect(win.location.assign).toHaveBeenCalledTimes(1);

      // Back from the browser's page cache.
      win.dispatchEvent(new Event('pageshow'));
      reloadOnChunkLoadError(navigationError(failure, '/wars'), win);
      expect(win.location.assign).toHaveBeenCalledTimes(2);
    });
  });

  it('reports other navigation errors, not failed downloads nor those of a page being left', () => {
    const errors = { handleError: vi.fn() } as unknown as ErrorHandler & {
      handleError: ReturnType<typeof vi.fn>;
    };
    const win = fakeWindow();
    watchPageExit(win);

    handleNavigationError(navigationError(failure), win, errors);
    expect(win.location.assign).toHaveBeenCalledWith('/players');
    const broken = new Error('Guard failed');
    handleNavigationError(navigationError(broken), win, errors);
    expect(errors.handleError).toHaveBeenCalledExactlyOnceWith(broken);

    win.dispatchEvent(new Event('pagehide'));
    handleNavigationError(navigationError(failure, '/wars'), win, errors);
    expect(win.location.assign).toHaveBeenCalledTimes(1);
    expect(errors.handleError).toHaveBeenCalledTimes(1);
  });
});
