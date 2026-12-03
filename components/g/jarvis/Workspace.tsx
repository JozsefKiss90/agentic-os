'use client';

// The three regions that share the page state: the section tabs, the focus
// panel and the centre. The section and the focused node live in the address
// (page-state.ts); the graph comes from GET /api/graph (use-graph.ts).
import { useEffect, useMemo, useState } from 'react';
import { GTabs } from '../Controls';
import { GEmpty, GErrorLine } from '../States';
import { FocusPanel } from './FocusPanel';
import { Galaxy } from './Galaxy';
import { coveredNeeds } from './graph-facts';
import { NOT_BUILT, Panel } from './Panel';
import { SECTIONS, usePageState, writePageState, type Section } from './page-state';
import { useGraph } from './use-graph';

const CENTRE_PANEL = 'jarvis-centre-panel';

export function Workspace() {
  const [state, change] = usePageState();
  const { graph, error, reload } = useGraph();
  const covered = useMemo(() => (graph ? coveredNeeds(graph) : new Set<string>()), [graph]);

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

  const focus = (id: string) => change({ focus: id });
  const section = SECTIONS.find((s) => s.value === state.section) ?? SECTIONS[0];

  let centre;
  if (graph === null) centre = error !== null ? <GErrorLine onRetry={reload}>{`The graph could not be read: ${error}`}</GErrorLine> : <p className="jv-loading">Reading the graph…</p>;
  else if (section.value === 'network') centre = <Galaxy graph={graph} covered={covered} focusId={state.focus} onFocus={focus} />;
  else centre = <GEmpty inline title={NOT_BUILT} body={`The ${section.label} section comes in a later ticket. Network is live.`} />;

  return (
    <>
      <nav aria-labelledby="jarvis-tabs-title" data-region="tabs">
        <Panel name="tabs" title="Sections" as="div">
          <GTabs
            label="Sections"
            tabs={SECTIONS.map((s) => ({ value: s.value, label: s.label, controls: CENTRE_PANEL }))}
            value={section.value}
            onChange={(value) => change({ section: value as Section })}
          />
        </Panel>
      </nav>
      <Panel name="focus" region="focus" title="Focus">
        <FocusPanel graph={graph} focusId={state.focus} notFound={notFound} covered={covered} onFocus={focus} />
      </Panel>
      <Panel name="centre" region="centre" title="Centre">
        <div id={CENTRE_PANEL} role="tabpanel" aria-label={section.label} className="jv-centre">
          {graph !== null && error !== null && <p className="jv-stale">{`The graph could not be refreshed (${error}); this is the last one read.`}</p>}
          {centre}
        </div>
      </Panel>
    </>
  );
}
