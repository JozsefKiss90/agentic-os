'use client';

// The upper-right panel (the Jarvis spec, "Layout" and story 26): the top five
// stack findings, each with its severity, its rule and how many targets it
// has, and a link to the full Stack findings section. It reads the graph and
// the page state itself, so the page and the workspace need not pass them.
import type { MouseEvent } from 'react';
import { GButton, GTag } from '../Controls';
import { GErrorLine } from '../States';
import { findingsView, topFindings } from './findings-view';
import { isPlainClick } from './NoteView';
import { pageAddress, usePageState } from './page-state';
import { SEVERITY_TONE, STACK_NOT_LINT } from './FindingsSection';
import { useGraph } from './use-graph';

/** The centre's tab panel, given the keyboard when the link opens the section. */
const CENTRE_PANEL = 'jarvis-centre-panel';

export function FindingsPanel() {
  const [state, change] = usePageState();
  const { graph, error, reload } = useGraph();

  const href = pageAddress({ ...state, section: 'findings', note: null });
  const openSection = (event: MouseEvent) => {
    if (!isPlainClick(event)) return;
    event.preventDefault();
    change({ section: 'findings', note: null }, 'push', null);
    document.getElementById(CENTRE_PANEL)?.focus();
  };

  if (graph === null) {
    return error !== null ? <GErrorLine onRetry={reload}>{`The stack findings could not be read: ${error}`}</GErrorLine> : <p className="jv-findings-quiet">Reading the graph…</p>;
  }
  const top = topFindings(findingsView(graph));
  return (
    <div className="jv-findings-panel" data-source="stack">
      <p className="jv-findings-quiet">{STACK_NOT_LINT}</p>
      {top.length === 0 ? (
        <p>No stack findings: the stack lacks nothing and doubles up on nothing that a rule checks.</p>
      ) : (
        <ol aria-label="Top stack findings" className="jv-findings-top">
          {top.map((finding) => (
            <li key={finding.rule} data-finding={finding.rule}>
              <GTag tone={SEVERITY_TONE[finding.severity]} size="xs">
                {finding.severity}
              </GTag>
              <span className="jv-findings-rule">{finding.label}</span>
              <span className="jv-findings-count" data-count>
                {finding.countText}
              </span>
            </li>
          ))}
        </ol>
      )}
      <GButton variant="sm" href={href} onClick={openSection} className="jv-findings-all">
        All stack findings
      </GButton>
    </div>
  );
}
