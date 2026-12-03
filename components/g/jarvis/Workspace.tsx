'use client';

// The three regions that share the page state: the section tabs, the focus
// panel and the centre. The section, the focused node and the opened note live
// in the address (page-state.ts); the graph comes from GET /api/graph
// (use-graph.ts), and an opened note from the note route (NoteView.tsx), in
// the centre in place of the section.
import { useCallback, useEffect, useState } from 'react';
import { GTabs } from '../Controls';
import { GEmpty, GErrorLine } from '../States';
import { FocusActions } from './FocusActions';
import { FocusPanel } from './FocusPanel';
import { Galaxy } from './Galaxy';
import { NOT_BUILT, Panel } from './Panel';
import { NoteView } from './NoteView';
import { SECTIONS, usePageState, writePageState } from './page-state';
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
  const [notFound, setNotFound] = useState<string | null>(null);
  const [noteNotFound, setNoteNotFound] = useState<string | null>(null);
  // The heading a wikilink asked for, kept with its note: the address holds the note, not the heading.
  const [heading, setHeading] = useState<{ note: string; heading: string } | null>(null);

  // An unknown focus id is dropped from the address, and the panel says so.
  useEffect(() => {
    if (graph === null || state.focus === null) return;
    if (!graph.nodes.some((n) => n.id === state.focus)) {
      setNotFound(state.focus);
      change({ focus: null }, 'replace');
    }
  }, [graph, state.focus, change]);

  const focus = (id: string) => {
    setNotFound(null);
    change({ focus: id });
  };

  // Opening a note pushes a history entry and focuses its node, so the back
  // link and the browser's back button both return to the section.
  const openNote = useCallback(
    (id: string, at: string | null = null) => {
      setNotFound(null);
      setNoteNotFound(null);
      setHeading(at === null ? null : { note: id, heading: at });
      change({ note: id, focus: id });
    },
    [change],
  );

  // A note the vault lacks is dropped from the address, and the centre says so.
  const dropNote = useCallback(
    (id: string) => {
      setNoteNotFound(id);
      change({ note: null }, 'replace');
    },
    [change],
  );

  const noteHref = useCallback((id: string) => writePageState({ ...state, note: id, focus: id }) || '/', [state]);

  const section = SECTIONS.find((s) => s.value === state.section) ?? SECTIONS[0];

  let centre;
  if (state.note !== null) {
    centre = (
      <NoteView
        noteId={state.note}
        heading={heading?.note === state.note ? heading.heading : null}
        obsidianVault={settings.obsidianVault}
        backHref={writePageState({ ...state, note: null }) || '/'}
        backLabel={`Back to ${section.label}`}
        onBack={() => change({ note: null })}
        noteHref={noteHref}
        onOpenNote={openNote}
        onNotFound={dropNote}
      />
    );
  } else if (error !== null) centre = <GErrorLine onRetry={reload}>{`The graph could not be read: ${error}`}</GErrorLine>;
  else if (graph === null) centre = <p className="jv-loading">Reading the graph…</p>;
  else if (section.value === 'network') centre = <Galaxy graph={graph} focusId={state.focus} onFocus={focus} />;
  else centre = <GEmpty inline title={NOT_BUILT} body={`The ${section.label} section comes in a later ticket. Network is live.`} />;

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
              change({ section: value as typeof section.value, note: null });
            }}
          />
        </Panel>
      </nav>
      <Panel name="focus" region="focus" title="Focus">
        <FocusPanel
          graph={graph}
          focusId={state.focus}
          notFound={notFound}
          onFocus={focus}
          actions={(node) => <FocusActions node={node} frameworkMapUrl={settings.frameworkMapUrl} onOpenNote={openNote} />}
        />
      </Panel>
      <Panel name="centre" region="centre" title="Centre">
        <div id={CENTRE_PANEL} role="tabpanel" aria-label={section.label} className="jv-centre">
          <div role="status" className="jv-note-missing">
            {noteNotFound !== null && `The note "${noteNotFound}" was not found in the vault.`}
          </div>
          {centre}
        </div>
      </Panel>
    </>
  );
}
