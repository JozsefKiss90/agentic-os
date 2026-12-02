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
   **out of this plan**), `structure` (goes to Phase 3–5), or `noise`.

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
| D1 | medium | `engine/git.ts:40-50` → `engine/read/move-log.ts:64-67` → `engine/commands/lint.ts:407-420` → `engine/commands/lint-moves.ts:46` | `git()` turns every non-zero exit into `null`, so a git that *fails* (for example a "dubious ownership" refusal, a permissions error or a buffer overflow) reads as "no commit". Lint then skips the check that the move log is only ever added to, adds no finding, and can grade the vault clean. The same collapse gives misleading "not in a git checkout" or "no author email" messages in `export-state` and `partnerOf`. | verified |
| D2 | low–medium | `engine/commands/sync-matrix.ts:102-116` | `writeAll` renames with no rollback. If a rename fails partway, some snapshot files are replaced and the leftover `.tmp` files stay, while the refusal says "Nothing was copied". The header comment promises the opposite. Fix by using `writeFiles` (`engine/write-files.ts:18`). | verified |
| D3 | low | `engine/commands/prune.ts:214-224` | The restore loop after a failed delete is unguarded. If a restore throws, the original error is lost and the output doesn't name the notes that are gone. | verified |
| D4 | low | `engine/write-files.ts` (final `removeAll(backups())`) | Cleanup after every file was placed can throw, and callers then report "could not be written" for content that *was* written. | reported, not verified |

**Policy question (yours to decide):** lint flags an activity key on a
*triggered* tool (`lint-moves.ts:170`), but nothing flags a *standing* tool note
that has both `probe` and `active_declared`, or neither. Only `presence` and
`promote` refuse to write such notes. *Verified* by grep.

**Structure: feeds the later phases.**

| Id | Where | Finding | Phase |
|---|---|---|---|
| S1 | `presence.ts:41-139` | Seams confirmed by two reviewers: argument checks (:42-51), value checks (:53-67), a three-case activity decision (:79-111), and a nested ternary for the message (:123-130). Carry the given activity as one `{ key, value }` pair instead of two optionals; that removes `given`, the `(probe ?? activeDeclared) as string` cast and the key-swap tuple. | 4 |
| S2 | `read/matrix.ts:181-297` | Seams: `checkRow(cells)`, then the overlap and tier checks, which are already separate blocks after the loop. The `roles` closure pushes into a shared `problems` array, and `roles('Operated by')` (:241) discards its result because it runs only to validate. Keep the behaviour, but make the intent explicit. | 5 |
| S3 | `presence.ts:94-105` ≈ `promote.ts:126-144`; `presence.ts:57-64` ≈ `promote.ts:86-93` | The standing-activity rule (exactly one of `probe` and `active_declared`, remove the other) and the shape checks on probe and `active_declared` are duplicated. | 6 |
| S4 | engine-wide | The result shapes `{problem} \| T`, `{ok}` and `{problems[]}` come in 8+ variants with no shared type. Each command repeats `if ('problem' in x) return refuse(x.problem)`, which is about 10 of presence's 45, 7 of promote's 22 and 8 of retire's 22. | 6 |
| S5 | `export-state.ts:29-35`, `generate.ts:217,225`, `sync-matrix.ts:79-85`, `normalise.ts:32` | These copy the `refuse`/`usage` wrappers from `move.ts:37-43`. Also duplicated: `LISTED_CHANGES` and list truncation (`sync-matrix.ts:35,142-149`, `export-state.ts:27,49-52`), and the "  - " problem-list formatting (4 sites). | 6 |
| S6 | `translate/frontmatter-splice.ts:64` | It throws on an unknown key, while the rest of the function returns `{ok:false}`. | not now |
| S7 | `command-result.ts:2-8` | `CommandResult` allows any mix of exit code and output stream. Constructors would stop commands from building it by hand. | not now |

**Noise, left as it is:** `rejectedConstruct` (CC 22) is a flat switch over
node types, so its complexity is inherent. `(error as Error).message` appears
at 27 sites. Symlinked notes are ignored. `normalise` list mode exits 0.

**Phase 6 verdict (pathfinder):** the full pipeline (parse, validate, read the
note, splice, write, report) runs only in `presence`, `promote` and `retire`.
Every step there already calls a shared helper in `move.ts`. A generic runner
would remove little, because most of their complexity is domain branching.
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
   53-66), returning `string[]`.
3. `activityChanges(at, after, probe, activeDeclared)`: the
   triggered / standing-given / implemented-standing branch (lines 82-111),
   returning `{ changes, removed } | { problem }`.
4. `describeChange(...)`: the nested ternary for the success message (lines
   123-130).

`presence()` keeps the read → splice → write order and calls these.

### Verification

- `tests/presence.test.ts` passes unchanged. If any branch above has no test,
  add a characterization test **before** the split (orch-refine-code's first move).
- Archify shows `presence` and every new helper at or below CC 15.
- `git diff --stat` touches only `engine/commands/presence.ts` (and new tests).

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

---

## Phase 6: Shared command pipeline (only if Phase 1 confirms it)

**How this serves the primary goal:** brings the five CC 17–22 commands down
together through one shared helper, instead of five one-off splits.

### What to implement

Narrowed by Phase 1 (see its Results): do **not** build a generic command
runner. Instead, each in its own `/ecc:orch-refine-code` run:

1. **S3:** extract the standing-activity rule and the probe/`active_declared`
   shape checks into one helper in `engine/commands/move.ts`, beside
   `effectivePresence`, and call it from `presence` and `promote`.
2. **S4:** inside `presence`, `promote` and `retire` only, have the steps
   that can refuse throw a `Refusal` that the command catches once, which
   removes the repeated `'problem' in` branches. Do not change the result
   types of shared readers in `engine/read/` or `engine/note/`.
3. **S5:** point the copied `refuse`/`usage` wrappers at `move.ts`, keeping
   `sync-matrix`'s "Nothing was copied" wording, and share `LISTED_CHANGES` and
   the problem-list formatting.

`generate` and `syncMatrix`'s own writers are D2 territory (a behaviour
change), not this phase.

### Verification

- Each command's own test file passes unchanged after its run.
- No command function is above CC 20.

---

## Phase 7: Verify

**How this serves the primary goal:** proves the outcome: lower complexity, no
cycle, no behavior change.

1. `npx tsc --noEmit && npx vitest run && npm run lint`: green, with at least
   1,400 passing tests.
2. Re-run the archify measure command into a new folder and compare with the
   baseline (open the new `repo.analysis.html`: its comparison lists findings
   **no longer detected** and **new**). Expected: no `coupling/cycle`, no
   `complexity/function` warning, and no new findings.
3. `/ecc:review-pr` (or `ecc:code-reviewer`) over the whole branch diff,
   asking specifically whether any user-visible message text or exit code
   changed. Every `stdout`/`stderr` string must be byte-identical.
4. `git log --format=%s main..` shows no `refactor:` prefixes, per repo style.

## Not now

Fixing defects found in Phase 1 (they go to `/ecc:orch-fix-defect`) · entry
files for `engine/schema`, `engine/note` and the other folders that are
imported directly · a CI complexity gate · the `translate/` functions at CC
16–22 · Plankton and CodeScene setup.
