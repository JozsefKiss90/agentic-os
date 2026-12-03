// The G kit wears the Obelisk: this file maps each palette, shape and type
// slot of the kit (the --g-* custom properties in app/g-kit.css) to an Obelisk
// token, and is the one place to change Jarvis's look (ADR 0005 in the
// roadmap repo). The root layout puts its CSS on the page.
//
// Slots built from other slots in the kit (the soft fills, cat-1 to cat-6, the
// item states, the viz ink and HUD, the diff fills) follow from these and are
// not set here.
import { OBELISK_TOKENS, type ObeliskColour } from './obelisk-tokens';
import { KIND_COLOURS, MARK_COLOURS, RING_COLOURS } from './jarvis-tokens';

/** The kit's UI style: its CSS applies only under data-ui="glados" on <html>. */
export const GLADOS_UI = 'glados';

/** The palette Jarvis names in data-accent on <html>. */
export const OBELISK_ACCENT = 'obelisk';

/** The Obelisk is drawn dark; Jarvis sets data-mode="dark" on <html>. */
export const OBELISK_MODE = 'dark';

/**
 * Three attributes and :root, so it outranks the kit's own palettes, the
 * strongest of which is :root[data-ui='glados']:not([data-accent]).
 */
export const OBELISK_SCOPE = `:root[data-ui='${GLADOS_UI}'][data-accent='${OBELISK_ACCENT}'][data-mode='${OBELISK_MODE}']`;

type Slot =
  | { colour: ObeliskColour }
  | { channels: ObeliskColour }
  | { rounded: keyof typeof OBELISK_TOKENS.tokens.rounded }
  | { fontSize: keyof typeof OBELISK_TOKENS.tokens.typography }
  /** A value the Obelisk has no token for, with the reason. */
  | { value: string; why: string };

/** The kit's slots this palette sets. A slot not listed here cannot be set by mistake. */
export type KitSlot =
  | '--g-bg'
  | '--g-bg-lift'
  | '--g-card'
  | '--g-card-2'
  | '--g-well'
  | '--g-viz-stage'
  | '--g-scrim'
  | '--g-shadow'
  | '--g-shadow-sm'
  | '--g-hero-a'
  | '--g-hero-b'
  | '--g-hero-c'
  | '--g-ink'
  | '--g-ink-inverse'
  | '--g-muted'
  | '--g-dim'
  | '--g-line'
  | '--g-ring'
  | '--g-track'
  | '--g-track-soft'
  | '--g-hero-a-ink'
  | '--g-hero-b-ink'
  | '--g-hero-c-ink'
  | '--g-on-hero'
  | '--g-on-hero-dim'
  | '--g-on-hero-faint'
  | '--g-accent'
  | '--g-accent-rgb'
  | '--g-accent-2'
  | '--g-badge'
  | '--g-badge-ink'
  | '--g-ok'
  | '--g-warn'
  | '--g-err'
  | '--g-diff-add-fg'
  | '--g-diff-del-fg'
  | '--g-series-1'
  | '--g-series-2'
  | '--g-series-3'
  | '--g-series-4'
  | '--g-series-5'
  | '--g-series-6'
  | '--g-cat-7'
  | '--g-cat-8'
  | '--g-cat-9'
  | '--g-cat-10'
  | '--g-cat-11'
  | '--g-r-card'
  | '--g-r-well'
  | '--g-r-input'
  | '--g-r-pill'
  | '--gl-r-well'
  | '--solid-bg'
  | '--launcher-clear'
  | '--g-fs-display'
  | '--g-fs-section'
  | '--g-fs-title'
  | '--g-fs-card'
  | '--g-fs-body'
  | '--g-fs-cap'
  | '--g-fs-faint';

const FLAT = 'DESIGN.md: the panels stay flat, no shadow, no glow, no gradient';

/**
 * The kit slot, then the Obelisk token it wears. The series and the
 * categorical colours 7 to 11 are still placeholders: the direction stage for
 * Jarvis (ticket 37) chose the node kinds' colours, which are Jarvis's own
 * (JARVIS_PROPERTIES below), and left the chart colours to a later pass.
 */
