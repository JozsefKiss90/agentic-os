// The partner list: the data file beside the schemas that maps each partner's
// short handle to the git author emails that count as that partner. A move is
// recorded under the handle, so emails stay out of the notes.
import { z } from 'zod';

const handle = z.string().regex(/^[a-z][a-z0-9-]*$/, 'must be lower-case letters, digits or -, starting with a letter');

export const partnerListSchema = z.strictObject({
  version: z.literal(1),
  partners: z.record(handle, z.array(z.email()).min(1)),
});

export type PartnerList = z.infer<typeof partnerListSchema>;

/** The handle whose emails include `email`, compared without regard to case; null when none does. */
export function partnerHandle(list: PartnerList, email: string): string | null {
  const wanted = email.toLowerCase();
  const found = Object.entries(list.partners).find(([, emails]) => emails.some((known) => known.toLowerCase() === wanted));
  return found === undefined ? null : found[0];
}
