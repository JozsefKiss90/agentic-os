// The one registry of the Knowledge Visualizer's node and edge kinds. Every
// view reads a kind's label, colour slot, shape, hint, draw order, whether it
// enters the metrics and whether it is drawn by default from here, so adding
// a kind is a change here and in the graph schema, and nowhere else.
//
// The node kinds' colour slots and shapes, and the status marks, were chosen
// in the design loop's direction stage for Jarvis (ticket 37,
// docs/design/jarvis-direction.md): each kind differs from every other by
// shape as well as colour, and none takes a decision-class colour. A `kind-*`
// or `mark-*` slot names a Jarvis colour in design/jarvis-tokens.ts; the edge
// kinds' `edge-N` slots are still the kit's chart series, which the direction
// stage left as they were.
import type { EdgeKind, NodeKind } from '../schema/graph';

export type KindEntry = {
  /** What a partner reads for the kind. */
  label: string;
  /** A colour slot: `kind-<kind>`, `mark-<mark>`, `ink` or `muted` (design/obelisk-palette.ts, slotColour). */
  colourSlot: string;
  /** The mark of a node, the stroke of an edge or the form of a status mark. */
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
    colourSlot: 'kind-tier',
    shape: 'wedge',
    hint: 'A tier of the framework, drawn as its wedge and label.',
    drawOrder: 0,
    // No cross-reference touches a tier.
    metrics: false,
    drawn: true,
  },
  cluster: {
    label: 'Cluster',
    colourSlot: 'kind-cluster',
    shape: 'square',
    hint: 'A cluster of a tier, drawn as a mark inside its arc.',
    drawOrder: 1,
    metrics: true,
    drawn: true,
  },
  need: {
    label: 'Need',
    colourSlot: 'kind-need',
    shape: 'diamond',
    hint: 'A need of the framework, in its home cluster; hollow when uncovered.',
    drawOrder: 2,
    metrics: true,
    drawn: true,
  },
  tool: {
    label: 'Tool',
    colourSlot: 'kind-tool',
    shape: 'circle',
    hint: 'A tool of the catalogue, whatever its status.',
    drawOrder: 3,
    metrics: true,
    drawn: true,
  },
  note: {
    label: 'Free note',
    colourSlot: 'kind-note',
    shape: 'triangle',
    hint: 'A note a partner or an agent wrote, in the ninth wedge.',
    drawOrder: 4,
    metrics: true,
    drawn: true,
  },
};

/** The marks drawn over a tool's star: its status, and the live state that joins later. */
export type StatusMark = 'implemented' | 'retired' | 'attention' | 'active' | 'idle';

/** The forms a status mark can take, each of which the galaxy knows how to draw (components/g/jarvis/kinds.ts). */
export type MarkShape = 'ring' | 'cross' | 'notch' | 'dot' | 'hollow-dot';

/** A status mark's entry: a kind entry whose shape is one the galaxy draws. */
export type StatusMarkEntry = KindEntry & { shape: MarkShape };

/**
 * The status marks, chosen in the direction stage like the kinds. Implemented
 * and retired are drawn now. Attention, active and idle are defined here so
 * the live readings switch them on without a design pass; until a health-check
 * route exists `drawn` is false and no star carries them. A mark is told apart
 * by its shape and its place round the star, never by colour alone: the two
 * status marks surround the star, attention sits at its upper right and the
 * live state at its upper left.
 */
export const STATUS_MARK_REGISTRY: Readonly<Record<StatusMark, StatusMarkEntry>> = {
  implemented: {
    label: 'Implemented',
    colourSlot: 'ink',
    shape: 'ring',
    hint: 'A solid ring round the star, which is drawn at full strength.',
    drawOrder: 0,
    metrics: false,
    drawn: true,
  },
  retired: {
    label: 'Retired',
    colourSlot: 'muted',
    shape: 'cross',
    hint: 'A cross over the star, which stays faint.',
    drawOrder: 1,
    metrics: false,
    drawn: true,
  },
  attention: {
    label: 'In attention',
    colourSlot: 'mark-attention',
    shape: 'notch',
    hint: "A small solid triangle at the star's upper right: the tool needs a look.",
    drawOrder: 2,
    metrics: false,
    drawn: false,
  },
  active: {
    label: 'Active',
    colourSlot: 'ink',
    shape: 'dot',
    hint: "A small solid dot at the star's upper left: the tool ran recently.",
    drawOrder: 3,
    metrics: false,
    drawn: false,
  },
  idle: {
    label: 'Idle',
    colourSlot: 'muted',
    shape: 'hollow-dot',
    hint: "A small hollow dot at the star's upper left: the tool has not run lately.",
    drawOrder: 4,
    metrics: false,
    drawn: false,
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
