'use client';

// The Stack findings section (the Jarvis spec, "Stack findings", stories 25
// and 33 to 35): every finding the graph route found, with all its targets and
// how it is fixed. A click on a target focuses it, as a click on a star does.
// Stack findings are worded apart from lint's findings, so "the stack lacks
// something" never reads as "the vault disagrees with the matrix".
import type { KnowledgeGraph, Severity } from '@/engine/schema/graph';
import { GButton, GTag, type GTagTone } from '../Controls';
import { findingsView } from './findings-view';

/** A finding's severity as a tag tone. */
export const SEVERITY_TONE: Readonly<Record<Severity, GTagTone>> = { high: 'err', medium: 'warn', low: 'neutral' };

/** What sets stack findings apart from lint's, said in the panel and the section. */
export const STACK_NOT_LINT = 'What the stack lacks or doubles up on, read from the graph. Lint’s findings, where the vault disagrees with the matrix, are counted in the top strip.';

export type FindingsSectionProps = {
  graph: KnowledgeGraph;
  focusId: string | null;
  onFocus: (id: string) => void;
};

export function FindingsSection({ graph, focusId, onFocus }: FindingsSectionProps) {
  const findings = findingsView(graph);
  return (
    <div className="jv-findings" data-source="stack">
      <p className="jv-findings-quiet">{STACK_NOT_LINT}</p>
      {findings.length === 0 && <p>No stack findings: the stack lacks nothing and doubles up on nothing that a rule checks.</p>}
      {findings.map((finding) => {
        const headingId = `jv-finding-${finding.rule}`;
        return (
          <section key={finding.rule} aria-labelledby={headingId} data-finding={finding.rule} className="jv-finding">
            <div className="jv-finding-head">
              <h3 id={headingId}>{finding.label}</h3>
              <GTag tone={SEVERITY_TONE[finding.severity]} size="xs">
                {`${finding.severity} severity`}
              </GTag>
              <span className="jv-findings-count" data-count>
                {finding.countText}
              </span>
            </div>
            <p className="jv-finding-rule">{finding.ruleText}</p>
            <p className="jv-finding-fix" data-fix>
              <strong>{`${finding.fixedByText}. `}</strong>
              {finding.fix}
            </p>
            <ul aria-label={`Targets: ${finding.label}`} className="jv-finding-targets">
              {finding.targets.map((target) => (
                <li key={target.key} data-target={target.key}>
                  <span className="jv-finding-ids">
                    {target.ids.map(({ id, label }) => (
                      <GButton key={id} variant="sm" data-focus-id={id} data-focused={focusId === id || undefined} onClick={() => onFocus(id)}>
                        {label === id ? id : `${label} (${id})`}
                      </GButton>
                    ))}
                  </span>
                  <span className="jv-finding-evidence">{target.evidence}</span>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
