// Copied from FounderOS (https://github.com/Bennettxai/FounderOS), commit e26392c,
// components/g/cx.ts. MIT licence, Copyright (c) 2026 FounderOS: see THIRD-PARTY-NOTICES.md.

/** Join class names, skipping empty values. */
export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(' ');
}
