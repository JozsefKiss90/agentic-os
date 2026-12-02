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

## The vault

`vault/` is generated from the snapshot and committed. It opens in Obsidian with no community plugin.

- `vault/index.md`: the tiers, and the roadmap commit of the snapshot. Nothing in it is time-based.
- `vault/tools/<id>.md`: one note per tool, named by the tool's matrix id.
- `vault/clusters/<id>.md`, `vault/tiers/<id>.md`, `vault/needs/<id>.md`: one note per cluster, tier and need. Their frontmatter is the generator's alone.
- `vault/notes/`: free notes, which the generator never writes. A note made in Obsidian lands here.
- `vault/.obsidian/app.json`: the only Obsidian settings committed, the ones the notes depend on: wikilinks on, new links by shortest path (the bare id), new notes in `notes/`. Everything else Obsidian writes there is ignored.

Write the vault, or bring it up to date after a new snapshot:

```
npm run generate -- --check
npm run generate
```

`--check` lists every note the run would create, and every note it would change with the keys that differ, and writes nothing. Then review the change and commit it. The command commits nothing.

- **What the generator owns.** Its frontmatter keys and the text between `<!-- generated:start -->` and `<!-- generated:end -->`. In a tool note the keys are `type`, `id`, `name`, `aliases`, `kind`, `tier`, `cluster`, `needs`, `used_by` and `decision_class`; in a cluster note `type`, `id`, `name`, `aliases` and `tier`; in a tier note `type`, `id`, `name` and `aliases`; in a need note those four and `home_cluster` and `phase`. A hand edit to any of these is put back by the next run.
- **What the blocks hold.** A tool note's block: a heading with the tool's name, its capability sentence, wikilinks to its tier, its cluster, its needs and the fellow members of each overlap group it is in, and a link to its repository if it has one. A cluster note lists its tools, a tier note its clusters, and a need note its tools in a table that marks the best fit. The index's block lists the tiers. No note holds a count of statuses.
- **Wikilinks.** A link is the bare id with the name as its alias: `[[0A|Model providers and hosted models]]`. Inside a table the pipe is escaped: `[[pr-agent\|PR-Agent]]`. A bracket, pipe or backslash in a name is shown as `(`, `)` or `/` in the alias, since an alias cannot spell them.
- **What it leaves alone.** Every other byte: the partner keys, comments and blank lines in the frontmatter, and the body outside the block, also in the index. A comment after one of its keys stays, also after the last item of a list. A comment between or after the earlier items of a list it owns is part of that list's text and goes when the run puts the list back in normal form. It writes `status: catalogued` when it creates a tool note and never touches `status` again, also when the key is gone.
- **It validates first.** The snapshot is checked with the rules of the roadmap repo's graph generator (`tool-discovery/generate_graph.py`). If one fails, the run names each problem and writes nothing.
- **It never deletes or moves a file.** A renamed tool changes `name`, `aliases`, the heading and the alias of every link to it. A tool moved between clusters changes its note and the two cluster notes, all in generated text. A note whose tool, cluster, tier or need is not in the snapshot is listed and left as it is.
- **A note it cannot read safely is skipped.** That is a note without frontmatter, with frontmatter that is not valid YAML, with frontmatter that is not written one key to a line (a flow map in braces, indented keys, a key written with `?`), or without exactly one pair of fence comments in order. A note is also skipped if its frontmatter would not read as the same keys after the change. The run names it, writes the rest and exits with 1.
- **A second run changes no byte.**
- Exit code 0 means the vault's generated notes match the snapshot (or, with `--check`, that the listing was made), 1 means the run refused or skipped a note, 2 means the command was called wrongly.

Lists are written in block style with two-space indentation, which is what Obsidian's Properties editor writes. An empty list is `[]`. A value is quoted only when a YAML reader could take it for something other than text.

Each note type's frontmatter is declared once: the tool note in `engine/schema/tool-note.ts`, the cluster, tier and need notes in `engine/schema/place-notes.ts`, and the free note in `engine/schema/free-note.ts`. The engine reads the vault only through `engine/read/`. A test checks that the committed vault is what `generate` makes of the committed snapshot, and that every note of it passes the round trip below.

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

## Promoting a tool

A partner moves a tool from catalogued to implemented with one command, and never types frontmatter:

```
npm run promote -- <id> --evidence path:/usr/local/bin/tool --attest -- tool --version
npm run promote -- <id> --evidence config:~/.mcp.json#tool --attest --probe port:8080 -- tool --help
```

- `--evidence` is the one pointer that makes the tool findable: `path:…`, `config:…` or `url:…`.
- Everything after `--` is the side-effect-free call, one argument per word. It is written as the `invoke` list and is never run.
- `--attest` says you have used the tool for real. It writes `usable_by` (your handle) and `usable_on` (today).
- A standing tool needs exactly one of `--probe` (`process:…`, `port:…`, `http:…` or `file:…`) and `--active-declared yes|no`; both or neither is refused. A triggered tool takes neither.
- The command writes `status`, `evidence`, `invoke`, `usable_by`, `usable_on`, the probe or declared activity and `moved_by`, `moved_on` and `moved_from` to the tool note, each in its normal-form position, by splicing into the frontmatter: every other byte stays. A probe or declared activity already on a standing tool's note and not given is removed, and the command says so. It appends one line to `vault/log.md` (`- <date> · [[<id>|<name>]] · catalogued → implemented · <handle> · <evidence>`), creating the log if there is none.
- It checks the shape of what it is given against the tool note schema. It does not check that the evidence resolves or that the call runs: that is the health check's, and until then the tool reads as "not checked".
- It refuses, names each missing or malformed key and writes nothing when a value is missing or malformed, when the tool is not catalogued (promoting a retired tool again is not supported yet), or when your git author email is not on the partner list. Exit code 0 means the move was written, 1 that it was refused, 2 that the command was called wrongly.
- Nothing is committed for you: review the change and commit it.
- The note and the log are written all or none: if the second file cannot be put in place, the first is put back.

**Presence.** Whether a tool is standing or triggered is derived from its kind's family in the snapshot's `vocabulary.json`, by the table in `engine/schema/presence.ts`: Platform or infrastructure, Model and MCP server are standing, every other family triggered, and the kinds App (self-hosted), Agent runtime and Messaging gateway are standing whatever their family. A `presence` key on the note overrides it. A kind with no family is refused until the note says.

**The partner list.** `engine/schema/partners.json` maps each partner's short handle to the git author emails that count as that partner, compared without regard to case. The command reads the email with `git var GIT_AUTHOR_IDENT` in the repo that holds the vault and records the handle, never the email. The list ships empty: add yourself before the first promotion.

```json
{ "version": 1, "partners": { "jo": ["jo@example.org"] } }
```

## Layout

- `app/`: the Next.js app.
- `engine/`: the Markdown Engine. `engine/read/` is the read module: every read of the snapshot or the vault goes through it. `engine/schema/` holds the note schemas, `engine/note/` the text the generator writes, `engine/translate/` the translate functions, `engine/commands/` the commands, and `engine/cli.ts` runs them. `engine/git.ts` runs git for a command, and `engine/write-files.ts` writes a command's files all or none.
- `vault/`: the generated vault, committed.
- `docs/adr/`: decisions that are hard to reverse.
- `matrix-snapshot/`: the committed snapshot.
- `tests/`: all tests. They build their own fixture roadmap checkout, snapshot and vault in a temp folder and never read another repo.
