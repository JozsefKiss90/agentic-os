// The tool note: the single declaration of its frontmatter. The generator, lint,
// the commands and the routes all read a tool note through this schema.
//
// It is add-only: a key is added, never renamed or removed. The order of the
// keys here is the order of normal form. Frontmatter is flat, so every value is
// one scalar or a list of scalars, and a key that is not declared is rejected.
import { z } from 'zod';

/** The two fence comments. Everything between them belongs to the generator. */
export const GENERATED_START = '<!-- generated:start -->';
export const GENERATED_END = '<!-- generated:end -->';

export const TOOL_STATUSES = ['catalogued', 'implemented', 'retired'] as const;

const id = z.string().min(1);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'must be a date as YYYY-MM-DD');
const status = z.enum(TOOL_STATUSES);

/** The keys the generator owns, in normal-form order. Values are plain ids. */
const generatorKeys = {
  type: z.literal('tool'),
  id,
  name: z.string(),
  aliases: z.array(z.string()),
  kind: z.string(),
  tier: id,
  cluster: id,
  needs: z.array(id),
  used_by: z.array(id),
  decision_class: z.string(),
};

/**
 * The keys the partners own, in normal-form order. Only `status` is always
 * there; which of the others a status requires is lint's to check.
 */
const partnerKeys = {
  status,
  evidence: z.string().regex(/^(path|config|url):.+/, 'must start with path:, config: or url:').optional(),
  invoke: z.array(z.string()).optional(),
  usable_by: z.string().min(1).optional(),
  usable_on: date.optional(),
  presence: z.enum(['standing', 'triggered']).optional(),
  probe: z.string().regex(/^(process|port|http|file):.+/, 'must start with process:, port:, http: or file:').optional(),
  active_declared: z.enum(['yes', 'no']).optional(),
  moved_by: z.string().min(1).optional(),
  moved_on: date.optional(),
  moved_from: status.optional(),
  retired_reason: z.string().min(1).optional(),
  replaced_by: id.optional(),
};

export const toolNoteSchema = z.strictObject({ ...generatorKeys, ...partnerKeys });

export type ToolNote = z.infer<typeof toolNoteSchema>;

export type ToolNoteGeneratorKey = keyof typeof generatorKeys;
export type ToolNotePartnerKey = keyof typeof partnerKeys;

export const TOOL_NOTE_GENERATOR_KEYS = Object.keys(generatorKeys) as ToolNoteGeneratorKey[];
export const TOOL_NOTE_PARTNER_KEYS = Object.keys(partnerKeys) as ToolNotePartnerKey[];

/** The values of the generator's keys. */
export type ToolNoteGeneratorValues = Pick<ToolNote, ToolNoteGeneratorKey>;

/** The partner keys that hold a date. In normal form a date is written plain, as YYYY-MM-DD. */
export const TOOL_NOTE_DATE_KEYS: readonly ToolNotePartnerKey[] = ['usable_on', 'moved_on'];
