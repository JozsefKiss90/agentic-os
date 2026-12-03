# Agentic OS

Home of the Markdown Engine and of Jarvis, its read-only page. Next.js 14, React 18, TypeScript, Tailwind 3, zod and Vitest, on Linux and Node 22. There is no database.

## Commands

Every command is run by hand. Nothing in this repo acts on its own: there are no watchers or scheduled runs, and the one hook, pre-commit, runs `typecheck` and `lint`, which write nothing.

```
npm install
npm run typecheck
npm test
npm run lint
npm run build
npm run test:browser
npm run check-tokens
npm run sync-tokens -- --from ../roadmap/DESIGN.md
npm run contrast
npm run accessibility
npm run screenshots
```

## The matrix snapshot

`matrix-snapshot/` is a committed copy of the five matrix inputs from the roadmap repo's `tool-discovery/` folder: `tool-matrix.csv`, `clusters.json`, `needs.json`, `overlaps.json` and `vocabulary.json`. `snapshot.json` records the roadmap commit they came from, that commit's date, and a checksum of each file.

Take a new snapshot from a roadmap checkout:

```
npm run sync-matrix -- --from ../roadmap
```

Then review the change and commit it. The command commits nothing.

- It refuses a checkout with uncommitted changes, including untracked files, and copies nothing. If your checkout is busy, use a clean worktree: `git -C ../roadmap worktree add --detach /tmp/roadmap-clean HEAD`.
- It refuses an incoming matrix that lacks the id of a tool whose note holds state (see "Pruning a note"), names each such note with what it holds, and copies nothing. A partner's work is never orphaned by a new snapshot.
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

- `spliceBodyEdit(source, body)` gives the note with its body replaced by `body`, splicing only the text that differs into the original source: the frontmatter and every byte outside the changed range stay as they were, and it says where the new text is. A closing `---` that ends the file gets a line break, in the note's own line ending, before a new body. It refuses an edit that would move where the body starts, such as a body starting with a `---` line in a note without frontmatter (the index), and a note whose first line is `---` but whose frontmatter is not closed. It is for the commands; no route and no Jarvis view calls it. `tests/body-splice.test.ts` holds the property.

One parse configuration serves the check, the rendering and the serialiser; see `docs/adr/0001-one-parse-configuration-serves-lint-rendering-and-serialising.md`. The proof is `tests/round-trip.property.test.ts`, which runs with a fixed seed. Run it deeper, or with another seed, before upgrading remark, rehype or the Obsidian plugin:

```
AGENTIC_OS_PROPERTY_RUNS=20000 AGENTIC_OS_PROPERTY_SEED=7 npx vitest run tests/round-trip.property.test.ts
```

The `obsidian-help` vault is a corpus the parse and the check must never crash on. It is not part of this repo, and its tests are skipped unless the folder is named:

```
git clone --depth 1 https://github.com/obsidianmd/obsidian-help /tmp/obsidian-help
AGENTIC_OS_OBSIDIAN_HELP_DIR=/tmp/obsidian-help npx vitest run tests/obsidian-help-corpus.test.ts
```

## Lint

```
npm run lint
```

`lint` answers "is the vault sound?" against the committed snapshot, for a partner and for continuous integration. It prints the snapshot's roadmap commit and grades what it reports. It writes nothing.

