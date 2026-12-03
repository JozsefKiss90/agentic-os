// Jarvis's two links out (the Jarvis spec, "Moving from a star"): the note in
// Obsidian and the framework map focused on the same thing. Pure functions of
// their inputs; the vault name and the map's address are settings
// (components/g/jarvis/settings.ts). Jarvis's own part of the kit, in
// components/g/jarvis/: page files import only the kit.
import type { NodeKind } from '@/engine/schema/graph';

/** "Open in Obsidian": the note at its vault path, in the named vault. */
export function obsidianHref(vault: string, vaultPath: string): string {
  return `obsidian://open?vault=${encodeURIComponent(vault)}&file=${encodeURIComponent(vaultPath)}`;
}

/** What the framework map can be focused on: a node's kind and id, and a tool's cluster. */
export type MapTarget =
  | { kind: Exclude<NodeKind, 'tool'>; id: string }
  | { kind: 'tool'; id: string; cluster: string };

/**
 * The fragment the framework map already reads for each focusable kind, or
 * null for a free note, which the map does not show.
 */
export function frameworkMapFragment(target: MapTarget): string | null {
  switch (target.kind) {
    case 'tier':
      return `tier=${target.id}`;
    case 'cluster':
      return `cluster=${target.id}`;
    case 'tool':
      return `cluster=${target.cluster}&select=tool:${target.id}`;
    case 'need':
      return `select=${target.id}&lens=need&need=${target.id}`;
    case 'note':
      return null;
  }
}

/** "Show in framework map": the published map's address with the target's fragment, or null for a free note. */
export function frameworkMapHref(mapAddress: string, target: MapTarget): string | null {
  const fragment = frameworkMapFragment(target);
  if (fragment === null) return null;
  const hash = mapAddress.indexOf('#');
  return `${hash === -1 ? mapAddress : mapAddress.slice(0, hash)}#${fragment}`;
}
