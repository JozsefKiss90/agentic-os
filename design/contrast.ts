// The contrast check for Jarvis's colours, moved from the roadmap repo's
// framework-map/scripts/contrast.ts and adapted: there the rows are tables in
// the style guide; here they are design/jarvis-contrast-rows.ts, measured
// against the token values themselves (the Obelisk copy in
// design/obelisk-tokens.json and Jarvis's own colours in design/jarvis-tokens.ts).
//
// Each row names a colour, the opacity it is drawn at, the surface it sits on
// and its use. The check measures the WCAG 2.x contrast ratio of every row and
// reports each one below the minimum for its use, each row that names a colour
// or surface the tokens lack, and each of Jarvis's own colours with no row.
// `npm run contrast` prints the rows; tests/contrast.test.ts runs it in Vitest.

type Rgb = readonly [number, number, number];
/** A colour value as the tokens write it: three channels and an alpha. */
export type Rgba = { rgb: Rgb; alpha: number };

/** The contrast contract: the least ratio each use must reach, or null for no minimum. */
export const MINIMUMS = {
  text: 4.5,
  'large-text': 3,
  'non-text': 3,
  decorative: null,
  exception: null,
} as const satisfies Record<string, number | null>;

export type ContrastUse = keyof typeof MINIMUMS;

export type ContrastRowSpec = {
  /** What the row measures, as a reader names it: `kind-tool as a catalogued star`. */
  name: string;
  /** The colour token, such as `kind-tool` or `ink`. */
  colour: string;
  /** The opacity the colour is drawn at; 1 when left out. */
  opacity?: number;
  /** The surface token behind it, such as `plate-top`. */
  surface: string;
  use: ContrastUse;
  /** Why a row has no minimum: required for a decorative or exception row. */
  why?: string;
};

export type ContrastRow = Required<Omit<ContrastRowSpec, 'why'>> & { ratio: number; minimum: number | null };

export type ContrastResult = { rows: ContrastRow[]; findings: string[] };

const HEX = /^#([0-9a-f]{6})$/i;
const RGBA = /^rgba\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d*\.?\d+)\s*\)$/i;

/** A `#rrggbb` or `rgba()` token value, or null if it is neither. */
export function parseColour(value: string): Rgba | null {
  const hex = HEX.exec(value.trim());
  if (hex?.[1]) {
    const digits = hex[1];
    const channel = (at: number): number => parseInt(digits.slice(at, at + 2), 16);
    return { rgb: [channel(0), channel(2), channel(4)], alpha: 1 };
  }
  const rgba = RGBA.exec(value.trim());
  if (rgba) return { rgb: [Number(rgba[1]), Number(rgba[2]), Number(rgba[3])], alpha: Number(rgba[4]) };
  return null;
}

function channelLuminance(value: number): number {
  const fraction = value / 255;
  return fraction <= 0.04045 ? fraction / 12.92 : ((fraction + 0.055) / 1.055) ** 2.4;
}

function luminance(rgb: Rgb): number {
  return 0.2126 * channelLuminance(rgb[0]) + 0.7152 * channelLuminance(rgb[1]) + 0.0722 * channelLuminance(rgb[2]);
}

/** The WCAG 2.x contrast ratio of two opaque colours. */
export function contrast(first: Rgb, second: Rgb): number {
  const [lighter, darker] = [luminance(first), luminance(second)].sort((a, b) => b - a) as [number, number];
  return (lighter + 0.05) / (darker + 0.05);
}

/** Flattens a translucent colour onto an opaque background. */
export function composite(rgb: Rgb, alpha: number, background: Rgb): Rgb {
  const blend = (at: 0 | 1 | 2): number => rgb[at] * alpha + background[at] * (1 - alpha);
  return [blend(0), blend(1), blend(2)];
}

/** A ratio as the pass record and the script write it, such as `12.84:1`. */
export const ratioText = (ratio: number): string => `${ratio.toFixed(2)}:1`;
/** A minimum as `3:1`, `4.5:1` or `none`. */
export const minimumText = (minimum: number | null): string => (minimum === null ? 'none' : `${minimum}:1`);

/**
 * Measures every row against the colours, by token name. A translucent
 * surface is first flattened onto `paper`, the page's own opaque ground.
 * @param ownColours Tokens that must each have at least one row: Jarvis's own colours.
 */
export function checkContrast(specs: readonly ContrastRowSpec[], colours: Readonly<Record<string, string>>, paper: string, ownColours: readonly string[] = []): ContrastResult {
  const rows: ContrastRow[] = [];
  const findings: string[] = [];
  const parsed = (token: string): Rgba | null => {
    const value = colours[token];
    return value === undefined ? null : parseColour(value);
  };
  const ground = parsed(paper);
  if (!ground || ground.alpha < 1) return { rows, findings: [`the paper \`${paper}\` is not an opaque colour token`] };

  for (const spec of specs) {
    const colour = parsed(spec.colour);
    const surface = parsed(spec.surface);
    const opacity = spec.opacity ?? 1;
    if (!colour) findings.push(`${spec.name}: \`${spec.colour}\` is not a colour token`);
    if (!surface) findings.push(`${spec.name}: the surface \`${spec.surface}\` is not a colour token`);
    if (!(opacity >= 0 && opacity <= 1)) findings.push(`${spec.name}: the opacity ${opacity} is not a number from 0 to 1`);
    const minimum = MINIMUMS[spec.use];
    if (minimum === null && !spec.why) findings.push(`${spec.name}: a ${spec.use} row says why it has no minimum`);
    if (!colour || !surface || !(opacity >= 0 && opacity <= 1)) continue;

    const background = composite(surface.rgb, surface.alpha, ground.rgb);
    const ratio = contrast(composite(colour.rgb, colour.alpha * opacity, background), background);
    rows.push({ name: spec.name, colour: spec.colour, opacity, surface: spec.surface, use: spec.use, ratio, minimum });
    if (minimum !== null && ratio < minimum) {
      findings.push(`${spec.name}: \`${spec.colour}\`${opacity === 1 ? '' : ` at ${opacity}`} as ${spec.use} is ${ratioText(ratio)} on \`${spec.surface}\`, below ${minimumText(minimum)}`);
    }
  }

  const covered = new Set(specs.map((spec) => spec.colour));
  for (const token of ownColours) {
    if (!covered.has(token)) findings.push(`\`${token}\` is one of Jarvis's own colours with no contrast row`);
  }
  return { rows, findings };
}