- **Errors** fail the run (exit 1):
  - a matrix row with no note, and a vault without its index;
  - a note the generator cannot read safely (see "A note it cannot read safely is skipped" above);
  - a note that fails its schema, including a note with no frontmatter or frontmatter that cannot be read, and a status without the keys it requires: an implemented tool needs `evidence`, `invoke`, `usable_by`, `usable_on` and the last-move keys (`moved_by`, `moved_on`, `moved_from`); a retired tool needs the last-move keys and `retired_reason`;
  - an unknown frontmatter key;
  - an id that two notes claim, by file name or by the `id` in their frontmatter, compared without regard to case;
  - a free note named like an id, the index or the move log (`log`), and two free notes whose names differ only in case;
  - a markdown file the vault layout does not have: at the root, anything but `index.md` and `log.md`; anywhere else, anything but a file directly inside `tools/`, `clusters/`, `tiers/`, `needs/` or `notes/` (folders are flat by note type; folders whose name starts with a dot, such as `.obsidian`, are passed over);
  - a construct outside the closed feature list, with its line and column;
  - a wikilink that resolves to nothing, with its line and column;
  - a `replaced_by` that names a tool the vault does not have, or the note's own id;
  - a line of the move log that was there at the merge base and has been changed or removed (see "The move log" below);
  - a note whose last-move keys (`moved_by`, `moved_on`, `moved_from`, and `status` as the move's target) disagree with its last line in the move log, a note with last-move keys and no line there, and a list item in the log that does not read as a move.
- **Findings** are advice (exit 0):
  - everything `generate --check` reports: an edit to a generated key or inside the generated block, and a note whose id is not in the snapshot, awaiting prune;
  - a tool that is implemented while its decision class says out of scope, unverified, reference or guarded (matched as whole words in the class, so "Reference / concept" and "Delay / guarded" count and "Unguarded" does not);
  - an alias that equals another note's id, apart from case;
  - a committed move whose commit author does not map to the handle on its line by the partner list (a move not committed yet is not checked);
  - a `probe` or `active_declared` on a triggered tool, by its `presence` override or else its kind family.
  - a note that passes its schema and is not in normal form (see "Normal form" below), with what is out of place and the `normalise` call that puts it right.
- **To do**: the number of "Core v1" tools still catalogued.

A wikilink resolves on its note part only, as Obsidian resolves it: by file name or by path inside the vault (`[[tools/agent-reach]]`), with or without `.md`, and without regard to case, to any note, free note, the index or the move log. A link to a heading is not checked past the note, and the alias is not checked, so a hand-written link that shows an old name is not reported. A link to a note the vault lacks is not reported on its own, since the missing note is.

A free note is any `.md` file directly in `vault/notes/` with `type: note` and a `title`. It is linted and its links resolved like any other note, and other notes may link to it.

**Against a roadmap checkout.** `npm run lint -- --roadmap ../roadmap` also prints the checkout's commit and reports, as findings, how far the snapshot and the tool state file are behind it. It reads the checkout's HEAD commit with git, not its working files, and writes nothing there.

- The snapshot is behind when a matrix input at that commit is not the file the snapshot took. The finding says how many commits it is behind, how many of them change the matrix inputs, and which files differ. Commits that leave the inputs alone are not reported. A snapshot whose commit is not in the checkout's history is reported as such.
- The tool state file (`tool-discovery/tool-state.json`) is behind when its entries are not what `export-state` would write from the vault now, or when it is missing while a tool holds state. The finding names each tool that differs. A file that differs only in its vault commit lists the same state and is not reported. A file lint cannot read is reported too.
- A `--roadmap` that is not a git checkout is a wrong call (exit 2).

When git cannot read the vault's repo (a broken config, or a repo git refuses as of dubious ownership), lint fails with git's reason (exit 1) instead of skipping the move log checks. A vault outside any git checkout is still linted without them.

Exit code 0 means no error, 1 means at least one error or a snapshot that fails matrix validation, 2 means the command was called wrongly (including a `--base` that names no commit).

**Pre-commit.** `npm install` points git at `.githooks/` (`git config core.hooksPath .githooks`, in the `prepare` script, which does nothing outside a git checkout). Its `pre-commit` runs `npm run typecheck` and then `npm run lint`: a type error or a lint error stops the commit, a finding does not. Continuous integration runs the same commands, with the tests and the browser checks.

The hook lints the working tree, not what is staged. A broken edit that is staged and then fixed in the working tree without `git add` is committed broken, and a broken file that is not staged stops an unrelated commit. Stage what you mean to commit, or run `git stash --keep-index` before committing; continuous integration lints the commit itself.

## Normal form

A note is in normal form when its keys are in the order its schema declares them, the generator's keys first and then the partners'; every list is in block style with two-space indentation, one item to a line, and an empty list is `[]`, which is what Obsidian's Properties editor writes; and every date (`usable_on`, `moved_on`) is written plain as `YYYY-MM-DD`. How an item or any other value is quoted is left as it is written. The generator's output is in normal form. The declaration is `engine/schema/normal-form.ts`.

An edit made in Obsidian can leave a note out of normal form, for instance a key added at the end or a date property quoted. Lint reports it as a finding. Put it back without typing:

```
npm run normalise
npm run normalise -- <id>
```

- With no id it lists every note that is not in normal form, with what is out of place, and writes nothing.
- With an id it puts that one note (a tool, cluster, tier, need or free note, matched without regard to case) into normal form by splicing into the frontmatter: a value written in another style has its text replaced (a list keeps each item's own text when it is on one line), and the fewest keys are moved, each with the comment after its value. Every other byte stays, comment lines between keys too; a comment on the key line of a list it rewrites (`aliases: # c`), or after any of its items but the last, goes, as it does when the generator puts a list back. The note's meaning (frontmatter values, tree shape, link targets) is unchanged, and a second run changes no byte.
- It refuses a note that fails its schema, since lint reports that as an error, and a note whose frontmatter is not written one key to a line. Exit code 0 means the note is in normal form (or the listing was made), 1 that it refused, 2 that it was called wrongly.
- Normal form covers the frontmatter only. The body of a note, and the move log, are not checked by it.
- Nothing is committed for you: review the change and commit it.

## Promoting a tool

A partner moves a tool from catalogued or retired to implemented with one command, and never types frontmatter:

```
npm run promote -- <id> --evidence path:/usr/local/bin/tool --attest -- tool --version
npm run promote -- <id> --evidence config:~/.mcp.json#tool --attest --probe port:8080 -- tool --help
```

- `--evidence` is the one pointer that makes the tool findable: `path:…`, `config:…` or `url:…`.
- Everything after `--` is the side-effect-free call, one argument per word. It is written as the `invoke` list and is never run.
- `--attest` says you have used the tool for real. It writes `usable_by` (your handle) and `usable_on` (today).
- A standing tool needs exactly one of `--probe` (`process:…`, `port:…`, `http:…` or `file:…`) and `--active-declared yes|no`; both or neither is refused. A triggered tool takes neither.
- The command writes `status`, `evidence`, `invoke`, `usable_by`, `usable_on`, the probe or declared activity and `moved_by`, `moved_on` and `moved_from` to the tool note, each in its normal-form position, by splicing into the frontmatter: every other byte stays. A probe or declared activity already on a standing tool's note and not given is removed, and the command says so. It appends one line to `vault/log.md` (``- <date> · [[<id>|<name>]] · catalogued → implemented · <handle> · `<evidence>` ``, the evidence in a code span), creating the log if there is none.
- It checks the shape of what it is given against the tool note schema. It does not check that the evidence resolves or that the call runs: that is the health check's, and until then the tool reads as "not checked".
- It refuses, names each missing or malformed key and writes nothing when a value is missing or malformed, when the tool is implemented already, or when your git author email is not on the partner list. Exit code 0 means the move was written, 1 that it was refused, 2 that the command was called wrongly.
- Nothing is committed for you: review the change and commit it.
- The note and the log are written all or none: if the second file cannot be put in place, the first is put back.

**Promoting a retired tool again** works the same way. The move is `retired → implemented`, and `retired_reason` and `replaced_by` leave the note; the move log keeps them.

**Presence.** Whether a tool is standing or triggered is derived from its kind's family in the snapshot's `vocabulary.json`, by the table in `engine/schema/presence.ts`: Platform or infrastructure, Model and MCP server are standing, every other family triggered, and the kinds App (self-hosted), Agent runtime and Messaging gateway are standing whatever their family. A `presence` key on the note overrides it; set it with the `presence` command below. A kind with no family is refused until the note says.

**The partner list.** `engine/schema/partners.json` maps each partner's short handle to the git author emails that count as that partner, compared without regard to case. The command reads the email with `git var GIT_AUTHOR_IDENT` in the repo that holds the vault and records the handle, never the email. The list ships empty: add yourself before the first promotion.

```json
{ "version": 1, "partners": { "jo": ["jo@example.org"] } }
```

## Retiring a tool

```
npm run retire -- <id> --reason "Superseded by the hosted service"
npm run retire -- <id> --reason "Replaced" --replaced-by <id of the replacing tool>
```

- It moves an implemented tool to retired. It writes `status`, `moved_by`, `moved_on`, `moved_from`, `retired_reason` and `replaced_by` by splice, and appends one line to the move log: ``- <date> · [[<id>|<name>]] · implemented → retired · <handle> · `<reason>` ``, the reason in a code span, ending with ` · replaced by [[<id>|<name>]]` when a replacing tool is given.
- `--reason` is required and on one line. `--replaced-by` must be the id of a tool the vault has, other than the tool itself, matched without regard to case.
- It refuses and writes nothing when a value is missing or malformed, when the tool is not implemented, or when your git author email is not on the partner list. Exit codes as for `promote`. Nothing is committed for you.
- No command returns a tool to catalogued: `promote` moves catalogued or retired to implemented, `retire` implemented to retired.

## Overriding a tool's presence

```
npm run presence -- <id> standing|triggered [--probe <probe> | --active-declared yes|no]
npm run presence -- <id> --clear [--probe <probe> | --active-declared yes|no]
```

Sets or clears the `presence` key on the tool note by splice, for a tool its kind family misjudges. It is not a move, so the move log gains no line. An implemented tool that becomes standing needs exactly one of a probe and a declared activity: give one, unless the note has one already. A tool that becomes triggered loses its probe and declared activity, and the command says so. If the snapshot's kind map cannot be read, `lint` judges only notes with a `presence` override and reports a finding that the rest went unjudged. Run with the value the note already holds, it changes no byte. It refuses as the moves do, also when your git author email is not on the partner list.

## The move log

`vault/log.md` holds one line per move, newest last, and is append-only.

- `.gitattributes` gives it a union merge, so two branches that each add a move merge without a conflict, both lines kept, in merge order.
- `lint` compares it with the log at a base commit: HEAD by default, so pre-commit catches a committed line edited in the working tree, or the merge base of HEAD and `--base <ref>`. Continuous integration runs `lint --base origin/<target branch>` on a pull request, and on a push `lint --base <the branch's head before the push>`, so every pushed commit is checked; when there is no such head (a new branch), it lints against HEAD.
- `lint` reads the commit author of each line with `git blame` and reports a move whose author is not the partner the line names.

## Pruning a note

A note whose tool, cluster, tier or need has left the snapshot is kept by `generate` and reported by lint until a partner prunes it:

```
npm run prune
npm run prune -- <id>
npm run prune -- <id> <id>
```

- **A note holds state** when it is a tool note whose status is not catalogued, a tool note with any partner key besides `status`, or any note whose body outside the generated block is not empty. A note that cannot be read safely counts as holding state. `engine/note/holds-state.ts` decides this once, for prune and for `sync-matrix`.
- `prune <id>` deletes the note with that id only when its id is not in the snapshot, it holds no state and no other note, free note, the index or the move log links to it (links resolve as lint resolves them). Otherwise it refuses, names every condition that fails, and deletes nothing.
- A removed cluster and its removed tool link to each other, so neither can go alone. Name both in one run (`prune beta 0B`): a link from a note pruned in the same run does not count. The run deletes all the notes it names or none: when a delete fails, the notes already deleted are written back. Should one of those not write back, the run fails (exit 1) and names it, and git can restore it.
- `prune` with no id lists every note that qualifies, with the notes it must go together with, and every other note outside the snapshot with the condition that keeps it. It deletes nothing.
- It writes nothing to the move log: a prune is not a move. Nothing is committed for you: review the change and commit it.
- Exit code 0 means the notes were deleted (or the listing was made), 1 that the run refused or failed, 2 that the command was called wrongly.

## The tool state file

The roadmap repo's graph generator refuses a matrix that lacks a tool whose note holds state (`tool-discovery/generate_graph.py`, the check `check_tool_state`). It learns which tools those are from the tool state file, which this repo writes:

```
npm run export-state -- --out ../roadmap/tool-discovery/tool-state.json
```

Then commit the file in the roadmap repo. Never edit it by hand.

```json
{
  "version": 1,
  "vault_commit": "<the last commit that changed vault/>",
  "matrix_commit": "<the roadmap commit of the matrix snapshot>",
  "tools": {
    "alpha": { "status": "implemented", "moved_on": "2026-12-02", "presence": "standing" },
    "beta": { "status": "retired", "moved_on": "2026-12-02", "presence": "triggered", "replaced_by": "alpha" }
  }
}
```

- One entry per tool that is not catalogued, keyed by id, in id order. Each holds `status`, `moved_on`, the effective presence (the note's `presence` override, else derived from the kind family) and `replaced_by` where a retired tool has one. Health and active readings, partner handles, `evidence`, `invoke` and `probe` are left out. Nothing is time-based.
- `vault_commit` is the last commit that changed `vault/`, so a commit elsewhere in this repo does not change the file.
- It refuses uncommitted changes in the vault, untracked files included, so the vault commit it records is true. It runs lint first, and on an error it names each one and writes nothing; a finding does not stop it. A tool whose presence is not known is refused until its note says.
- A second export changes no byte: a file whose bytes would not change is not written.
- The shape is add-only and declared in `engine/schema/tool-state.ts`. Its `version` is 1; the roadmap repo's guard stops on a version it cannot read and ignores keys it does not know.
- Exit code 0 means the file is written or was already current, 1 that the run refused, 2 that the command was called wrongly.

## JSON Schema

The note schemas, the tool state file's shape and the knowledge graph's shape (`engine/schema/graph.ts`) are exported as JSON Schema (draft 2020-12), for tools outside TypeScript, and committed in `engine/schema/json/`: `tool-note`, `cluster-note`, `tier-note`, `need-note`, `free-note`, `tool-state` and `knowledge-graph`, each `<name>.schema.json`. The zod schemas stay the single declaration. After changing one, write the export again and commit it:

```
npm run export-schemas
```

`tests/json-schema-export.test.ts` fails when the committed export is not what the schemas produce. The export covers what each key may hold; which keys a tool's status requires, and the checks that need the vault, are lint's.

## The read-only routes

Four GET routes give Jarvis the vault, and four more the lower row: Usage, the two skills routes and the brain store. They report and never change anything: no route writes a file, runs a command or calls anything that acts. Only the lower row's four read outside the repo, each only from the paths its settings name (see Settings below): Usage from the agent transcript folders (and Ollama's status on a loopback address), the skills routes from the skills folder, and the brain route from the brain store.

- `GET /api/notes/<id>`: one note by its id (its file name, matched as written or else without regard to case; a tool, cluster, tier, need or free note). The answer holds `path` (inside the vault), `type`, `frontmatter` as its schema reads it, and `html` from the translate functions, where a wikilink carries its target id, alias and heading as data attributes. An unknown id is answered 404 and a note that fails its schema 422, with the problems; never part of a note.
- `GET /api/summary`: `counts` of catalogued, implemented and retired for the vault, the same for every tier and cluster (`tiers`, `clusters`, in id order), `uncounted` (the tool notes that fail their schema, so have no status to count), `lint` (`grade`, the worst of `error`, `finding`, `to do` and `clean`, with the `errors`, `findings` and `toDo` counts) and the snapshot's `matrixCommit`. Lint runs in the same process, without its two git checks (the move log against a base commit and each move's commit author), which pre-commit and continuous integration run. A snapshot that cannot be read or fails matrix validation is answered 500.
- `GET /api/graph`: the Knowledge Visualizer's graph of the catalogue, in the shape `engine/schema/graph.ts` declares. `nodes`: every tier, cluster, tool and need of the snapshot and every free note, each by its bare matrix id or a free note's file name, with membership in a cluster or a tier as the fields `tier` and `cluster`, never as an edge. A tool's `status` and `presence` come from its note (`presence` from the kind family when the note sets none, `status` null when the note is missing or fails its schema), and `days` is whole days since its `moved_on`, null when catalogued. `edges`: the six cross-reference kinds, each with `from`, `to` and an `evidence` naming the column or note it came from: `serves` (tool to need, the `Needs` column, with `best_fit`), `overlaps` (tool to tool, one edge per pair of an overlap group, with `group`), `implements` (tool to cluster, the `Implements cluster` column), `home` (need to its home cluster), `replaces` (from the tool named in `replaced_by` to the tool whose note names it) and `link` (note to note, one per pair, for a wikilink outside the generated block; a wikilink inside it makes none). `clusterRelations` and `tierRelations`: the cross-references with one end in each of two clusters, counted per kind, and the same summed between tiers, computed from the edges and never stored. `unlinked`: the number of tools with no cross-reference. Every node also has `authority` (PageRank), `betweenness` and `articulation` (whether removing it splits the graph), computed with FounderOS's own code (`engine/graph/metrics.ts`, kept with its MIT notice) over every node but the tiers, whatever a tool's status, and over the six cross-references only, undirected and unweighted, each pair of nodes once. They describe the shape of the catalogue, so a promote does not change them. A tier gets 0, 0 and false. `similar`: pairs of tools whose capability sentences share distinctive vocabulary, by TF-IDF cosine (FounderOS's code, `engine/graph/similarity.ts`), each with `from` and `to` in id order, `weight` (the cosine) and an `evidence` naming the shared terms, strongest first. A `similar` pair is not a cross-reference: it is returned apart from `edges`, enters no metric and no relation, and is off in the drawing by default. Its thresholds are in `engine/graph/settings.ts`, and their first run against the real catalogue is recorded in `docs/similar-first-run.md`. `stackFindings`: what the stack lacks or doubles up on, apart from the lint grade. There is one finding per rule that holds and none for a rule that does not. Each has its `rule`, `severity`, `targets` (each with the `ids` it is about and the `evidence` that made it a target), `fixedBy` (`promote`, `retire` or `matrix`) and a `fix` sentence:

  | Rule | Targets | Severity | Fixed by |
  |---|---|---|---|
  | `uncovered-need` | each need no implemented tool serves | high | a promote, or a `Needs` cell in the matrix |
  | `single-tool-need` | each need exactly one implemented tool serves | medium | a promote |
  | `running-duplicates` | each overlap group with two or more implemented tools, as those tools | medium | a retire |
  | `bridge` | the articulation points of highest betweenness, ties in id order, 12 at most (a setting) | low | the matrix |
  | `possible-overlap` | each `similar` pair whose weight is above 0.62 and whose tools share no overlap group | low | an overlap group in the matrix |

  The 0.62 is a second threshold the spec does not name: FounderOS's duplicate cut-off, held as `possibleOverlapAbove` in `engine/graph/settings.ts` beside the `similar` thresholds and kept until the owner confirms it. Numbers in a target's `evidence` are rounded down to two places, so a pair just above the cut-off reads 0.62. A tool is implemented when its note's `status` says so. Findings are sorted by severity, then by number of targets (most first), then in the order of the table. On day one every need is uncovered, so the first finding lists them all.

  Every node also has `degree`: the other nodes it shares a cross-reference with, each counted once however many cross-references join them, over the same graph as the metrics (undirected, no loops, `similar` pairs left out); a tier gets 0. The Ranking section reads it.

  Each id is returned once: a free note named like a matrix id, apart from case, is left out, as lint reports it as an error. A vocabulary that cannot be read gives no kind family, so `presence` comes from the notes alone. One registry, `engine/graph/registry.ts`, holds every node and edge kind's label, colour slot, shape, hint, draw order, whether it enters the metrics and whether it is drawn by default, and beside it `NODE_KIND_MAP_FRAGMENT`, how the framework map is focused on a node of each kind; the node kinds' colours and shapes were chosen in the design direction for Jarvis (`docs/design/jarvis-direction.md`), and the edge kinds' colours are still the kit's chart series. A snapshot that cannot be read or fails matrix validation is answered 500.
