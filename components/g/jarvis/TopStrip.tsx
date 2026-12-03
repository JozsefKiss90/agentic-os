'use client';

// The top strip (the Jarvis spec, stories 2–7): how far the Agentic OS has
// come and whether the vault is sound. The counts, the lint grade and the
// matrix commit come from GET /api/summary; uncovered needs and unlinked tools
// from GET /api/graph. Both are polled (polled-route.ts). The in-attention slot
// reads "not checked" while no health route exists. Nothing here acts.
import type { ReactNode } from 'react';
import { stripNumbers } from './strip-numbers';
import { useGraph } from './use-graph';
import { useSummary } from './use-summary';

/** What a number shows until its route has answered. */
const NOT_READ = '…';

const count = (n: number | null): string => (n === null ? NOT_READ : String(n));
const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

function Stat({ name, label, children, title }: { name: string; label: string; children: ReactNode; title?: string }) {
  return (
    <div className="jv-strip-stat" data-stat={name} title={title}>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

export function TopStrip() {
  const { summary, error: summaryError } = useSummary();
  const { graph, error: graphError } = useGraph();
  const n = stripNumbers(summary, graph);
  const problems = [summaryError && `the summary (${summaryError})`, graphError && `the graph (${graphError})`].filter(Boolean);

  return (
    <div className="jv-strip">
      <dl className="jv-strip-stats" aria-busy={summary === null || graph === null}>
        <Stat name="catalogued" label="Catalogued">{count(n.counts?.catalogued ?? null)}</Stat>
        <Stat name="implemented" label="Implemented">{count(n.counts?.implemented ?? null)}</Stat>
        <Stat name="retired" label="Retired">{count(n.counts?.retired ?? null)}</Stat>
        <Stat name="lint" label="Lint">
          {n.lint === null ? (
            NOT_READ
          ) : (
            <span data-grade={n.lint.grade}>
              {`${plural(n.lint.errors, 'error', 'errors')} · ${plural(n.lint.findings, 'finding', 'findings')} · ${plural(n.lint.toDo, 'to-do', 'to-dos')}`}
            </span>
          )}
        </Stat>
        <Stat name="uncovered" label="Uncovered needs">{count(n.uncoveredNeeds)}</Stat>
        <Stat name="unlinked" label="Unlinked tools">{count(n.unlinked)}</Stat>
        <Stat name="attention" label="In attention">{n.inAttention}</Stat>
        <Stat name="commit" label="Matrix commit" title={n.matrixCommit ?? undefined}>
          {n.matrixCommit === null ? NOT_READ : <code data-commit={n.matrixCommit}>{n.matrixCommit.slice(0, 7)}</code>}
        </Stat>
      </dl>
      {problems.length > 0 && <p className="jv-stale" role="status">{`Could not read ${problems.join(' or ')}; the numbers shown are the last read.`}</p>}
    </div>
  );
}
