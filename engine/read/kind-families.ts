// The read module's view of the kind families: the `kind` map of the snapshot's
// vocabulary file, from each family to its kinds, turned round.
import { z } from 'zod';
import { matrixSnapshotDir, readMatrixSnapshot } from './matrix-snapshot';

const vocabularySchema = z.looseObject({ kind: z.record(z.string(), z.array(z.string())).optional() });

/** Each kind's family, from the text of a vocabulary file. A file without a `kind` map gives none. */
export function parseKindFamilies(vocabulary: string): Map<string, string> {
  const parsed = vocabularySchema.safeParse(JSON.parse(vocabulary));
  if (!parsed.success) throw new Error('the vocabulary file\'s "kind" map is not a list of kinds per family');
  const families = new Map<string, string>();
  for (const [family, kinds] of Object.entries(parsed.data.kind ?? {})) {
    for (const kind of kinds) if (!families.has(kind)) families.set(kind, family);
  }
  return families;
}

/** Each kind's family in the snapshot's vocabulary. Throws as readMatrixSnapshot does. */
export function readKindFamilies(snapshotDir: string = matrixSnapshotDir()): Map<string, string> {
  return parseKindFamilies(readMatrixSnapshot(snapshotDir).inputs.vocabulary);
}
