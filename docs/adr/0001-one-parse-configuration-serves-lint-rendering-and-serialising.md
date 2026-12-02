---
status: accepted
---

# One parse configuration serves lint, rendering and serialising

The Markdown Engine parses a note in one way only: `remark-parse` and `remark-gfm` with `@quartz-community/remark-obsidian` 2.2.6 in its `strict` preset, every Obsidian syntax switched on. The feature-list check walks that tree, the HTML is rendered from it, and the serialiser writes with the same plugins. The round-trip guarantee (for a note the check passes, markdown to HTML to markdown reaches a fixed point after one pass and keeps its frontmatter values, tree shape and link targets) holds under that one configuration, so the fallback the spec named is not taken.

It did not hold at first. The property test found faults, and each was closed without a second parse configuration:

- **Three serialiser settings.** Lists are written with `-`. A link is always written `[text](address)`, because the plugin's escaping of `#` breaks the short `<address>` form. A `#` in running text is escaped whenever something follows it, because the plugin misses one at the end of a text node: `***_#*a***` was written `\_#_a_` and came back as a tag.
- **Three more things carried through HTML as data attributes**, beyond wikilinks, frontmatter and the fence comments: a link address HTML would encode, a code span's exact text, and the words after a code block's language. List looseness and a code block's blank lines are read back exactly instead of guessed.
- **Five rules added to the feature-list check**, each for something that would not come back: a table row wider than its header, a wikilink inside a link, a wikilink that leads nowhere or whose target, heading or alias holds `[`, `]`, `|`, a backslash or white space at an edge, a fence comment that is not a block of its own, and a task box holding anything but a space or an `x`.

## Considered Options

- **The fallback: a lint-only configuration, with the serialiser's parse narrowed** (tags, highlights, comments, math, inline footnotes and callouts off). Rejected on measurement. With the serialiser narrowed, the plugin no longer escapes `$`, `#` and the other markers it does not parse, so the serialiser writes text that the lint configuration reads as math or a tag. Over 19,059 lint-clean bodies of hostile punctuation, 10 left the feature list or changed meaning after one pass (`$$` alone is one). The one configuration had none over the same bodies.
- **A second parser or serialiser.** Ruled out by the spec.

## Consequences

- "Meaning" is defined in `engine/translate/meaning.ts` and is what the tests compare. A run of white space in running text counts as one space, a line ending in a code span as a space, and neighbouring emphasis as one stretch, as in HTML.
- Normal form escapes more than a person would: `#12` is written `\#12`, and `<https://example.org>` becomes `[https://example.org](https://example.org)`. Obsidian reads both the same.
- A tool name with a square bracket cannot be a wikilink alias. The generator has to leave such an alias out or write the name without the bracket; the check reports it otherwise.
- Every upgrade of the plugin, remark or rehype is guarded by `tests/round-trip.property.test.ts`. The plugin fault behind the `#` setting is worth reporting upstream; the setting can go when it is fixed.
- The plugin's tree passes read the markdown source by position, so they must never run on a tree that came from HTML. The serialiser calls `stringify` only.
