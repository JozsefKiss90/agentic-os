// Copied from FounderOS (https://github.com/Bennettxai/FounderOS), commit e26392c,
// tailwind.config.ts. MIT licence, Copyright (c) 2026 FounderOS: see
// THIRD-PARTY-NOTICES.md.
//
// Adapted from the copy in two ways: `content` is set to this repo's tree, and
// the `os.*` colours are left out. They read the Console variables (--bg,
// --surface, --text and the rest) that stayed behind with FounderOS's global
// stylesheet, so every os-* class would have resolved to nothing. Jarvis's
// colours are the kit's --g-* slots, set in design/obelisk-palette.ts.
import type { Config } from 'tailwindcss';

// Terminal direction tokens — source of truth mirrored as CSS vars in globals.css
const config: Config = {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}', './lib/**/*.{ts,tsx}'],
  theme: {
    extend: {
      screens: {
        // Wide-screen tiers for the layout shell (see app/layout.tsx).
        // `wide` ≈ large desktop monitor, `ultra` ≈ 32" / ultrawide.
        wide: '1800px',
        ultra: '2200px',
      },
      fontFamily: {
        // Console two-voice lettering (2026-08-20): Geist leads everywhere —
        // headings, body, numerals — and Geist Mono does the system work
        // (ids, timestamps, code surfaces). Same family, so the voices never
        // clash. Brockmann + SF Pro retired with the Monolith skins.
        sans: ['var(--font-sans)', 'Geist', 'system-ui', 'sans-serif'],
        mono: ['var(--font-mono)', '"Geist Mono"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      borderRadius: {
        // Var-driven so radii are a THEME decision: every skin keeps its
        // sharp 0px analog edge except glados-glass, which restores the
        // rainforest radii (defined per-theme in globals.css).
        'sm-t': 'var(--r-input, 0px)',
        'md-t': 'var(--r-nav, 0px)',
        'lg-t': 'var(--r-card, 0px)',
      },
    },
  },
  plugins: [],
};

export default config;
