# Design loop

How a design change to Jarvis moves from brief to Figma to code and back, and which tool owns each step.

Moved from the roadmap repo's `docs/agents/design-loop.md` (ticket 09 settled the move, ticket 37 made it) and adapted to Jarvis: Jarvis is a 2D page built from the G kit, so the loop has no scene spec and no 3D stage, and its views are page states in the address rather than URL fragments.

## Sources of truth

| What | Where |
|---|---|
| The Obelisk tokens | The roadmap repo's `DESIGN.md`, copied into `design/obelisk-tokens.json` (`npm run sync-tokens`, `npm run check-tokens`). Never edited here |
| Jarvis's own colours, which the Obelisk lacks | `design/jarvis-tokens.ts` |
| How the kit wears the tokens, and the galaxy's look | `design/obelisk-palette.ts` |
| The node kinds' and status marks' shapes and colour slots | `engine/graph/registry.ts` |
| The brief | `docs/design/jarvis-brief.md` |
| The direction | `docs/design/jarvis-direction.md` |
| 2D layout and overlays | The Figma file, structured as `docs/agents/figma-blueprint.md` describes |
| The named views | `tests/browser/screenshot-states.ts` |
| What Jarvis shows and where | The Jarvis spec in the roadmap repo, section "Layout" |

A value lives in one of these. When two disagree, fix the copy and keep the source.

## Rules every pass keeps

- **Nothing depends on a person typing markdown.** A panel, a control or a view never asks a partner to write markdown to make it work. Notes are generated or written by agents; Jarvis only reads them.
- **The avoid lists of the roadmap repo's `GLOSSARY.md` hold** for every word on the page.
- **No text, mark, colour or brand is copied** from the three Jarvis references (`screenshots/jarvis/` in the roadmap repo). They lend arrangement and density (the dark violet one) and bar lists (the light one), nothing else.
- **Two signals.** No state is shown by colour alone: a kind has a shape as well as a colour, a status mark has a shape and a place.

## Which tool does what

- **Figma reads** go through Framelink (`get_figma_data`, `download_figma_images`). **Figma writes** go through the official Figma MCP (`use_figma`).
- **UI UX Pro Max** is lookup data: it supplies options for palettes, type and patterns.
- **Hallmark** set the direction because Jarvis was a new page (ticket 37). From now on Jarvis exists, so **Impeccable** makes the design calls on it. One page gets one of the two, and the hand-over is recorded in the direction.
- **Playwright** is the only way the loop looks at the running page.

## Stages

| # | Stage | Owner | Output | Gate |
|---|---|---|---|---|
| 1 | Direction | Hallmark (the first pass), then Impeccable (`shape`) | The direction, written into `docs/design/jarvis-direction.md`, and its values into `design/jarvis-tokens.ts` and the registry | One direction, with no alternative left open; `npm run contrast` passes |
| 2 | Wireframe | Official Figma MCP | Frames on `_Wireframes` | The "Before handing off" list in `figma-blueprint.md` |
| 3 | Read | Framelink | Layout data and reference images in the pass folder | Every frame on `_Wireframes` names the view it draws |
| 4 | Build | The agent, in `components/g/jarvis/`, `design/` and `app/jarvis.css` | Changed sources | `npm run typecheck` and `npm test` pass |
| 5 | Observe | Playwright | Screenshots of the named views, console log | The page has read its routes and drawn; no console errors |
| 6 | Judge | Impeccable (`critique`, then `audit`) | Findings in the pass record | No open finding above `minor` |
| 7 | Route | The agent running the loop | Each finding sent to the stage its `owner` names | Loop ends, or the third pass ends and the findings go to the owner |
| 8 | Sync back | Official Figma MCP | Figma updated where the code deliberately differs | Figma and the page agree |

### Observe

`npm run screenshots` builds the app, serves it against the two browser fixtures exactly as `npm run test:browser` does (`tests/browser/serve-fixture.ts`; set `JARVIS_TEST_PORT` and `JARVIS_TEST_DAY_ONE_PORT` when other servers hold the defaults) and saves a full-page capture of every named view at 1440 and 1024 px with reduced motion, into `screenshots/jarvis/` (or `JARVIS_SCREENSHOTS_DIR`). That folder is not committed; a pass copies its captures into its own folder.

- A view is a page state in the address: `section`, `focus` and `note`. The named views are in `tests/browser/screenshot-states.ts`; use those names so a capture can be repeated. A ticket that adds something visible adds its view there.
- The script waits for the network to settle and for every "Reading the …" line to go, and fails on a console error or a page wider than the window.
- Compare by eye and by the boxes the browser checks measure (`tests/browser/jarvis-grid.spec.ts`). Pixel differences are not evidence.

### Judge

Give Impeccable the capture and the Figma reference image side by side. Add Jarvis's own checks to the findings:

| Check | Command | What it holds |
|---|---|---|
| Contrast | `npm run contrast` | Every row of `design/jarvis-contrast-rows.ts` against the token values: 4.5:1 for text, 3:1 for a mark, and a reason for any row with no minimum. Every one of Jarvis's own colours has a row. `tests/contrast.test.ts` runs the same in `npm test` |
| Kinds and marks | `npm test` (`tests/jarvis-kinds.test.ts`) | Each node kind differs by shape and colour, none takes a decision-class colour, Signal Mint or Tally Yellow, and each holds 3:1 on the panel |
| Accessibility | `npm run accessibility` | The Siteimprove Alfa audits of the browser checks, WCAG 2.2 A and AA, on the vault and on day one |

The roadmap repo's touch check stayed behind (ticket 09): Jarvis has no touch layout in this increment.

## Pass record

Each pass writes one file, `docs/design/passes/pass-<n>.json`, and keeps its images beside it in `docs/design/passes/pass-<n>/`.

```json
{
  "feature": "jarvis",
  "pass": 1,
  "inputs": { "figmaFileKey": "", "figmaNodes": [], "commit": "35a6394" },
  "captures": [
    { "view": "network", "viewport": "1440x900", "image": "pass-1/network-1440.png", "reference": "" }
  ],
  "checks": { "consoleErrors": 0, "contrast": "pass", "accessibility": "pass" },
  "findings": [
    {
      "id": "F1",
      "severity": "blocker | major | minor",
      "owner": "figma | tokens | code",
      "rule": "The rule or principle it breaks, with its source file",
      "evidence": "pass-1/network-1440.png",
      "status": "open | fixed | accepted"
    }
  ],
  "exit": { "openAboveMinor": 0, "passesLeft": 2 }
}
```

`owner` decides where a finding goes next:

| `owner` | Goes back to |
|---|---|
| `figma` | Stage 2 |
| `tokens` | `design/jarvis-tokens.ts` or the roadmap repo's `DESIGN.md`, then stage 4 |
| `code` | Stage 4 |

## When the loop is done

- The latest pass record has `openAboveMinor` at 0, or the third pass has ended and the owner has the open findings.
- Every finding marked `accepted` says who accepted it.
- Stage 8 has run: a fresh Framelink read of the Figma frames matches what the page shows.
