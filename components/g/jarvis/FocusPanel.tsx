'use client';

// The focus panel (the Jarvis spec, "Focus"): what the focused node is and
// where it stands. It takes a node id and reads everything else from the
// graph, so a click on a star, a need, a cluster mark, a tier label, and later
// a tier card, a ranking row or a finding target all lead to the same panel.
import type { ReactNode } from 'react';
import type { GraphNode, KnowledgeGraph } from '@/engine/schema/graph';
import { GButton, GTag } from '../Controls';
import { GKeyValue } from '../Lists';
import { NODE_KIND_REGISTRY } from './kinds';
import { NOT_CHECKED, readingsOf, type LiveReadings } from './reading';

export type FocusPanelProps = {
  graph: KnowledgeGraph | null;
  focusId: string | null;
  /** The focus id the address named that is not in the graph, dropped from the address. */
  notFound: string | null;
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

const yesNo = (value: boolean) => (value ? 'yes' : 'no');

/** Catalogued, implemented and retired among `tools`; a tool whose note has no status is not counted. */
function counts(tools: Extract<GraphNode, { kind: 'tool' }>[]): Row[] {
  const n = (status: string) => String(tools.filter((t) => t.status === status).length);
  return [
    { label: 'Catalogued', value: n('catalogued') },
    { label: 'Implemented', value: n('implemented') },
    { label: 'Retired', value: n('retired') },
  ];
}

export function FocusPanel({ graph, focusId, notFound, onFocus, live = null, actions }: FocusPanelProps) {
  const node = graph && focusId ? graph.nodes.find((n) => n.id === focusId) : undefined;

  if (!graph || !node) {
    return (
      <div className="jv-focus" aria-live="polite">
        {notFound !== null && <p className="jv-focus-missing">{`Not found: nothing in the graph has the id "${notFound}".`}</p>}
        <p className="jv-focus-empty">Click a star, a need, a cluster mark or a tier label in the galaxy to see what it is and where it stands.</p>
      </div>
    );
  }

  const tools = graph.nodes.filter((n): n is Extract<GraphNode, { kind: 'tool' }> => n.kind === 'tool');
  const rows: Row[] = [
    { label: 'Kind', value: NODE_KIND_REGISTRY[node.kind].label },
    { label: 'Name', value: node.label },
    { label: 'Id', value: node.id },
  ];
  if (node.kind === 'cluster' || node.kind === 'tool' || node.kind === 'need') rows.push({ label: 'Tier', value: node.tier });
  if (node.kind === 'tool' || node.kind === 'need') rows.push({ label: 'Cluster', value: node.cluster });

  let serving: ReactNode = null;
  if (node.kind === 'tool') {
    const r = readingsOf(node, live);
    rows.push(
      { label: 'Status', value: node.status ?? 'not known: the note is missing or fails its schema' },
      { label: 'Presence', value: node.presence ?? 'not known' },
      { label: 'Best fit', value: yesNo(node.best_fit) },
      { label: 'Decision class', value: node.decision_class },
      { label: 'Days since the last move', value: node.days === null ? 'none, catalogued' : String(node.days) },
      { label: 'Active', value: r.active },
      { label: 'Health', value: r.health },
    );
  } else if (node.kind === 'tier' || node.kind === 'cluster') {
    const own = tools.filter((t) => (node.kind === 'tier' ? t.tier === node.id : t.cluster === node.id));
    const needs = graph.nodes.filter((n) => n.kind === 'need' && (node.kind === 'tier' ? n.tier === node.id : n.cluster === node.id));
    rows.push(...counts(own), { label: 'Needs', value: String(needs.length) }, { label: 'In attention', value: NOT_CHECKED });
  } else if (node.kind === 'need') {
    const byId = new Map(tools.map((t) => [t.id, t]));
    const servers = graph.edges
      .filter((e): e is Extract<KnowledgeGraph['edges'][number], { kind: 'serves' }> => e.kind === 'serves' && e.to === node.id)
      .map((e) => ({ tool: byId.get(e.from), bestFit: e.best_fit }))
      .filter((s): s is { tool: Extract<GraphNode, { kind: 'tool' }>; bestFit: boolean } => s.tool !== undefined)
      .sort((a, b) => Number(b.bestFit) - Number(a.bestFit) || a.tool.label.localeCompare(b.tool.label));
    const coveredBy = servers.filter((s) => s.tool.status === 'implemented').length;
    rows.push({ label: 'Covered', value: coveredBy > 0 ? `yes, by ${coveredBy} implemented tool${coveredBy === 1 ? '' : 's'}` : 'no: no implemented tool serves it' });
    serving = (
      <div className="jv-focus-serving">
        <h3 className="jv-focus-subhead">
          Serving tools
        </h3>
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
  } else {
    rows.push({ label: 'Vault path', value: node.note ?? 'none' });
  }

  return (
    <div className="jv-focus" aria-live="polite">
      {notFound !== null && <p className="jv-focus-missing">{`Not found: nothing in the graph has the id "${notFound}".`}</p>}
      {node.summary !== node.label && <p className="jv-focus-summary">{node.summary}</p>}
      <GKeyValue items={rows.map((row) => ({ key: row.label, label: row.label, value: row.value }))} />
      {serving}
      {actions?.(node)}
    </div>
  );
}
