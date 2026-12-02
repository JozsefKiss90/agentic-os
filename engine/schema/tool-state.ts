// The tool state file: the single declaration of its shape. `export-state`
// writes it for the roadmap repo, whose graph generator refuses a matrix that
// lacks an id it lists (tool-discovery/generate_graph.py, check_tool_state).
//
// Add-only, as the note schemas are: a key is added, never renamed or removed.
// A reader ignores keys it does not know, so the objects are loose: a file
// written by a later version still reads. The order of the keys here is the
// order they are written in. Nothing in it is time-based, so a second export
// changes no byte.
import { z } from 'zod';
import { PRESENCES } from './presence';

/** The version of the shape. The roadmap repo's guard stops on a version it cannot read. */
export const TOOL_STATE_VERSION = 1;

const commit = z.string().regex(/^[0-9a-f]{40,64}$/, 'must be a full commit id');
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'must be a date as YYYY-MM-DD');
const id = z.string().min(1);

/** One tool that holds state: never catalogued. */
export const toolStateEntrySchema = z.looseObject({
  status: z.enum(['implemented', 'retired']),
  /** The day of the tool's last move. */
  moved_on: date,
  /** The effective presence: the note's override, else derived from the kind family. */
  presence: z.enum(PRESENCES),
  /** The id of the replacing tool, on a retired tool where a partner named one. */
  replaced_by: id.optional(),
});

export const toolStateSchema = z.looseObject({
  version: z.literal(TOOL_STATE_VERSION),
  /** The last commit that changed the vault. */
  vault_commit: commit,
  /** The roadmap commit of the matrix snapshot the vault was linted against. */
  matrix_commit: commit,
  /** One entry per tool that is not catalogued, keyed by its id, in id order apart from case. */
  tools: z.record(id, toolStateEntrySchema),
});

export type ToolStateEntry = z.infer<typeof toolStateEntrySchema>;
export type ToolState = z.infer<typeof toolStateSchema>;
