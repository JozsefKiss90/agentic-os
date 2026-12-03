// How the galaxy draws a kind, read at runtime from the one kind registry
// (engine/graph/registry.ts): its label, its colour slot as a kit colour and
// its shape as an SVG path. The colours and dash patterns come from the look
// file (design/obelisk-palette.ts); the registry's colours and shapes are the
// ticket 08 prototype's placeholders until ticket 37 chooses them.
import { EDGE_KIND_REGISTRY, NODE_KIND_REGISTRY, type KindEntry } from '@/engine/graph/registry';
import type { EdgeKind, NodeKind } from '@/engine/schema/graph';
import { GALAXY_LOOK, slotColour } from '@/design/obelisk-palette';

export function nodeKind(kind: NodeKind): KindEntry & { colour: string } {
  const entry = NODE_KIND_REGISTRY[kind];
  return { ...entry, colour: slotColour(entry.colourSlot) };
}

export function edgeKind(kind: EdgeKind): KindEntry & { colour: string; dash: string | undefined } {
  const entry = EDGE_KIND_REGISTRY[kind];
  return { ...entry, colour: slotColour(entry.colourSlot), dash: GALAXY_LOOK.dash[entry.shape] };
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
