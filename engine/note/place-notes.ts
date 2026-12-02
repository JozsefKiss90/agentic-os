// What the generator writes in the note of a cluster, a tier or a need: its
// keys and its block.
// A place note's block lists its members as wikilinks. It never holds a count
// of statuses: those change with every move and belong to the routes.
import { type Matrix, notePath, NOTE_FOLDERS } from '../read';
import type { ClusterNote, NeedNote, TierNote } from '../schema/place-notes';
import { heading, list, table, wikilink } from './text';
import { type WantedNote, generatedBlock } from './wanted-note';

/** Ids in a fixed order that a rename never changes. */
export function byId<T extends { id: string }>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** The name of each tool, tier, cluster and need, by id, for the alias of a link to it. */
export type PlaceNames = {
  tools: Map<string, string>;
  tiers: Map<string, string>;
  clusters: Map<string, string>;
  needs: Map<string, string>;
};

export function placeNames(matrix: Matrix): PlaceNames {
  return {
    tools: new Map(matrix.tools.map((tool) => [tool.id, tool.name])),
    tiers: new Map(matrix.tiers.map((tier) => [tier.id, tier.name])),
    clusters: new Map(matrix.clusters.map((cluster) => [cluster.id, cluster.name])),
    needs: new Map(matrix.needs.map((need) => [need.id, need.name])),
  };
}

/** A link to a note, named by its id when the matrix does not name it. */
export function placeLink(names: Map<string, string>, id: string): string {
  return wikilink(id, names.get(id) ?? id);
}

export function wantedClusterNotes(matrix: Matrix, names: PlaceNames): WantedNote[] {
  return matrix.clusters.map((cluster) => {
    const values: ClusterNote = { type: 'cluster', id: cluster.id, name: cluster.name, aliases: [cluster.name], tier: cluster.tier };
    const tools = byId(matrix.tools.filter((tool) => tool.cluster === cluster.id));
    return {
      path: notePath(NOTE_FOLDERS.cluster, cluster.id),
      values,
      block: generatedBlock([
        heading(cluster.name),
        `Tier: ${placeLink(names.tiers, cluster.tier)}`,
        heading('Tools', 2),
        tools.length > 0 ? list(tools.map((tool) => wikilink(tool.id, tool.name))) : 'No tool of the matrix is in this cluster.',
      ]),
      firstWritten: {},
    };
  });
}

export function wantedTierNotes(matrix: Matrix): WantedNote[] {
  return matrix.tiers.map((tier) => {
    const values: TierNote = { type: 'tier', id: tier.id, name: tier.name, aliases: [tier.name] };
    const clusters = byId(matrix.clusters.filter((cluster) => cluster.tier === tier.id));
    return {
      path: notePath(NOTE_FOLDERS.tier, tier.id),
      values,
      block: generatedBlock([
        heading(tier.name),
        heading('Clusters', 2),
        clusters.length > 0
          ? list(clusters.map((cluster) => wikilink(cluster.id, cluster.name)))
          : 'No cluster of the matrix is in this tier.',
      ]),
      firstWritten: {},
    };
  });
}

export function wantedNeedNotes(matrix: Matrix, names: PlaceNames): WantedNote[] {
  return matrix.needs.map((need) => {
    const values: NeedNote = {
      type: 'need',
      id: need.id,
      name: need.name,
      aliases: [need.name],
      home_cluster: need.homeCluster,
      phase: need.phases,
    };
    const tools = byId(matrix.tools.filter((tool) => tool.needs.includes(need.id)));
    return {
      path: notePath(NOTE_FOLDERS.need, need.id),
      values,
      block: generatedBlock([
        heading(need.name),
        `Home cluster: ${placeLink(names.clusters, need.homeCluster)}`,
        heading('Tools', 2),
        tools.length > 0
          ? table(
              ['Tool', 'Best fit'],
              tools.map((tool) => [wikilink(tool.id, tool.name, 'table'), tool.bestFit ? 'Yes' : '']),
            )
          : 'No tool of the matrix serves this need.',
      ]),
      firstWritten: {},
    };
  });
}
