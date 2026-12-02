# Agentic OS

Home of the Markdown Engine. Next.js 14, React 18, TypeScript, Tailwind 3, zod and Vitest, on Linux and Node 22. There is no database.

## Commands

Every command is run by hand. Nothing in this repo acts on its own: there are no hooks, watchers or scheduled runs.

```
npm install
npm run typecheck
npm test
npm run build
```

## The matrix snapshot

`matrix-snapshot/` is a committed copy of the five matrix inputs from the roadmap repo's `tool-discovery/` folder: `tool-matrix.csv`, `clusters.json`, `needs.json`, `overlaps.json` and `vocabulary.json`. `snapshot.json` records the roadmap commit they came from, that commit's date, and a checksum of each file.

Take a new snapshot from a roadmap checkout:

```
npm run sync-matrix -- --from ../roadmap
```

Then review the change and commit it. The command commits nothing.

- It refuses a checkout with uncommitted changes, including untracked files, and copies nothing. If your checkout is busy, use a clean worktree: `git -C ../roadmap worktree add --detach /tmp/roadmap-clean HEAD`.
- A run that fails writes nothing. A second run from the same commit changes no byte.
- Exit code 0 means the snapshot is at that commit, 1 means the run refused, 2 means the command was called wrongly.

Never edit the snapshot by hand. The engine reads it only through `engine/read/matrix-snapshot.ts`, which rejects a file that does not match its recorded checksum.

## Translation

`engine/translate/` turns a note into HTML and back. Wikilinks, frontmatter and the two fence comments cross HTML as data attributes (`data-wikilink-target`, `data-wikilink-alias`, `data-wikilink-heading`, `data-frontmatter`, `data-fence-comment`), so the reader of the HTML decides where a wikilink leads. A link is given an `href` only when its address is `http`, `https`, `mailto` or has no scheme; any other address, `javascript:` and `data:` among them, is carried in `data-link-address` and is not followed.

- `checkFeatureList(markdown)` lists every construct outside the closed feature list, each with its line and column. An empty list means the note is one the round trip preserves.
- For such a note, `htmlToMarkdown(markdownToHtml(note))` stops changing after one pass, and `readMeaning` gives the same answer before and after: frontmatter values, tree shape and link targets.

One parse configuration serves the check, the rendering and the serialiser; see `docs/adr/0001-one-parse-configuration-serves-lint-rendering-and-serialising.md`. The proof is `tests/round-trip.property.test.ts`, which runs with a fixed seed. Run it deeper, or with another seed, before upgrading remark, rehype or the Obsidian plugin:

```
AGENTIC_OS_PROPERTY_RUNS=20000 AGENTIC_OS_PROPERTY_SEED=7 npx vitest run tests/round-trip.property.test.ts
```

The `obsidian-help` vault is a corpus the parse and the check must never crash on. It is not part of this repo, and its tests are skipped unless the folder is named:

```
git clone --depth 1 https://github.com/obsidianmd/obsidian-help /tmp/obsidian-help
AGENTIC_OS_OBSIDIAN_HELP_DIR=/tmp/obsidian-help npx vitest run tests/obsidian-help-corpus.test.ts
```

## Layout

- `app/`: the Next.js app.
- `engine/`: the Markdown Engine. `engine/read/` is the read module, `engine/translate/` holds the translate functions, `engine/commands/` holds the commands, `engine/cli.ts` runs them.
- `docs/adr/`: decisions that are hard to reverse.
- `matrix-snapshot/`: the committed snapshot.
- `tests/`: all tests. They build their own fixture roadmap checkout in a temp folder and never read another repo.
