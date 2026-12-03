// The skills routes' answers, GET /api/skills and GET /api/skills/<id>, beside
// the other read-only routes' answers. Adapted from FounderOS
// (https://github.com/Bennettxai/FounderOS), commit e26392c,
// lib/skills-catalog.ts. MIT licence, Copyright (c) 2026 FounderOS: see THIRD-PARTY-NOTICES.md.
//
// What changed: the folder is a setting, AGENTIC_OS_SKILLS_DIR, read on every
// request, and its reader is the read module's (engine/read/skills-folder.ts).
// One skill's text is given only for an id the listing gave, never from a
// path made from the request. A missing folder is an answer that says so
// (`state: 'missing'`, as the brain route says a store is missing), not an error.
import os from 'node:os';
import path from 'node:path';
import type { Env } from '../core/command-result';
import { envSetting } from '../core/setting';
import { listSkills, readSkillFile, type CatalogSkill } from '../read/skills-folder';
import type { RouteAnswer } from './answer';

export { UNGROUPED, type CatalogSkill } from '../read/skills-folder';

export const SKILLS_DIR_ENV = 'AGENTIC_OS_SKILLS_DIR';

/** The listing: the folder read and its skills, or that the folder is missing and why. */
export type SkillsListing =
  | { state: 'read'; folder: string; skills: CatalogSkill[] }
  /** The folder does not exist or cannot be read: `reason` names it and the variable that sets it. */
  | { state: 'missing'; folder: string; reason: string };

/** One skill's full text: its SKILL.md as it is on disk. */
export type SkillText = CatalogSkill & { text: string };

/** The skills folder: ~/.claude/skills, or the folder AGENTIC_OS_SKILLS_DIR names. */
export function skillsDir(env: Env = process.env): string {
  return path.resolve(envSetting(env, SKILLS_DIR_ENV) ?? path.join(os.homedir(), '.claude', 'skills'));
}

function missing(folder: string): string {
  return `The skills folder ${folder} does not exist or cannot be read. Set ${SKILLS_DIR_ENV} to the folder the agents' skills are installed in.`;
}

/** GET /api/skills: the installed skills, or an answer that says the folder is missing. */
export function skillsAnswer(env: Env = process.env): RouteAnswer<SkillsListing> {
  const folder = skillsDir(env);
  const listed = listSkills(folder);
  if (listed === null) return { status: 200, body: { state: 'missing', folder, reason: missing(folder) } };
  return { status: 200, body: { state: 'read', folder, skills: listed.map(({ file: _file, ...skill }) => skill) } };
}

/**
 * GET /api/skills/<id>: one skill's full SKILL.md. The id must be one the
 * listing gives; the file read is the one the listing found, so no path is
 * ever made from the request.
 */
export function skillAnswer(id: string, env: Env = process.env): RouteAnswer<SkillText> {
  const folder = skillsDir(env);
  const listed = listSkills(folder);
  if (listed === null) return { status: 404, body: { error: missing(folder), path: folder } };
  const skill = listed.find((s) => s.id === id);
  if (skill === undefined) return { status: 404, body: { error: `No installed skill is listed as "${id}".` } };
  const text = readSkillFile(skill);
  if (text === null) return { status: 404, body: { error: `The skill "${id}" could not be read.` } };
  const { file: _file, ...shown } = skill;
  return { status: 200, body: { ...shown, text } };
}
