// The presence table: whether a tool is standing (it runs continuously, so it
// can be watched) or triggered (it runs only when called). Presence is derived
// from the kind family in the snapshot's vocabulary, and a tool note's
// `presence` key overrides the derived value.
export const PRESENCES = ['standing', 'triggered'] as const;

export type Presence = (typeof PRESENCES)[number];

/** The kind families whose tools are standing. Every other family is triggered. */
export const STANDING_KIND_FAMILIES: ReadonlySet<string> = new Set(['Platform or infrastructure', 'Model', 'MCP server']);

/** The kinds that are standing whatever their family. */
export const STANDING_KINDS: ReadonlySet<string> = new Set(['App (self-hosted)', 'Agent runtime', 'Messaging gateway']);

/** The derived presence of a kind, given its family; null when the kind has no family. */
export function derivedPresence(kind: string, family: string | null): Presence | null {
  if (STANDING_KINDS.has(kind)) return 'standing';
  if (family === null) return null;
  return STANDING_KIND_FAMILIES.has(family) ? 'standing' : 'triggered';
}
