'use client';

// The focus panel (the Jarvis spec, "Focus"): what the focused node is and
// where it stands. It takes a node id and reads everything else from the
// graph, so a click on a star, a need, a cluster mark, a tier label, and later
// a tier card, a ranking row or a finding target all lead to the same panel.
import type { ReactNode } from 'react';
import { NODE_KIND_REGISTRY } from '@/engine/graph/registry';
import type { GraphNode, KnowledgeGraph } from '@/engine/schema/graph';
import { GButton, GTag } from '../Controls';
import { GKeyValue } from '../Lists';
import { isTool, servingTools } from './graph-facts';
import { readingsOf, type Health, type LiveReadings, type ToolNode } from './reading';

export type FocusPanelProps = {
  graph: KnowledgeGraph | null;
  focusId: string | null;
  /** The focus id the address named that is not in the graph, dropped from the address. */
  notFound: string | null;
  /** The needs an implemented tool serves (graph-facts.ts). */
  covered: ReadonlySet<string>;
  onFocus: (id: string) => void;
  /** Every tool's live readings; null while no health-check route exists, so they read "not checked". */
  live?: LiveReadings;
  /**
   * TICKET 28 PLUGS IN HERE: the actions on the focused node ("Open note" and
   * "Show in framework map"), given the node and drawn under its readings.
   */
  actions?: (node: GraphNode) => ReactNode;
};

type Row = { label: string; value: ReactNode };

// The words the panel shows for a value, in one place.
const NOT_CHECKED = 'not checked';
const yesNo = (value: boolean) => (value ? 'yes' : 'no');
const healthWords = (health: Health) => (health === 'not-checked' ? NOT_CHECKED : health);
const activeWords = (active: boolean | null) => (active === null ? NOT_CHECKED : yesNo(active));
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Catalogued, implemented and retired among `tools`; a tool whose note has no status is not counted. */
function counts(tools: ToolNode[]): Row[] {
  const n = (status: string) => String(tools.filter((t) => t.status === status).length);
  return [
    { label: 'Catalogued', value: n('catalogued') },
    { label: 'Implemented', value: n('implemented') },
    { label: 'Retired', value: n('retired') },
  ];
}

function details(graph: KnowledgeGraph, node: GraphNode, covered: ReadonlySet<string>, live: LiveReadings, onFocus: (id: string) => void): { rows: Row[]; extra: ReactNode } {
  const rows: Row[] = [
    { label: 'Kind', value: NODE_KIND_REGISTRY[node.kind].label },
    { label: 'Name', value: node.label },
    { label: 'Id', value: node.id },
  ];
  if (node.kind === 'cluster' || node.kind === 'tool' || node.kind === 'need') rows.push({ label: 'Tier', value: node.tier });
  if (node.kind === 'tool' || node.kind === 'need') rows.push({ label: 'Cluster', value: node.cluster });

  if (node.kind === 'tool') {
    const r = readingsOf(node, live);
    rows.push(
      { label: 'Status', value: node.status ?? 'not known: the note is missing or fails its schema' },
      { label: 'Presence', value: node.presence ?? 'not known' },
      { label: 'Best fit', value: yesNo(node.best_fit) },
      { label: 'Decision class', value: node.decision_class },
      { label: 'Days since the last move', value: node.days === null ? 'none, catalogued' : String(node.days) },
      { label: 'Active', value: activeWords(r.active) },
      { label: 'Health', value: healthWords(r.health) },
    );
    return { rows, extra: null };
  }
  if (node.kind === 'tier' || node.kind === 'cluster') {
    // Tools and needs carry their tier and cluster as fields.
    const inside = (n: GraphNode) => (n.kind === 'tool' || n.kind === 'need') && (node.kind === 'tier' ? n.tier : n.cluster) === node.id;
    const tools = graph.nodes.filter(isTool).filter(inside);
    const needs = graph.nodes.filter((n) => n.kind === 'need' && inside(n));
    rows.push(...counts(tools), { label: 'Needs', value: String(needs.length) }, { label: 'In attention', value: NOT_CHECKED });
    return { rows, extra: null };
  }
  if (node.kind === 'need') {
    const servers = servingTools(graph, node.id);
    const by = servers.filter((s) => s.tool.status === 'implemented').length;
    rows.push({ label: 'Covered', value: covered.has(node.id) ? `yes, by ${plural(by, 'implemented tool')}` : 'no: no implemented tool serves it' });
    const extra = (
      <div className="jv-focus-serving">
        <h3 className="jv-focus-subhead">Serving tools</h3>
        {servers.length === 0 ? (
          <p className="jv-focus-empty">No tool in the catalogue serves it.</p>
        ) : (
          <ul aria-label="Serving tools" className="jv-focus-list">
            {servers.map(({ tool, bestFit }) => (
              <li key={tool.id}>
                <GButton variant="sm" onClick={() => onFocus(tool.id)}>
                  {`${tool.label} (${tool.status ?? 'status not known'})`}
                </GButton>
                {bestFit && (
                  <GTag tone="outline" size="xs">
                    best fit
                  </GTag>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    );
    return { rows, extra };
  }
  // A free note: its path and its text belong to the opened note (ticket 28).
  return { rows, extra: null };
}

export function FocusPanel({ graph, focusId, notFound, covered, onFocus, live = null, actions }: FocusPanelProps) {
  const node = graph && focusId ? graph.nodes.find((n) => n.id === focusId) : undefined;
  const shown = graph && node ? details(graph, node, covered, live, onFocus) : null;

  return (
    <div className="jv-focus" aria-live="polite">
      {notFound !== null && <p className="jv-focus-missing">{`Not found: nothing in the graph has the id "${notFound}".`}</p>}
      {node && shown ? (
        <>
          {node.summary !== node.label && <p className="jv-focus-summary">{node.summary}</p>}
          <GKeyValue items={shown.rows.map((row) => ({ key: row.label, label: row.label, value: row.value }))} />
          {shown.extra}
          {actions?.(node)}
        </>
      ) : (
        <p className="jv-focus-empty">Click a star, a need, a cluster mark or a tier label in the galaxy to see what it is and where it stands.</p>
      )}
    </div>
  );
}
