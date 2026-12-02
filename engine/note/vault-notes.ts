// Every note the matrix asks the generator for, and the index.
import { INDEX_FILE, type Matrix } from '../read';
import { type BlockSource, blockSource, linkTo } from './links';
import { wantedClusterNotes, wantedNeedNotes, wantedTierNotes } from './place-notes';
import { heading, list } from './text';
import { wantedToolNote } from './tool-note';
import { type WantedNote, generatedBlock } from './wanted-note';

/** The title of the vault, as the framework map names its root. */
const VAULT_TITLE = 'Agentic OS tool framework';

/**
 * The index's generated block: the tiers, in the order of the matrix, and the
 * roadmap commit of the snapshot. Nothing in it is time-based, so it changes
 * only when the matrix does.
 */
function indexBlock({ matrix, names }: BlockSource): string {
  return generatedBlock([
    heading(VAULT_TITLE),
    `Generated from the matrix snapshot of roadmap commit \`${matrix.roadmapCommit}\`.`,
    heading('Tiers', 2),
    list(matrix.tiers.map((tier) => linkTo(names.tiers, tier.id))),
  ]);
}

export type WantedVault = {
  notes: WantedNote[];
  index: { path: string; block: string };
};

export function wantedVault(matrix: Matrix): WantedVault {
  const source = blockSource(matrix);
  return {
    notes: [
      ...matrix.tools.map((tool) => wantedToolNote(tool, source)),
      ...wantedClusterNotes(source),
      ...wantedTierNotes(source),
      ...wantedNeedNotes(source),
    ],
    index: { path: INDEX_FILE, block: indexBlock(source) },
  };
}
