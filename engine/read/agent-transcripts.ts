// Adapted from FounderOS (https://github.com/Bennettxai/FounderOS), commit e26392c,
// lib/usage.ts (the line parsers, the incremental reader and the summary). MIT licence,
// Copyright (c) 2026 FounderOS: see THIRD-PARTY-NOTICES.md.
//
// Changed here: the source paths and the machine name are passed in by the
// route (engine/routes/usage.ts reads them from settings), so the cache is
// kept per set of sources; the lane rules are rewritten for the agent
// transcripts on this machine (below); Claude transcripts are walked deep
// enough to reach workflow subagents; the Claude line parser also reads
// isSidechain; the readings carry no push time and the summary no pushed
// machines, since nothing is pushed here; Ollama's status takes its address
// from the caller; and an indexed read the strict check cannot see is in
// range carries a fallback. It lives in the read module because every file
// the engine reads is read here, though the transcripts lie outside the repo.

/**
 * Token burn per plan (Claude, ChatGPT/Codex, Ollama), per model and per
 * machine, from local agent transcripts. Free and local: no LLM, no paid API.
 *
 *   - Claude Code appends per-message `usage` blocks to its projects folder
 *     (a `.jsonl` per session, subagents and workflow agents below it).
 *   - Codex logs cumulative `token_count` events, which also carry the plan's
 *     official used_percent for its 5-hour and weekly windows.
 *   - Ollama has no usage API: it gives a status only (GET /api/ps).
 *
 * Burn = input + output + cache writes; cache reads are not counted. A plan no
 * source reported is "not reported", never 0. An official gauge appears only
 * when a provider reported one.
 *
 * readLocalUsage() keeps a 60 s cache, serves a stale value while one refresh
 * runs behind it, and folds transcripts incrementally (per-file offsets), so a
 * request costs a stat. It only reads.
 */
import fs from 'node:fs';
import path from 'node:path';

export const USAGE_REFRESH_MS = 60_000;
const KEEP_DAYS = 31;
const DAY = 86_400_000;
/** Claude Code puts subagents two folders below a session and workflow agents two more. */
const CLAUDE_DEPTH = 5;
const CODEX_DEPTH = 4;

export type UsagePlan = 'claude' | 'codex' | 'ollama';
export const USAGE_PLANS: readonly UsagePlan[] = ['claude', 'codex', 'ollama'];

/** One machine's burn for one plan, model and day. */
export type UsageReading = { machine: string; plan: UsagePlan; day: string; model: string; input: number; output: number; cacheWrite: number };

export type Tot = { input: number; output: number; cacheWrite: number };
export const burnOf = (t: Tot) => t.input + t.output + t.cacheWrite;

/** Local calendar day for an ISO timestamp: the day the operator lived. */
export function dayKey(ts: string | number | Date): string {
  const d = new Date(ts);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

const pos = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.round(v) : 0);

// ── line parsers (pure) ────────────────────────────────────────────────────

export type ClaudeLine = { ts: string; model: string; cwd?: string; entrypoint?: string; sidechain: boolean } & Tot;

/** One Claude transcript line → counters, or null for anything that is not an
 *  assistant message with a usage block. */
export function parseClaudeLine(line: string): ClaudeLine | null {
  if (!line.includes('"usage"')) return null;
  let d: Record<string, unknown>;
  try {
    d = JSON.parse(line) as Record<string, unknown>;
  } catch {
    return null;
  }
  if (d.type !== 'assistant' || typeof d.timestamp !== 'string') return null;
  const msg = d.message as { model?: unknown; usage?: Record<string, unknown> } | undefined;
  const u = msg?.usage;
  if (!u) return null;
  return {
    ts: d.timestamp,
    model: typeof msg?.model === 'string' && msg.model ? msg.model : 'unknown',
    input: pos(u.input_tokens),
    output: pos(u.output_tokens),
    cacheWrite: pos(u.cache_creation_input_tokens),
    sidechain: d.isSidechain === true,
    ...(typeof d.cwd === 'string' ? { cwd: d.cwd } : {}),
    ...(typeof d.entrypoint === 'string' ? { entrypoint: d.entrypoint } : {}),
  };
}

// ── lanes: where the tokens burn, on this machine ──────────────────────────
//
// FounderOS's lanes named its operator's folders (an agent board, a sessions
// app). Here they are the kinds of Claude Code run this machine's transcripts
// hold:
//   - the claude-mem plugin's memory observer, whose sessions run headless
//     with their working folder under ~/.claude-mem/observer-sessions/;
//   - subagents, including workflow agents: lines marked isSidechain;
//   - other headless and SDK runs: an entrypoint starting `sdk`;
//   - everything else, a person's interactive session (entrypoint `cli`).

