// How the galaxy draws a kind, read from the one kind registry
// (engine/graph/registry.ts): its label, its colour slot as a kit colour and
// its shape as an SVG path. The registry's colours and shapes are the ticket 08
// prototype's placeholders until ticket 37 (the design direction for Jarvis)
// chooses them; this file only turns a slot or a shape name into something the
// page can draw.
import { EDGE_KIND_REGISTRY, NODE_KIND_REGISTRY, type KindEntry } from '@/engine/graph/registry';
import type { EdgeKind, NodeKind } from '@/engine/schema/graph';

export { EDGE_KIND_REGISTRY, NODE_KIND_REGISTRY };

/** A registry colour slot as a kit colour: `kind-N` a categorical colour, `edge-N` a series colour. */
export function slotColour(slot: string): string {
  const kind = /^kind-(\d+)$/.exec(slot);
  if (kind) return `var(--g-cat-${kind[1]}, var(--g-ink))`;
  const edge = /^edge-(\d+)$/.exec(slot);
  if (edge) return `var(--g-series-${edge[1]}, var(--g-cat-${edge[1]}, var(--g-muted)))`;
  return 'var(--g-ink)';
}

export function nodeKind(kind: NodeKind): KindEntry & { colour: string } {
  const entry = NODE_KIND_REGISTRY[kind];
  return { ...entry, colour: slotColour(entry.colourSlot) };
}

export function edgeKind(kind: EdgeKind): KindEntry & { colour: string; dash: string | undefined } {
  const entry = EDGE_KIND_REGISTRY[kind];
  const dash = entry.shape === 'dashed' ? '6 4' : entry.shape === 'dotted' ? '1.5 3' : undefined;
  return { ...entry, colour: slotColour(entry.colourSlot), dash };
}

/** The outline of a node mark of `shape`, centred on 0,0 and about `r` across from the centre. */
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
      // A circle, as a path so every mark is one element.
      return `M${f(-r)},0A${f(r)},${f(r)} 0 1 0 ${f(r)},0A${f(r)},${f(r)} 0 1 0 ${f(-r)},0Z`;
  }
}
