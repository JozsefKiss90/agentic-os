// What every generated block links with: the names of the notes, a link to
// one of them, and the order that a rename never changes.
import type { Matrix } from '../read';
import { wikilink } from './text';

/** Items in the order of their ids, which a rename never changes. */
export function byId<T extends { id: string }>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** The name of each tool, tier, cluster and need, by id, for the alias of a link to it. */
export type NoteNames = {
  tools: Map<string, string>;
  tiers: Map<string, string>;
  clusters: Map<string, string>;
  needs: Map<string, string>;
};

/** The matrix and the names of its notes: what every block is written from. */
export type BlockSource = { matrix: Matrix; names: NoteNames };

export function blockSource(matrix: Matrix): BlockSource {
  return {
    matrix,
    names: {
      tools: new Map(matrix.tools.map((tool) => [tool.id, tool.name])),
      tiers: new Map(matrix.tiers.map((tier) => [tier.id, tier.name])),
      clusters: new Map(matrix.clusters.map((cluster) => [cluster.id, cluster.name])),
      needs: new Map(matrix.needs.map((need) => [need.id, need.name])),
    },
  };
}

/** A link to a note, named by its id when the matrix does not name it. */
export function linkTo(names: Map<string, string>, id: string): string {
  return wikilink(id, names.get(id) ?? id);
}

/** What a note's heading shows: its name, or its id when the name is blank. */
export function title(name: string, id: string): string {
  return name.trim() === '' ? id : name;
}
