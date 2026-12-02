# Plan: review the engine and reduce its cyclomatic complexity

## Primary goal

A maintainer can open any engine command and read and test it one decision at a
time: no function above cyclomatic complexity 25 (archify's warning level), no
package-level dependency loop, and every one of today's 1,400 tests still
passing with no behavior changed.

Each phase is self-contained: run it in a fresh context (`/claude-mem:do` on
this file, or by hand), read the phase's references first, and record progress
in the claude-mem work-state list `engine-complexity`.

---

## Phase 0: Documentation discovery and baseline (done 2026-12-02)

**How this serves the primary goal:** every later phase measures against these
numbers and is limited to these tools, so "reduced" and "no behavior change"
can both be proven.

### Baseline (measured)

- `npx tsc --noEmit`: clean. `npx vitest run`: 31 files passed (1 skipped),
  1,400 tests passed and 3 skipped, about 13 s.
- Archify code analysis: `.archify/code-analysis-20261202-180952/analysis/`
  (`findings.json`, `repo.analysis.html`), with excludes in
  `.archify/code-analysis.config.json` (`.next`, `.archify`, `graphify-out`).
  It analyzed 66 TypeScript files; test and generated files are left out.
- Findings: 25 in total (1 error, 7 warnings, 17 info).

| Function | File | CC | Lines | Level |
|---|---|---|---|---|
| `presence` | `engine/commands/presence.ts:41` | 45 | 99 | warning |
| `parseMatrix` | `engine/read/matrix.ts:181` | 29 | 116 | warning |
| `generate` | `engine/commands/generate.ts` | 22 | 70 | info |
| `promote` | `engine/commands/promote.ts` | 22 | 81 | info |
| `retire` | `engine/commands/retire.ts` | 22 | 66 | info |
| `syncMatrix` | `engine/commands/sync-matrix.ts` | 22 | 117 | info |
| `rejectedConstruct` | `engine/translate/feature-list.ts` | 22 | 32 | info |
| `spliceFrontmatter` | `engine/translate/frontmatter-splice.ts` | 21 | 56 | info |
| `label` | `engine/translate/meaning.ts` | 19 | 23 | info |
| `exportState` | `engine/commands/export-state.ts` | 17 | 62 | info |
| `parseNote` | `engine/read/note.ts` | 17 | 47 | info |
| `spliceBodyEdit` | `engine/translate/body-splice.ts` | 16 | 27 | info |

- **Coupling error** `coupling/cycle`: `engine → engine/commands → engine`.
  It is package-level only: the file-level `coupling/import-cycle` rule ran and
  found nothing. Its cause is that `engine/cli.ts` imports every command while
  commands import the shared root files `engine/command-result.ts`,
  `engine/git.ts` and `engine/write-files.ts`.
- **Info** `coupling/internal-leak`: `engine/schema`, `engine/note`,
  `engine/commands` and `engine/routes` have no entry file; `engine/read` has
  `index.ts` but 9 imports bypass it.

### Allowed tools (verified to exist in this session)

| Purpose | Tool | Source |
|---|---|---|
| Behavior-preserving refactor with gates | `/ecc:orch-refine-code <target>` | `~/.claude/plugins/cache/ecc/ecc/2.2.3/skills/orch-refine-code/SKILL.md` |
| Dead code and duplicates | `/ecc:refactor-clean` (agent `ecc:refactor-cleaner`, which runs `npx knip`, `npx depcheck`, `npx ts-prune`) | `.../commands/refactor-clean.md` |
| Review | agents `ecc:typescript-reviewer`, `ecc:silent-failure-hunter`, `ecc:type-design-analyzer`, `ecc:code-reviewer`; `/ecc:review-pr` for the final multi-agent pass | agent list in session |
| Duplicated concerns across features | `/claude-mem:pathfinder` | claude-mem skill list |
| Phase execution | `/claude-mem:do` on this file | claude-mem skill list |
| Progress tracking | claude-mem `work_state_write` with `list="engine-complexity"` | claude-mem MCP instructions |
| Measuring | `node ~/.claude/skills/archify/bin/archify.mjs code-analysis prepare . --out .archify/code-analysis-<ts> --language ts --config .archify/code-analysis.config.json` | archify `modules/code-analysis/docs/USAGE.md` |

### Anti-patterns to avoid

- Do not pass `--json` to `code-analysis prepare`: it is not an option, and the
  output is already JSON.
- Do not run analysis without the config file: `.next/` bundles then show up as
  complexity hotspots (CC 536 for minified polyfills).
- `ecc:plankton-code-quality` and `ecc:codehealth-mcp` are **not** set up here
  (Plankton hooks are not installed, and CodeScene needs `CS_ACCESS_TOKEN`). Do
  not cite scores from them.
- `orch-refine-code` commits as `refactor:`, but this repo's history uses plain
  sentences ("Read every note's schema through one check, …"). Follow the repo's
  style and add no attribution lines.
- Never add a test that asserts new behavior during a refactor phase. Add only
  characterization tests that pin current output.

---

## Phase 1: Review pass (read-only)

**How this serves the primary goal:** finds the real defects and the shared
shape across commands before anything moves, so refactors split along true
seams and don't preserve bugs.

### What to do

1. In parallel, run `ecc:typescript-reviewer`, `ecc:silent-failure-hunter` and
   `ecc:type-design-analyzer` over `engine/` (excluding `engine/schema`
   generated JSON). Give each the archify findings table above as context, not
   as conclusions.
2. Run `/claude-mem:pathfinder` scoped to `engine/commands/`. The question to
   answer: do `presence`, `promote`, `retire`, `generate`, `syncMatrix` and
   `exportState` share a pipeline (parse flags → validate → read note → splice →
   write → report) that can be a shared helper?
3. Sort every finding into a `work_state_write` item:
   `defect` (behavior is wrong, so it goes to `/ecc:orch-fix-defect` and is
   **out of this plan**), `structure` (goes to Phase 3–6, or to "Not now"),
   `policy` (a rule only the owner can set), or `noise`.

### Verification

- Every `structure` item cites a file and a line.
- No file in the tree is modified (`git status` shows only plan or work-state
  files).

### Results (done 2026-12-02)

Four passes ran: `ecc:typescript-reviewer`, `ecc:silent-failure-hunter`,
`ecc:type-design-analyzer` and `claude-mem:pathfinder` (over `engine/commands/`).
Items marked *verified* were checked against the source by reading it; none was
executed.

**Defects: out of this plan.** Each goes to `/ecc:orch-fix-defect` once you
decide; refactor phases must not fix them in passing.

| Id | Severity | Where | What | Status |
|---|---|---|---|---|
| D1 | medium | `engine/git.ts:40-50` → `engine/read/move-log.ts:64-67` → `engine/commands/lint.ts:407-420` → `engine/commands/lint-moves.ts:46` | `git()` turns every non-zero exit into `null`, so a git that *fails* (for example a "dubious ownership" refusal, a permissions error or a buffer overflow) reads as "no commit". Lint then skips the check that the move log is only ever added to, adds no finding, and can grade the vault clean. The same collapse gives misleading "not in a git checkout" or "no author email" messages in `export-state` and `partnerOf`. | fixed in `8881d9e` |
| D2 | low–medium | `engine/commands/sync-matrix.ts:102-116` | `writeAll` renames with no rollback. If a rename fails partway, some snapshot files are replaced and the leftover `.tmp` files stay, while the refusal says "Nothing was copied". The header comment promises the opposite. Fix by using `writeFiles` (`engine/write-files.ts:18`). Its `FileWrite.content` is a `string`, but sync-matrix writes `Buffer` bytes (`sync-matrix.ts:95`), so `FileWrite` must accept a `Buffer` first. | fixed in `72293a2` |
| D3 | low | `engine/commands/prune.ts:214-224` | The restore loop after a failed delete is unguarded. If a restore throws, the original error is lost and the output doesn't name the notes that are gone. | fixed in `50d58f6` |
| D4 | low | `engine/write-files.ts` (final `removeAll(backups())`) | Cleanup after every file was placed can throw, and callers then report "could not be written" for content that *was* written. | verified by a failing test, fixed in `d5b3bc5` |

**Policy question (yours to decide):** lint flags an activity key on a
*triggered* tool (`lint-moves.ts:170`), but nothing flags a *standing* tool note
that has both `probe` and `active_declared`, or neither. Only `presence` and
`promote` refuse to write such notes. *Verified* by grep.

**Structure: feeds the later phases.**

| Id | Where | Finding | Phase |
|---|---|---|---|
| S1 | `engine/commands/presence.ts:41-139` | Seams confirmed by two reviewers: argument checks (:42-51), value checks (:53-67), a three-case activity decision (:86-114), and a nested ternary for the message (:127-133). Carry the given activity as one `{ key, value }` pair instead of two optionals; that removes `given`, the `(probe ?? activeDeclared) as string` cast and the key-swap tuple. | 4 |
| S2 | `engine/read/matrix.ts:181-297` | Seams: `checkRow(cells)`, then the overlap and tier checks, which are already separate blocks after the loop. The `roles` closure pushes into a shared `problems` array, and `roles('Operated by')` (:241) discards its result because it runs only to validate. Keep the behaviour, but make the intent explicit. | 5 |
| S3 | `engine/commands/presence.ts:94-105` ≈ `engine/commands/promote.ts:126-144`; `presence.ts:57-64` ≈ `promote.ts:86-93` | The standing-activity rule (exactly one of `probe` and `active_declared`, remove the other) and the shape checks on probe and `active_declared` are duplicated. | 6 |
| S4 | The helpers in `engine/commands/move.ts` that return `{problem} \| T` (`parseFlags` :52, `today` :75, `partnerOf` :92, `readToolNoteAt` :122, `effectivePresence` :147, `spliceToolNote` :179); their callers in `presence.ts`, `promote.ts`, `retire.ts` | The result shapes `{problem} \| T`, `{ok}` and `{problems[]}` come in 8+ variants with no shared type. Each caller repeats `if ('problem' in x) return refuse(x.problem)`: 5 times in presence (CC 45), 6 in promote (CC 22) and 5 in retire (CC 22), and each one adds 1 to the function's CC. | 6 |
| S5 | `engine/commands/export-state.ts:29-35`, `generate.ts:217,225`, `sync-matrix.ts:79-85`, `normalise.ts:32`, `prune.ts:156,160` | These copy the `refuse`/`usage` wrappers from `move.ts:37-43`. Also duplicated: `LISTED_CHANGES` and list truncation (`sync-matrix.ts:35,142-149`, `export-state.ts:27,49-52`), and the "  - " problem-list formatting (`presence.ts:66`, `promote.ts:105`, `retire.ts:65`, `prune.ts:211,246`, `generate.ts:238`, `lint.ts:402`, `normalise.ts:91`, `move.ts:186`). | 6 |
| S6 | `engine/translate/frontmatter-splice.ts:64` | It throws on an unknown key, while the rest of the function returns `{ok:false}`. `runCli` catches the throw (`engine/cli.ts:39`), so behaviour is correct and this is not a defect. | not now |
| S7 | `engine/command-result.ts:2-8` | `CommandResult` allows any mix of exit code and output stream. Constructors would stop commands from building it by hand. | not now |

**Noise, left as it is:** `rejectedConstruct` (CC 22) is a flat switch over
node types, so its complexity is inherent. `(error as Error).message` appears
at 27 sites. Symlinked notes are ignored. `normalise` list mode exits 0.

**Phase 6 verdict (pathfinder):** the full pipeline (parse, validate, read the
note, splice, write, report) runs only in `presence`, `promote` and `retire`.
That meets the three-command bar, but every step there already calls a shared
helper in `engine/commands/move.ts`: `parseFlags` :52, `readToolNoteAt` :122,
`partnerOf` :92, `spliceToolNote` :179 and `writeToolNote` :196. A generic
runner would therefore remove only the `'problem' in` glue (S4), not the domain
branching that makes up most of their complexity.
`generate`, `syncMatrix` and `exportState` follow a different pipeline, so
keep them out. Phase 6 is therefore narrowed to S3 plus S4/S5 (see below).

---

## Phase 2: Remove dead code

**How this serves the primary goal:** removes branches and exports that count
toward complexity and coupling but serve nothing, before measuring again.

### What to do

Run `/ecc:refactor-clean` and follow its tiers from
`.../commands/refactor-clean.md`: delete **SAFE** items only, running
`npx vitest run` after each. Items in `engine/routes/` and `app/` are
**CAUTION** (Next.js route handlers are found by file path, not imports), and
`engine/bin.ts` and `engine/schema/*.json` are **DANGER**: report them; don't
delete them.

### Verification

- `npx tsc --noEmit && npx vitest run` is green, with 1,400 passing tests (or
  fewer only where a deleted helper's own tests went with it, and that is
  listed).
- `npm run lint` passes (it is also the pre-commit hook).

### Anti-pattern guards

- Do not delete anything `knip` flags under `app/` or `engine/routes/` without
  checking for a Next.js file-path consumer.

### Results (done 2026-12-02)

Nothing to delete. Of the three tools the `ecc:refactor-cleaner` agent uses,
`npx knip` and `npx depcheck` were run. `ts-prune` was not, because knip's
unused-exports check covers the same ground.

**knip** found no unused files and no unused dependencies. It flagged **30
unused exports (in 22 files) and 15 unused exported types (in 7 files)**; its
compact report counts files in its headers, not symbols. Each one is an export
that nothing imports, not dead code. Checked with `grep -w` per symbol: every
flagged export is still used inside its own file. The exception is the 7 types
in `engine/translate/index.ts:23-30`, which that file only re-exports.
Removing the `export` keyword changes no branch, no complexity score and no
package edge, so this phase changes no code. Tiers, as `refactor-clean` sorts
them:

- **CAUTION, keep:** `summarise` (`engine/routes/summary.ts:55`) and
  `RouteRefusal` (`engine/routes/answer.ts:5`) are in `engine/routes/`.
- **SAFE to un-export, kept on purpose:**
  - `*_USAGE` in the ten `engine/commands/*.ts` modules: one convention
    across every command.
  - `parseMatrix` (`engine/read/matrix.ts:181`): the pure function under
    Phase 5's split, and its seam for characterization tests.
  - `judgePrune` (`engine/commands/prune.ts:131`): a pure function behind a
    file-reading wrapper, testable without a vault. No test imports it yet.
  - The types re-exported from `engine/translate/index.ts:23-30`: that
    module's public surface.
- **SAFE, not worth the churn:**
  - internal constants such as `ROLE_CODES` (`engine/read/matrix.ts:24`) and
    `MOVE_LOG_HEADING` (`engine/note/move-log.ts:6`)
  - helpers such as `codeSpan` (`engine/note/move-log.ts:9`) and `vaultStamp`
    (`engine/read/cache.ts:36`)
  - the schemas `snapshotRecordSchema` and `toolStateEntrySchema`
  - `TODAY`/`PARTNERS` (`tests/fixture-git-vault.ts:11,14`)

  Un-exporting them does nothing for the primary goal.

knip's only other finding is the unlisted dependency `postcss-load-config`. It
comes from the JSDoc type comment at `postcss.config.mjs:1`, not from the
engine.

**depcheck** reports 3 unused devDependencies: `autoprefixer`, `postcss` and
`@types/react-dom`. All three are false positives. `autoprefixer` is a plugin
key in `postcss.config.mjs`, `postcss` is its peer through Next.js, and
`@types/react-dom` types `react-dom`. Keep them.

The test count stays at 1,400.

---

## Phase 3: Break the `engine → engine/commands → engine` cycle

**How this serves the primary goal:** removes the only error-level finding, so
the dependency map reads one way: the CLI → commands → shared kernel.

### What to implement

Pick whichever move touches fewer import sites (measure with `grep -rn` first):

- **A.** Move `engine/command-result.ts`, `engine/git.ts` and
  `engine/write-files.ts` into a new `engine/core/` folder; or
- **B.** Move `engine/cli.ts` and `engine/bin.ts` into `engine/cli/`, and
  update the ten `package.json` scripts (`tsx engine/bin.ts …`), the README and
  the importers in `tests/` (`presence`, `prune`, `export-state`, `promote`,
  `matrix-snapshot-read`, `generate`, `lint-moves`, `json-schema-export`,
  `routes`, `git-environment` tests).

Run it through `/ecc:orch-refine-code "break the engine/commands package cycle by <A|B>"`.
It is a pure move: no code inside a moved file changes except import paths.

### Verification

- The archify measure command shows no `coupling/cycle` finding.
- `tsc`, `vitest` and `npm run lint` are green, and `npm run presence -- --help`
  (or any script) still runs.

### Results (done 2026-12-02)

**Chose A.** Measured with `grep -rn` first. A rewrites 25 import lines in 18
files (`engine/commands/`, `engine/read/`, `engine/routes/`, `engine/cli.ts`
and `tests/write-files.test.ts`). B rewrites about the same number: ten
`package.json` scripts, the eleven imports inside `engine/cli.ts`, and either
19 test imports of `@/engine/cli` or a rename to `engine/cli/index.ts`. It's a
tie on count, so the choice goes to A, because:

- it keeps every entry point where it is (`tsx engine/bin.ts`,
  `@/engine/cli`);
- it leaves `tests/` untouched apart from `tests/write-files.test.ts`;
- it gives the layering this phase asks for: the CLI → commands → shared
  kernel.

The move was mechanical (`git mv`, plus a `sed` over the import paths), so it
ran directly rather than through `/ecc:orch-refine-code`. No code inside a
moved file changed. The README's layout paragraph now names `engine/core/`.

**Measured** (archify run `.archify/code-analysis-20261202-203404`):

| | Before (`…-180952`) | After |
|---|---|---|
| `coupling/cycle` | 1 (error) | **0** |
| All diagnostics | 25 | 22 |
| Modules | 12 | 13 (`engine-core` added) |

**What changed in the other findings:**
- The `coupling/internal-leak` finding that named the `engine` root (its files
  used by commands, read and routes) is gone.
- A new `internal-leak` names `engine-core`, which `engine`, `engine-commands`,
  `engine-read` and `engine-routes` all import. It has no entry file. That is
  what a shared kernel looks like, and it is info level. Adding an `index.ts`
  to hide it is not in scope.
- `coupling/concentration` findings fell from 6 to 4: the warnings on `engine`,
  `engine/note` and `engine/translate` are gone, and `engine/commands` and
  `engine/read` stay at warning. None is error level.

**Checks:** `tsc` is clean. `vitest` reports 1,400 passed and 3 skipped.
`npm run lint` reports 0 errors. `npm run presence -- --help` still prints its
usage line, as it did before.

---

## Phase 4: Split `presence()` (CC 45 → each function ≤ 15)

**How this serves the primary goal:** this is the hardest function to read and
test in the repo; splitting it shows the pattern Phase 6 repeats.

### What to implement

`/ecc:orch-refine-code "split presence() in engine/commands/presence.ts"`,
along the seams already visible in the code (`engine/commands/presence.ts:41-140`):

1. `presenceArgs(flags)`: positional and flag checks (lines 42-51), returning
   the parsed arguments or a usage problem.
2. `valueProblems(value, probe, activeDeclared)`: the schema checks (lines
   53-67), returning `string[]`.
3. `activityChanges(at, after, probe, activeDeclared)`: the
   triggered / standing-given / implemented-standing branch (lines 86-114),
   returning `{ changes, removed } | { problem }`.
4. `describeChange(...)`: the nested ternary for the success message (lines
   127-133).

`presence()` keeps the read → splice → write order and calls these.

### Verification

- `tests/presence.test.ts` passes unchanged. If any branch above has no test,
  add a characterization test **before** the split (orch-refine-code's first move).
- Archify shows `presence` and every new helper at or below CC 15.
- `git diff --stat` touches only `engine/commands/presence.ts` (and new tests).

### Results (done 2026-12-02)

**Characterization first.** Nine tests were added to `tests/presence.test.ts`
before the split, each pinning a branch nothing covered:
- the probe-on-one-line refusal;
- the `--active-declared` value refusal;
- the problem list, with several problems one per line;
- a note that holds both `probe` and `active_declared`;
- the exact "Set …", "Cleared …" and "already" reports;
- giving a standing tool the other activity, which removes the one it had;
- making a tool with `active_declared` triggered.

All nine passed against the old code. The file now has 29 tests.

**Split.** These are the seams named above. The activity branch became three
helpers plus a dispatcher, because one function for it measured 15 or more:

| Function | CC |
|---|---|
| `presence` | 45 → **14** |
| `presenceArgs` | 8 |
| `valueProblems` | 8 |
| `givenStandingChanges` | 7 |
| `activityChanges` (dispatches to the next three) | 6 |
| `describeChange` | 5 |
| `triggeredChanges` | 4 |
| `heldStandingProblem` | 3 |

`presence()` keeps the order read → check → splice → write, and the
frontmatter changes in the same order (presence first, then activity).
`Activity` (`probe`, `activeDeclared`) is a new local type for the pair that
travelled together through every helper. Every message string is byte for byte
the same. The split was done directly, not through `/ecc:orch-refine-code`,
for the same reason as Phase 3.

**Checks:**
- `tsc` is clean.
- `vitest` reports 1,409 passed and 3 skipped: 1,400 plus the nine new tests.
- `npm run lint` reports 0 errors.
- Among code and tests, `git diff --stat` touches only
  `engine/commands/presence.ts` and `tests/presence.test.ts`; the commit's
  only other file is this plan.

---

## Phase 5: Split `parseMatrix()` (CC 29 → each function ≤ 15)

**How this serves the primary goal:** removes the second warning-level
hotspot, in the matrix reader that sync-matrix and the snapshot depend on.

### What to implement

`/ecc:orch-refine-code "split parseMatrix() in engine/read/matrix.ts"`. Read
`engine/read/matrix.ts:181-297` first, and split per concern the parser already
has (header and row parsing, cell checks, problem collection), copying the
small-function style of `engine/read/csv.ts`.

### Verification

- `tests/matrix-read.test.ts`, `tests/matrix-snapshot-read.test.ts` and
  `tests/sync-matrix.test.ts` pass unchanged.
- Archify shows no `complexity/function` warning.

### Results (done 2026-12-02)

**Characterization first.** The existing tests check most problems with
`toContain` on one word, so the full wording and the order inside a row were
not pinned. Two tests were added to `tests/matrix-read.test.ts` before the split:
- one matrix with every row, need, overlap and tier problem at once, checked
  with `toEqual` against the exact 15 lines in their order;
- the exact message for a row with the wrong number of cells, labelled by its
  tool when it has no ID.

Both passed against the old code. The file now has 29 tests.

**Split.** One function per concern, as the plan named them: inputs, rows,
cell checks, needs, overlaps, tiers.

| Function | CC |
|---|---|
| `parseMatrix` | 29 → **3** |
| `cellProblems` (ID, cluster, best fit, value stream, repeats, stars) | 10 |
| `readInputs` | 5 |
| `overlapProblems` | 5 |
| `roleCodes` | 4 |
| `readTools` | 4 |
| `readNeeds` | 4 |
| `idProblem` | 3 |
| `clusterProblem` | 3 |
| `toolOf` | 2 |
| `tierProblems` | 1 |

The check helpers return their problems without the `CSV row n (…)` prefix;
`readTools` adds it, so the prefix is written once. After review, `readTools` and `readNeeds`
return their problems (and `readTools` the row IDs the overlap check needs)
instead of filling the caller's lists, like the other check helpers; only
`readInputs` still pushes, because `readRows` and `readJson` do. Every message string is the
same, and the problems come in the same order. The split was done directly,
not through `/ecc:orch-refine-code`, for the same reason as Phase 3.

**Checks:**
- `tsc` is clean.
- `vitest` reports 1,411 passed and 3 skipped: 1,409 plus the two new tests.
- `npm run lint` reports 0 errors.
- Archify (`.archify/code-analysis-20261202-214726`) shows no
  `complexity/function` warning; the highest function is now CC 22 (info).
  Diagnostics went from 22 after Phase 3 to 20: the `presence` and
  `parseMatrix` warnings are both gone.

---

## Phase 6: Shared rules and plumbing for presence, promote and retire

**How this serves the primary goal:** removes the branches that these three
tool-note commands each repeat, so their remaining CC (cyclomatic complexity)
is their own domain logic.

### What to implement

Narrowed by Phase 1 (see its Results): do **not** build a generic command
runner. Instead, each in its own `/ecc:orch-refine-code` run:

1. **S3:** extract the standing-activity rule and the probe/`active_declared`
   shape checks into one helper in `engine/commands/move.ts`, beside
   `effectivePresence`, and call it from `presence` and `promote`.
2. **S4:** remove the repeated `'problem' in` branches in `presence`,
   `promote` and `retire` only. Choose the mechanism at orch-refine-code's
   Gate 1, between two options the reviewers proposed (type-design finding 1,
   pathfinder verdict):
   - (a) a shared `Result<T>` type in `engine/core/command-result.ts`; or
   - (b) the `move.ts` helpers throw a `Refusal` that each command catches
     once.

   Option (b) removes more branches, but it brings exception control flow into
   code that otherwise returns result values (compare S6), so prefer (a)
   unless (b) is clearly simpler. Either way, do not change the result types
   of shared readers in `engine/read/` or `engine/note/`.
3. **S5:** point the copied `refuse`/`usage` wrappers at `move.ts`, keeping
   `sync-matrix`'s "Nothing was copied" wording, and share `LISTED_CHANGES` and
   the problem-list formatting.

`generate` and `syncMatrix`'s own writers are D2 territory (a behaviour
change), not this phase.

### Verification

- Each command's own test file passes unchanged after its run.
- `presence`, `promote` and `retire` are each at CC 20 or below.
  `generate` and `syncMatrix` (CC 22) and `exportState` (CC 17) are out of
  scope here; see "Not now".

### Results (done 2026-12-02)

**Gate decision.** S4 took option (a), chosen by the owner: option (a) on its
own removes no branch (a shared type does not change the
`if ('problem' in x) return refuse(…)` lines), and the CC targets were
reachable without exceptions.

**Characterization first.** Seven tests were added before any code moved,
each pinning text the existing tests only checked with `toContain`:
- `tests/promote.test.ts`: the exact refusals for both activities, neither on
  a standing tool, and one on a triggered tool; and the exact problem list.
- `tests/retire.test.ts`: the exact problem list.
- `tests/sync-matrix.test.ts` and `tests/export-state.test.ts`: ten changed
  paths listed, then "and N more".

All seven passed against the old code.

**S3.** `engine/commands/move.ts` now holds the activity rule that presence
and promote shared by copy:
- `Activity`, `ActivityChanges` and `ACTIVITY_KEYS`, moved from presence;
- `activityProblems`, the shape checks on probe and `active_declared`;
- `givenStandingActivity`, which takes the given activity, removes the other
  one and refuses both;
- `triggeredActivityProblem`.

The two refusal texts differ only in "is" (promote) against "would be"
(presence), so the helpers take that word as a `Tense`. Promote's own
`activityChanges` replaced its inline standing/triggered block.

**S4.** `Refusable<T> = T | { problem: string }` is in
`engine/core/command-result.ts`, and the six `move.ts` helpers and the new
command helpers return it. No result type in `engine/read/` or `engine/note/`
changed. Retire's argument checks and value checks moved into `retireArgs` and
`retireValues`, and the `replacement as …` cast is gone.
After review, `retireValues` returns a `Refusable` too, and `sync-matrix`'s
`parseArgs` and `lint`'s kind families use the type.

S4's wording, "remove the repeated `'problem' in` branches", is **not met**.
With option (a), the `'problem' in` lines in presence, promote and retire went
from 7/6/5 to 7/7/7, because the new helpers return `Refusable` too. The CC
targets were met by moving checks into helpers. Removing those lines would
need option (b).

**S5.** `refuse(command, problem, nothing = 'Nothing was written.')` and
`usage(command, usageLine, problem)` moved from `move.ts` to
`engine/core/command-result.ts`, not left in `move.ts` as written above.
`generate`, `sync-matrix`, `prune` and `export-schemas` have no other reason to
import the tool-note module. `sync-matrix` passes "Nothing was copied." and
`prune` "Nothing was deleted.".
- **Other commands now calling these helpers:** `export-state`, `generate`,
  `normalise`, `prune`, `sync-matrix`, `lint`'s usage line, and
  `export-schemas` (the same copy, not in S5's list).
- **New helpers in the same file:** `problemList` (the "  - " lines, at every
  site S5 listed) and `listedChanges`, which holds `LISTED_CHANGES` once.

| Function | CC |
|---|---|
| `promote` | 22 → **13** |
| `retire` | 22 → **14** |
| `presence` | 14 → **14** |
| `retireValues` / `checkValues` / `presenceArgs` | 7 / 7 / 8 |
| `givenStandingActivity` / `activityProblems` | 6 / 6 |

**Checks:**
- `tsc` is clean.
- `vitest` reports 1,418 passed and 3 skipped: 1,411 plus the seven new tests.
- No existing test was changed.
- `npm run lint` reports 0 errors.
- Archify (`.archify/code-analysis-20261202-220005`) has 18 diagnostics, down
  from 20; the promote and retire complexity findings are gone.

---

## Phase 7: Verify

**How this serves the primary goal:** proves the outcome: lower complexity, no
cycle, no behavior change.

1. `npx tsc --noEmit && npx vitest run && npm run lint`: green, with at least
   1,400 passing tests.
2. Re-run the archify measure command into a new folder and compare with the
   baseline (open the new `repo.analysis.html`: its comparison lists findings
   **no longer detected** and **new**). Expected: no `coupling/cycle`, no
   `complexity/function` warning, and no new findings apart from the
   info-level `coupling/internal-leak` on `engine-core` that Phase 3 accepted
   (a shared kernel with no entry file).
3. `/ecc:review-pr` (or `ecc:code-reviewer`) over the whole branch diff,
   asking specifically whether any user-visible message text or exit code
   changed. Every `stdout`/`stderr` string must be byte-identical.
4. `git log --format=%s main..` shows no `refactor:` prefixes, per repo style.

### Results (done 2026-12-02)

The work went straight onto `main`, so "the branch" is `516dac9..HEAD` (the
commit before this plan, through Phase 6's review fix `b1de1c9`).

1. `npx tsc --noEmit` is clean. `npx vitest run` passes 1,418 tests, with 3
   skipped (31 files passed, 1 skipped). That is 18 more than the baseline, all
   of them characterization tests. No existing assertion was edited; the one
   changed line in an existing test is the import path in
   `tests/write-files.test.ts`, which Phase 3's move required.
   `npm run lint` reports 0 errors and 1 finding: an alias collision in the
   vault note `tools/agent-reach-2.md`. That finding is about vault data, not
   engine code, and was there before this plan.
2. The new archify run is `.archify/code-analysis-20261202-221353`, with the
   same 66 files analyzed. It has 18 findings (0 errors, 2 warnings, 16 info);
   the baseline had 25 (1 error, 7 warnings, 17 info). The lists below come
   from diffing the two runs' `analysis/findings.json`, not from the HTML
   comparison page; they say the same thing.
   - **No longer detected:**
     - the `coupling/cycle` error `engine → engine/commands → engine`;
     - the `complexity/function` warnings on `presence` (CC 45, now 14) and
       `parseMatrix` (CC 29, now 3);
     - the info findings on `promote` (now 13) and `retire` (now 14);
     - the `internal-leak` on `engine` root, whose files moved to
       `engine/core`;
     - the `concentration` warnings on `engine`, `engine/note` and
       `engine/translate`.
   - **New:**
     - the info `coupling/internal-leak` on `engine-core` (the folder
       `engine/core`), which Phase 3 accepted;
     - an info `coupling/concentration` on `engine-core` (7 of 12 modules
       depend on it). **Step 2 did not allow this one, so its expectation is
       not met to the letter.** The finding first appeared in Phase 3's run
       (`.archify/code-analysis-20261202-203404`), and Phase 3's results did
       not record it. It is info-level and is the expected effect of putting
       the shared kernel in one folder. The owner accepted it on 2026-12-02 as
       intended design, together with the `internal-leak` above. Removing it
       would mean spreading the three shared files back out, which would bring
       back the cycle. The condition is that `engine/core` stays small and
       imports from no other folder.
   - **Reworded only:** the `concentration` findings on `engine/read`,
     `engine/schema` and `engine/commands`, and the `internal-leak` on
     `engine/schema`. Their counts moved because there is now one more module;
     the `engine/commands` warning is now about its line count only.
   - **Lower, still reported:** `exportState` went from CC 17 to 16, and
     `syncMatrix` from CC 22 to 21, after Phase 6 gave them the shared list
     and refusal helpers.
   - **No function above CC 25.** The highest are `generate` and
     `rejectedConstruct` at 22, both under "Not now".
3. An `ecc:code-reviewer` compared every changed `engine/` file against
   `516dac9`, expanding the shared helpers at each call site.
   - It found no difference in any `stdout`/`stderr` string or exit code.
   - Also unchanged:
     - the order of checks;
     - the order of the problems in a list;
     - the order of the changes written to a note;
     - the "Nothing was written/copied/deleted." endings;
     - the 10-item "and N more" list.
   - One reordering cannot be observed: promote now checks "no activity given"
     before "both given", and no input can be both.
   - The review read the code; the tests are the run in item 1.
4. `git log --format=%s 516dac9..HEAD` has no `refactor:` prefix.

The primary goal is met. No engine function is above CC 25, there is no
package-level cycle, all of the original 1,400 tests still pass, and the
review found no change to anything a user sees.

## Not now

Fixing defects D1–D4 found in Phase 1 (they go to `/ecc:orch-fix-defect`) ·
the lint policy question from Phase 1 · entry files for `engine/schema`,
`engine/note` and the other folders that are imported directly · a CI
complexity gate · the `translate/` functions at CC 16–22 · `generate` and
`syncMatrix` (CC 21 since Phase 6) and `exportState` (CC 16), which follow a different
pipeline · S6 (throw vs result in `spliceFrontmatter`) and S7 (a stricter
`CommandResult` type) · Plankton and CodeScene setup.
