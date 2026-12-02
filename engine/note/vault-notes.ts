// Every note the matrix asks the generator for.
import { INDEX_FILE, type Matrix } from '../read';
import { placeLink, placeNames, wantedClusterNotes, wantedNeedNotes, wantedTierNotes } from './place-notes';
import { wantedToolNote } from './tool-note';
import { heading, list } from './text';
import { type WantedNote, generatedBlock } from './wanted-note';

export function wantedNotes(matrix: Matrix): WantedNote[] {
  const names = placeNames(matrix);
  return [
    ...matrix.tools.map((tool) => wantedToolNote(tool, matrix, names)),
    ...wantedClusterNotes(matrix, names),
    ...wantedTierNotes(matrix),
    ...wantedNeedNotes(matrix, names),
  ];
}

/** The title of the vault, as the framework map names its root. */
const VAULT_TITLE = 'Agentic OS tool framework';

/**
 * The index's generated block: the tiers, in the order of the matrix, and the
 * roadmap commit of the snapshot. Nothing in it is time-based, so it changes
 * only when the matrix does.
 */
export function wantedIndex(matrix: Matrix): { path: string; block: string } {
  const names = placeNames(matrix);
  return {
    path: INDEX_FILE,
    block: generatedBlock([
      heading(VAULT_TITLE),
      `Generated from the matrix snapshot of roadmap commit \`${matrix.roadmapCommit}\`.`,
      heading('Tiers', 2),
      list(matrix.tiers.map((tier) => placeLink(names.tiers, tier.id))),
    ]),
  };
}
