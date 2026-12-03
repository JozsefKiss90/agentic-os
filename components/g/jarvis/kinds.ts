// How the galaxy draws a kind or a status mark, read at runtime from the one
// registry (engine/graph/registry.ts): its label, its colour slot as a CSS
// colour and its shape as an SVG path. The colours, the dash patterns and the
// marks' size come from the look file (design/obelisk-palette.ts), which takes
// Jarvis's own colours from design/jarvis-tokens.ts. The kinds' colours and
// shapes and the status marks were chosen in the direction stage for Jarvis
// (ticket 37, docs/design/jarvis-direction.md).
import { EDGE_KIND_REGISTRY, NODE_KIND_REGISTRY, STATUS_MARK_REGISTRY, type KindEntry, type MarkShape, type StatusMark, type StatusMarkEntry } from '@/engine/graph/registry';
import type { EdgeKind, NodeKind } from '@/engine/schema/graph';
import { GALAXY_LOOK, MARK_LOOK, slotColour } from '@/design/obelisk-palette';

export function nodeKind(kind: NodeKind): KindEntry & { colour: string } {
  const entry = NODE_KIND_REGISTRY[kind];
  return { ...entry, colour: slotColour(entry.colourSlot) };
}

export function edgeKind(kind: EdgeKind): KindEntry & { colour: string; dash: string | undefined } {
  const entry = EDGE_KIND_REGISTRY[kind];
  return { ...entry, colour: slotColour(entry.colourSlot), dash: GALAXY_LOOK.dash[entry.shape] };
}

export function statusMark(mark: StatusMark): StatusMarkEntry & { colour: string } {
  const entry = STATUS_MARK_REGISTRY[mark];
  return { ...entry, colour: slotColour(entry.colourSlot) };
}

/**
 * How a status mark of each shape is drawn round a star of radius `r` centred
 * on 0,0: its outline as one path, and whether it is filled with its colour
 * (true) or stroked with it. `ring` and `cross` surround the star, `notch`
 * sits at its upper right and `dot` and `hollow-dot` at its upper left.
 */
const MARK_SHAPES: Readonly<Record<MarkShape, { path: (r: number) => string; filled: boolean }>> = {
  ring: {
    path: (r) => {
      const out = f(r + MARK_LOOK.reach);
      return `M-${out},0A${out},${out} 0 1 0 ${out},0A${out},${out} 0 1 0 -${out},0Z`;
    },
    filled: false,
  },
  cross: {
    path: (r) => {
      const out = f(r + MARK_LOOK.reach);
      return `M-${out},-${out}L${out},${out}M-${out},${out}L${out},-${out}`;
    },
    filled: false,
  },
  notch: {
    path: (r) => {
      const b = MARK_LOOK.badge;
      const c = corner(r);
      return `M${f(c)},${f(-c - b)}L${f(c + b)},${f(-c + b * 0.8)}L${f(c - b)},${f(-c + b * 0.8)}Z`;
    },
    filled: true,
  },
  dot: { path: (r) => dot(-corner(r), -corner(r)), filled: true },
  'hollow-dot': { path: (r) => dot(-corner(r), -corner(r)), filled: false },
};

const f = (n: number): string => n.toFixed(2);

/** Where a badge mark's centre sits from a star of radius `r`, along each axis. */
const corner = (r: number): number => r * 0.7 + MARK_LOOK.badge + 1;

/** A badge dot centred on cx,cy, as one path. */
function dot(cx: number, cy: number): string {
  const b = MARK_LOOK.badge;
  return `M${f(cx - b)},${f(cy)}A${f(b)},${f(b)} 0 1 0 ${f(cx + b)},${f(cy)}A${f(b)},${f(b)} 0 1 0 ${f(cx - b)},${f(cy)}Z`;
}

/** A status mark of `shape` round a star of radius `r`: its path, and whether it is filled or stroked. */
export function markShape(shape: MarkShape, r: number): { path: string; filled: boolean } {
  const look = MARK_SHAPES[shape];
  return { path: look.path(r), filled: look.filled };
}

/**
 * The outline of a node mark of `shape`, centred on 0,0 and about `r` from
 * the centre to its edge. Every mark is one path, so a shape the registry
 * changes moves every node of that kind.
 */
export function shapePath(shape: string, r: number): string {
  switch (shape) {
    case 'square':
      return `M${f(-r)},${f(-r)}H${f(r)}V${f(r)}H${f(-r)}Z`;
    case 'diamond':
      return `M0,${f(-r * 1.25)}L${f(r * 1.25)},0L0,${f(r * 1.25)}L${f(-r * 1.25)},0Z`;
    case 'triangle':
      return `M0,${f(-r * 1.3)}L${f(r * 1.15)},${f(r * 0.8)}L${f(-r * 1.15)},${f(r * 0.8)}Z`;
    default:
      // A circle, as a path.
      return `M${f(-r)},0A${f(r)},${f(r)} 0 1 0 ${f(r)},0A${f(r)},${f(r)} 0 1 0 ${f(-r)},0Z`;
  }
}
