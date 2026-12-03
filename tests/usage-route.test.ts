// The Usage route, called as Next.js calls it: the handler is imported and
// given a request, against fixture agent transcripts in a temp folder
// (tests/fixture-usage.ts). Ollama's status is a stubbed fetch, so no test
// touches the network, and every source path is set, so no test reads the
// real ~/.claude or ~/.codex.
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { GET as getUsage } from '@/app/api/usage/route';
import { makeTempDir, readTree, removeTempDirs } from './fixture-roadmap';
import { FIXTURE_MODELS, claudeLine, writeUsageFixture } from './fixture-usage';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  removeTempDirs();
});

const OLLAMA_URL = 'http://127.0.0.1:11434';

/** Ollama on the loopback address, as a stub: up with one model loaded, or not answering. */
function ollama(state: 'up' | 'down'): ReturnType<typeof vi.fn> {
  const fetch = vi.fn(async (url: string) => {
    if (state === 'down') throw new Error('connect ECONNREFUSED 127.0.0.1:11434');
    expect(url).toBe(`${OLLAMA_URL}/api/ps`);
    return Response.json({ models: [{ name: 'llama3:8b' }] });
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

/** Points the route at the fixture transcripts (or at the paths given) and names this machine. */
function serve(sources: { claudeDir: string; codexDir: string }): void {
  vi.stubEnv('AGENTIC_OS_CLAUDE_PROJECTS_DIR', sources.claudeDir);
  vi.stubEnv('AGENTIC_OS_CODEX_SESSIONS_DIR', sources.codexDir);
  vi.stubEnv('AGENTIC_OS_OLLAMA_URL', OLLAMA_URL);
  vi.stubEnv('AGENTIC_OS_USAGE_MACHINE', 'workstation');
}

async function usage(query = ''): Promise<{ status: number; body: any }> {
  const response = await getUsage(new Request(`http://localhost/api/usage${query}`));
  return { status: response.status, body: await response.json() };
}

const plan = (body: any, id: string) => body.plans.find((p: any) => p.plan === id);

describe('the usage route', () => {
  test('gives the burn per plan, per model and per machine from the local transcripts, cache reads and lines out of the window not counted', async () => {
    serve(writeUsageFixture(makeTempDir('usage')));
    ollama('up');

    const { status, body } = await usage();

    expect(status).toBe(200);
    expect(body.range).toBe(7);
    expect(body.machine).toBe('workstation');
    expect(body.plans.map((p: any) => p.plan)).toEqual(['claude', 'codex', 'ollama']);
    expect(plan(body, 'claude')).toMatchObject({
      label: 'Claude',
      reported: true,
      burn: 290,
      byModel: [
        { model: FIXTURE_MODELS.opus, burn: 220 },
        { model: FIXTURE_MODELS.sonnet, burn: 60 },
        { model: FIXTURE_MODELS.haiku, burn: 10 },
      ],
      machines: [{ machine: 'workstation', burn: 290 }],
    });
    expect(plan(body, 'claude').days).toHaveLength(7);
    expect(plan(body, 'codex')).toMatchObject({ label: 'ChatGPT / Codex', reported: true, burn: 700, byModel: [{ model: 'codex', burn: 700 }], machines: [{ machine: 'workstation', burn: 700 }] });
    expect(plan(body, 'codex').official.weekly).toMatchObject({ usedPercent: 41, windowMinutes: 10080 });
    expect(body.totalBurn).toBe(990);
    expect(body.topBurner).toEqual({ machine: 'workstation', plan: 'codex', burn: 700 });
  });

  test('reads a plan no source reported as "not reported", never zero, and says why', async () => {
    serve(writeUsageFixture(makeTempDir('usage')));
    ollama('up');

    const { body } = await usage();

    const local = plan(body, 'ollama');
    expect(local).toMatchObject({ reported: false, burn: null, days: null, byModel: [], machines: [] });
    expect(local.reason).toMatch(/Ollama keeps no token counts/);
    expect(body.sources.ollama).toEqual({ url: OLLAMA_URL, state: 'up', models: ['llama3:8b'], error: null });
  });

  test('sorts the burn into the lanes of this machine: interactive sessions, subagents, headless runs and the memory observer', async () => {
    serve(writeUsageFixture(makeTempDir('usage')));
    ollama('up');

    const { body } = await usage();

    expect(body.lanes).toEqual([
      { lane: 'sessions', label: 'Interactive sessions', burn: 190 + 700 },
      { lane: 'subagents', label: 'Subagents', burn: 70 },
      { lane: 'automation', label: 'Headless and SDK runs', burn: 20 },
      { lane: 'memory', label: 'Memory observer', burn: 10 },
    ]);
  });

  test('a missing source path gives an answer that says so, not an error, and its plan reads "not reported"', async () => {
    const root = makeTempDir('usage');
    const { claudeDir } = writeUsageFixture(root);
    const codexDir = path.join(root, 'no-codex-here');
    serve({ claudeDir, codexDir });
    ollama('down');

    const { status, body } = await usage();

    expect(status).toBe(200);
    expect(body.sources.claude).toEqual({ path: claudeDir, found: true });
    expect(body.sources.codex).toEqual({ path: codexDir, found: false });
    expect(plan(body, 'codex')).toMatchObject({ reported: false, burn: null });
    expect(plan(body, 'codex').reason).toBe(`No Codex sessions folder at ${codexDir}.`);
    expect(plan(body, 'claude').burn).toBe(290);
    expect(body.sources.ollama).toMatchObject({ state: 'down', models: [], error: expect.stringContaining('ECONNREFUSED') });
    expect(body.configured).toBe(true);
  });

  test('with every transcript path missing, the answer says no source was found and reports nothing as zero', async () => {
    const root = makeTempDir('usage');
    serve({ claudeDir: path.join(root, 'no-claude'), codexDir: path.join(root, 'no-codex') });
    ollama('down');

    const { status, body } = await usage();

    expect(status).toBe(200);
    expect(body.configured).toBe(false);
    expect(body.message).toBe(`No agent transcripts were found: there is no folder at ${path.join(root, 'no-claude')} or at ${path.join(root, 'no-codex')}.`);
    expect(body.plans.map((p: any) => [p.plan, p.reported, p.burn])).toEqual([
      ['claude', false, null],
      ['codex', false, null],
      ['ollama', false, null],
    ]);
    expect(body.lanes).toBeNull();
    expect(body.totalBurn).toBeNull();
  });

  test('a folder with no usage in the window reads "not reported" for its plan, and says so', async () => {
    const root = makeTempDir('usage');
    const claudeDir = path.join(root, 'claude');
    fs.mkdirSync(claudeDir);
    serve({ claudeDir, codexDir: path.join(root, 'no-codex') });
    ollama('down');

    const { body } = await usage();

    expect(body.configured).toBe(true);
    expect(plan(body, 'claude')).toMatchObject({ reported: false, burn: null, reason: 'No Claude Code usage in the last 7 days.' });
  });

  test('?range=30 widens the window to thirty days', async () => {
    serve(writeUsageFixture(makeTempDir('usage')));
    ollama('up');

    const { body } = await usage('?range=30');

    expect(body.range).toBe(30);
    expect(plan(body, 'claude').days).toHaveLength(30);
  });

  test('asks Ollama for its status only on the loopback address', async () => {
    serve(writeUsageFixture(makeTempDir('usage')));
    vi.stubEnv('AGENTIC_OS_OLLAMA_URL', 'http://ollama.example.com:11434');
    const fetch = ollama('up');

    const { body } = await usage();

    expect(fetch).not.toHaveBeenCalled();
    expect(body.sources.ollama).toEqual({ url: 'http://ollama.example.com:11434', state: 'not checked', models: [], error: 'Not a loopback address, so it is not asked.' });
  });
});

describe('the usage route keeps a reading for a minute', () => {
  test('serves the cached reading within 60 seconds, then the stale one while one refresh runs, which folds in only the lines appended since', async () => {
    const start = Date.now();
    vi.useFakeTimers({ toFake: ['Date'], now: start });
    const root = makeTempDir('usage');
    const { claudeDir, codexDir } = writeUsageFixture(root, start);
    serve({ claudeDir, codexDir });
    ollama('up');
    const session = path.join(claudeDir, '-home-op-Code-app', 'session-1.jsonl');
    const appended = claudeLine({ at: start - 60_000, model: FIXTURE_MODELS.opus, input: 1, output: 2, cacheWrite: 3, cwd: '/home/op/Code/app', entrypoint: 'cli' });

    expect(plan((await usage()).body, 'claude').burn).toBe(290);
    fs.appendFileSync(session, `${appended}\n`);

    vi.setSystemTime(start + 30_000);
    expect(plan((await usage()).body, 'claude').burn).toBe(290);

    vi.setSystemTime(start + 61_000);
    expect(plan((await usage()).body, 'claude').burn).toBe(290);
    await vi.waitFor(async () => expect(plan((await usage()).body, 'claude').burn).toBe(296));

    // A line still being written, with no newline yet, waits until it is whole.
    fs.appendFileSync(session, appended.slice(0, 40));
    vi.setSystemTime(start + 130_000);
    await usage();
    vi.setSystemTime(start + 200_000);
    await usage();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(plan((await usage()).body, 'claude').burn).toBe(296);
  });
});

describe('the usage route writes nothing', () => {
  test('leaves the fixture folders as they were and runs no command', async () => {
    const root = makeTempDir('usage');
    serve(writeUsageFixture(root));
    vi.stubEnv('PATH', makeTempDir('empty-path'));
    const fetch = ollama('up');
    const before = readTree(root);
    const writes = (['writeFileSync', 'appendFileSync', 'renameSync', 'rmSync', 'unlinkSync', 'mkdirSync', 'copyFileSync', 'writeSync'] as const).map((name) => vi.spyOn(fs, name));

    const answers = [await usage(), await usage('?range=30')];

    for (const spy of writes) {
      expect(spy).not.toHaveBeenCalled();
      spy.mockRestore();
    }
    expect(answers.map((answer) => answer.status)).toEqual([200, 200]);
    expect(readTree(root)).toEqual(before);
    // The only call out is the GET of Ollama's status on the loopback address.
    for (const [url, init] of fetch.mock.calls as [string, RequestInit | undefined][]) {
      expect(url).toBe(`${OLLAMA_URL}/api/ps`);
      expect(init?.method ?? 'GET').toBe('GET');
    }
  });
});
