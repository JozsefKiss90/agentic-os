// The cluster, tier and need notes: the single declaration of their
// frontmatter. Every key in them is the generator's: a partner writes only in
// the body, outside the generated block.
//
// Add-only, as the tool note is: a key is added, never renamed or removed. The
// order of the keys here is the order of normal form, and a key that is not
// declared is rejected.
import { z } from 'zod';

const id = z.string().min(1);

/** The keys every note of a place in the framework starts with. */
const placeKeys = { id, name: z.string(), aliases: z.array(z.string()) };

export const clusterNoteSchema = z.strictObject({ type: z.literal('cluster'), ...placeKeys, tier: id });

export const tierNoteSchema = z.strictObject({ type: z.literal('tier'), ...placeKeys });

export const needNoteSchema = z.strictObject({
  type: z.literal('need'),
  ...placeKeys,
  home_cluster: id,
  /** The phases the need belongs to, each P0 to P4, in order. */
  phase: z.array(z.string().regex(/^P[0-4]$/, 'must be P0 to P4')),
});

export type ClusterNote = z.infer<typeof clusterNoteSchema>;
export type TierNote = z.infer<typeof tierNoteSchema>;
export type NeedNote = z.infer<typeof needNoteSchema>;

export const CLUSTER_NOTE_KEYS = Object.keys(clusterNoteSchema.shape) as (keyof ClusterNote)[];
export const TIER_NOTE_KEYS = Object.keys(tierNoteSchema.shape) as (keyof TierNote)[];
export const NEED_NOTE_KEYS = Object.keys(needNoteSchema.shape) as (keyof NeedNote)[];
