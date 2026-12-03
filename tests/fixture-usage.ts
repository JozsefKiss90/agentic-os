// Fixture agent transcripts for the Usage route, laid out as Claude Code and
// Codex lay them out on this machine, in a temp folder (or a folder the caller
// names). Timestamps are set back from `now`, so the lines fall in the route's
// seven-day window whatever day the tests run.
//
// What the fixture holds, in burn (input + output + cache writes; cache reads
// are not counted):
//
//   Claude, 290 in all
//     an interactive session (cli):        opus 160, sonnet 30
//     a subagent of that session:          opus 60
//     a workflow's subagent, deeper down:  sonnet 10
//     a headless run (sdk-cli):            sonnet 20
//     a memory observer session (sdk-cli, cwd under ~/.claude-mem/observer-sessions): haiku 10
//     a line forty days old, out of the window, and lines with no usage block
//   Codex, 700: one interactive session whose last cumulative count is 500 in and 200 out, with a weekly gauge of 41 %
//   Ollama: nothing; it keeps no token counts
import fs from 'node:fs';
import path from 'node:path';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

export const FIXTURE_MODELS = { opus: 'claude-opus-fixture', sonnet: 'claude-sonnet-fixture', haiku: 'claude-haiku-fixture' } as const;

type ClaudeLine = { at: number; model: string; input: number; output: number; cacheWrite: number; cwd: string; entrypoint: string; sidechain?: boolean };

/** One assistant line as Claude Code writes it, with a cache read that must not be counted. */
export function claudeLine(line: ClaudeLine): string {
  return JSON.stringify({
    parentUuid: null,
    isSidechain: line.sidechain ?? false,
    type: 'assistant',
    timestamp: new Date(line.at).toISOString(),
    cwd: line.cwd,
    entrypoint: line.entrypoint,
    message: {
      model: line.model,
      role: 'assistant',
      usage: { input_tokens: line.input, output_tokens: line.output, cache_creation_input_tokens: line.cacheWrite, cache_read_input_tokens: 5000 },
    },
  });
}

function write(file: string, lines: string[]): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${lines.join('\n')}\n`);
}

export type UsageFixture = { claudeDir: string; codexDir: string };

/** Writes the fixture transcripts under `root`: `claude/` for Claude Code's projects folder, `codex/` for Codex's sessions folder. */
export function writeUsageFixture(root: string, now: number = Date.now()): UsageFixture {
  const claudeDir = path.join(root, 'claude');
  const codexDir = path.join(root, 'codex');
  const at = now - 2 * HOUR;
  const app = '/home/op/Code/app';
  const project = path.join(claudeDir, '-home-op-Code-app');

  write(path.join(project, 'session-1.jsonl'), [
    JSON.stringify({ type: 'user', timestamp: new Date(at).toISOString(), cwd: app, message: { role: 'user', content: 'hello' } }),
    claudeLine({ at, model: FIXTURE_MODELS.opus, input: 100, output: 50, cacheWrite: 10, cwd: app, entrypoint: 'cli' }),
    claudeLine({ at: at + 60_000, model: FIXTURE_MODELS.sonnet, input: 20, output: 10, cacheWrite: 0, cwd: app, entrypoint: 'cli' }),
    '{"type":"assistant","usage": not json',
    claudeLine({ at: now - 40 * DAY, model: FIXTURE_MODELS.opus, input: 9000, output: 9000, cacheWrite: 0, cwd: app, entrypoint: 'cli' }),
  ]);
  write(path.join(project, 'session-1', 'subagents', 'agent-a.jsonl'), [
    claudeLine({ at, model: FIXTURE_MODELS.opus, input: 40, output: 20, cacheWrite: 0, cwd: app, entrypoint: 'cli', sidechain: true }),
  ]);
  write(path.join(project, 'session-1', 'subagents', 'workflows', 'wf_1', 'agent-b.jsonl'), [
    claudeLine({ at, model: FIXTURE_MODELS.sonnet, input: 5, output: 5, cacheWrite: 0, cwd: app, entrypoint: 'cli', sidechain: true }),
  ]);
  write(path.join(project, 'headless.jsonl'), [claudeLine({ at, model: FIXTURE_MODELS.sonnet, input: 15, output: 5, cacheWrite: 0, cwd: app, entrypoint: 'sdk-cli' })]);
  write(path.join(claudeDir, '-home-op--claude-mem-observer-sessions--1', 'observer.jsonl'), [
    claudeLine({ at, model: FIXTURE_MODELS.haiku, input: 7, output: 3, cacheWrite: 0, cwd: '/home/op/.claude-mem/observer-sessions/-1', entrypoint: 'sdk-cli' }),
  ]);

  const day = new Date(at);
  const rollout = path.join(codexDir, String(day.getFullYear()), String(day.getMonth() + 1).padStart(2, '0'), String(day.getDate()).padStart(2, '0'), 'rollout-1.jsonl');
  const tokenCount = (input: number, output: number, minutesLater: number) =>
    JSON.stringify({
      timestamp: new Date(at + minutesLater * 60_000).toISOString(),
      type: 'event_msg',
      payload: {
        type: 'token_count',
        info: { total_token_usage: { input_tokens: input, output_tokens: output } },
        rate_limits: { primary: { used_percent: 41, window_minutes: 10080, resets_at: Math.floor((now + 3 * DAY) / 1000) } },
      },
    });
  write(rollout, [
    JSON.stringify({ timestamp: new Date(at).toISOString(), type: 'session_meta', payload: { cwd: app, originator: 'codex_cli_rs', source: 'cli' } }),
    tokenCount(300, 100, 1),
    tokenCount(500, 200, 2),
  ]);
  return { claudeDir, codexDir };
}
