// Adapted from FounderOS (https://github.com/Bennettxai/FounderOS), commit e26392c,
// lib/usage-payload.ts. MIT licence, Copyright (c) 2026 FounderOS: see THIRD-PARTY-NOTICES.md.
//
// Rewritten here: the usage route's answer is built from this machine's agent
// transcripts and Ollama's status alone. FounderOS's database of pushed
// readings, its push route and token, its demo and filming guard and its
// sample data are left behind. Each source path is a setting with an
// environment variable that overrides it; a missing path gives an answer that
// says so, never an error. A plan no source reported reads "not reported",
// with the reason, never zero. It only reads: the transcripts through the
// reader's 60-second cache (engine/read/agent-transcripts.ts), and Ollama's status by a GET on
// the loopback address, and an address that is not loopback is not asked.
import os from 'node:os';
import path from 'node:path';
import type { Env } from '../core/command-result';
import { envSetting } from '../core/setting';
import { ollamaState, readLocalUsage, summarizeLanes, summarizeUsage, type BurnLane, type OllamaState, type PlanSummary, type UsagePlan, type UsageSources } from '../read/agent-transcripts';
import type { RouteAnswer } from './answer';

export const CLAUDE_PROJECTS_DIR_ENV = 'AGENTIC_OS_CLAUDE_PROJECTS_DIR';
export const CODEX_SESSIONS_DIR_ENV = 'AGENTIC_OS_CODEX_SESSIONS_DIR';
export const OLLAMA_URL_ENV = 'AGENTIC_OS_OLLAMA_URL';
export const USAGE_MACHINE_ENV = 'AGENTIC_OS_USAGE_MACHINE';
const DEFAULT_OLLAMA_URL = 'http://127.0.0.1:11434';

export const USAGE_FOOTNOTE = 'Burn = input + output + cache writes. Cache reads are not counted.';

/** The Usage route's settings, each overridden by its environment variable. */
export type UsageSettings = UsageSources & { ollamaUrl: string };

export function usageSettings(env: Env = process.env): UsageSettings {
  return {
    claudeDir: path.resolve(envSetting(env, CLAUDE_PROJECTS_DIR_ENV) ?? path.join(os.homedir(), '.claude', 'projects')),
    codexDir: path.resolve(envSetting(env, CODEX_SESSIONS_DIR_ENV) ?? path.join(os.homedir(), '.codex', 'sessions')),
    ollamaUrl: envSetting(env, OLLAMA_URL_ENV) ?? DEFAULT_OLLAMA_URL,
    machine: (envSetting(env, USAGE_MACHINE_ENV) ?? os.hostname().replace(/\.local$/i, '')).slice(0, 120) || 'this machine',
  };
}

export type UsageSource = { path: string; found: boolean };

export type OllamaSource = { url: string; state: OllamaState['state'] | 'not checked'; models: string[]; error: string | null };

export type UsagePlanAnswer = PlanSummary & {
  /** Why a plan reads "not reported"; null when it was reported. */
  reason: string | null;
};

export type Usage = {
  range: 7 | 30;
  machine: string;
  sources: { claude: UsageSource; codex: UsageSource; ollama: OllamaSource };
  /**
   * `read` when at least one transcript folder was found; `missing` when
   * neither was, and then `message` names the folders looked in.
   */
  state: 'read' | 'missing';
  /** What a reader should know first: that no source was found; null otherwise. */
  message: string | null;
  plans: UsagePlanAnswer[];
  /** null when no plan was reported. */
  totalBurn: number | null;
  topBurner: { machine: string; plan: UsagePlan; burn: number } | null;
  /** Burn per lane on this machine; null when no transcript folder was found. */
  lanes: { lane: BurnLane; label: string; burn: number }[] | null;
  readAt: string;
  footnote: string;
};

export const parseRange = (v: string | null | undefined): 7 | 30 => (v === '30' ? 30 : 7);

const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]', '::1']);

function isLoopback(url: string): boolean {
  try {
    const host = new URL(url).hostname;
    return LOOPBACK.has(host) || /^127\.\d+\.\d+\.\d+$/.test(host);
  } catch {
    return false;
  }
}

async function ollamaSource(url: string): Promise<OllamaSource> {
  if (!isLoopback(url)) return { url, state: 'not checked', models: [], error: 'Not a loopback address, so it is not asked.' };
  return { url, ...(await ollamaState(url)) };
}

function reasonFor(plan: PlanSummary, sources: Usage['sources'], range: 7 | 30): string | null {
  if (plan.reported) return null;
  if (plan.plan === 'ollama') return 'Ollama keeps no token counts, so its burn is not reported; its status is shown instead.';
  const source = plan.plan === 'claude' ? { name: 'Claude Code', folder: 'Claude Code projects folder', ...sources.claude } : { name: 'Codex', folder: 'Codex sessions folder', ...sources.codex };
  return source.found ? `No ${source.name} usage in the last ${range} days.` : `No ${source.folder} at ${source.path}.`;
}

/** The usage answer: burn per plan, model and machine, and the lanes, for `?range=7|30`. */
export async function usageAnswer(url: string, env: Env = process.env): Promise<RouteAnswer<Usage>> {
  const range = parseRange(new URL(url, 'http://localhost').searchParams.get('range'));
  const settings = usageSettings(env);
  const now = new Date();
  const [local, ollama] = await Promise.all([readLocalUsage(settings, { now }), ollamaSource(settings.ollamaUrl)]);
  const summary = summarizeUsage({ readings: local.readings, official: { codex: local.official.codex }, range, now });
  const sources: Usage['sources'] = {
    claude: { path: settings.claudeDir, found: local.sources.claude },
    codex: { path: settings.codexDir, found: local.sources.codex },
    ollama,
  };
  const found = local.sources.claude || local.sources.codex;
  return {
    status: 200,
    body: {
      range,
      machine: local.machine,
      sources,
      state: found ? 'read' : 'missing',
      message: found ? null : `No agent transcripts were found: there is no folder at ${settings.claudeDir} or at ${settings.codexDir}.`,
      plans: summary.plans.map((plan) => ({ ...plan, reason: reasonFor(plan, sources, range) })),
      totalBurn: summary.totalBurn,
      topBurner: summary.topBurner,
      lanes: found ? summarizeLanes({ lanes: local.lanes, range, now }) : null,
      readAt: local.readAt,
      footnote: USAGE_FOOTNOTE,
    },
  };
}
