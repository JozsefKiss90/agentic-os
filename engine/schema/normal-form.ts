// Normal form, as the schemas declare it: for each note type, its keys in
// normal-form order (the generator's keys first, then the partners', each in
// the order its schema declares them), the keys that hold a date, and the
// schema a note must pass before it can be put into normal form.
//
// The rest of normal form is how a value is written: a list in block style with
// two-space indentation, one item to a line, and an empty list as `[]` (what
// Obsidian's Properties editor writes, checked in ticket 12); a date plain, as
// YYYY-MM-DD. How an item or any other value is quoted is left as it is written.
import type { z } from 'zod';
import { freeNoteSchema } from './free-note';
import { CLUSTER_NOTE_KEYS, NEED_NOTE_KEYS, TIER_NOTE_KEYS, clusterNoteSchema, needNoteSchema, tierNoteSchema } from './place-notes';
import { TOOL_NOTE_DATE_KEYS, TOOL_NOTE_GENERATOR_KEYS, TOOL_NOTE_PARTNER_KEYS, toolNoteSchema } from './tool-note';

export type NoteType = 'tool' | 'cluster' | 'tier' | 'need' | 'note';

export type NormalFormDeclaration = {
  /** Every key of the note type, in normal-form order. */
  order: readonly string[];
  /** The keys that hold a date. */
  dateKeys: ReadonlySet<string>;
  schema: z.ZodType;
};

export const NORMAL_FORM: Readonly<Record<NoteType, NormalFormDeclaration>> = {
  tool: {
    order: [...TOOL_NOTE_GENERATOR_KEYS, ...TOOL_NOTE_PARTNER_KEYS],
    dateKeys: new Set(TOOL_NOTE_DATE_KEYS),
    schema: toolNoteSchema,
  },
  cluster: { order: CLUSTER_NOTE_KEYS, dateKeys: new Set(), schema: clusterNoteSchema },
  tier: { order: TIER_NOTE_KEYS, dateKeys: new Set(), schema: tierNoteSchema },
  need: { order: NEED_NOTE_KEYS, dateKeys: new Set(), schema: needNoteSchema },
  note: { order: Object.keys(freeNoteSchema.shape), dateKeys: new Set(), schema: freeNoteSchema },
};
