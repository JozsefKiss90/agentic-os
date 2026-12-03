'use client';
// PHASE 1 ONLY: a thin mount of NoteView in the centre, keeping `note` in the
// query string with the history API, so the opened note can be checked in the
// browser before ticket 27's page state exists. Ticket 28's second half
// replaces it with `note` in ticket 27's page-state module.
import { type ReactNode, useCallback, useEffect, useState } from 'react';
import { NoteView } from './NoteView';

type Opened = { id: string; heading: string | null };

function addressWith(note: string | null): string {
  const url = new URL(window.location.href);
  if (note === null) url.searchParams.delete('note');
  else url.searchParams.set('note', note);
  return `${url.pathname}${url.search}`;
}

export type NoteCentreProps = {
  /** The `note` in the query string when the page was served. */
  initialNote: string | null;
  obsidianVault: string;
  /** What the centre shows when no note is open. */
  children: ReactNode;
};

export function NoteCentre({ initialNote, obsidianVault, children }: NoteCentreProps) {
  const [opened, setOpened] = useState<Opened | null>(initialNote === null ? null : { id: initialNote, heading: null });
  const [notFound, setNotFound] = useState<string | null>(null);

  useEffect(() => {
    const onPop = (event: PopStateEvent) => {
      const id = new URLSearchParams(window.location.search).get('note');
      const heading = (event.state as { heading?: string | null } | null)?.heading ?? null;
      setNotFound(null);
      setOpened(id === null ? null : { id, heading });
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const open = useCallback((id: string, heading: string | null) => {
    window.history.pushState({ heading }, '', addressWith(id));
    setNotFound(null);
    setOpened({ id, heading });
  }, []);

  const back = useCallback(() => {
    window.history.pushState(null, '', addressWith(null));
    setOpened(null);
  }, []);

  const dropUnknown = useCallback((id: string) => {
    window.history.replaceState(null, '', addressWith(null));
    setNotFound(id);
    setOpened(null);
  }, []);

  const noteHref = useCallback((id: string) => addressWith(id), []);

  if (opened === null) {
    return (
      <>
        {notFound !== null && <p role="status">The note {notFound} was not found in the vault.</p>}
        {children}
      </>
    );
  }
  return (
    <NoteView
      noteId={opened.id}
      heading={opened.heading}
      obsidianVault={obsidianVault}
      backHref="/"
      backLabel="Back to the section"
      onBack={back}
      noteHref={noteHref}
      onOpenNote={open}
      onNotFound={dropUnknown}
    />
  );
}

