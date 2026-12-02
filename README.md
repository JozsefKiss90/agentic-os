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

## The vault's tool notes

`vault/tools/` holds one tool note per tool in the snapshot, named by the tool's matrix id: `vault/tools/<id>.md`. Write them, or bring them up to date after a new snapshot:

```
npm run generate -- --check
npm run generate
```

`--check` lists every note the run would create, and every note it would change with the keys that differ, and writes nothing. Then review the change and commit it. The command commits nothing.

- **What the generator owns.** Ten frontmatter keys (`type`, `id`, `name`, `aliases`, `kind`, `tier`, `cluster`, `needs`, `used_by`, `decision_class`) and the text between `<!-- generated:start -->` and `<!-- generated:end -->`: a heading with the tool's name, its capability sentence and a link to its repository if it has one. A hand edit to any of these is put back by the next run.
- **What it leaves alone.** Every other byte: the partner keys, comments and blank lines in the frontmatter, and the body outside the block. A comment after one of its keys stays, also after the last item of a list. A comment between or after the earlier items of a list it owns is part of that list's text and goes when the run puts the list back in normal form. It writes `status: catalogued` when it creates a note and never touches `status` again, also when the key is gone.
- **It validates first.** The snapshot is checked with the rules of the roadmap repo's graph generator (`tool-discovery/generate_graph.py`). If one fails, the run names each problem and writes nothing.
- **It never deletes or moves a file.** A renamed tool changes `name`, `aliases` and the heading. A tool note whose id is not in the snapshot is listed and left as it is.
- **A note it cannot read safely is skipped.** That is a note without frontmatter, with frontmatter that is not valid YAML, with frontmatter that is not written one key to a line (a flow map in braces, indented keys, a key written with `?`), or without exactly one pair of fence comments in order. A note is also skipped if its frontmatter would not read as the same keys after the change. The run names it, writes the rest and exits with 1.
- **A second run changes no byte.**
- Exit code 0 means the vault's tool notes match the snapshot (or, with `--check`, that the listing was made), 1 means the run refused or skipped a note, 2 means the command was called wrongly.

Lists are written in block style with two-space indentation, which is what Obsidian's Properties editor writes. An empty list is `[]`. A value is quoted only when a YAML reader could take it for something other than text.

The tool note's frontmatter is declared once, in `engine/schema/tool-note.ts`. The engine reads the vault only through `engine/read/`.

## Layout

- `app/`: the Next.js app.
- `engine/`: the Markdown Engine. `engine/read/` is the read module: every read of the snapshot or the vault goes through it. `engine/schema/` holds the note schemas, `engine/note/` the text the generator writes, `engine/commands/` the commands, and `engine/cli.ts` runs them.
- `vault/`: the vault, there once `generate` has run. `vault/tools/` holds the tool notes.
- `matrix-snapshot/`: the committed snapshot.
- `tests/`: all tests. They build their own fixture roadmap checkout, snapshot and vault in a temp folder and never read another repo.
