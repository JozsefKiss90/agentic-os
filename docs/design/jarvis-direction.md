# Jarvis: the direction

Stage 1 of the design loop (`docs/agents/design-loop.md`) for Jarvis, pass 1, from the brief in `docs/design/jarvis-brief.md`. Set with Hallmark on 2026-12-03 for ticket 37. Drafted by an agent and **confirmed by the owner on 2026-12-03**, every choice in the list at the end.

The direction changes values, not the grid. Its values live in code: `design/jarvis-tokens.ts` (Jarvis's own colours), `engine/graph/registry.ts` (shapes and colour slots of the kinds and status marks), `design/obelisk-palette.ts` (how they reach the page, and the galaxy's look). This file says why, and is the place ticket 38 reads the 1024 px decision from. The pass is recorded in `docs/design/passes/pass-1.json`, with its captures beside it.

## Hallmark's pre-flight and picks

```
Pre-flight findings:
· Design system: locked. The Obsidian Obelisk, roadmap repo DESIGN.md, copied into design/obelisk-tokens.json
· Font stack: Geist + Geist Mono (next/font, app/layout.tsx); Instrument Serif is in the tokens but not on the page
· Palette: the Obelisk through the G kit's --g-* slots (design/obelisk-palette.ts)
· Motion: none past the galaxy camera's lean, held still under reduced motion
· Framework: Next.js 14 (app router), the G kit, Tailwind 3
Hallmark will preserve: the Obelisk tokens, the G kit, the reference grid, square corners, flat panels.
Hallmark will introduce: the five kind colours and shapes, the status marks, the bar list, the 1024 px place of the brain observatory.
```

**Hallmark · v2.0.0**

- **Screen** · app screen (`shape: app screen`): the reference grid, seven regions, the galaxy in the centre · states: reading, empty (day one), error (a route that failed keeps the last answer), full
- **Theme** · none dealt: `DESIGN.md` is a locked system, so the Obelisk is the theme (near-black stage, charcoal panels, one mint signal, square corners, Geist)
- **Signature** · the galaxy: every tool of the catalogue as a star in its tier's wedge and cluster's arc, faint until it is implemented
- **Arrangement and density** · from the dark violet reference: thin strip of counts, tabs, a large centre between two 300 px panels, a lower row of equal panels, a bottom row of eight cards; 8 px gutters; each panel a flat box with a one-line heading
- **Bar lists** · from the light reference: ranked rows of an index, a name, a bar and a right-aligned value (below)
- **Material** · real: the snapshot, the vault, the graph route, the move log · pictures: the page itself, captured by `npm run screenshots` · absent: live readings, so attention, active and idle are designed and not drawn
- **Copied from the references** · nothing: no text, mark, colour or brand
- **Sweep** · `npm run contrast` 0 findings; `tests/jarvis-kinds.test.ts` green; Alfa green on the vault and on day one (`npm run test:browser`)

Hallmark's floor and the Obelisk disagree in one place: the Obelisk's `label` type is tracked uppercase mono, and Hallmark's floor forbids tracked capitals on labels. Jarvis keeps what it has built, sentence-case labels in Geist untracked, and the `label` token's size only. Confirmed by the owner (item 8).

From pass 2 on, Jarvis exists, so Impeccable makes the design calls, as the loop says.

## The five node kinds

| Kind | Shape | Colour | Hex | On the panel (`plate-top`) | Lit (`plate-top-lit`) | On `stage` |
|---|---|---|---|---|---|---|
| Tier | its wedge and label | Clay | `#B9805F` | 5.17:1 | 4.31:1 | 5.84:1 |
| Cluster | square | Orchid | `#D78AF5` | 7.24:1 | 6.03:1 | 8.18:1 |
| Need | diamond, hollow when uncovered, filled when covered | Cornflower | `#6E8DFF` | 5.66:1 | 4.72:1 | 6.40:1 |
| Tool | circle (the star) | Starlight | `#F2DDB5` | 12.92:1 | 10.77:1 | 14.60:1 |
| Free note | triangle | Rose quartz | `#F2B3C6` | 9.86:1 | 8.21:1 | 11.14:1 |

Why these:

- **Shapes** stay those of the ticket 08 prototype. They were already five different outlines, read at 3 px, and each says something: the square is the Obelisk's own corner for a cluster, the diamond reads hollow or filled at a glance for a need, the circle is a star, the triangle sets a free note apart in its own wedge. A tier has no mark: it is its wedge.
- **Colours** were picked against the six colours the Obelisk reserves, the four decision classes (committed green, planned cyan, optional lavender, guarded pink), Signal Mint and Tally Yellow, and the attention mark below. Measured in OKLab, every kind colour is at least 0.11 from each of those and from every other kind (the nearest pairs: Starlight and Tally Yellow 0.111, Starlight and Rose quartz 0.118, Orchid and the optional lavender 0.121, Cornflower and the optional lavender 0.126). Their lightness and chroma differ too, so they part in grey as well as in hue.
- **Starlight** is the lightest because stars are the most numerous and the dimmest drawn: a catalogued star at the galaxy's `faint` opacity (0.4) still holds 3.15:1 on the panel, so dimming never hides a tool.
- **Clay** is the quietest, because a tier is drawn as the ground of the radial: its wedge fill at 6% is decorative.
- Text never wears a kind colour: names and values stay in `ink` and `muted`, and a kind is named by a swatch beside its label in the legend.

## The status marks

Each is drawn over the star, in its own shape and place, so it reads without colour.