- `GET /api/timeline`: the moves of the move log counted per month and stacked by tier, for the Timeline section: `{ tiers, months: [{ month, total, counts }], moves, unreadable }`. `tiers` is every tier of the snapshot in id order, with a last entry of id and name null when a move's tool is not in the matrix; `months` is every month (`YYYY-MM`) from the first move's to the last's, a month with no move included, each with its `total` and its `counts` per tier in the order of `tiers`, and empty when the log has no move; `moves` is the moves counted and `unreadable` the list items of the log that do not read as a move. It reads `vault/log.md` and the snapshot through the read module. A snapshot that cannot be read or fails matrix validation is answered 500.
- `GET /api/usage`: token burn for the Usage panel, from this machine's agent transcripts, over `?range=7` (the default) or `?range=30` days: `{ range, machine, sources, state, message, plans, totalBurn, topBurner, lanes, readAt, footnote }`. `plans` is Claude, ChatGPT / Codex and Ollama, each with `burn`, `days`, `byModel` and `machines`; a plan no source reported has `reported: false` and `burn: null`, never 0, with a `reason`. Burn is input + output + cache writes; cache reads are not counted. Ollama keeps no token counts, so it is always "not reported", and `sources.ollama` gives its status from a GET of `/api/ps`, asked only on a loopback address. `lanes` sorts this machine's burn into interactive sessions, subagents (lines marked `isSidechain`, workflow agents included), headless and SDK runs (an `sdk` entrypoint) and the claude-mem memory observer (a working folder under `~/.claude-mem/observer-sessions/`). A missing transcript folder is answered 200 with `found: false` for it in `sources`; `state` is `read` when at least one folder was found and `missing` when none was, with a `message` naming the folders, as the brain route says a store is missing. The parsers, the incremental reader and the summary are adapted from FounderOS (`engine/read/agent-transcripts.ts`, with its MIT notice and what changed in its header); the answer is `engine/routes/usage.ts`. It does not go through the read module: it keeps a 60-second cache, serves the last reading while one refresh runs behind it, and reads each transcript from where the last read stopped, so a request costs a stat.

