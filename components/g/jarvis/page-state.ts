'use client';

// Jarvis's page state in the address (the Jarvis spec, "Page state in the
// address"): the section, the focused node and the opened note are kept in
// the query string, so a reload or a shared link restores them and the
// browser's back button steps through them. Every parameter is declared once,
// in PARAMS.
//
// A change pushes a history entry by default, so the back button steps back
// through sections, focus and opened notes; a correction of the address (an
// unknown section, a focus that is not in the graph, a note the vault lacks)
// replaces the entry instead.
import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';

/** The sections, in tab order. Network when the address names none or one that is not here. */
export const SECTIONS = [
  { value: 'network', label: 'Network' },
  { value: 'matrix', label: 'Matrix' },
  { value: 'timeline', label: 'Timeline' },
  { value: 'ranking', label: 'Ranking' },
  { value: 'findings', label: 'Stack findings' },
] as const;

export type Section = (typeof SECTIONS)[number]['value'];

const DEFAULT_SECTION: Section = 'network';

function isSection(raw: string | null): raw is Section {
  return SECTIONS.some((s) => s.value === raw);
}

type Param<T> = {
  /** The value for what the address holds; a value it does not know reads as the default. */
  read: (raw: string | null) => T;
  /** What the address holds for a value; null leaves the parameter out. */
  write: (value: T) => string | null;
};

/** The query parameters of the page. Add a parameter here, and PageState follows. */
const PARAMS = {
  section: {
    read: (raw) => (isSection(raw) ? raw : DEFAULT_SECTION),
    write: (value) => (value === DEFAULT_SECTION ? null : value),
  } satisfies Param<Section>,
  /** A node id as the graph route gives it; whether it is in the graph is the page's to check. */
  focus: {
    read: (raw) => (raw === null || raw === '' ? null : raw),
    write: (value) => value,
  } satisfies Param<string | null>,
  /** The id of the note open in the centre, in place of the section; whether the vault has it is the note view's to check. */
  note: {
    read: (raw) => (raw === null || raw === '' ? null : raw),
    write: (value) => value,
  } satisfies Param<string | null>,
};

type Params = typeof PARAMS;
export type PageState = { [K in keyof Params]: ReturnType<Params[K]['read']> };
export type PageStateChange = Partial<PageState>;
/** `push` adds a history entry; `replace` corrects the current one. */
export type HistoryMode = 'push' | 'replace';

const KEYS = Object.keys(PARAMS) as (keyof Params)[];

/** The page state a query string holds. */
export function readPageState(search: string): PageState {
  const query = new URLSearchParams(search);
  return Object.fromEntries(KEYS.map((key) => [key, PARAMS[key].read(query.get(key))])) as PageState;
}

/** The query string for a page state, keeping any parameter the page does not own. */
export function writePageState(state: PageState, search = ''): string {
  const query = new URLSearchParams(search);
  for (const key of KEYS) {
    const value = (PARAMS[key].write as (v: unknown) => string | null)(state[key]);
    if (value === null) query.delete(key);
    else query.set(key, value);
  }
  const text = query.toString();
  return text === '' ? '' : `?${text}`;
}

// The store is the address itself: a change is written to the history, and
// every reader is told, on a change here and on the back and forward buttons.
const CHANGED = 'jarvis:page-state';

function subscribe(onChange: () => void): () => void {
  window.addEventListener('popstate', onChange);
  window.addEventListener(CHANGED, onChange);
  return () => {
    window.removeEventListener('popstate', onChange);
    window.removeEventListener(CHANGED, onChange);
  };
}

const currentSearch = (): string => window.location.search;
// The server renders the page with no state; the client reads the address as it hydrates.
const serverSearch = (): string => '';

function go(search: string, mode: HistoryMode): void {
  const url = `${window.location.pathname}${search}${window.location.hash}`;
  if (mode === 'push') window.history.pushState(null, '', url);
  else window.history.replaceState(null, '', url);
  window.dispatchEvent(new Event(CHANGED));
}

/**
 * The page state and the one way to change it. A change names only the
 * parameters it changes; the rest are kept. Unknown values in the address are
 * corrected in place (replaced, not pushed) once the page is in the browser.
 */
export function usePageState(): [PageState, (change: PageStateChange, mode?: HistoryMode) => void] {
  const search = useSyncExternalStore(subscribe, currentSearch, serverSearch);
  const state = useMemo(() => readPageState(search), [search]);

  useEffect(() => {
    const canonical = writePageState(state, search);
    if (canonical !== search) go(canonical, 'replace');
  }, [state, search]);

  const change = useCallback((next: PageStateChange, mode: HistoryMode = 'push') => {
    const now = readPageState(currentSearch());
    const merged = { ...now, ...next };
    const search = writePageState(merged, currentSearch());
    if (search === currentSearch()) return;
    go(search, mode);
  }, []);

  return [state, change];
}