/** The lanes tokens burn in, in display order. */
export const BURN_LANES = ['sessions', 'subagents', 'automation', 'memory'] as const;
export type BurnLane = (typeof BURN_LANES)[number];
export const LANE_LABEL: Record<BurnLane, string> = {
  sessions: 'Interactive sessions',
  subagents: 'Subagents',
  automation: 'Headless and SDK runs',
  memory: 'Memory observer',
};

/** The memory observer, from the working folder. */
function laneFromCwd(cwd: string | undefined): BurnLane | null {
  if (cwd && /\/\.claude-mem\/observer-sessions(\/|$)/.test(cwd)) return 'memory';
  return null;
}

/** One Claude transcript line → its lane. */
export function classifyClaude(x: { cwd?: string; entrypoint?: string; sidechain?: boolean }): BurnLane {
  return laneFromCwd(x.cwd) ?? (x.sidechain ? 'subagents' : x.entrypoint?.startsWith('sdk') ? 'automation' : 'sessions');
}

/** One Codex session → its lane, from session_meta's cwd and originator. */
export function classifyCodex(x: { cwd?: string; originator?: string; source?: string }): BurnLane {
  return laneFromCwd(x.cwd) ?? (x.originator === 'codex_exec' || x.source === 'exec' ? 'automation' : 'sessions');
}

/** A Codex `session_meta` line → where the session ran, or null. */
export function parseCodexMeta(line: string): { cwd?: string; originator?: string; source?: string } | null {
  if (!line.includes('session_meta')) return null;
  try {
    const d = JSON.parse(line) as { type?: unknown; payload?: Record<string, unknown> };
    if (d.type !== 'session_meta' || !d.payload) return null;
    const str = (v: unknown) => (typeof v === 'string' ? v : undefined);
    return { cwd: str(d.payload.cwd), originator: str(d.payload.originator), source: str(d.payload.source) };
  } catch {
    return null;
  }
}

export type OfficialWindow = { usedPercent: number; windowMinutes: number; resetsAt: string | null };
export type CodexLine = { ts: string; cumulative: { input: number; output: number }; session: OfficialWindow | null; weekly: OfficialWindow | null };

function codexWindow(w: unknown): OfficialWindow | null {
  const o = w as { used_percent?: unknown; window_minutes?: unknown; resets_at?: unknown } | undefined;
  if (!o || typeof o.used_percent !== 'number' || typeof o.window_minutes !== 'number') return null;
  return { usedPercent: o.used_percent, windowMinutes: o.window_minutes, resetsAt: typeof o.resets_at === 'number' ? new Date(o.resets_at * 1000).toISOString() : null };
}

/** A Codex `token_count` event: CUMULATIVE for its session, plus any official gauge. */
export function parseCodexLine(line: string): CodexLine | null {
  if (!line.includes('token_count')) return null;
  let d: Record<string, unknown>;
  try {
    d = JSON.parse(line) as Record<string, unknown>;
  } catch {
    return null;
  }
  const payload = d.payload as { type?: unknown; info?: { total_token_usage?: Record<string, unknown> }; rate_limits?: Record<string, unknown> } | undefined;
  if (d.type !== 'event_msg' || payload?.type !== 'token_count') return null;
  const t = payload.info?.total_token_usage;
  if (!t || typeof d.timestamp !== 'string') return null;
  let session: OfficialWindow | null = null;
  let weekly: OfficialWindow | null = null;
  // Assign by window length, not slot: Codex reports the weekly window as `primary` at times.
  for (const w of payload.rate_limits ? [codexWindow(payload.rate_limits.primary), codexWindow(payload.rate_limits.secondary)] : []) {
    if (!w) continue;
    if (w.windowMinutes >= 7 * 24 * 60 * 0.9) weekly = w;
    else session = w;
  }
  return { ts: d.timestamp, cumulative: { input: pos(t.input_tokens), output: pos(t.output_tokens) }, session, weekly };
}

// ── the local reader (incremental, cached) ─────────────────────────────────

type FileState = {
  size: number;
  offset: number;
  mtimeMs: number;
  perDayModel: Record<string, Record<string, Tot>>;
  /** Claude: burn per day per lane, folded with the models */
  perDayLane: Record<string, Partial<Record<BurnLane, number>>>;
  codexLast: CodexLine | null;
  /** Codex: the session's lane from its session_meta line */
  codexLane: BurnLane | null;
};
const newFileState = (): FileState => ({ size: 0, offset: 0, mtimeMs: 0, perDayModel: {}, perDayLane: {}, codexLast: null, codexLane: null });

