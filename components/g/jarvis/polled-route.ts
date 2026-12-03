'use client';

// A read-only route the page keeps current (the Jarvis spec, "Read-only
// routes"): read when the first reader mounts, again when the window regains
// focus and on a slow interval, so the page is current after a commit without
// anything watching files. Every reader of one route shares one store, so a
// poll is one request however many parts of the page read the answer. A newer
// request supersedes an older one, whose answer is then dropped; a refresh
// that fails keeps the last answer read and says why. When the last reader
// unmounts, polling stops and no answer still on its way is applied.
import { useCallback, useSyncExternalStore } from 'react';

/** How often the page reads a polled route again while it is open. */
export const POLL_MS = 60_000;

export type PolledState<T> = {
  /** The last answer read; null until the first one. */
  data: T | null;
  /** Why the last read failed; null when it did not. With data, that data may be out of date. */
  error: string | null;
};

export type PolledRoute<T> = {
  subscribe: (onChange: () => void) => () => void;
  snapshot: () => PolledState<T>;
  reload: () => void;
};

const NOTHING_READ = { data: null, error: null };

/** A store for one route; `what` names it in an error, as in "the graph route answered 500". */
export function polledRoute<T>(url: string, what: string, pollMs: number = POLL_MS): PolledRoute<T> {
  let state: PolledState<T> = NOTHING_READ;
  const readers = new Set<() => void>();
  let inFlight: AbortController | null = null;
  let timer: number | null = null;

  const set = (next: PolledState<T>): void => {
    state = next;
    for (const reader of readers) reader();
  };

  const reload = (): void => {
    inFlight?.abort();
    const controller = new AbortController();
    inFlight = controller;
    fetch(url, { cache: 'no-store', signal: controller.signal })
      .then(async (response) => {
        const body: unknown = await response.json();
        const error = (body as { error?: unknown } | null)?.error;
        if (!response.ok) throw new Error(typeof error === 'string' ? error : `the ${what} route answered ${response.status}`);
        return body as T;
      })
      .then(
        (answer) => {
          if (!controller.signal.aborted) set({ data: answer, error: null });
        },
        (e: Error) => {
          if (!controller.signal.aborted) set({ data: state.data, error: e.message });
        },
      );
  };

  const start = (): void => {
    reload();
    window.addEventListener('focus', reload);
    timer = window.setInterval(reload, pollMs);
  };

  const stop = (): void => {
    window.removeEventListener('focus', reload);
    if (timer !== null) window.clearInterval(timer);
    timer = null;
    inFlight?.abort();
    inFlight = null;
  };

  return {
    subscribe(onChange) {
      readers.add(onChange);
      if (readers.size === 1) start();
      return () => {
        readers.delete(onChange);
        if (readers.size === 0) stop();
      };
    },
    snapshot: () => state,
    reload,
  };
}

const serverSnapshot = (): PolledState<never> => NOTHING_READ;

/** The route's state and a way to read it again now. */
export function usePolledRoute<T>(route: PolledRoute<T>): PolledState<T> & { reload: () => void } {
  const state = useSyncExternalStore(route.subscribe, route.snapshot, serverSnapshot);
  const reload = useCallback(() => route.reload(), [route]);
  return { ...state, reload };
}
