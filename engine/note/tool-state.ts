// The text of the tool state file, as `export-state` writes it: one entry per
// tool that is not catalogued, keyed by id in id order apart from case, and
// nothing time-based, so the same vault and snapshot give the same bytes.
import { derivedPresence } from '../schema/presence';
import type { ToolNote } from '../schema/tool-note';
import { TOOL_STATE_VERSION, type ToolState, type ToolStateEntry, toolStateSchema } from '../schema/tool-state';

/** Ids in order apart from case; two ids that differ only in case keep a fixed order. */
function byId(a: string, b: string): number {
  const [la, lb] = [a.toLowerCase(), b.toLowerCase()];
  if (la !== lb) return la < lb ? -1 : 1;
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * The entry of each tool note that is not catalogued, by id in id order. Its
 * presence is the note's override, else derived from the kind's family; a tool
 * whose presence is not known is named as a problem. Health and active
 * readings, partner handles, `evidence`, `invoke` and `probe` are left out.
 */
export function toolStateEntries(
  notes: readonly ToolNote[],
  families: ReadonlyMap<string, string>,
): { tools: Record<string, ToolStateEntry> } | { problems: string[] } {
  const problems: string[] = [];
  const entries: [string, ToolStateEntry][] = [];
  for (const note of notes) {
    if (note.status === 'catalogued') continue;
    const presence = note.presence ?? derivedPresence(note.kind, families.get(note.kind) ?? null);
    if (presence === null) {
      problems.push(`the kind "${note.kind}" of ${note.id} has no family in the vocabulary, so its presence is not known. Set its presence with the presence command.`);
      continue;
    }
    if (note.moved_on === undefined) {
      problems.push(`${note.id} is ${note.status} and has no moved_on.`);
      continue;
    }
    const entry: ToolStateEntry = { status: note.status, moved_on: note.moved_on, presence };
    if (note.status === 'retired' && note.replaced_by !== undefined) entry.replaced_by = note.replaced_by;
    entries.push([note.id, entry]);
  }
  if (problems.length > 0) return { problems };
  entries.sort(([a], [b]) => byId(a, b));
  return { tools: Object.fromEntries(entries) };
}

/** The whole file, checked against its schema. */
export function toolState(tools: Record<string, ToolStateEntry>, vaultCommit: string, matrixCommit: string): ToolState {
  return toolStateSchema.parse({ version: TOOL_STATE_VERSION, vault_commit: vaultCommit, matrix_commit: matrixCommit, tools });
}

/** The exact bytes of the file: two-space JSON and a final line break. */
export function serialiseToolState(state: ToolState): string {
  return `${JSON.stringify(state, null, 2)}\n`;
}