/** This machine's burn per plan, day and lane. */
export type LaneReading = { plan: UsagePlan; day: string; lane: BurnLane; burn: number };

/** Where the reader looks, and the name it gives this machine. */
export type UsageSources = { claudeDir: string; codexDir: string; machine: string };

export type LocalUsage = {
  machine: string;
  readings: UsageReading[];
  /** Burn per lane on this machine. */
  lanes: LaneReading[];
  /** Which local sources exist on this machine (a missing folder is not 0). */
  sources: { claude: boolean; codex: boolean };
  official: { codex: { session: OfficialWindow | null; weekly: OfficialWindow | null; at: string } | null };
  readAt: string;
  parseMs: number;
};

function listJsonl(dir: string, newerThanMs: number, maxDepth: number): { file: string; size: number; mtimeMs: number }[] {
  const out: { file: string; size: number; mtimeMs: number }[] = [];
  const walk = (d: string, depth: number) => {
    if (depth > maxDepth) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(d, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p, depth + 1);
      else if (e.isFile() && e.name.endsWith('.jsonl')) {
        try {
          const st = fs.statSync(p);
          if (st.mtimeMs >= newerThanMs) out.push({ file: p, size: st.size, mtimeMs: st.mtimeMs });
        } catch {
          /* raced deletion */
        }
      }
    }
  };
  walk(dir, 0);
  return out;
}

/** Read the complete lines appended since `state.offset`. */
function tailLines(file: string, state: FileState, size: number): string[] {
  if (size < state.size) {
    // rewritten shorter: start again
    state.offset = 0;
    state.perDayModel = {};
    state.perDayLane = {};
    state.codexLast = null;
    state.codexLane = null;
  }
  if (size <= state.offset) return [];
  const fd = fs.openSync(file, 'r');
  try {
    const len = size - state.offset;
    const buf = Buffer.alloc(len);
    fs.readSync(fd, buf, 0, len, state.offset);
    const text = buf.toString('utf8');
    const lastNl = text.lastIndexOf('\n');
    if (lastNl < 0) return []; // partial line: fold it next time, once complete
    state.offset += Buffer.byteLength(text.slice(0, lastNl + 1), 'utf8');
    return text.slice(0, lastNl).split('\n');
  } finally {
    fs.closeSync(fd);
  }
}

type ReaderCache = { key: string; files: Map<string, FileState>; value: LocalUsage | null; at: number; pending: Promise<LocalUsage> | null };
const g = globalThis as typeof globalThis & { __jarvisUsage?: ReaderCache };
const cache: ReaderCache = (g.__jarvisUsage ??= { key: '', files: new Map(), value: null, at: 0, pending: null });

/** Starts the cache again when the sources change, so a reading never mixes two sets of folders. */
function cacheFor(sources: UsageSources): ReaderCache {
  const key = JSON.stringify([sources.claudeDir, sources.codexDir, sources.machine]);
  if (cache.key !== key) {
    cache.key = key;
    cache.files = new Map();
    cache.value = null;
    cache.at = 0;
    cache.pending = null;
  }
  return cache;
}

