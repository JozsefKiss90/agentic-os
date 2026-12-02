// Which partner keys a tool note's status requires: the "Required when" column
// of the spec's key table. The zod schema says what each key may hold; this
// says which keys must be there. Lint reports a missing one as a note that
// fails its schema.
//
// Not here: a standing tool's probe or declared activity, which needs the
// presence table; and the rule that `replaced_by` names an existing tool other
// than the note's own, which needs the vault. `retire` refuses such a value and
// lint reports it (engine/commands/lint-moves.ts).
import type { ToolNote, ToolNotePartnerKey } from './tool-note';

type Status = ToolNote['status'];

const LAST_MOVE: ToolNotePartnerKey[] = ['moved_by', 'moved_on', 'moved_from'];

/** The partner keys each status requires, in normal-form order. */
export const REQUIRED_BY_STATUS: Readonly<Record<Status, readonly ToolNotePartnerKey[]>> = {
  catalogued: [],
  implemented: ['evidence', 'invoke', 'usable_by', 'usable_on', ...LAST_MOVE],
  retired: [...LAST_MOVE, 'retired_reason'],
};

/** The keys the note's status requires and the note lacks. An empty list counts as missing. */
export function missingForStatus(note: ToolNote): ToolNotePartnerKey[] {
  return REQUIRED_BY_STATUS[note.status].filter((key) => {
    const value = note[key];
    return value === undefined || (Array.isArray(value) && value.length === 0);
  });
}
