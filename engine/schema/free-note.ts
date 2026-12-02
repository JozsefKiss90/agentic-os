// The free note: a note a partner or an agent writes under the free-notes
// folder. The generator never creates or touches one. Add-only, as every note
// schema is, and a key that is not declared is rejected.
import { z } from 'zod';

export const freeNoteSchema = z.strictObject({ type: z.literal('note'), title: z.string().min(1) });

export type FreeNote = z.infer<typeof freeNoteSchema>;
