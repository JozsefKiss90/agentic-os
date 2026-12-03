// The Obelisk tokens: a copy of the front matter of the roadmap repo's
// DESIGN.md (ADR 0005 there), with the roadmap commit it came from. The copy
// is design/obelisk-tokens.json: never edit it by hand, take it again with
// `npm run sync-tokens -- --from ../roadmap/DESIGN.md`, and check it with
// `npm run check-tokens` (engine/commands/tokens.ts). Jarvis reads the
// tokens only through design/obelisk-palette.ts.
import copy from './obelisk-tokens.json';

export type ObeliskTokens = typeof copy.tokens;
export type ObeliskColour = keyof ObeliskTokens['colors'];

export const OBELISK_TOKENS: { source: typeof copy.source; tokens: ObeliskTokens } = copy;
