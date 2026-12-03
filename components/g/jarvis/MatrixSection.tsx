'use client';

// The Matrix section (the Jarvis spec, stories 20 and 21): the relations
// between clusters read as numbers, a cluster-by-cluster grid of the most
// connected clusters inline and of every cluster in a full-screen view. A cell
// gives the relation's total and its per-kind counts as evidence; a row or
// column label focuses its cluster through the page state. The grid is laid
// out in cluster-matrix.ts from the graph route's cluster relations.
import { useMemo, useState } from 'react';
import type { KnowledgeGraph } from '@/engine/schema/graph';
import { GButton } from '../Controls';
import { GSheet } from '../Overlays';
import { clusterMatrix, type ClusterMatrix, type MatrixCell } from './cluster-matrix';
import { edgeKind } from './kinds';

export type MatrixSectionProps = {
  graph: KnowledgeGraph;
  /** How many of the most connected clusters the inline grid shows: a setting. */
  inline: number;
  focusId: string | null;
  onFocus: (id: string) => void;
};

export function MatrixSection({ graph, inline, focusId, onFocus }: MatrixSectionProps) {
  const shown = useMemo(() => clusterMatrix(graph, inline), [graph, inline]);
  const every = useMemo(() => clusterMatrix(graph), [graph]);
  const [full, setFull] = useState(false);

  if (every.clusterCount === 0) return <p className="jv-matrix-cap">The graph has no clusters.</p>;

  const some = shown.clusters.length < shown.clusterCount;
  return (
    <div className="jv-matrix" data-matrix="inline">
      <div className="jv-matrix-head">
        <p className="jv-matrix-cap">
          {some
            ? `The ${shown.clusters.length} most connected of ${shown.clusterCount} clusters. A cell counts the cross-references between two clusters, by kind.`
            : `Every cluster, ${shown.clusterCount} in all. A cell counts the cross-references between two clusters, by kind.`}
        </p>
        <GButton size="sm" onClick={() => setFull(true)} aria-haspopup="dialog">
          {`Full screen: all ${every.clusterCount} clusters`}
        </GButton>
      </div>
      <MatrixGrid matrix={shown} caption={some ? `The ${shown.clusters.length} most connected clusters` : 'Every cluster'} focusId={focusId} onFocus={onFocus} />
      <GSheet open={full} onClose={() => setFull(false)} title="Matrix: every cluster" caption={`${every.clusterCount} clusters. A row or column label focuses its cluster.`} className="jv-matrix-sheet">
        <div data-matrix="full">
          <MatrixGrid
            matrix={every}
            caption="Every cluster"
            focusId={focusId}
            onFocus={(id) => {
              onFocus(id);
              setFull(false);
            }}
          />
        </div>
      </GSheet>
    </div>
  );
}

type MatrixGridProps = {
  matrix: ClusterMatrix;
  caption: string;
  focusId: string | null;
  onFocus: (id: string) => void;
};

function MatrixGrid({ matrix, caption, focusId, onFocus }: MatrixGridProps) {
  const focused = (id: string) => (id === focusId ? 'true' : undefined);
  return (
    <div className="jv-matrix-scroll">
      <table className="jv-matrix-grid">
        <caption className="g-sr">{caption}</caption>
        <thead>
          <tr>
            <td className="jv-matrix-corner" />
            {matrix.clusters.map((c) => (
              <th key={c.id} scope="col" data-focused={focused(c.id)}>
                <button type="button" className="jv-matrix-label" data-cluster-label={c.id} title={`${c.label}, ${c.tier}`} aria-label={`${c.id} ${c.label}`} onClick={() => onFocus(c.id)}>
                  {c.id}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {matrix.rows.map((row) => (
            <tr key={row.cluster.id}>
              <th scope="row" data-focused={focused(row.cluster.id)}>
                <button type="button" className="jv-matrix-label" data-cluster-label={row.cluster.id} title={`${row.cluster.label}, ${row.cluster.tier}`} onClick={() => onFocus(row.cluster.id)}>
                  <span className="jv-matrix-id">{row.cluster.id}</span> <span className="jv-matrix-name">{row.cluster.label}</span>
                </button>
              </th>
              {row.cells.map((cell, i) => {
                const column = matrix.clusters[i]?.id ?? '';
                return (
                  <td
                    key={column}
                    data-cell={`${row.cluster.id} ${column}`}
                    data-total={cell.kind === 'relation' ? cell.total : undefined}
                    data-focused={focused(row.cluster.id) ?? focused(column)}
                  >
                    <Cell cell={cell} />
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Cell({ cell }: { cell: MatrixCell }) {
  if (cell.kind === 'self') {
    return (
      <>
        <span aria-hidden className="jv-matrix-self">
          –
        </span>
        <span className="g-sr">the same cluster</span>
      </>
    );
  }
  if (cell.total === 0) return <span className="jv-matrix-none">0</span>;
  return (
    <>
      <span className="jv-matrix-total">{cell.total}</span>
      <ul className="jv-matrix-kinds" aria-label="By kind">
        {cell.counts.map(({ kind, count }) => {
          const look = edgeKind(kind);
          return (
            <li key={kind} data-kind={kind}>
              <span aria-hidden className="jv-matrix-dot" style={{ background: look.colour }} />
              {`${look.label} ${count}`}
            </li>
          );
        })}
      </ul>
    </>
  );
}
