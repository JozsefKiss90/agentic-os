// Whether a note holds state: anything a partner wrote that deleting the note,
// or a matrix that no longer has its id, would lose. Prune and sync-matrix both
// decide through this one function, so the two guards never disagree.
import { findGeneratedBlock, parseNote } from '../read';
import { TOOL_NOTE_GENERATOR_KEYS } from '../schema/tool-note';

/** The kinds of note the generator writes. Only a tool note has partner keys. */
export type GeneratedNoteKind = 'tool' | 'cluster' | 'tier' | 'need';

const GENERATOR_KEYS: ReadonlySet<string> = new Set(TOOL_NOTE_GENERATOR_KEYS);

/** The status the generator writes, the only one that holds nothing. */
const CATALOGUED = 'catalogued';

/**
 * Why the note holds state, one reason per line; none when it holds nothing.
 *
 * A tool note holds state when its status is not catalogued, when it has any
 * partner key besides `status`, or when its body outside the generated block is
 * not empty. A cluster, tier or need note holds state when its body outside the
 * generated block is not empty. A note that cannot be read safely is taken to
 * hold state, since what it holds cannot be told.
 */
export function stateHeld(kind: GeneratedNoteKind, source: string): string[] {
  const parsed = parseNote(source);
  if (!parsed.ok) return [`it cannot be read safely: ${parsed.problem}`];
  const { note } = parsed;
  const found = findGeneratedBlock(note);
  if (!found.ok) return [`it cannot be read safely: ${found.problem}`];

  const reasons: string[] = [];
  if (kind === 'tool') {
    const status = note.entries.find((entry) => entry.key === 'status');
    if (status === undefined) reasons.push(`it has no status, so it is not ${CATALOGUED}`);
    else if (status.value !== CATALOGUED) reasons.push(`its status is ${String(status.value)}, not ${CATALOGUED}`);
    const partnerKeys = note.entries.map((entry) => entry.key).filter((key) => key !== 'status' && !GENERATOR_KEYS.has(key));
    if (partnerKeys.length > 0) reasons.push(`it has partner keys besides status: ${partnerKeys.join(', ')}`);
  }
  const outside = source.slice(note.bodyStart, found.block.start) + source.slice(found.block.end);
  if (outside.trim() !== '') reasons.push('its body outside the generated block is not empty');
  return reasons;
}

