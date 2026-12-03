// The skills folders the browser checks serve the skills catalogue from: a
// fixture folder of three skills in two groups for the fixture vault, and a
// folder that does not exist for the day-one vault, so the catalogue's
// missing-folder message is checked there. Each is in a temp folder the
// caller removes; neither is ever the machine's own ~/.claude/skills. The
// family is a short word, so the keyboard walk, which tells controls apart by
// the start of their markup, sees the two rows of the family as two.
import fs from 'node:fs';
import path from 'node:path';
import { makeTempDir } from '../fixture-roadmap';

/** A line of the opened skill's text that looks like HTML, so the check sees it shown as text, never run. */
export const SKILL_HTML_LINE = '<script>document.title = "injected"</script><b>not bold</b>';

export const FIXTURE_SKILLS: Record<string, string> = {
  'pen-beats/SKILL.md': ['---', 'name: pen-beats', 'description: Find the beats of a draft.', '---', '', '# Pen beats', '', 'List the beats, then cut the weakest.', '', SKILL_HTML_LINE, ''].join('\n'),
  'pen-shape/SKILL.md': ['---', 'name: pen-shape', 'description: Shape a draft into sections.', '---', '', '# Pen shape', ''].join('\n'),
  'tdd/SKILL.md': ['---', 'name: tdd', 'description: Test-driven development.', '---', '', '# TDD', '', 'Red, then green.', ''].join('\n'),
};

/** The environment that points the skills route at a fresh fixture skills folder. */
export function fixtureSkillsEnv(): Record<string, string> {
  const dir = makeTempDir('skills');
  for (const [file, content] of Object.entries(FIXTURE_SKILLS)) {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), content);
  }
  return { AGENTIC_OS_SKILLS_DIR: dir };
}

/** The environment that points the skills route at a folder that does not exist. */
export function missingSkillsEnv(): Record<string, string> {
  return { AGENTIC_OS_SKILLS_DIR: path.join(makeTempDir('skills'), 'not-installed') };
}
