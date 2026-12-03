'use client';

// The three regions that share the page state: the section tabs, the focus
// panel and the centre. The section and the focused node live in the address
// (page-state.ts); the graph comes from GET /api/graph (use-graph.ts).
import { useEffect, useState } from 'react';
import { GTabs } from '../Controls';
import { GEmpty, GErrorLine } from '../States';
import { FocusPanel } from './FocusPanel';
import { Galaxy } from './Galaxy';
import { NOT_BUILT, Panel } from './Panel';
import { SECTIONS, usePageState } from './page-state';
import { useGraph } from './use-graph';

const CENTRE_PANEL = 'jarvis-centre-panel';

export function Workspace() {
  const [state, change] = usePageState();
  const { graph, error, reload } = useGraph();
  const [notFound, setNotFound] = useState<string | null>(null);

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

  const section = SECTIONS.find((s) => s.value === state.section) ?? SECTIONS[0];

  let centre;
  if (error !== null) centre = <GErrorLine onRetry={reload}>{`The graph could not be read: ${error}`}</GErrorLine>;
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
            onChange={(value) => change({ section: value as typeof section.value })}
          />
        </Panel>
      </nav>
      <Panel name="focus" region="focus" title="Focus">
        <FocusPanel graph={graph} focusId={state.focus} notFound={notFound} onFocus={focus} />
      </Panel>
      <Panel name="centre" region="centre" title="Centre">
        <div id={CENTRE_PANEL} role="tabpanel" aria-label={section.label} className="jv-centre">
          {centre}
        </div>
      </Panel>
    </>
  );
}