/** One full pass over this machine's transcripts (incremental per file). */
export function scanLocalUsage(sources: UsageSources, now: Date = new Date()): LocalUsage {
  const files = cacheFor(sources).files;
  const started = Date.now();
  const since = now.getTime() - KEEP_DAYS * DAY;
  const keepFrom = dayKey(since);
  const readAt = now.toISOString();
  const machine = sources.machine;
  const agg = new Map<string, Tot>(); // plan|day|model
  const add = (plan: UsagePlan, day: string, model: string, t: Tot) => {
    if (day < keepFrom) return;
    const k = `${plan}|${day}|${model}`;
    const cur = agg.get(k) ?? { input: 0, output: 0, cacheWrite: 0 };
    agg.set(k, { input: cur.input + t.input, output: cur.output + t.output, cacheWrite: cur.cacheWrite + t.cacheWrite });
  };
  const laneAgg = new Map<string, number>(); // plan|day|lane
  const addLane = (plan: UsagePlan, day: string, lane: BurnLane, burn: number) => {
    if (day < keepFrom || burn <= 0) return;
    const k = `${plan}|${day}|${lane}`;
    laneAgg.set(k, (laneAgg.get(k) ?? 0) + burn);
  };
  const seen = new Set<string>();

  const cDir = sources.claudeDir;
  const claudeExists = fs.existsSync(cDir);
  if (claudeExists) {
    for (const f of listJsonl(cDir, since, CLAUDE_DEPTH)) {
      seen.add(f.file);
      const st = files.get(f.file) ?? newFileState();
      for (const line of tailLines(f.file, st, f.size)) {
        const p = parseClaudeLine(line);
        if (!p) continue;
        const day = dayKey(p.ts);
        const m = ((st.perDayModel[day] ??= {})[p.model] ??= { input: 0, output: 0, cacheWrite: 0 });
        m.input += p.input;
        m.output += p.output;
        m.cacheWrite += p.cacheWrite;
        const lane = classifyClaude(p);
        const l = (st.perDayLane[day] ??= {});
        l[lane] = (l[lane] ?? 0) + burnOf(p);
      }
      st.size = f.size;
      st.mtimeMs = f.mtimeMs;
      files.set(f.file, st);
      for (const [day, models] of Object.entries(st.perDayModel)) for (const [model, t] of Object.entries(models)) add('claude', day, model, t);
      for (const [day, lanes] of Object.entries(st.perDayLane)) for (const [lane, b] of Object.entries(lanes)) addLane('claude', day, lane as BurnLane, b ?? 0);
    }
  }

  const xDir = sources.codexDir;
  const codexExists = fs.existsSync(xDir);
  let official: LocalUsage['official']['codex'] = null;
  if (codexExists) {
    for (const f of listJsonl(xDir, since, CODEX_DEPTH)) {
      seen.add(f.file);
      const st = files.get(f.file) ?? newFileState();
      for (const line of tailLines(f.file, st, f.size)) {
        const meta = st.codexLane ? null : parseCodexMeta(line);
        if (meta) st.codexLane = classifyCodex(meta);
        const p = parseCodexLine(line);
        if (p) st.codexLast = { ...p, session: p.session ?? st.codexLast?.session ?? null, weekly: p.weekly ?? st.codexLast?.weekly ?? null };
      }
      st.size = f.size;
      st.mtimeMs = f.mtimeMs;
      files.set(f.file, st);
      const last = st.codexLast;
      if (!last) continue;
      // Cumulative per session: the session's final total lands on its last day.
      add('codex', dayKey(last.ts), 'codex', { input: last.cumulative.input, output: last.cumulative.output, cacheWrite: 0 });
      addLane('codex', dayKey(last.ts), st.codexLane ?? 'sessions', last.cumulative.input + last.cumulative.output);
      if ((last.session || last.weekly) && (!official || last.ts > official.at)) official = { session: last.session, weekly: last.weekly, at: last.ts };
    }
  }
  for (const k of [...files.keys()]) if (!seen.has(k)) files.delete(k);

  const readings: UsageReading[] = [...agg.entries()].map(([k, t]) => {
    const [plan, day, model] = k.split('|') as [UsagePlan, string, string];
    return { machine, plan, day, model, input: t.input, output: t.output, cacheWrite: t.cacheWrite };
  });
  const lanes: LaneReading[] = [...laneAgg.entries()].map(([k, burn]) => {
    const [plan, day, lane] = k.split('|') as [UsagePlan, string, BurnLane];
    return { plan, day, lane, burn };
  });
  return { machine, readings, lanes, sources: { claude: claudeExists, codex: codexExists }, official: { codex: official }, readAt, parseMs: Date.now() - started };
}

/**
 * The cached local reading. Fresh (< 60 s) returns at once; stale returns the
 * last value and starts one refresh; only a cold process waits for a scan.
 */
export async function readLocalUsage(sources: UsageSources, opts: { now?: Date; force?: boolean } = {}): Promise<LocalUsage> {
  const now = opts.now ?? new Date();
  const c = cacheFor(sources);
  const age = now.getTime() - c.at;
  const refresh = () => {
    c.pending ??= Promise.resolve()
      .then(() => scanLocalUsage(sources, now))
      .then((v) => {
        c.value = v;
        c.at = Date.now();
        return v;
      })
      .finally(() => {
        c.pending = null;
      });
    return c.pending;
  };
  if (c.value && !opts.force) {
    if (age >= USAGE_REFRESH_MS) void refresh().catch(() => undefined);
    return c.value;
  }
  return refresh();
}

// ── Ollama status (local, free) ────────────────────────────────────────────

export type OllamaState = { state: 'up' | 'down'; models: string[]; error: string | null };