| Mark | Shape and place | Colour | Ratio on the panel | Drawn |
|---|---|---|---|---|
| Implemented | a solid ring round the star, 2.6 px out, 1.4 px wide; the star at full strength | `ink` `#E6E2DA` | 13.31:1 | now |
| Retired | a cross over the star, 2.6 px past its edge, 1.4 px wide; the star stays faint | `muted` `#9C9890` | 5.98:1 | now |
| In attention | a small solid triangle (2.4 px) at the star's upper right | Flare `#FF8A1F` | 7.29:1 (6.08:1 lit) | when the health-check route lands |
| Active | a small solid dot (2.4 px) at the star's upper left | `ink` | 13.31:1 | when the health-check route lands |
| Idle | a small hollow dot (2.4 px, 1.4 px stroke) at the star's upper left | `muted` | 5.98:1 | when the health-check route lands |

- Status (implemented, retired) surrounds the star; the live state (active, idle) and attention sit at its two upper corners, so a star can carry one of each without overlap.
- Flare is the one colour the marks add: attention is the only mark that asks for a look. It is 0.134 or more from every kind and reserved colour.
- Implemented takes `ink` rather than Signal Mint, because mint already means hover, selection and focus.
- The marks are in `STATUS_MARK_REGISTRY` (`engine/graph/registry.ts`) with `drawn: false` for the three live ones, so the live readings switch them on without a design pass; `markShape()` in `components/g/jarvis/kinds.ts` draws all five.

## Bar lists

From the light reference. A list of things with a count is a bar list: one row per thing, its index in `muted` mono, its name in `ink`, a 4 px bar in the row's kind colour (or `rim-lit` where there is no kind) on a `rule-solid` track, and the value right-aligned in tabular figures. Bars start at zero and scale to the list's largest value. The chosen row lifts to `plate-top-lit` with Signal Mint's 2 px bar at its left edge, as the Obelisk's selected row does. Where it fits: the stack findings' target counts, Usage's burn per plan, model and machine (ticket 34), the skills catalogue's groups (ticket 35). It is direction for those tickets, not built here.

## Density

As built, and kept: 8 px gutters, 300 px side columns, the centre at 640 px, the lower row at 230 px, panels flat in `plate-top` on `stage`, one-line panel headings with their meta at the right. The page scrolls a little at 1440 px, as the spec says.

## The brain observatory at 1024 px

**Decision: below the wide layout, the brain observatory gets a full-width row of its own inside the lower row, directly under Usage and the skills catalogue and above the tier cards. It is never hidden.**

For ticket 38, precisely:

1. The two-column layout applies from 1024 px up to 1279 px (`@media (max-width: 1279px)`); from 1280 px up the three-column grid is unchanged.
2. The page grid (`.jarvis-grid`) has two columns, the first as wide as at 1440 px (300 px) and the centre the rest, with the areas `strip strip` / `tabs tabs` / `focus centre` / `findings centre` / `lower lower` / `tiers tiers`. Focus and stack findings share the centre's height.
3. The lower row (`.jarvis-lower`) has two equal columns, `minmax(0, 1fr) minmax(0, 1fr)`, and two rows of the lower row's height (230 px), with the areas `usage skills` / `brain brain`.
4. The DOM order stays Usage, skills, brain, so the reading and tab order are the same at both widths.
5. The brain observatory's radial draws at the panel's height, as at 1440 px, so ticket 36's drawing does not change; the extra width holds its caption and legend beside it.
6. What the browser checks hold at 1024 px: the brain panel's left edge is Usage's left edge, its right edge is the skills catalogue's right edge, its top is below both, and its bottom is above the tier cards.

Why: the brain observatory is a radial, and a radial needs height, not width. The left column (300 px, already holding two panels the height of the centre) has no room for a third; hiding it, as the ticket 08 prototype did below 1280 px, would leave the agents' memory out of the page on a smaller laptop; and a row of its own keeps the order of the wide layout, Usage then skills then brain.

## Left as they were

The chart colours (the kit's `--g-series-*` and `--g-cat-7` to `--g-cat-11`, which the edges, the ribbons and the Timeline's tiers wear) are still the placeholders of ticket 24. Some of them are Signal Mint and the decision-class colours. They are finding F1 of pass 1, for the next pass.

## Confirmed by the owner

The owner confirmed all ten on 2026-12-03, as written. Items 9 and 10 stay open as work: the chart colours (F1) for the next pass, and the Figma steps for the owner.

1. The five kind colours: Clay `#B9805F`, Orchid `#D78AF5`, Cornflower `#6E8DFF`, Starlight `#F2DDB5`, Rose quartz `#F2B3C6`.
2. The five shapes, kept from the prototype: wedge, square, diamond (hollow or filled), circle, triangle.
3. Implemented as an `ink` ring and retired as a `muted` cross.
4. Attention as a Flare `#FF8A1F` triangle at the upper right; active as an `ink` dot and idle as a hollow `muted` dot at the upper left; all three defined, not drawn.
5. The galaxy's `faint` opacity kept at 0.4, which holds a catalogued star at 3:1.
6. The brain observatory's place at 1024 px: a full-width row under Usage and skills, and the 1280 px breakpoint and 300 px left column with it.
7. The bar list as the form for counted lists in tickets 34 and 35.
8. Sentence-case, untracked labels where the Obelisk's `label` token says tracked uppercase.
9. The chart colours left for the next pass.
10. The Figma steps (2, 3 and 8) left for the owner: no Figma file was made in pass 1.
