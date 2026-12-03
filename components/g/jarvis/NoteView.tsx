'use client';
// Jarvis's opened note (the Jarvis spec, "Moving from a star"): one note from
// the Markdown Engine's note route, its frontmatter as a key–value list and
// then its rendered body, with a back link and "Open in Obsidian" above it. It
// holds no page state: the page says which note and heading to show, and the
// callbacks tell the page what a partner asked for. Jarvis's own part of the
// kit, in components/g/jarvis/: page files import only the kit.
import { type MouseEvent, type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { obsidianHref } from './links';
import { GKeyValue } from '../Lists';
import { GProgress } from '../States';

export type NoteViewProps = {
  /** The id of the note to show, as the note route takes it. */
  noteId: string;
  /** A heading of the note to scroll to once it is drawn; the top when null. */
  heading?: string | null;
  /** The Obsidian vault name, a setting. */
  obsidianVault: string;
  /** Where the back link leads, and what it says ("Back to Network"). */
  backHref: string;
  backLabel: string;
  /** The back link was followed. */
  onBack: () => void;
  /** The address a wikilink stands for, so it is a real link: it can be reached by keyboard and opened in a new tab. */
  noteHref: (id: string, heading: string | null) => string;
  /** A wikilink to another note was followed: open that note, at that heading, and focus it. */
  onOpenNote: (id: string, heading: string | null) => void;
  /** The vault has no note with this id. */
  onNotFound: (id: string) => void;
};

type NoteAnswer = { path: string; type: string; frontmatter: Record<string, unknown>; html: string };

type Loaded =
  | { state: 'loading'; id: string }
  | { state: 'note'; id: string; note: NoteAnswer }
  | { state: 'invalid'; id: string; path: string; problems: string[] }
  | { state: 'failed'; id: string; error: string };

/** A frontmatter value as a partner reads it. */
function shown(value: unknown): string {
  if (value === null || value === undefined) return 'none';
  if (Array.isArray(value)) return value.length === 0 ? 'none' : value.map(shown).join(', ');
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

/** Headings match as Obsidian matches them: by their text, without regard to case or surrounding space. */
function headingKey(text: string): string {
  return text.trim().replace(/\s+/g, ' ').toLowerCase();
}

function findHeading(body: HTMLElement, heading: string): HTMLElement | null {
  const key = headingKey(heading);
  for (const el of body.querySelectorAll<HTMLElement>('h1, h2, h3, h4, h5, h6')) {
    if (headingKey(el.textContent ?? '') === key) return el;
  }
  return null;
}

async function fetchNote(id: string, signal: AbortSignal): Promise<Loaded | 'not found'> {
  const response = await fetch(`/api/notes/${encodeURIComponent(id)}`, { signal, cache: 'no-store' });
  if (response.status === 404) return 'not found';
  const body = (await response.json()) as Partial<NoteAnswer> & { error?: string; path?: string; problems?: string[] };
  if (response.status === 422) return { state: 'invalid', id, path: body.path ?? '', problems: body.problems ?? [] };
  if (!response.ok) return { state: 'failed', id, error: body.error ?? `The note route answered ${response.status}.` };
  return { state: 'note', id, note: body as NoteAnswer };
}

export function NoteView({ noteId, heading = null, obsidianVault, backHref, backLabel, onBack, noteHref, onOpenNote, onNotFound }: NoteViewProps) {
  const [loaded, setLoaded] = useState<Loaded>({ state: 'loading', id: noteId });
  const body = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const firstNote = useRef(true);
  // The callbacks are read through a ref so a page that passes new closures on
  // every render does not refetch the note.
  const callbacks = useRef({ onNotFound, noteHref });
  callbacks.current = { onNotFound, noteHref };

  useEffect(() => {
    const abort = new AbortController();
    setLoaded({ state: 'loading', id: noteId });
    fetchNote(noteId, abort.signal).then(
      (result) => {
        if (result === 'not found') callbacks.current.onNotFound(noteId);
        else setLoaded(result);
      },
      (error: unknown) => {
        if (!abort.signal.aborted) setLoaded({ state: 'failed', id: noteId, error: (error as Error).message });
      },
    );
    return () => abort.abort();
  }, [noteId]);

  const scrollTo = useCallback((target: string | null) => {
    const found = target === null || body.current === null ? null : findHeading(body.current, target);
    if (found === null) {
      scroller.current?.scrollTo({ top: 0 });
      return false;
    }
    found.tabIndex = -1;
    found.scrollIntoView({ block: 'start' });
    found.focus({ preventScroll: true });
    return true;
  }, []);

  // Once a note is drawn: give each wikilink its address, then scroll to the
  // heading asked for, or else move the keyboard to the note it was opened by.
  const html = loaded.state === 'note' ? loaded.note.html : null;
  useEffect(() => {
    if (html === null || body.current === null) return;
    for (const link of body.current.querySelectorAll<HTMLAnchorElement>('a[data-wikilink-target]')) {
      const target = link.dataset.wikilinkTarget || noteId;
      link.href = callbacks.current.noteHref(target, link.dataset.wikilinkHeading ?? null);
    }
    const scrolled = scrollTo(heading);
    if (!scrolled && !firstNote.current) scroller.current?.focus({ preventScroll: true });
    firstNote.current = false;
  }, [html, heading, noteId, scrollTo]);

  const onBodyClick = (event: MouseEvent<HTMLDivElement>) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = (event.target as HTMLElement).closest<HTMLAnchorElement>('a[data-wikilink-target]');
    if (link === null) return;
    event.preventDefault();
    const target = link.dataset.wikilinkTarget ?? '';
    const linkHeading = link.dataset.wikilinkHeading ?? null;
    if (target === '' || target === noteId) scrollTo(linkHeading);
    else onOpenNote(target, linkHeading);
  };

  const path = loaded.state === 'note' ? loaded.note.path : loaded.state === 'invalid' ? loaded.path : null;
  const header = (
    <div className="jarvis-note-bar">
      <a
        href={backHref}
        onClick={(event) => {
          if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
          event.preventDefault();
          onBack();
        }}
      >
        {backLabel}
      </a>
      {path !== null && path !== '' && <a href={obsidianHref(obsidianVault, path)}>Open in Obsidian</a>}
    </div>
  );

  let content: ReactNode;
  if (loaded.state === 'loading') content = <GProgress text={`Opening ${noteId}`} />;
  else if (loaded.state === 'failed') {
    content = (
      <p role="alert" className="jarvis-note-problems">
        The note {noteId} could not be read: {loaded.error}
      </p>
    );
  } else if (loaded.state === 'invalid') {
    content = (
      <div role="alert" className="jarvis-note-problems">
        <p>This note fails its schema, so it is not drawn. Lint reports:</p>
        <ul>
          {loaded.problems.map((problem) => (
            <li key={problem}>
              {loaded.path}: {problem}
            </li>
          ))}
        </ul>
      </div>
    );
  } else {
    const items = Object.entries(loaded.note.frontmatter).map(([key, value]) => ({ key, label: key, value: shown(value) }));
    content = (
      <div ref={scroller} className="jarvis-note-scroll" tabIndex={0} role="region" aria-label="Note text">
        <section aria-label="Frontmatter" className="jarvis-note-frontmatter">
          <GKeyValue items={items} />
        </section>
        {/* The Markdown Engine's HTML: the translate functions write it from the vault's closed feature list. */}
        <div ref={body} className="jarvis-note-body" onClick={onBodyClick} dangerouslySetInnerHTML={{ __html: loaded.note.html }} />
      </div>
    );
  }

  return (
    <article className="jarvis-note" aria-label={`Note ${path ?? noteId}`} aria-busy={loaded.state === 'loading' || undefined}>
      {header}
      {content}
    </article>
  );
}