- `GET /api/brain`: the radial of the brain observatory's markdown store, the folder `AGENTIC_OS_BRAIN_STORE` names (a relative path is taken from the working folder). The setting has no default, since which store it should be is not settled. `state` says what was found: `not-configured` with the `setting` to set, `missing` with the `store` path when there is no folder there, `empty` when the folder holds no markdown, and `read` with the radial: `totalPages`, `totalChunks`, `wikilinks`, `clusters` (the top-level folders by page count, a page at the root in `(root)`, past seven the rest folded into `misc`), `pages` (each with its cluster, display name, title, chunks, words, whole days since it changed counted to `AGENTIC_OS_TODAY` or today, year, excerpt, links and context health), `links` (index pairs of resolved wikilinks), `freshPct`, `stalePct` and `years`. None of these is an error. Folders whose name starts with a dot are passed over, and the reader follows no symbolic link, so it reads nothing outside the store. It is built on each request, with no cache.

The vault's four are built in memory on request through the read module and kept by its cache (`engine/read/cache.ts`) until the snapshot's matrix commit, the vault's file count or the newest modification time of its files moves. Folders whose name starts with a dot are passed over. A file renamed inside the vault with no other change is not seen until something else changes. The handlers in `app/api/` are thin wrappers over `engine/routes/`.

