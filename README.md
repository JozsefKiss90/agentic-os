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

## Layout

- `app/`: the Next.js app.
- `engine/`: the Markdown Engine. `engine/read/` is the read module, `engine/commands/` holds the commands, `engine/cli.ts` runs them.
- `matrix-snapshot/`: the committed snapshot.
- `tests/`: all tests. They build their own fixture roadmap checkout in a temp folder and never read another repo.
