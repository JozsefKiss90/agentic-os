// Jarvis's two links out (the Jarvis spec, "Moving from a star"): the note in
// Obsidian and the framework map focused on the same thing. Pure functions of
// their inputs; the vault name and the map's address are settings
// (components/g/jarvis/settings.ts), and the fragment for each kind is in the
// kind registry (engine/graph/registry.ts).
import { type MapPlace, NODE_KIND_MAP_FRAGMENT } from '@/engine/graph/registry';
import type { NodeKind } from '@/engine/schema/graph';

/** "Open in Obsidian": the note at its vault path, in the named vault. */
export function obsidianHref(vault: string, vaultPath: string): string {
  return `obsidian://open?vault=${encodeURIComponent(vault)}&file=${encodeURIComponent(vaultPath)}`;
}

/** What the framework map can be focused on: a node's kind and id, and a tool's cluster. A graph node is one. */
export type MapTarget = { [K in NodeKind]: { kind: K } & MapPlace<K> }[NodeKind];

/** The fragment the framework map reads for the target, or null for a kind it does not show. */
export function frameworkMapFragment(target: MapTarget): string | null {
  const fragment = NODE_KIND_MAP_FRAGMENT[target.kind] as ((place: MapTarget) => string) | null;
  return fragment === null ? null : fragment(target);
}

/** "Show in framework map": the published map's address with the target's fragment, or null when the map does not show it. */
export function frameworkMapHref(mapAddress: string, target: MapTarget): string | null {
  const fragment = frameworkMapFragment(target);
  if (fragment === null) return null;
  const hash = mapAddress.indexOf('#');
  return `${hash === -1 ? mapAddress : mapAddress.slice(0, hash)}#${fragment}`;
}
