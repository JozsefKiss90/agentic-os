'use client';

// The three regions that share the page state: the section tabs, the focus
// panel and the centre. The section, the focused node and the opened note live
// in the address (page-state.ts); the graph comes from GET /api/graph
// (use-graph.ts), and an opened note from the note route (NoteView.tsx), in
// the centre in place of the section.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { GTabs } from '../Controls';
import { GErrorLine } from '../States';
import { FindingsSection } from './FindingsSection';
import { FocusActions } from './FocusActions';
import { FocusPanel } from './FocusPanel';
import { Galaxy } from './Galaxy';
import { MatrixSection } from './MatrixSection';
import { coveredNeeds } from './graph-facts';
import { Panel } from './Panel';
import { NoteView } from './NoteView';
import { TimelineSection } from './TimelineSection';
import { RankingSection } from './RankingSection';
import { SECTIONS, pageAddress, usePageFragment, usePageState, writePageState, type Section } from './page-state';
import type { JarvisSettings } from './settings';
import { useGraph } from './use-graph';

const CENTRE_PANEL = 'jarvis-centre-panel';

export type WorkspaceProps = {
  /** The settings, read on the server when the page is served. */
  settings: JarvisSettings;
};

export function Workspace({ settings }: WorkspaceProps) {
  const [state, change] = usePageState();
  const { graph, error, reload } = useGraph();
  const covered = useMemo(() => (graph ? coveredNeeds(graph) : new Set<string>()), [graph]);
  const [noteNotFound, setNoteNotFound] = useState<string | null>(null);
  // The heading an opened note is at is the address's fragment.
  const fragment = usePageFragment();
  const centreRef = useRef<HTMLDivElement>(null);
  const openedNote = useRef<string | null>(null);

  // An unknown focus id is dropped from the address, and the panel says so
  // for as long as the page stays on the state it was dropped from: another
  // section, another focus or a step back or forward ends the message.
  const [dropped, setDropped] = useState<{ id: string; at: string } | null>(null);
  const here = writePageState(state);
  useEffect(() => {
    if (graph === null || state.focus === null) return;
    if (!graph.nodes.some((n) => n.id === state.focus)) {
      setDropped({ id: state.focus, at: writePageState({ ...state, focus: null }) });
      change({ focus: null }, 'replace');
    }
  }, [graph, state, change]);
  const notFound = dropped !== null && dropped.at === here ? dropped.id : null;

  // When a note closes (the back link, the browser's back button), the keyboard
  // goes back to "Open note", or else to the centre, never to the top of the page.
  useEffect(() => {
    const closed = openedNote.current !== null && state.note === null;
    openedNote.current = state.note;
    if (!closed) return;
    const active = document.activeElement;
    if (active !== null && active !== document.body && document.contains(active)) return;
    const openButton = document.querySelector<HTMLElement>('[data-region="focus"] [data-open-note]');
    (openButton ?? centreRef.current)?.focus();
  }, [state.note]);

  const focus = (id: string) => change({ focus: id });

  // Opening a note pushes a history entry and focuses its node, so the back
  // link and the browser's back button both return to the section.
  const openNote = useCallback(
    (id: string, at: string | null = null) => {
      setNoteNotFound(null);
      change({ note: id, focus: id }, 'push', at);
    },
    [change],
  );

  // A note the vault lacks is dropped from the address, and the centre says so.
  const dropNote = useCallback(
    (id: string) => {
      setNoteNotFound(id);
      change({ note: null }, 'replace', null);
    },
    [change],
  );

  // The note route matched the id without regard to case: the address takes the note's own id.
  const canonicalNote = useCallback(
    (id: string) => change({ note: id, ...(state.focus !== null && state.focus.toLowerCase() === id.toLowerCase() ? { focus: id } : {}) }, 'replace'),
    [change, state.focus],
  );

  const noteHref = useCallback((id: string, at: string | null) => pageAddress({ ...state, note: id, focus: id }, at), [state]);

  const section = SECTIONS.find((s) => s.value === state.section) ?? SECTIONS[0];

  let centre;
  if (state.note !== null) {
    centre = (
      <NoteView
        noteId={state.note}
        heading={fragment === '' ? null : fragment}
        obsidianVault={settings.obsidianVault}
        backHref={pageAddress({ ...state, note: null })}
        backLabel={`Back to ${section.label}`}
        onBack={() => change({ note: null }, 'push', null)}
        noteHref={noteHref}
        onOpenNote={openNote}
        onNotFound={dropNote}
        onCanonicalId={canonicalNote}
      />
    );
  } else if (graph === null) centre = error !== null ? <GErrorLine onRetry={reload}>{`The graph could not be read: ${error}`}</GErrorLine> : <p className="jv-loading">Reading the graph…</p>;
  else if (section.value === 'network') centre = <Galaxy graph={graph} covered={covered} focusId={state.focus} onFocus={focus} />;
  else if (section.value === 'findings') centre = <FindingsSection graph={graph} focusId={state.focus} onFocus={focus} />;
  else if (section.value === 'matrix') centre = <MatrixSection graph={graph} inline={settings.matrixInlineClusters} focusId={state.focus} onFocus={focus} />;
  else if (section.value === 'timeline') centre = <TimelineSection />;
  else {
    // Every section is built; a new one in SECTIONS fails here until it is drawn.
    section.value satisfies 'ranking';
    centre = <RankingSection graph={graph} focusId={state.focus} onFocus={focus} />;
  }

  return (
    <>
      <nav aria-labelledby="jarvis-tabs-title" data-region="tabs">
        <Panel name="tabs" title="Sections" as="div">
          <GTabs
            label="Sections"
            tabs={SECTIONS.map((s) => ({ value: s.value, label: s.label, controls: CENTRE_PANEL }))}
            value={section.value}
            onChange={(value) => {
              setNoteNotFound(null);
              change({ section: value as Section, note: null }, 'push', null);
            }}
          />
        </Panel>
      </nav>
      <Panel name="focus" region="focus" title="Focus">
        <FocusPanel
          graph={graph}
          focusId={state.focus}
          notFound={notFound}
          covered={covered}
          onFocus={focus}
          actions={(node) => <FocusActions node={node} frameworkMapUrl={settings.frameworkMapUrl} onOpenNote={openNote} />}
        />
      </Panel>
      <Panel name="centre" region="centre" title="Centre">
        <div id={CENTRE_PANEL} ref={centreRef} tabIndex={-1} role="tabpanel" aria-label={section.label} className="jv-centre">
          <div role="status" className="jv-note-missing">
            {noteNotFound !== null && `The note "${noteNotFound}" was not found in the vault.`}
          </div>
          {state.note === null && graph !== null && error !== null && <p className="jv-stale">{`The graph could not be refreshed (${error}); this is the last one read.`}</p>}
          {centre}
        </div>
      </Panel>
    </>
  );
}
