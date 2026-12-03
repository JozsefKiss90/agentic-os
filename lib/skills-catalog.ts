// Adapted from FounderOS (https://github.com/Bennettxai/FounderOS), commit e26392c,
// lib/skills-catalog.ts. MIT licence, Copyright (c) 2026 FounderOS: see THIRD-PARTY-NOTICES.md.
//
// What changed: only the read half is kept (the frontmatter reader, the
// listing and the GROUP file); the new-skill intake, the placement guess and
// the draft writer are left behind, and nothing here writes. The folder is a
// setting, AGENTIC_OS_SKILLS_DIR, read on every request. FounderOS's slug
// taxonomy, which encoded its operator's own skills, is replaced by a family
// rule that works on any machine. One skill's text is read only by an id the
// listing gave, never by a path made from the request. The answers are the
// route answers of GET /api/skills and GET /api/skills/<id>, and a missing
// folder is an answer that says so, not an error.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { RouteAnswer } from '@/engine/routes/answer';

const SKILLS_DIR_ENV = 'AGENTIC_OS_SKILLS_DIR';

/** The group of a skill that names none and has no family. */
export const UNGROUPED = 'Ungrouped';

/** One installed skill, as the listing gives it. */
export type CatalogSkill = {
  /** The skill's folder name: the id its full text is asked for by. */
  id: string;
  /** The frontmatter `name`, or the id when it has none. */
  name: string;
  group: string;
  /** The frontmatter `description`; empty when it has none. */
  description: string;
};

/** The listing: the folder read, whether it exists, and its skills. */
export type SkillsListing = {
  folder: string;
  /** False when the folder does not exist or cannot be read; then `skills` is empty and `reason` says why. */
  found: boolean;
  skills: CatalogSkill[];
  reason?: string;
};

/** One skill's full text: its SKILL.md as it is on disk. */
export type SkillText = CatalogSkill & { text: string };

/** The skills folder: ~/.claude/skills, or the folder AGENTIC_OS_SKILLS_DIR names. */
export function skillsDir(env: Readonly<Record<string, string | undefined>> = process.env): string {
  const value = env[SKILLS_DIR_ENV]?.trim();
  return value && value.length > 0 ? path.resolve(value) : path.join(os.homedir(), '.claude', 'skills');
}

/** Read one frontmatter field, handling inline, quoted, and block scalars (| / >). */
function readField(frontmatter: string, key: string): string | undefined {
  const lines = frontmatter.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const m = (lines[i] ?? '').match(new RegExp(`^${key}:\\s*(.*)$`));
    if (!m) continue;
    const inline = (m[1] ?? '').trim();
    if (/^[|>][+-]?$/.test(inline)) {
      // block scalar: gather the following indented (or blank) lines
      const block: string[] = [];
      for (let j = i + 1; j < lines.length; j++) {
        const l = lines[j] ?? '';
        if (l.trim() === '' || /^\s/.test(l)) block.push(l);
        else break;
      }
      // dedent by the smallest indent among non-blank lines
      const indents = block.filter((l) => l.trim() !== '').map((l) => (l.match(/^\s*/)?.[0] ?? '').length);
      const strip = indents.length ? Math.min(...indents) : 0;
      const dedented = block.map((l) => l.slice(strip));
      const folded = inline.startsWith('>');
      const joined = folded ? dedented.join(' ') : dedented.join('\n');
      return joined.replace(/\s+$/, '').replace(/^\s+/, '');
    }
    return inline.replace(/^["']|["']$/g, '');
  }
  return undefined;
}

export function parseSkillFrontmatter(md: string): { name?: string; description?: string } {
  const m = md.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!m) return {};
  const fm = (m[1] ?? '').replace(/\r\n/g, '\n');
  const out: { name?: string; description?: string } = {};
  const name = readField(fm, 'name');
  const description = readField(fm, 'description');
  if (name !== undefined) out.name = name;
  if (description !== undefined) out.description = description;
  return out;
}