export const OBELISK_PALETTE: Readonly<Record<KitSlot, Slot>> = {
  // Ground and surfaces.
  '--g-bg': { colour: 'stage' },
  '--g-bg-lift': { value: 'transparent', why: FLAT },
  '--g-card': { colour: 'plate-top' },
  '--g-card-2': { colour: 'plate-top-lit' },
  '--g-well': { colour: 'cell-floor' },
  '--g-viz-stage': { colour: 'stage' },
  '--g-scrim': { value: 'rgba(0, 0, 0, 0.6)', why: 'the Obelisk has no scrim; a plain dark veil under an overlay' },
  '--g-shadow': { value: 'none', why: FLAT },
  '--g-shadow-sm': { value: 'none', why: FLAT },
  '--g-hero-a': { colour: 'plate-top-lit' },
  '--g-hero-b': { colour: 'plate-top-lit' },
  '--g-hero-c': { colour: 'plate-top-lit' },

  // Ink and lines.
  '--g-ink': { colour: 'ink' },
  '--g-ink-inverse': { colour: 'ink-strong' },
  '--g-muted': { colour: 'muted' },
  '--g-dim': { colour: 'rim-lit' },
  '--g-line': { colour: 'rule' },
  '--g-ring': { colour: 'accent' }, // keyboard focus is Signal Mint
  '--g-track': { colour: 'rule-solid' },
  '--g-track-soft': { colour: 'rim' },
  '--g-hero-a-ink': { colour: 'ink' },
  '--g-hero-b-ink': { colour: 'ink' },
  '--g-hero-c-ink': { colour: 'ink' },
  '--g-on-hero': { colour: 'ink' },
  '--g-on-hero-dim': { colour: 'muted' },
  '--g-on-hero-faint': { colour: 'faded' },

  // Accent, counts and states.
  '--g-accent': { colour: 'accent' },
  '--g-accent-rgb': { channels: 'accent' },
  '--g-accent-2': { colour: 'rim-lit' },
  '--g-badge': { colour: 'count' }, // Tally Yellow is for counts
  '--g-badge-ink': { colour: 'ink-strong' },
  '--g-ok': { colour: 'mark-committed' },
  '--g-warn': { colour: 'count' },
  '--g-err': { colour: 'mark-guarded' },
  '--g-diff-add-fg': { colour: 'mark-committed' },
  '--g-diff-del-fg': { colour: 'mark-guarded' },

  // Chart series and categories: still placeholders (see above).
  '--g-series-1': { colour: 'accent' },
  '--g-series-2': { colour: 'mark-planned' },
  '--g-series-3': { colour: 'mark-optional' },
  '--g-series-4': { colour: 'count' },
  '--g-series-5': { colour: 'ink' },
  '--g-series-6': { colour: 'muted' },
  '--g-cat-7': { colour: 'rim-lit' },
  '--g-cat-8': { colour: 'mark-committed' },
  '--g-cat-9': { colour: 'mark-guarded' },
  '--g-cat-10': { colour: 'rim' },
  '--g-cat-11': { colour: 'plate-side-lit' },

  // Shape: square corners everywhere.
  '--g-r-card': { rounded: 'none' },
  '--g-r-well': { rounded: 'none' },
  '--g-r-input': { rounded: 'none' },
  '--g-r-pill': { rounded: 'none' },

  // The three slots outside --g-* that the kit's CSS reads: the glass pack's
  // well radius and opaque surface, and the gutter FounderOS keeps for its
  // launcher, which Jarvis does not have.
  '--gl-r-well': { rounded: 'none' },
  '--solid-bg': { colour: 'plate-top' },
  '--launcher-clear': { value: '0px', why: 'Jarvis has no launcher to keep clear of' },

  // Type sizes, in rem.
  '--g-fs-display': { fontSize: 'display' },
  '--g-fs-section': { fontSize: 'tier-title' },
  '--g-fs-title': { fontSize: 'title' },
  '--g-fs-card': { fontSize: 'title' },
  '--g-fs-body': { fontSize: 'body' },
  '--g-fs-cap': { fontSize: 'label' },
  '--g-fs-faint': { fontSize: 'label' },
};

/** "#4DF0B4" as "77, 240, 180", the form the kit's --g-accent-rgb takes. */
function channels(hex: string): string {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (m === null) throw new Error(`${hex} is not a #rrggbb colour`);
  return [m[1], m[2], m[3]].map((part) => parseInt(part ?? '', 16)).join(', ');
}

/** "13px" as "0.8125rem": the same size at the default root font size, but relative (Alfa's SIA-R74). */
function rem(px: string): string {
  const m = /^(\d+(?:\.\d+)?)px$/.exec(px);
  if (m === null) throw new Error(`${px} is not a size in px`);
  return `${Number(m[1]) / 16}rem`;
}

function resolve(slot: Slot): string {
  const { colors, rounded, typography } = OBELISK_TOKENS.tokens;
  if ('colour' in slot) return colors[slot.colour];
  if ('channels' in slot) return channels(colors[slot.channels]);
  if ('rounded' in slot) return rounded[slot.rounded];
  if ('fontSize' in slot) return rem(typography[slot.fontSize].fontSize);
  return slot.value;
}

/**
 * Jarvis's own colours (design/jarvis-tokens.ts), as the custom properties
 * slotColour() and ringColour() name: --jv-kind-<kind> for the five node
 * kinds, --jv-mark-<mark> for a status mark's colour and --jv-ring-<n> for
 * the brain ring's folders. They are not kit slots.
 */
