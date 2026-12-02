// What the generator writes in the note of a cluster, a tier or a need: its
// keys and its block. A place note's block lists its members as wikilinks. It
// never holds a count of statuses: those change with every move and belong to
// the routes.
import { notePath, NOTE_FOLDERS } from '../read';
import {
  CLUSTER_NOTE_KEYS,
  type ClusterNote,
  NEED_NOTE_KEYS,
  type NeedNote,
  TIER_NOTE_KEYS,
  type TierNote,
} from '../schema/place-notes';
import { type BlockSource, byId, linkTo, title } from './links';
import { heading, list, table, wikilink } from './text';
import { type WantedNote, generatedBlock } from './wanted-note';

/** The members of a place under their own heading, or a sentence saying it has none. */
function members(label: string, written: string | null, none: string): string[] {
  return [heading(label, 2), written ?? none];
}

export function wantedClusterNotes({ matrix, names }: BlockSource): WantedNote[] {
  return matrix.clusters.map((cluster) => {
    const values: ClusterNote = { type: 'cluster', id: cluster.id, name: cluster.name, aliases: [cluster.name], tier: cluster.tier };
    const tools = byId(matrix.tools.filter((tool) => tool.cluster === cluster.id));
    return {
      path: notePath(NOTE_FOLDERS.cluster, cluster.id),
      keys: CLUSTER_NOTE_KEYS,
      values,
      block: generatedBlock([
        heading(title(cluster.name, cluster.id)),
        `Tier: ${linkTo(names.tiers, cluster.tier)}`,
        ...members(
          'Tools',
          tools.length > 0 ? list(tools.map((tool) => wikilink(tool.id, tool.name))) : null,
          'No tool of the matrix is in this cluster.',
        ),
      ]),
      firstWritten: {},
    };
  });
}

export function wantedTierNotes({ matrix }: BlockSource): WantedNote[] {
  return matrix.tiers.map((tier) => {
    const values: TierNote = { type: 'tier', id: tier.id, name: tier.name, aliases: [tier.name] };
    const clusters = byId(matrix.clusters.filter((cluster) => cluster.tier === tier.id));
    return {
      path: notePath(NOTE_FOLDERS.tier, tier.id),
      keys: TIER_NOTE_KEYS,
      values,
      block: generatedBlock([
        heading(title(tier.name, tier.id)),
        ...members(
          'Clusters',
          clusters.length > 0 ? list(clusters.map((cluster) => wikilink(cluster.id, cluster.name))) : null,
          'No cluster of the matrix is in this tier.',
        ),
      ]),
      firstWritten: {},
    };
  });
}

/**
 * A need note lists the tools that serve the need. Best fit is the matrix's
 * flag on the tool, so a tool marked best fit is marked so on every need it
 * serves, as in the roadmap repo's graph.
 */
export function wantedNeedNotes({ matrix, names }: BlockSource): WantedNote[] {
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
      keys: NEED_NOTE_KEYS,
      values,
      block: generatedBlock([
        heading(title(need.name, need.id)),
        `Home cluster: ${linkTo(names.clusters, need.homeCluster)}`,
        ...members(
          'Tools',
          tools.length > 0
            ? table(
                ['Tool', 'Best fit'],
                tools.map((tool) => [wikilink(tool.id, tool.name, 'table'), tool.bestFit ? 'Yes' : '']),
              )
            : null,
          'No tool of the matrix serves this need.',
        ),
      ]),
      firstWritten: {},
    };
  });
}
