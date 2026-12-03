# Figma blueprint

How Jarvis's wireframes are structured in Figma, so the next agent can read a file through `get_metadata` and restyle it through variables.

Moved from the roadmap repo's `docs/agents/figma-blueprint.md` (ticket 09, ticket 37) without its 3D layer: Jarvis has no rendered viewport in this increment, so there is no `3D_STAGE` prefix, no camera preset and no scene spec. A crystal or particle layer behind the galaxy is later, decorative work; it brings its own blueprint section when it comes.

## Pages

- **`_Blueprints`** holds the reusable components: the panel, the region slots, the bar list, the tier card, the galaxy's kind and status-mark swatches. Each exposes its options as component properties (variant, boolean, text).
- **`_Wireframes`** holds the screens, built from instances of those components. One frame per named view (`tests/browser/screenshot-states.ts`) and width: `network-1440`, `network-1024` and so on.

## Names

Every frame, component and instance is named `PREFIX/Name`, with `Name` in PascalCase. The prefix is what the next agent filters on.

| Prefix | What it marks |
|---|---|
| `VIEW` | The frame of a screen, named after the view it draws, e.g. `VIEW/Network1440` |
| `REGION` | One of the seven regions of the reference grid, e.g. `REGION/Focus`, `REGION/Lower` |
| `PANEL` | A panel component placed in a region |
| `GALAXY` | The Network section's drawing and its marks: `GALAXY/KindTool`, `GALAXY/MarkRetired` |
| `ANNOTATION` | A note or callout for readers, not part of the design |

Write the separator as a single `/` with no spaces: Figma reads it as a group path, so components sort by prefix in the assets panel.

The one exception is a variant. A component set carries the prefix, and Figma names the variants inside it by their properties, as in `State=Hover`.

## Layout

Auto layout is the default; the reference grid is a grid of auto-layout frames at the column widths of `app/jarvis.css`. Absolute positioning belongs to the marks inside a `GALAXY` frame and to `ANNOTATION` frames.

## Variables

Bind every spacing, radius and fill to a variable in the `Jarvis` collection, named as the token it mirrors: the Obelisk tokens by their `DESIGN.md` names (`plate-top`, `ink`), and Jarvis's own colours as `kind-tool`, `mark-attention` (`design/jarvis-tokens.ts`). Read the current bindings with `get_variable_defs`.

A restyle changes the values of those variables. The Figma plan in use (Starter) allows one mode for each collection, so a restyle cannot be a mode swap: `addMode` fails with "Limited to 1 modes only". On a plan that allows more modes, add the new look as a second mode and swap to it.

Node IDs and variable values are read live from `get_metadata` and `get_variable_defs`.

## Before handing off

Run `get_metadata` on each page you touched. The work is done when:

- every frame, component and instance on the page carries one of the prefixes above, except a variant inside a component set,
- every `VIEW` frame names a view that exists in `tests/browser/screenshot-states.ts`, at a width the script captures,
- every colour fill is bound to a variable whose value equals its token,
- every absolutely positioned node sits directly inside a `GALAXY` frame or is an `ANNOTATION`.
