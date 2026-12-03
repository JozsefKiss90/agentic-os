// How the galaxy draws a kind or a status mark, read at runtime from the one
// registry (engine/graph/registry.ts): its label, its colour slot as a CSS
// colour and its shape as an SVG path. The colours, the dash patterns and the
// marks' size come from the look file (design/obelisk-palette.ts), which takes
// Jarvis's own colours from design/jarvis-tokens.ts. The kinds' colours and
// shapes and the status marks were chosen in the direction stage for Jarvis
// (ticket 37, docs/design/jarvis-direction.md).
import { EDGE_KIND_REGISTRY, NODE_KIND_REGISTRY, STATUS_MARK_REGISTRY, type KindEntry, type StatusMark } from '@/engine/graph/registry';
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

export function statusMark(mark: StatusMark): KindEntry & { colour: string } {
  const entry = STATUS_MARK_REGISTRY[mark];
  return { ...entry, colour: slotColour(entry.colourSlot) };
}

/**
 * A status mark of `shape` round a star of radius `r` centred on 0,0, as one
 * path: `ring` and `cross` surround the star, `notch` sits at its upper right
 * and `dot` and `hollow-dot` at its upper left. Whether it is stroked or
 * filled is markFill()'s answer.
 */
export function markPath(shape: string, r: number): string {
  const f = (n: number) => n.toFixed(2);
  const out = r + MARK_LOOK.reach;
  const b = MARK_LOOK.badge;
  const corner = r * 0.7 + b + 1;
  const dot = (cx: number, cy: number) => `M${f(cx - b)},${f(cy)}A${f(b)},${f(b)} 0 1 0 ${f(cx + b)},${f(cy)}A${f(b)},${f(b)} 0 1 0 ${f(cx - b)},${f(cy)}Z`;
  switch (shape) {
    case 'ring':
      return `M${f(-out)},0A${f(out)},${f(out)} 0 1 0 ${f(out)},0A${f(out)},${f(out)} 0 1 0 ${f(-out)},0Z`;
    case 'cross':
      return `M${f(-out)},${f(-out)}L${f(out)},${f(out)}M${f(-out)},${f(out)}L${f(out)},${f(-out)}`;
    case 'notch':
      return `M${f(corner)},${f(-corner - b)}L${f(corner + b)},${f(-corner + b * 0.8)}L${f(corner - b)},${f(-corner + b * 0.8)}Z`;
    case 'dot':
    case 'hollow-dot':
      return dot(-corner, -corner);
    default:
      throw new Error(`the registry names a status mark shape the galaxy cannot draw: ${shape}`);
  }
}

/** Whether a status mark of `shape` is filled with its colour (true) or stroked with it. */
export function markFill(shape: string): boolean {
  return shape === 'notch' || shape === 'dot';
}

/**
 * The outline of a node mark of `shape`, centred on 0,0 and about `r` from
 * the centre to its edge. Every mark is one path, so a shape the registry
 * changes moves every node of that kind.
 */
export function shapePath(shape: string, r: number): string {
  const f = (n: number) => n.toFixed(2);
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
