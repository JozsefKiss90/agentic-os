// Jarvis's contrast rows: every colour Jarvis draws a mark or text in, on the
// surfaces it is drawn on, with its use. design/contrast.ts measures them
// against the token values; `npm run contrast` prints them and
// tests/contrast.test.ts holds them in Vitest. A colour added to
// design/jarvis-tokens.ts needs a row here, or the check fails.
//
// The galaxy is drawn on the centre panel, a kit card in `plate-top`; a row or
// control under the pointer lifts to `plate-top-lit`, the lightest a surface
// gets; `stage` is the page between the panels.
import { OBELISK_TOKENS } from './obelisk-tokens';
import { KIND_COLOURS, MARK_COLOURS } from './jarvis-tokens';
import type { ContrastRowSpec } from './contrast';
import { GALAXY_LOOK } from './obelisk-palette';

/** Every colour token Jarvis can name, by token: the Obelisk's, then Jarvis's own as `kind-*` and `mark-*`. */
export const JARVIS_COLOURS: Readonly<Record<string, string>> = {
  ...OBELISK_TOKENS.tokens.colors,
  ...Object.fromEntries(Object.entries(KIND_COLOURS).map(([kind, colour]) => [`kind-${kind}`, colour])),
  ...Object.fromEntries(Object.entries(MARK_COLOURS).map(([mark, colour]) => [`mark-${mark}`, colour])),
};

/** Jarvis's own colour tokens, each of which must have a row. */
export const JARVIS_OWN_COLOURS: readonly string[] = [...Object.keys(KIND_COLOURS).map((k) => `kind-${k}`), ...Object.keys(MARK_COLOURS).map((m) => `mark-${m}`)];

/** The page's opaque ground, onto which a translucent surface is flattened. */
export const PAPER = 'stage';

const PANEL_SURFACES = ['plate-top', 'plate-top-lit', 'stage'] as const;

/** Each kind's mark at full strength, on each surface. */
const kindRows: ContrastRowSpec[] = Object.keys(KIND_COLOURS).flatMap((kind) =>
  PANEL_SURFACES.map((surface) => ({ name: `${kind} mark`, colour: `kind-${kind}`, surface, use: 'non-text' as const })),
);

export const JARVIS_CONTRAST_ROWS: readonly ContrastRowSpec[] = [
  ...kindRows,
  // How the galaxy draws them below full strength.
  { name: 'catalogued star, faint', colour: 'kind-tool', opacity: GALAXY_LOOK.faint, surface: 'plate-top', use: 'non-text' },
  { name: 'cluster square', colour: 'kind-cluster', opacity: 0.85, surface: 'plate-top', use: 'non-text' },
  { name: 'free note triangle', colour: 'kind-note', opacity: 0.9, surface: 'plate-top', use: 'non-text' },
  { name: 'tier wedge fill', colour: 'kind-tier', opacity: GALAXY_LOOK.wedgeFill[0], surface: 'plate-top', use: 'decorative', why: 'the wedge is named by its label and its edges; the fill only groups' },
  { name: 'tier wedge fill, focused', colour: 'kind-tier', opacity: GALAXY_LOOK.wedgeFillFocused, surface: 'plate-top', use: 'decorative', why: 'the focused tier is also outlined and named in the focus panel' },
  {
    name: 'node outside the focused neighbourhood',
    colour: 'kind-tool',
    opacity: GALAXY_LOOK.outside,
    surface: 'plate-top',
    use: 'exception',
    why: 'dimmed on purpose, as the Obelisk fade rule: it only holds its place while another node is focused',
  },
  // The status marks.
  { name: 'implemented ring, active dot', colour: 'ink', surface: 'plate-top', use: 'non-text' },
  { name: 'retired cross, idle dot', colour: 'muted', surface: 'plate-top', use: 'non-text' },
  { name: 'attention notch', colour: 'mark-attention', surface: 'plate-top', use: 'non-text' },
  { name: 'attention notch, lit', colour: 'mark-attention', surface: 'plate-top-lit', use: 'non-text' },
  // Text and focus round them.
  { name: 'text', colour: 'ink', surface: 'plate-top', use: 'text' },
  { name: 'secondary text', colour: 'muted', surface: 'plate-top', use: 'text' },
  { name: 'secondary text, lit', colour: 'muted', surface: 'plate-top-lit', use: 'text' },
  { name: 'keyboard focus ring', colour: 'accent', surface: 'plate-top', use: 'non-text' },
];
