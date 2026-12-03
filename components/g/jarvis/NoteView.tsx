'use client';
// Jarvis's opened note (the Jarvis spec, "Moving from a star"): one note from
// the Markdown Engine's note route, its frontmatter as a key–value list and
// then its rendered body, with a back link and "Open in Obsidian" above it. It
// holds no page state: the page says which note and heading to show, and the
// callbacks tell the page what a partner asked for. Jarvis's own part of the
// kit, in components/g/jarvis/: page files import only the kit.
import { type MouseEvent, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { isPlainClick } from './clicks';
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
  /**
   * A wikilink to another note was followed and the vault has that note: open
   * it, at that heading, and focus it. The id is the note's own, as its file
   * name spells it, whatever capitals the wikilink used.
   */
  onOpenNote: (id: string, heading: string | null) => void;
  /** The vault has no note with the id the page asked for. A wikilink to a missing note is reported here, not passed up. */
  onNotFound: (id: string) => void;
  /** The note asked for has another id of its own (the route matched it without regard to case). */
  onCanonicalId?: (id: string) => void;
};

type NoteAnswer = { path: string; type: string; frontmatter: Record<string, unknown>; html: string };

type Loaded =
  | { state: 'loading' }
  | { state: 'note'; note: NoteAnswer }
  | { state: 'invalid'; path: string; problems: string[] }
  | { state: 'failed'; error: string };

type Answer = Exclude<Loaded, { state: 'loading' }> | 'not found';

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

/** A note's own id: its file name without `.md`, from the vault path the route answered. */
function idOfPath(path: string): string {
  return (path.split('/').pop() ?? path).replace(/\.md$/, '');
}

function answerId(answer: Answer): string | null {
  if (answer === 'not found' || answer.state === 'failed') return null;
  return idOfPath(answer.state === 'note' ? answer.note.path : answer.path);
}

async function fetchNote(id: string, signal?: AbortSignal): Promise<Answer> {
  const response = await fetch(`/api/notes/${encodeURIComponent(id)}`, { signal, cache: 'no-store' });
  if (response.status === 404) return 'not found';
  const body = (await response.json()) as Partial<NoteAnswer> & { error?: string; path?: string; problems?: string[] };
  if (response.status === 422) return { state: 'invalid', path: body.path ?? '', problems: body.problems ?? [] };
  if (!response.ok) return { state: 'failed', error: body.error ?? `The note route answered ${response.status}.` };
  return { state: 'note', note: body as NoteAnswer };
}

export function NoteView({ noteId, heading = null, obsidianVault, backHref, backLabel, onBack, noteHref, onOpenNote, onNotFound, onCanonicalId }: NoteViewProps) {
  const [loaded, setLoaded] = useState<Loaded>({ state: 'loading' });
  const [missingLink, setMissingLink] = useState<string | null>(null);
  const body = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const firstNote = useRef(true);
  // A wikilink's note is fetched before it is opened, to know it exists and its
  // own id; the answer is kept so opening it does not fetch it again.
  const fetched = useRef(new Map<string, Answer>());
  // The callbacks are read through a ref so a page that passes new closures on
  // every render does not refetch the note.
  const callbacks = useRef({ onNotFound, noteHref, onCanonicalId });
  callbacks.current = { onNotFound, noteHref, onCanonicalId };

  useEffect(() => {
    const abort = new AbortController();
    const settle = (answer: Answer) => {
      // A late answer for a note no longer asked for changes nothing.
      if (abort.signal.aborted) return;
      if (answer === 'not found') {
        callbacks.current.onNotFound(noteId);
        return;
      }
      setLoaded(answer);
      const own = answerId(answer);
      if (own !== null && own !== noteId) callbacks.current.onCanonicalId?.(own);
    };
    setMissingLink(null);
    const known = fetched.current.get(noteId);
    fetched.current.delete(noteId);
    if (known !== undefined) settle(known);
    else {
      setLoaded({ state: 'loading' });
      fetchNote(noteId, abort.signal).then(settle, (error: unknown) => {
        if (!abort.signal.aborted) setLoaded({ state: 'failed', error: (error as Error).message });
      });
    }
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

  const html = loaded.state === 'note' ? loaded.note.html : null;
  // The body's HTML is handed to React as one object per note. The React that
  // Next bundles compares it by identity, so a new object on each render would
  // write the body afresh on every render of the page, dropping the wikilinks'
  // addresses set below: they would stop being links a keyboard can reach.
  const bodyHtml = useMemo(() => ({ __html: html ?? '' }), [html]);

  // Once a note is drawn: give each wikilink its address, then scroll to the
  // heading asked for, or else move the keyboard to the note it was opened by.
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

  // A wikilink to another note opens it only once the vault is known to have
  // it, by its own id; a missing one is reported here and the partner stays on
  // the note being read.
  const follow = async (target: string, linkHeading: string | null) => {
    setMissingLink(null);
    let answer: Answer;
    try {
      answer = await fetchNote(target);
    } catch {
      answer = { state: 'failed', error: 'the note route did not answer' };
    }
    if (answer === 'not found') {
      setMissingLink(target);
      return;
    }
    const own = answerId(answer) ?? target;
    fetched.current.set(own, answer);
    onOpenNote(own, linkHeading);
  };

  const onBodyClick = (event: MouseEvent<HTMLDivElement>) => {
    if (!isPlainClick(event)) return;
    const link = (event.target as HTMLElement).closest<HTMLAnchorElement>('a[data-wikilink-target]');
    if (link === null) return;
    event.preventDefault();
    const target = link.dataset.wikilinkTarget ?? '';
    const linkHeading = link.dataset.wikilinkHeading ?? null;
    if (target === '' || target === noteId) scrollTo(linkHeading);
    else void follow(target, linkHeading);
  };

  const path = loaded.state === 'note' ? loaded.note.path : loaded.state === 'invalid' ? loaded.path : null;
  const header = (
    <div className="jarvis-note-bar">
      <a
        href={backHref}
        onClick={(event) => {
          if (!isPlainClick(event)) return;
          event.preventDefault();
          onBack();
        }}
      >
        {backLabel}
      </a>
      {path !== null && path !== '' && <a href={obsidianHref(obsidianVault, path)}>Open in Obsidian</a>}
    </div>
  );
  const linkMessage = (
    <p role="status" className="jv-note-missing">
      {missingLink !== null && `The note "${missingLink}" was not found in the vault.`}
    </p>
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
        {/* Safe to draw as it comes: the Markdown Engine's translate pipeline renders no raw HTML and gives a link an address only for http, https, mailto or a place in the vault (engine/translate/pipeline.ts; pinned in tests/routes.test.ts). */}
        <div ref={body} className="jarvis-note-body" onClick={onBodyClick} dangerouslySetInnerHTML={bodyHtml} />
      </div>
    );
  }

  return (
    <article className="jarvis-note" aria-label={`Note ${path ?? noteId}`} aria-busy={loaded.state === 'loading' || undefined}>
      {header}
      {linkMessage}
      {content}
    </article>
  );
}
