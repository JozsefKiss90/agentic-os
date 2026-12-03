// The skills routes, called as Next.js calls them: the handlers are imported
// and given a request, against a fixture skills folder in a temp folder named
// by AGENTIC_OS_SKILLS_DIR, never the machine's own ~/.claude/skills. The
// listing gives each installed skill with its group and description; one
// skill's full text is given only by an id the listing gave.
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { GET as getSkills } from '@/app/api/skills/route';
import { GET as getSkill } from '@/app/api/skills/[id]/route';
import { makeTempDir, removeTempDirs } from './fixture-roadmap';

afterEach(() => {
  vi.unstubAllEnvs();
  removeTempDirs();
});

function write(dir: string, file: string, content: string): void {
  fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
  fs.writeFileSync(path.join(dir, file), content);
}

const skillMd = (name: string, description: string, body = `# ${name}\n\nThe body.\n`): string => ['---', `name: ${name}`, `description: ${description}`, '---', '', body].join('\n');

/**
 * Five skills: writing-beats and writing-shape share their first word, so they
 * are grouped under it; tdd says nothing and has no family, so it is
 * ungrouped; deck-dna names its group in a GROUP file; quoted has a folded
 * block description and a frontmatter name other than its folder's. Beside
 * them, a plain file and a folder with no SKILL.md, which are not skills.
 */
function fixtureSkills(): string {
  const dir = makeTempDir('skills-');
  write(dir, 'writing-beats/SKILL.md', skillMd('writing-beats', 'Find the beats of a draft.'));
  write(dir, 'writing-shape/SKILL.md', skillMd('writing-shape', '"Shape a draft."'));
  write(dir, 'tdd/SKILL.md', skillMd('tdd', 'Test-driven development.', '# TDD\n\nRed, then green.\n'));
  write(dir, 'deck-dna/SKILL.md', skillMd('deck-dna', 'Read a deck.'));
  write(dir, 'deck-dna/GROUP', 'Design/Decks\n');
  write(dir, 'quoted/SKILL.md', ['---', 'name: "Quoted one"', 'description: >-', '  Folded line one', '  folded line two', '---', '', 'Body.', ''].join('\n'));
  write(dir, 'notes.md', 'not a skill');
  write(dir, 'empty/README.md', 'no SKILL.md here');
  return dir;
}

function serve(dir: string): void {
  vi.stubEnv('AGENTIC_OS_SKILLS_DIR', dir);
}

async function listing(): Promise<{ status: number; body: any }> {
  const response = await getSkills(new Request('http://localhost/api/skills'));
  return { status: response.status, body: await response.json() };
}

async function skill(id: string): Promise<{ status: number; body: any }> {
  const response = await getSkill(new Request(`http://localhost/api/skills/${encodeURIComponent(id)}`), { params: { id } });
  return { status: response.status, body: await response.json() };
}

describe('the skills listing', () => {
  test('lists every installed skill with its group and description, by group (Ungrouped last) and then name, and nothing that is not a skill', async () => {
    const dir = fixtureSkills();
    serve(dir);

    const { status, body } = await listing();

    expect(status).toBe(200);
    expect(body.folder).toBe(dir);
    expect(body.state).toBe('read');
    expect(body.skills).toEqual([
      { id: 'deck-dna', name: 'deck-dna', group: 'Design/Decks', description: 'Read a deck.' },
      { id: 'writing-beats', name: 'writing-beats', group: 'writing', description: 'Find the beats of a draft.' },
      { id: 'writing-shape', name: 'writing-shape', group: 'writing', description: 'Shape a draft.' },
      { id: 'quoted', name: 'Quoted one', group: 'Ungrouped', description: 'Folded line one folded line two' },
      { id: 'tdd', name: 'tdd', group: 'Ungrouped', description: 'Test-driven development.' },
    ]);
  });
});

describe('a missing skills folder', () => {
  test('is an answer that says the folder is missing and names it, not an error', async () => {
    const dir = path.join(makeTempDir('skills-'), 'not-here');
    serve(dir);

    const { status, body } = await listing();

    expect(status).toBe(200);
    expect(body).toEqual({ state: 'missing', folder: dir, reason: expect.any(String) });
    expect(body.reason).toContain(dir);
    expect(body.reason).toContain('does not exist');
    expect(body.reason).toContain('AGENTIC_OS_SKILLS_DIR');
  });

  test('gives no skill text, and says the folder is missing', async () => {
    const dir = path.join(makeTempDir('skills-'), 'not-here');
    serve(dir);

    const { status, body } = await skill('tdd');

    expect(status).toBe(404);
    expect(body.error).toContain('does not exist');
  });
});

describe("one skill's full text", () => {
  test('is the SKILL.md as it is on disk, with the skill as the listing gives it', async () => {
    const dir = fixtureSkills();
    serve(dir);

    const { status, body } = await skill('tdd');

    expect(status).toBe(200);
    expect(body).toEqual({
      id: 'tdd',
      name: 'tdd',
      group: 'Ungrouped',
      description: 'Test-driven development.',
      text: ['---', 'name: tdd', 'description: Test-driven development.', '---', '', '# TDD', '', 'Red, then green.', ''].join('\n'),
    });
  });

  test.each([
    ['a name the listing did not give', 'nonexistent'],
    ['a folder with no SKILL.md', 'empty'],
    ['a plain file beside the skills', 'notes.md'],
    ['a parent-folder name', '..'],
    ['a path that climbs out of the folder', '../outside'],
    ['a path into a skill', 'tdd/SKILL.md'],
    ['an absolute path', '/etc/passwd'],
    ['a frontmatter name rather than the id', 'Quoted one'],
  ])('is refused for %s, with a 404 and no text', async (_what, id) => {
    const root = makeTempDir('skills-root-');
    const dir = path.join(root, 'skills');
    fs.cpSync(fixtureSkills(), dir, { recursive: true });
    // A SKILL.md just outside the folder, which a climbing path would reach.
    write(root, 'outside/SKILL.md', skillMd('outside', 'Not installed.'));
    serve(dir);

    const { status, body } = await skill(id);

    expect(status).toBe(404);
    expect(body.text).toBeUndefined();
    expect(typeof body.error).toBe('string');
  });
});

/** Every entry under `dir`, folders included, with each file's bytes and every entry's modification time. */
function snapshot(dir: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const entry of fs.readdirSync(dir, { recursive: true, withFileTypes: true })) {
    const full = path.join(entry.parentPath, entry.name);
    const stat = fs.statSync(full);
    out[path.relative(dir, full)] = `${stat.mtimeMs} ${entry.isFile() ? fs.readFileSync(full, 'latin1') : '(folder)'}`;
  }
  return out;
}

test('neither route writes: the skills folder is the same before and after the listing, each skill and every refusal', async () => {
  const dir = fixtureSkills();
  serve(dir);
  const before = snapshot(dir);

  await listing();
  for (const id of ['deck-dna', 'quoted', 'tdd', 'writing-beats', 'writing-shape', 'nonexistent', '../x', '/etc/passwd']) await skill(id);

  expect(snapshot(dir)).toEqual(before);
  expect(Object.keys(before).length).toBeGreaterThan(5);
});
