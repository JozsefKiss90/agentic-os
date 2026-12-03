// The one registry of the Knowledge Visualizer's node and edge kinds. Every
// view reads a kind's label, colour slot, shape, hint, draw order, whether it
// enters the metrics and whether it is drawn by default from here, so adding
// a kind is a change here and in the graph schema, and nowhere else.
//
// PLACEHOLDERS: the colour slots and shapes below are stand-ins until ticket 37
// (the design direction for Jarvis) chooses them. They must then differ by
// shape as well as by colour and may not reuse the four decision-class colours.
import type { EdgeKind, NodeKind } from '../schema/graph';

export type KindEntry = {
  /** What a partner reads for the kind. */
  label: string;
  /** A G kit palette slot; a placeholder until ticket 37. */
  colourSlot: string;
  /** The mark of a node or the stroke of an edge; a placeholder until ticket 37. */
  shape: string;
  /** One sentence on what the kind is, for a legend or a tooltip. */
  hint: string;
  /** Lower draws first, so higher sits on top. */
  drawOrder: number;
  /** Whether nodes or edges of this kind enter PageRank, betweenness and articulation points. */
  metrics: boolean;
  /** Whether the drawing shows the kind until a partner turns it on or off. */
  drawn: boolean;
};

export const NODE_KIND_REGISTRY: Readonly<Record<NodeKind, KindEntry>> = {
  tier: {
    label: 'Tier',
    colourSlot: 'kind-1',
    shape: 'wedge',
    hint: 'A tier of the framework, drawn as its wedge and label.',
    drawOrder: 0,
    // No cross-reference touches a tier.
    metrics: false,
    drawn: true,
  },
  cluster: {
    label: 'Cluster',
    colourSlot: 'kind-2',
    shape: 'square',
    hint: 'A cluster of a tier, drawn as a mark inside its arc.',
    drawOrder: 1,
    metrics: true,
    drawn: true,
  },
  need: {
    label: 'Need',
    colourSlot: 'kind-3',
    shape: 'diamond',
    hint: 'A need of the framework, in its home cluster; hollow when uncovered.',
    drawOrder: 2,
    metrics: true,
    drawn: true,
  },
  tool: {
    label: 'Tool',
    colourSlot: 'kind-4',
    shape: 'circle',
    hint: 'A tool of the catalogue, whatever its status.',
    drawOrder: 3,
    metrics: true,
    drawn: true,
  },
  note: {
    label: 'Free note',
    colourSlot: 'kind-5',
    shape: 'triangle',
    hint: 'A note a partner or an agent wrote, in the ninth wedge.',
    drawOrder: 4,
    metrics: true,
    drawn: true,
  },
};

/** What the framework map needs to focus a node of a kind: its id, and a tool's cluster. */
export type MapPlace<K extends NodeKind> = K extends 'tool' ? { id: string; cluster: string } : { id: string };

/**
 * How the published framework map is focused on a node of each kind: the
 * fragment it already reads (the Jarvis spec, "Moving from a star"), each id
 * encoded and the map's `tool:` prefix kept as written, or null for a kind the
 * map does not show. Beside the registry so a new kind is one change here.
 */
export const NODE_KIND_MAP_FRAGMENT: { readonly [K in NodeKind]: ((place: MapPlace<K>) => string) | null } = {
  tier: ({ id }) => `tier=${encodeURIComponent(id)}`,
  cluster: ({ id }) => `cluster=${encodeURIComponent(id)}`,
  tool: ({ id, cluster }) => `cluster=${encodeURIComponent(cluster)}&select=tool:${encodeURIComponent(id)}`,
  need: ({ id }) => `select=${encodeURIComponent(id)}&lens=need&need=${encodeURIComponent(id)}`,
  // A free note is not in the framework map.
  note: null,
};

export const EDGE_KIND_REGISTRY: Readonly<Record<EdgeKind, KindEntry>> = {
  serves: { label: 'Serves', colourSlot: 'edge-1', shape: 'solid', hint: 'A tool serves a need: the Needs column.', drawOrder: 0, metrics: true, drawn: true },
  overlaps: { label: 'Overlaps', colourSlot: 'edge-2', shape: 'dashed', hint: 'Two tools share an overlap group.', drawOrder: 1, metrics: true, drawn: true },
  implements: {
    label: 'Implements',
    colourSlot: 'edge-3',
    shape: 'solid',
    hint: 'A tool implements a cluster: the Implements cluster column.',
    drawOrder: 2,
    metrics: true,
    drawn: true,
  },
  home: { label: 'Home', colourSlot: 'edge-4', shape: 'dotted', hint: "A need's home cluster.", drawOrder: 3, metrics: true, drawn: true },
  replaces: { label: 'Replaces', colourSlot: 'edge-5', shape: 'dashed', hint: 'A tool replaces a retired one: replaced_by.', drawOrder: 4, metrics: true, drawn: true },
  link: { label: 'Link', colourSlot: 'edge-6', shape: 'dotted', hint: 'A wikilink outside the generated block.', drawOrder: 5, metrics: true, drawn: true },
  similar: {
    label: 'Similar',
    colourSlot: 'edge-7',
    shape: 'dotted',
    hint: 'Two tools whose capability sentences share distinctive words; inferred, not a cross-reference.',
    drawOrder: 6,
    // Inferred, not recorded: it enters no metric and no relation, and feeds only the possible-overlap finding.
    metrics: false,
    drawn: false,
  },
};