/** A folder name's first word, before its first hyphen; null when it has none. */
function firstWord(id: string): string | null {
  const i = id.indexOf('-');
  return i > 0 ? id.slice(0, i).toLowerCase() : null;
}

type Found = { id: string; name: string; description: string; groupFile: string | null; file: string };

/** The skills on disk, with their SKILL.md paths. Null when the folder cannot be read. */
function readSkills(dir: string): Found[] | null {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return null;
  }
  const out: Found[] = [];
  for (const e of entries) {
    // Read <name>/SKILL.md for every entry — no isDirectory() gate, because many
    // skills are symlinks, for which isDirectory() is false. The read attempt
    // filters out plain files and folders without one.
    const file = path.join(dir, e.name, 'SKILL.md');
    let md: string;
    try {
      md = fs.readFileSync(file, 'utf8');
    } catch {
      continue;
    }
    const fm = parseSkillFrontmatter(md);
    // A skill may declare its own place with a GROUP file; that beats the family rule.
    let groupFile: string | null;
    try {
      groupFile = fs.readFileSync(path.join(dir, e.name, 'GROUP'), 'utf8').trim() || null;
    } catch {
      groupFile = null;
    }
    out.push({ id: e.name, name: fm.name ?? e.name, description: fm.description ?? '', groupFile, file });
  }
  return out;
}

/**
 * Each skill's group: its GROUP file's; else its family's, the first word of
 * its folder name when another skill without a GROUP file shares it
 * (writing-beats and writing-shape are `writing`); else Ungrouped.
 */
function grouped(found: readonly Found[]): (CatalogSkill & { file: string })[] {
  const families = new Map<string, number>();
  for (const skill of found) {
    const word = skill.groupFile === null ? firstWord(skill.id) : null;
    if (word !== null) families.set(word, (families.get(word) ?? 0) + 1);
  }
  const groupOf = (skill: Found): string => {
    if (skill.groupFile !== null) return skill.groupFile;
    const word = firstWord(skill.id);
    return word !== null && (families.get(word) ?? 0) > 1 ? word : UNGROUPED;
  };
  return found
    .map((skill) => ({ id: skill.id, name: skill.name, group: groupOf(skill), description: skill.description, file: skill.file }))
    .sort((a, b) => Number(a.group === UNGROUPED) - Number(b.group === UNGROUPED) || a.group.localeCompare(b.group) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}

function missing(folder: string): string {
  return `The skills folder ${folder} does not exist or cannot be read. Set ${SKILLS_DIR_ENV} to the folder the agents' skills are installed in.`;
}

/** GET /api/skills: the installed skills, or an answer that says the folder is missing. */
export function skillsAnswer(env: Readonly<Record<string, string | undefined>> = process.env): RouteAnswer<SkillsListing> {
  const folder = skillsDir(env);
  const found = readSkills(folder);
  if (found === null) return { status: 200, body: { folder, found: false, skills: [], reason: missing(folder) } };
  return { status: 200, body: { folder, found: true, skills: grouped(found).map(({ file: _file, ...skill }) => skill) } };
}

/**
 * GET /api/skills/<id>: one skill's full SKILL.md. The id must be one the
 * listing gives; the file read is the one the listing found, so no path is
 * ever made from the request.
 */
export function skillAnswer(id: string, env: Readonly<Record<string, string | undefined>> = process.env): RouteAnswer<SkillText> {
  const folder = skillsDir(env);
  const found = readSkills(folder);
  if (found === null) return { status: 404, body: { error: missing(folder), path: folder } };
  const skill = grouped(found).find((s) => s.id === id);
  if (skill === undefined) return { status: 404, body: { error: `No installed skill is listed as "${id}".` } };
  let text: string;
  try {
    text = fs.readFileSync(skill.file, 'utf8');
  } catch {
    return { status: 404, body: { error: `The skill "${id}" could not be read.` } };
  }
  const { file: _file, ...listed } = skill;
  return { status: 200, body: { ...listed, text } };
}