Two more GET routes give the skills catalogue the skills installed on this machine (`engine/routes/skills.ts` the answers and `engine/read/skills-folder.ts` the reader, the read half of FounderOS's catalogue, adapted, each with its MIT notice and what changed in its header). They read outside the repo, from the skills folder only (`AGENTIC_OS_SKILLS_DIR`, default `~/.claude/skills`), on every request, and never write:

- `GET /api/skills`: `{ state: 'read', folder, skills: [{ id, name, group, description }] }`. A skill is a folder (or a link to one) holding a `SKILL.md`; `id` is the folder's name, `name` and `description` come from the frontmatter (`name` falls back to the id). The group is the skill's `GROUP` file when it has one; else the first word of its folder name before a hyphen, when another skill without a `GROUP` file shares it (`writing-beats` and `writing-shape` are `writing`); else `Ungrouped`. Skills are sorted by group, `Ungrouped` last, then by name. A missing or unreadable folder is answered 200 with `{ state: 'missing', folder, reason }`, the `reason` naming the folder and the variable, as the brain route says a store is missing.
- `GET /api/skills/<id>`: one skill as the listing gives it, with `text`, its whole `SKILL.md`. Only an id the listing gives is read, and the file read is the one the listing found, so no path is made from the request: any other id (`..`, `../x`, `tdd/SKILL.md`, an absolute path, a frontmatter name) is answered 404, as is any id when the folder is missing.

## Jarvis

Jarvis is the repo's root page. It is built from the G kit alone and wears the Obelisk tokens (ADR 0005 in the roadmap repo). It lays out the seven regions of the reference grid at 1440 px: the top strip, the section tabs, the focus panel, the centre, the stack findings, the lower row (Usage, the skills catalogue, the brain observatory) and the eight tier cards. Every region and every section is built.

The three columns hold from 1280 px up. From 1279 px down to 1024 px the page has two columns (`app/jarvis.css`, as the design direction decided in `docs/design/jarvis-direction.md`): the focus panel above the stack findings on the left, 300 px wide and sharing the centre's height, and the centre filling the right. In the lower row Usage and the skills catalogue sit side by side, and the brain observatory takes a full-width row under them, above the tier cards. The DOM order, and so the reading and tab order, is the same at both widths. There is no layout below 1024 px.

The page reads its routes when it opens, again when the window regains focus and every minute, with no watcher (`components/g/jarvis/polled-route.ts`): every reader of a route shares one store, so a poll is one request however many parts of the page read the answer. A newer read supersedes an older one still on its way, and a read that fails keeps the last answer shown with a quiet note that it could not be refreshed; only a first read that fails shows the error. The lower row's three panels say these things the same way through one part, `components/g/jarvis/PolledScroller.tsx`, which also holds each answer in a box that scrolls inside the short lower row and is a tab stop, so the keyboard can scroll it.

- **The top strip** (`components/g/jarvis/TopStrip.tsx`) gives the catalogued, implemented and retired counts and the lint grade (errors, findings and to-dos) from `GET /api/summary`, the uncovered needs and the unlinked tools from `GET /api/graph`, and the snapshot's matrix commit. The uncovered needs are the targets of the graph route's `uncovered-need` stack finding, 0 when it reports none, so the strip and the findings never disagree. The in-attention slot reads "not checked" until a health-check route exists. The numbers are derived once, in `components/g/jarvis/strip-numbers.ts`.
- **The tier cards** (`components/g/jarvis/TierCards.tsx`) are eight, T0 to T7, each with its tier's counts from the summary. A click anywhere on a card, or Enter or Space on its heading, focuses the tier through the page state; a tier the snapshot lacks shows zero counts and offers nothing to click. No attention mark is drawn until live readings exist.
- **The stack findings** panel (`components/g/jarvis/FindingsPanel.tsx`) shows the top five of the graph route's stack findings, each with its severity, rule and target count, and links to the Stack findings section (`FindingsSection.tsx`), which lists every finding with all its targets, the rule it holds and how it is fixed. A click or Enter on a target focuses it. Both are worded apart from lint's findings and read one pure view, `components/g/jarvis/findings-view.ts`, ordered by severity, then targets, then the rule table. On day one the first finding lists every need.
- **The Matrix section** (`components/g/jarvis/MatrixSection.tsx`, with the grid in `cluster-matrix.ts`) draws the graph route's cluster relations as a cluster-by-cluster grid: the most connected clusters inline, as many as a setting says, and every cluster in a full-screen view on the kit's sheet, opened from its button and closed with Escape. A cell gives the relation's total and its non-zero counts per kind with the kind registry's label and colour; the diagonal is the cluster itself. A row or column label focuses its cluster and closes the full-screen view.
- **The Timeline section** (`components/g/jarvis/TimelineSection.tsx`, with the drawing in `timeline-chart.ts`) draws `GET /api/timeline` as a bar per month stacked by tier, every month from the first move to the last, and gives the same counts in a table under the chart. A move of a tool the matrix lacks is counted under no tier, and a line that does not read as a move is counted apart. When the log is empty it says plainly that there are no moves yet.
- **The Usage panel** (`components/g/jarvis/UsagePanel.tsx`), in the lower row, gives the burn of the last seven days from `GET /api/usage`: the total, a bar list of each reported plan's burn, each plan no source reported as "Not reported" with the reason and no bar, Ollama's status, and bar lists per model, per machine and per lane, as the design direction's item 7 says counted lists are drawn. When no transcript folder is found it says so plainly and names the folders it looked in.
- **The Ranking section** (`components/g/jarvis/RankingSection.tsx`, with the rows and the sort in `ranking-rows.ts`) is a table of every node of the graph route with its kind, tier, cluster, status, degree, authority, betweenness and days since its last move, the degree as the route gives it and days empty for a catalogued tool. A column heading sorts on a click, or on Enter or Space, and again the other way: numbers highest first and text A to Z, an empty value last whichever way, a tie broken by name and then id, with `aria-sort` on the heading and a status line that reads the sort out. The rows are one tab stop: the arrows move between them, Home and End go to the first and the last, and Enter or Space focuses the node, as a click on its row does.
- **The skills catalogue** (`components/g/jarvis/SkillsCatalogue.tsx`, adapted from FounderOS's `SkillsG.tsx`) lists `GET /api/skills` by group, each skill with its description, says how many skills and groups it read from which folder, and gives the skills per group as a bar list. A click or Enter on a skill opens its whole `SKILL.md` from `GET /api/skills/<id>` in the kit's drawer, read-only, as plain text with its lines kept (never as HTML); Escape or the close button closes it and the keyboard goes back to the skill. The open skill is local state, not in the address. A missing folder is said in the panel, with the folder and the variable. The listing is polled as every route is, and scrolls in the lower row's tab-stop box like Usage and the brain observatory.
- **The brain observatory** (`components/g/jarvis/BrainPanel.tsx`, with the ring in `BrainRadial.tsx` and its geometry in `brain-ring.ts`) draws `GET /api/brain` in the lower row: a ring of the store's folders, each in one of the ring's own colours (`RING_COLOURS` in `design/jarvis-tokens.ts`, none a decision-class colour or Signal Mint) with a spoke per page (its length the page's size, a bar its context health), the folders' legend beside it, and under it what was picked and the store's path. The ring is one tab stop; the arrow keys move between folders and pages, Home and End go to the first and last, and Enter, Space or a click picks one, read out in words. Not configured, missing and empty are each said plainly. The ring, the radial's data and the store's reader are adapted from FounderOS's gbrain connector (`THIRD-PARTY-NOTICES.md`); its `/brain` page, its dock, which writes, and its search are left behind, and its two demo-mode helpers (`isFilming` and `demoContextHealth`, from `lib/demo-mode`) are replaced by those plain answers.
- **The Network section** draws the graph from `GET /api/graph` as a nested radial (`components/g/jarvis/Galaxy.tsx`, with the layout in `galaxy-layout.ts`): a wedge per tier in id order, divided into an arc per cluster, and a ninth wedge for free notes, drawn even when it is empty. Every tool is a star whatever its status, placed in its cluster's arc, nearer the centre and larger for more authority. A catalogued star is small and faint (scaled down from the size its authority gives), a retired star faint; implemented is a ring drawn over the star and retired a cross. A need sits in an inner band of its home cluster's arc, hollow when no implemented tool serves it and filled when one does. A cluster is a square at the outer edge of its arc and a tier is its wedge and label. Ribbons join clusters that share cross-references, thicker for more, from the route's `clusterRelations`. The kit's Jarvis folder reads the kind registry (`engine/graph/registry.ts`) at runtime, as the one-registry rule needs: every node's mark, a star included, is drawn as its kind's registry shape (`components/g/jarvis/kinds.ts`), so a shape changed there moves every node of that kind, and a tier's shape is its wedge. The status marks over a star are the registry's too (`STATUS_MARK_REGISTRY`): implemented and retired are drawn, and attention, active and idle are defined and wait for the live readings. The kinds' shapes and colours and the status marks were chosen in the design loop's direction stage (`docs/design/jarvis-direction.md`): each kind differs by shape and colour, and none takes a decision-class colour. A focused node keeps the radial: its two-hop neighbourhood over the six cross-references is drawn with its edges, at most 90 nodes a hop, and the rest is dimmed. A tier has no edges, so a focused tier is outlined instead; a tier is focused from its label, not its wedge. The graph is polled as every route is (`GRAPH_POLL_MS` in `components/g/jarvis/use-graph.ts`), so a read that fails keeps the last graph drawn.
- **The focus panel** (`components/g/jarvis/FocusPanel.tsx`) takes a node id and reads the rest from the graph: kind, name, id, tier and cluster; for a tool its status, presence, best fit, decision class, days since the last move, and active and health, which read "not checked"; for a cluster or a tier its catalogued, implemented and retired tools, its needs, and "not checked" in attention; for a need whether it is covered and its serving tools, best fit marked, each a button that focuses it; for a free note its kind, name and id, since its path and text belong to the opened note. Whether a need is covered is computed once (`components/g/jarvis/graph-facts.ts`) for both the galaxy and the panel. Empty, it says what to click. The three axes are derived once, in `components/g/jarvis/reading.ts`: `reading()` is the spec's shape, and `readingsOf()` returns the values, which the panel words in one place. While no health-check route exists the page passes no live readings, so health and active read "not checked" and no attention, active or idle mark is drawn. The route's readings, passed as `live`, switch all of it on. Under its readings, the panel's `actions` slot holds "Open note" and "Show in framework map" (`components/g/jarvis/FocusActions.tsx`); a free note has no map link.
- **Every node is a button.** The galaxy is one stop in the tab order; the arrow keys move between its nodes (each tier, then each of its clusters with its tools and needs, then the free notes), Home and End go to the first and the last, and Enter or Space focuses the node. A click does the same.
- **The page state is in the address**, in `components/g/jarvis/page-state.ts`: `section` (`network`, `matrix`, `timeline`, `ranking` or `findings`, left out for Network) `focus` (a node id) and `note` (the id of the note open in the centre), with the heading an opened note is at as the fragment. `usePageState()` returns the state and a `change(partial, mode, fragment)` function; every parameter is declared once in its `PARAMS`. A change pushes a history entry, so the back button steps back through sections, focus and opened notes; a correction replaces the entry instead. An unknown section falls back to Network and is taken out of the address. An unknown focus is taken out of the address once the graph has answered, and the focus panel says it was not found until the page state moves on: another section, another focus, or a step back or forward. A note the vault lacks is taken out of the address, and the centre says it was not found.
- **Jarvis's own parts of the kit** are in `components/g/jarvis/`: the panel every region uses, the workspace that holds the tabs, the focus panel and the centre, and the parts above. Four of them come from FounderOS and say so in their header: `useSvgCamera.ts` (copied), `galaxy-layout.ts` and `Galaxy.tsx` (adapted from the Knowledge Visualizer's radial layout, hop walk and canvas) and `SkillsCatalogue.tsx` (adapted from the skills page). The galaxy's camera leans toward the cursor and holds still under reduced motion; the wheel scrolls the page.

- **The G kit** is copied from FounderOS commit `e26392c` (MIT): `components/g/`, `components/ui/` and `lib/`, the kit's CSS cut from FounderOS's global stylesheet into `app/g-kit.css` and `app/g-kit-base.css`, `tailwind.config.ts` and the Geist fonts in `app/fonts/`. Each copied file says so in its header, and `THIRD-PARTY-NOTICES.md` holds the licences. The copies are kept as copied, so a FounderOS G page fits in without rework; a part the kit lacks is added to the kit. Nothing in `app/` outside `app/api/` imports a component from anywhere else, and there is no three.js (`tests/jarvis-imports.test.ts`).
- **The kit's CSS applies only under `data-ui="glados"` on `<html>`**, which `app/layout.tsx` sets, with `data-accent="obelisk"` and `data-mode="dark"`.
- **The look is changed in one file**, `design/obelisk-palette.ts`: it maps each of the kit's palette, shape and type slots to an Obelisk token, and the layout puts the result on the page. It also holds the galaxy's look (`GALAXY_LOOK`: how faint and how small a catalogued star is, how dim a node outside the focused neighbourhood is, the wedge fills and the dash patterns), `slotColour()`, which turns a registry colour slot into a CSS colour, `MARK_LOOK`, the status marks' size and place, and the Timeline's tier colours (`TIMELINE_LOOK` and `timelineTierColour()`: tier column N takes the kit's chart series N, and the moves under no tier are dim). Jarvis's own colours, which the Obelisk lacks (the five node kinds, the attention mark and the brain ring's six folder colours), are in `design/jarvis-tokens.ts`; the palette puts them on the page as `--jv-kind-<kind>`, `--jv-mark-<mark>` and `--jv-ring-<n>` (`ringColour()`), and `check-tokens` leaves them alone because they are not in `DESIGN.md`. The series and categorical chart colours, and so the edges, the ribbons and the Timeline's colours, are still placeholders (finding F1 of the first design pass).
- **The tokens** are a copy of the front matter of the roadmap repo's `DESIGN.md`, in `design/obelisk-tokens.json`, with the roadmap commit that last changed `DESIGN.md`. Never edit it by hand. `npm run sync-tokens -- --from ../roadmap/DESIGN.md` takes a new copy; it refuses a `DESIGN.md` outside a git checkout or with uncommitted changes, so the recorded commit is the one the tokens came from, and it changes nothing when the copy is already current. `npm run check-tokens` compares the copy with `../roadmap/DESIGN.md` (or the file `AGENTIC_OS_DESIGN_MD` names), names each token that differs and fails. It writes nothing. Both are engine commands (`engine/commands/tokens.ts`), and the comparison lives there, so the YAML parser stays out of the page. `npm test` also compares the committed copy with `DESIGN.md`, but only when `AGENTIC_OS_DESIGN_MD` names it: the roadmap repo is not part of this checkout or of CI, so otherwise the test is skipped, and its title says why.
- **Type checking.** The copied kit was written without `noUncheckedIndexedAccess`, so `tsconfig.json` leaves it off and `tsconfig.strict.json` turns it on for `engine/`, `tests/`, `app/api/`, `design/` and Jarvis's own parts in `components/g/jarvis/`, except `FocusPanel.tsx`, `FocusActions.tsx`, `NoteView.tsx`, `Panel.tsx`, `Workspace.tsx`, `TopStrip.tsx`, `TierCards.tsx`, `FindingsPanel.tsx`, `FindingsSection.tsx`, `MatrixSection.tsx`, `TimelineSection.tsx`, `UsagePanel.tsx`, `SkillsCatalogue.tsx`, `BrainPanel.tsx` and `PolledScroller.tsx`, which import copied kit components that a strict check would take in with them. `npm run typecheck` runs both, and so do the pre-commit hook and continuous integration. Anything that runs plain `tsc`, `next build` or an editor reads only `tsconfig.json`, so it does not apply the flag: run `npm run typecheck`. `app/page.tsx` and `app/layout.tsx` are not checked strictly, because they import the kit and a strict check would take the kit in with them.

- **The opened note.** "Open note" in the focus panel puts the node's note in the centre in place of the section (`components/g/jarvis/NoteView.tsx`): the note route's frontmatter as a key–value list, then its rendered body, with a back link to the section and "Open in Obsidian" above it. Opening a note pushes a history entry, so the back link and the browser's back button both return to the section, and a section tab closes the note. A wikilink opens its note in the same place and focuses it, by the note's own id whatever capitals the link used; a wikilink to a note the vault lacks says so and leaves the partner on the note being read. A link to a heading scrolls to that heading; to a heading of another note it opens that note at the heading, which the address keeps as its fragment (`?note=Guide&focus=Guide#Deep%20end`), so a new tab, a reload and the back and forward buttons keep it. A note that fails its schema shows lint's lines for it (`<vault path>: <problem>`) instead of the note, and an unknown id in the address is dropped with a "not found" message. When the note closes, the keyboard goes back to "Open note", or else to the centre. The note view holds no page state: the workspace gives it the note and heading and acts on its callbacks. It draws the route's HTML as it comes, which is safe because the translate pipeline renders no raw HTML and gives a link an address only for http, https, mailto or a place in the vault (`tests/routes.test.ts` pins this at the note route).
- **Settings.** Two kinds, each overridden by an environment variable (a blank value counts as unset, so the default holds; `envSetting()` in `engine/core/setting.ts` reads every one).

  The page's settings live in `components/g/jarvis/settings.ts` and are read on the server when the page is served, then handed to the client components, so a change needs a restart, not a rebuild:

  | Setting | Variable | Default |
  |---|---|---|
  | The Obsidian vault name in `obsidian://open?vault=<vault>&file=<vault path>` | `AGENTIC_OS_OBSIDIAN_VAULT` | `vault` |
  | The published framework map's address, for "Show in framework map" | `AGENTIC_OS_FRAMEWORK_MAP_URL` | `https://jozsefkiss90.github.io/roadmap/framework-map.html` |
  | How many clusters the Matrix section shows inline: the N most connected; the full-screen view shows them all | `AGENTIC_OS_MATRIX_INLINE_CLUSTERS` | `12` |

  The routes' source paths are the only places a route reads outside the repo. Each is read by its route on every request, never by the page, so a change needs neither a restart nor a rebuild, and each lives beside the route that reads it:

  | Setting | Variable | Default | Where |
  |---|---|---|---|
  | Claude Code's transcripts, for Usage | `AGENTIC_OS_CLAUDE_PROJECTS_DIR` | `~/.claude/projects` | `usageSettings()` in `engine/routes/usage.ts` |
  | Codex's sessions, for Usage | `AGENTIC_OS_CODEX_SESSIONS_DIR` | `~/.codex/sessions` | `usageSettings()` in `engine/routes/usage.ts` |
  | Ollama's address, for Usage, asked only when it is loopback | `AGENTIC_OS_OLLAMA_URL` | `http://127.0.0.1:11434` | `usageSettings()` in `engine/routes/usage.ts` |
  | The name this machine is shown under in Usage | `AGENTIC_OS_USAGE_MACHINE` | the host name | `usageSettings()` in `engine/routes/usage.ts` |
  | The folder the skills catalogue lists | `AGENTIC_OS_SKILLS_DIR` | `~/.claude/skills` | `skillsDir()` in `engine/routes/skills.ts` |
  | The brain observatory's markdown store | `AGENTIC_OS_BRAIN_STORE` | none: not configured | `brainStoreDir()` in `engine/brain/settings.ts` |

  The page's settings throw when read in the browser, where the environment is empty. The map link adds the fragment the map already reads, each id encoded (`NODE_KIND_MAP_FRAGMENT` in `engine/graph/registry.ts`, read by `components/g/jarvis/links.ts`): `#tier=<id>`, `#cluster=<id>`, `#cluster=<cluster>&select=tool:<id>` for a tool, `#select=<id>&lens=need&need=<id>` for a need, and no link for a free note.

### The design loop's checks

Jarvis's look changes through the design loop in `docs/agents/design-loop.md`. Its checks: `npm run contrast` measures every row of `design/jarvis-contrast-rows.ts` against the token values (text at 4.5:1, a mark at 3:1, and a reason for a row with no minimum) and fails on a shortfall or on one of Jarvis's own colours with no row, and `tests/contrast.test.ts` runs the same in `npm test`; `tests/jarvis-kinds.test.ts` holds the kinds and the status marks to the spec's rules; `npm run accessibility` builds and runs only the Alfa audits of the browser checks. `npm run screenshots` builds, serves the two browser fixtures as the browser checks do and saves a full-page capture of every named view (`tests/browser/screenshot-states.ts`: a page state in the address, at 1440 and 1024 px) into `screenshots/jarvis/`, which is not committed, or `JARVIS_SCREENSHOTS_DIR`; it fails on a console error or a page wider than the window. Its config is `playwright.screenshots.config.ts`, and its spec, `tests/browser/screenshots.shots.ts`, is not one of the browser checks.

### Browser checks

`npm run test:browser` builds the app, serves it twice with `next start` (`tests/browser/serve-fixture.ts`), each against a fixture in a temp folder (`tests/browser/fixtures.ts`), and runs the Playwright specs in `tests/browser/` with reduced motion, each at 1440 by 900 and at 1024 by 768. The fixture vault, on `JARVIS_TEST_PORT` (3124 by default), has a small snapshot of five tools, two needs, three clusters and two tiers, with one tool implemented, one retired and a free note (beta promoted on 2026-10-07 and retired on the fixture's today, 2026-12-02, and gamma promoted on 2026-12-01, so the Timeline has moves in October and December with an empty month between and the Ranking's days differ), and three more free notes for the opened note (`tests/browser/fixture-notes.ts`: one with wikilinks to a tool, once in capitals, to a heading of its own, to a heading of a third note and to a missing note, the third note, and one that fails its schema; and a hand-written part below delta's generated block); its server runs with settings that are not the defaults and a fixture skills folder of three skills in two groups (`tests/browser/fixture-skills.ts`), one with a line that looks like HTML, and a small brain store (`tests/browser/fixture-brain.ts`); the day-one vault, on `JARVIS_TEST_DAY_ONE_PORT` (that port plus 1000 by default), is generated from the same snapshot and left as generated, with its skills folder pointed at one that does not exist and no brain store. The `vault` project runs every spec but the `*day-one.spec.ts` ones against the first, and the `day-one` project runs those against the second, both at 1440 px; `vault-1024` and `day-one-1024` run the same specs against the same servers at 1024 px (`playwright.config.ts`). A spec never reaches the other server by its port; one that checks placement reads the width from the page's viewport. Run one width with `--project`, for example `npx playwright test --project vault-1024 --project day-one-1024` after a build. They check that the seven regions are present and placed as the Jarvis spec's layout table says at 1440 px and in the two columns at 1024 px, the brain observatory there as wide as Usage and the skills catalogue together, between them and the tier cards, that the page is never wider than the window, that at 1440 by 900 the page scrolls a little with the lower row and the tier cards below the first screen, and at 1024 by 768 the focus panel and the centre start on the first screen, that every control is reachable by keyboard with focus visible, that the galaxy draws every node of the graph route with each kind in its own shape, the catalogued stars dimmed and the status marks over them, that a click on a star, a need, a cluster mark or a tier label fills the focus panel, that a focused node's neighbourhood is drawn with its edges and the rest dimmed, that the section and the focus survive a reload and the back button, that an unknown section or focus is dropped and the "not found" message goes once the page moves on, that a failed refresh keeps the galaxy, the opened note (`jarvis-note.spec.ts`: the click path from a star to "Open note", a wikilink and back to the section, the note surviving a reload, a heading link in the same note and in another, the hand-written part after the generated block, lint's own lines for a failing note, an unknown note and a wikilink to a missing one, a wikilink in other capitals, the keyboard returning to "Open note" when the note closes, a wikilink staying a link the keyboard reaches when the page reads its routes again, the Obsidian link's vault path and the framework map's fragment for each focusable kind), that one tab stop reaches the galaxy and every node can be reached and focused from the keyboard, on day one too, that the top strip and the tier cards match the summary and graph routes and change on focus and on the interval while the page reads only with GET, that the stack findings panel and section match the graph route's findings and a target focuses from a click and the keyboard, that the Matrix grid, its cells, its full-screen view and its label focus work by mouse and keyboard, that the Timeline's bars and table match the timeline route and day one says there are no moves yet, that the Ranking holds every node and sorts each column both ways with empty values last, its rows one tab stop, that each section survives a reload, that the skills catalogue lists the fixture skills by group, opens one from the keyboard as text and closes it, and says on day one that the folder is missing, that the Usage panel matches the usage route on fixture transcripts (`tests/fixture-usage.ts`, served with the fixture vault) and says plainly that no source was found on day one, whose server points it at folders that do not exist, with Ollama asked on a closed loopback port, that the brain observatory draws the brain route's radial, its ring one tab stop picked by click or keyboard, and says it is not configured on day one, and that Siteimprove Alfa finds nothing on the page, on day one too. Vitest does not run them; continuous integration does, so accessibility is checked by the build. Install the browser once with `npx playwright install chromium`.

The audit holds the page to WCAG 2.2 A and AA: it runs every Alfa rule except those whose requirements are all AAA success criteria (`tests/browser/jarvis.ts`), such as enhanced contrast (7:1) and enhanced target size (44 px for every control, which a galaxy of hundreds of stars cannot meet). A rule that also checks an A or AA criterion, or a best practice with no level, is kept, and the test checks which rules were left out.

Alfa's DOM reader cannot read CSS `@container` rules and drops the whole stylesheet when it meets one. The Alfa test deletes the kit's six container rules from the live page first (none applies to the page at 1440 or 1024 px) and checks that it found exactly those six.

## Layout

- `app/`: the Next.js app: Jarvis's page and the read-only routes in `app/api/`.
- `components/g/`, `components/ui/`, `lib/`: the G kit, copied from FounderOS and kept as copied, with Jarvis's own parts in `components/g/jarvis/`. The adapted server halves of Usage and the skills catalogue are in `engine/`, beside the brain observatory's.
- `design/`: the Obelisk tokens and the palette that maps the kit to them.
- `engine/`: the Markdown Engine. `engine/read/` is the read module: every read of the snapshot or the vault goes through it. `engine/schema/` holds the note schemas, `engine/note/` the text the generator writes, `engine/translate/` the translate functions, `engine/commands/` the commands, `engine/routes/` the answers of the read-only routes, `engine/brain/` the brain observatory's setting, page parsing and radial (its store's reader is `engine/read/brain-store.ts`; the other two readers outside the repo, Usage's `engine/read/agent-transcripts.ts`, with its summary, and the skills folder's `engine/read/skills-folder.ts`, are there too, since every file the engine reads is read in the read module), `engine/graph/` the knowledge graph's builder, its kind registry, its settings, the metrics and the similarity copied from FounderOS, and the stack-finding rules, and `engine/cli.ts` runs the commands. `engine/core/` is what commands, reads and routes share: `engine/core/git.ts` runs git for a command, `engine/core/write-files.ts` writes a command's files all or none, `engine/core/today.ts` gives today's date (`AGENTIC_OS_TODAY` or the local date), `engine/core/order.ts` the id order and zero counts the routes share, `engine/core/setting.ts` how a setting is read from the environment, and `engine/core/command-result.ts` holds the command result and environment types, the `Refusable` result of a step that can refuse, the `refuse` and `usage` results every command gives, and the `count`, `problemList` and `listedChanges` helpers for their messages.
- `vault/`: the generated vault, committed.
- `docs/adr/`: decisions that are hard to reverse.
- `docs/agents/`: how an agent works on Jarvis's look: the design loop (`design-loop.md`) and the Figma blueprint (`figma-blueprint.md`), moved from the roadmap repo.
- `docs/design/`: Jarvis's brief, its direction and the design loop's pass records with their captures (`passes/`).
- `scripts/`: `check-contrast.ts`, the contrast check's command (`npm run contrast`); the check itself is `design/contrast.ts`, its rows `design/jarvis-contrast-rows.ts`.
- `matrix-snapshot/`: the committed snapshot.
- `.githooks/`: the pre-commit hook, which runs the type check and lint.
- `tests/`: all tests. They build their own fixture roadmap checkout, snapshot and vault in a temp folder and never read another repo, except `npm run check-tokens`, which reads the roadmap repo's `DESIGN.md` when asked to. The browser specs are in `tests/browser/`.
