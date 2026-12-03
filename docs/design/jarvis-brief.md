# Jarvis: the brief

The input to the design loop's first stage (`docs/agents/design-loop.md`). Written for ticket 37 on 2026-12-03, from the Jarvis spec in the roadmap repo (`.scratch/agentic-os-observability/spec-jarvis.md`), tickets 08 and 09 and ADR 0005 there. The direction it produced is `docs/design/jarvis-direction.md`.

## What Jarvis is

The read-only page of the Agentic OS: one screen where a partner sees the whole tool stack (the catalogue of the tool matrix, what is implemented, retired or uncovered, and how the tools, clusters and needs relate) and moves from any star to its note or to the framework map. Nothing on it acts. Its data comes from the read-only routes; on day one every tool is catalogued and every need uncovered, and the page has to be as true then as later.

## Audience

The partners who run the stack, the owner first. Fluent in the matrix's words (tier, cluster, need, decision class); they come to check "is it implemented and healthy?", to find what the stack lacks or doubles up on, and to open a tool's note. They read it on a desktop at 1440 px or wider, and on a smaller laptop down to 1024 px. No phone.

## Use

The one action: **focus a node and read where it stands.** A click on a star, a need, a cluster mark or a tier label fills the focus panel; from there "Open note" and "Show in framework map". Everything else (sections, findings, tier cards) leads back to that.

## Tone

Technical and austere, a working instrument at night: dark, dense, quiet, square. It wears the Obsidian Obelisk (the roadmap repo's `DESIGN.md`) and the G kit; it is not a demo of a graph library and not a marketing page.

## Material

- **Real:** the matrix snapshot's tiers, clusters, tools and needs; the vault's statuses and notes; the graph route's metrics and stack findings; the move log's timeline; the summary's counts and lint grade.
- **Pictures:** the page itself, captured by `npm run screenshots` on the browser fixtures. No photograph, illustration or stand-in.
- **Absent:** live readings (health, active, attention) until a health-check route exists, so their marks are designed but not drawn; Usage, the skills catalogue and the brain observatory are being built (tickets 34 to 36).

## References

The three images in the roadmap repo's `screenshots/jarvis/` stand in for the lost Obsidian prototype (ticket 09). Structure and proportion only: **no text, mark, colour or brand is copied from any of them.**

- **The dark violet one** (`Screenshot from 2026-12-01 15-09-03.png`) leads for **arrangement and density**: a thin top strip of counts, a row of section tabs, a large centre drawing flanked by narrower panels, a lower row of equal panels and a bottom row of numbered cards; every panel a flat box with a one-line heading and its meta at the right, packed close with even gutters.
- **The light one** (`Screenshot from 2026-12-01 15-10-27.png`) lends **bar lists**: ranked rows of an index, a name, a horizontal bar and the value right-aligned, the chosen row marked.
- The orange one (`Screenshot from 2026-12-01 15-08-33.png`) lends trace and checkpoint panels, which this increment leaves out.

## What the direction stage must decide

From the Jarvis spec, "Drawing status" and "Design loop":

1. The five node kinds' colours and shapes (tier, cluster, need, tool, free note). None may reuse the four decision-class colours, and each kind differs by shape as well as colour. Each holds 3:1 on the panel.
2. The status marks: implemented and retired now; attention, active and idle defined for later.
3. Where the brain observatory goes at 1024 px, in a form ticket 38 can build.

## Constraints

- **Nothing depends on a person typing markdown.**
- Square corners, flat panels, no glow or gradient on a panel (the Obelisk).
- Signal Mint is for hover, selection and keyboard focus; Tally Yellow is for counts. Neither becomes a kind colour.
- WCAG 2.2 A and AA, held by the Alfa audits of the browser checks.
- The layout is the reference grid of the spec's "Layout" table (variant A of the ticket 08 prototype); the direction changes values, not the grid.