/** Ollama's loaded models, by a GET of /api/ps at `base`. */
export async function ollamaState(base: string, fetchFn: typeof fetch = fetch): Promise<OllamaState> {
  const root = base.replace(/\/$/, '');
  try {
    const res = await fetchFn(`${root}/api/ps`, { method: 'GET', cache: 'no-store', signal: AbortSignal.timeout(800) });
    if (!res.ok) return { state: 'down', models: [], error: `HTTP ${res.status}` };
    const body = (await res.json()) as { models?: { name?: unknown }[] };
    return { state: 'up', models: (body.models ?? []).map((m) => (typeof m.name === 'string' ? m.name : '')).filter(Boolean), error: null };
  } catch (err) {
    return { state: 'down', models: [], error: err instanceof Error ? err.message : String(err) };
  }
}

// ── the summary (pure) ─────────────────────────────────────────────────────

export const PLAN_LABEL: Record<UsagePlan, string> = { claude: 'Claude', codex: 'ChatGPT / Codex', ollama: 'Ollama' };

export type PlanSummary = {
  plan: UsagePlan;
  label: string;
  /** false = no source reported this plan in the window: render "Not reported", never 0 */
  reported: boolean;
  burn: number | null;
  days: { day: string; burn: number }[] | null;
  byModel: { model: string; burn: number }[];
  machines: { machine: string; burn: number }[];
  /** only a provider-reported gauge; null otherwise (no invented "% of limit") */
  official: { session: OfficialWindow | null; weekly: OfficialWindow | null; at: string } | null;
};

export type UsageSummary = {
  range: 7 | 30;
  plans: PlanSummary[];
  /** null when no plan was reported */
  totalBurn: number | null;
  topBurner: { machine: string; plan: UsagePlan; burn: number } | null;
};

export function summarizeUsage(input: { readings: UsageReading[]; official: { codex: PlanSummary['official'] }; range: 7 | 30; now: Date }): UsageSummary {
  const days: string[] = [];
  for (let k = input.range - 1; k >= 0; k--) days.push(dayKey(input.now.getTime() - k * DAY));
  const from = days[0] ?? '';
  const to = days[days.length - 1] ?? '';
  const rows = input.readings.filter((r) => r.day >= from && r.day <= to);
  const plans = USAGE_PLANS.map((plan): PlanSummary => {
    const mine = rows.filter((r) => r.plan === plan);
    if (mine.length === 0) {
      return { plan, label: PLAN_LABEL[plan], reported: false, burn: null, days: null, byModel: [], machines: [], official: plan === 'codex' ? input.official.codex : null };
    }
    const perDay = new Map(days.map((d) => [d, 0]));
    const perModel = new Map<string, number>();
    const perMachine = new Map<string, number>();
    for (const r of mine) {
      const b = burnOf(r);
      perDay.set(r.day, (perDay.get(r.day) ?? 0) + b);
      perModel.set(r.model, (perModel.get(r.model) ?? 0) + b);
      perMachine.set(r.machine, (perMachine.get(r.machine) ?? 0) + b);
    }
    const burn = [...perDay.values()].reduce((a, b) => a + b, 0);
    return {
      plan,
      label: PLAN_LABEL[plan],
      reported: true,
      burn,
      days: days.map((d) => ({ day: d, burn: perDay.get(d) ?? 0 })),
      byModel: [...perModel.entries()].map(([model, b]) => ({ model, burn: b })).sort((a, b) => b.burn - a.burn),
      machines: [...perMachine.entries()].map(([machine, b]) => ({ machine, burn: b })).sort((a, b) => b.burn - a.burn),
      official: plan === 'codex' ? input.official.codex : null,
    };
  });
  let top: UsageSummary['topBurner'] = null;
  for (const p of plans) for (const m of p.machines) if (!top || m.burn > top.burn) top = { machine: m.machine, plan: p.plan, burn: m.burn };
  const reported = plans.filter((p) => p.reported);
  return { range: input.range, plans, totalBurn: reported.length === 0 ? null : reported.reduce((a, p) => a + (p.burn ?? 0), 0), topBurner: top };
}

/** Burn per lane over the range, this machine only. */
export function summarizeLanes(input: { lanes: LaneReading[]; range: 7 | 30; now: Date; plan?: UsagePlan }): { lane: BurnLane; label: string; burn: number }[] {
  const from = dayKey(input.now.getTime() - (input.range - 1) * DAY);
  const to = dayKey(input.now);
  const tot = new Map<BurnLane, number>(BURN_LANES.map((l) => [l, 0]));
  for (const r of input.lanes) {
    if (r.day < from || r.day > to || (input.plan && r.plan !== input.plan)) continue;
    tot.set(r.lane, (tot.get(r.lane) ?? 0) + r.burn);
  }
  return BURN_LANES.map((lane) => ({ lane, label: LANE_LABEL[lane], burn: tot.get(lane) ?? 0 }));
}
