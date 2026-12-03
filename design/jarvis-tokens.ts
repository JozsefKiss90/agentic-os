// Jarvis's own tokens: the colours the Obelisk has no token for, chosen in the
// design loop's direction stage for Jarvis (ticket 37, docs/design/jarvis-direction.md).
// They are not in the roadmap repo's DESIGN.md, so they are not in
// design/obelisk-tokens.json and `npm run check-tokens` does not compare them.
// Jarvis reads them only through design/obelisk-palette.ts, which puts each on
// the page as a --jv-* custom property.
//
// The rules they were chosen to (the Jarvis spec, "Drawing status"): none
// reuses the four decision-class colours, each node kind differs from every
// other by shape as well as colour, and each holds 3:1 on the panel the galaxy
// is drawn on. tests/jarvis-kinds.test.ts and `npm run contrast` hold them to it.

/** The five node kinds' colours, by kind. */
export const KIND_COLOURS = {
  /** Clay: a tier's wedge and its legend swatch. Warm, low and quiet, as the ground of the radial. */
  tier: '#B9805F',
  /** Orchid: a cluster's square at the outer edge of its arc. */
  cluster: '#D78AF5',
  /** Cornflower: a need's diamond, hollow when uncovered, filled when covered. */
  need: '#6E8DFF',
  /** Starlight: a tool's star. The lightest of the five, so a faint catalogued star still holds 3:1. */
  tool: '#F2DDB5',
  /** Rose quartz: a free note's triangle in the ninth wedge. */
  note: '#F2B3C6',
} as const;

export type KindColourName = keyof typeof KIND_COLOURS;

/**
 * The one colour the status marks add: Flare, for the attention mark that the
 * live readings switch on later. The other marks are drawn in the Obelisk's
 * own ink and muted, and are told apart by shape and place.
 */
export const MARK_COLOURS = {
  attention: '#FF8A1F',
} as const;

export type MarkColourName = keyof typeof MARK_COLOURS;

/**
 * The brain observatory's ring: one colour per folder, in turn. Its own six,
 * so the ring takes none of the four decision-class colours, nor Signal Mint,
 * Tally Yellow or Flare, which the kit's chart series still wear (finding F1
 * of pass 1). Each holds 3:1 on the panel; a folder is also named in the
 * legend beside the ring, so the colour only groups.
 */
export const RING_COLOURS = [
  /** Peach */
  '#E8A87C',
  /** Sky */
  '#8FCFEA',
  /** Lime */
  '#C6E48B',
  /** Iris */
  '#A9A2FF',
  /** Ice */
  '#D6F0F5',
  /** Coral */
  '#FF9EAA',
] as const;

/** The decision-class colours of DESIGN.md, which no Jarvis kind or mark may take. */
export const DECISION_CLASS_TOKENS = ['mark-committed', 'mark-planned', 'mark-optional', 'mark-guarded'] as const;