export const JARVIS_PROPERTIES: Readonly<Record<string, string>> = {
  ...Object.fromEntries(Object.entries(KIND_COLOURS).map(([kind, colour]) => [`--jv-kind-${kind}`, colour])),
  ...Object.fromEntries(Object.entries(MARK_COLOURS).map(([mark, colour]) => [`--jv-mark-${mark}`, colour])),
  ...Object.fromEntries(RING_COLOURS.map((colour, i) => [`--jv-ring-${i + 1}`, colour])),
};

/** The colour of the brain ring's folder `index` (from 0): the ring's own colours, in turn. */
export function ringColour(index: number): string {
  return `var(--jv-ring-${(index % RING_COLOURS.length) + 1}, var(--g-ink))`;
}

/**
 * The palette as one CSS rule under OBELISK_SCOPE: the kit's slots, then
 * Jarvis's own colours.
 */
export function obeliskPaletteCss(): string {
  const lines = [
    ...Object.entries(OBELISK_PALETTE).map(([name, slot]) => `  ${name}: ${resolve(slot)};`),
    ...Object.entries(JARVIS_PROPERTIES).map(([name, value]) => `  ${name}: ${value};`),
  ];
  return `${OBELISK_SCOPE} {\n${lines.join('\n')}\n}\n`;
}

/**
 * The galaxy's look (the Network section, components/g/jarvis/Galaxy.tsx):
 * how faint, how dashed and how filled its marks are drawn. Confirmed in the
 * direction stage for Jarvis (ticket 37): at `faint` a catalogued star in
 * Starlight still holds 3:1 on the panel, so dimming never hides a tool.
 */
export const GALAXY_LOOK = {
  /** The opacity of a catalogued or retired star. */
  faint: 0.4,
  /** How much smaller a catalogued star is than an implemented one of the same authority. */
  cataloguedScale: 0.6,
  /** The opacity of a node outside the focused node's two-hop neighbourhood. */
  outside: 0.14,
  /** The ribbons' opacity while a node is focused. */
  ribbonsWhileFocused: 0.25,
  /** The fill opacity of a tier's wedge, alternating, and of the focused tier's. */
  wedgeFill: [0.06, 0.035] as const,
  wedgeFillFocused: 0.14,
  /** The ninth wedge's outline, which says it holds no tier. */
  notesWedgeDash: '3 4',
  /** The dash pattern of each edge stroke the kind registry names. */
  dash: { solid: undefined, dashed: '6 4', dotted: '1.5 3' } as Readonly<Record<string, string | undefined>>,
} as const;

/** The status marks' size and place round a star, in px from the star's edge (Galaxy.tsx). */
export const MARK_LOOK = {
  /** The stroke width of the implemented ring, the retired cross and the idle dot. */
  stroke: 1.4,
  /** How far the implemented ring and the retired cross reach past the star's edge. */
  reach: 2.6,
  /** The radius of the attention notch and of the active and idle dots. */
  badge: 2.4,
} as const;

/**
 * A registry colour slot (engine/graph/registry.ts) as a CSS colour:
 * `kind-<kind>` and `mark-<mark>` Jarvis's own colours (design/jarvis-tokens.ts),
 * `ink` and `muted` the Obelisk's, and `edge-N` a kit chart series, which the
 * direction stage left as it was.
 */
export function slotColour(slot: string): string {
  if (slot === 'ink') return 'var(--g-ink)';
  if (slot === 'muted') return 'var(--g-muted)';
  const own = /^(kind|mark)-([a-z]+)$/.exec(slot);
  if (own) return `var(--jv-${own[1]}-${own[2]}, var(--g-ink))`;
  const edge = /^edge-(\d+)$/.exec(slot);
  if (edge) return `var(--g-series-${edge[1]}, var(--g-cat-${edge[1]}, var(--g-muted)))`;
  return 'var(--g-ink)';
}

/**
 * The Timeline section's look (components/g/jarvis/timeline-chart.ts): the
 * colour of each tier's part of a month's bar. Tier column N (from 1, in tier
 * order) takes the kit's chart series N, then its categorical colour N; a move
 * of a tool the matrix lacks, counted under no tier, is drawn dim.
 * Placeholders, like every chart colour, until the design direction for Jarvis
 * (ticket 37) chooses them.
 */
export const TIMELINE_LOOK = {
  /** The colour of the moves counted under no tier. */
  noTier: 'var(--g-dim)',
} as const;

/** The colour of the tier in timeline column `index` (from 0); null for the moves under no tier. */
export function timelineTierColour(index: number | null): string {
  if (index === null) return TIMELINE_LOOK.noTier;
  const n = index + 1;
  return `var(--g-series-${n}, var(--g-cat-${n}, var(--g-muted)))`;
}
