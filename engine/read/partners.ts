// The read module's view of the partner list.
import fs from 'node:fs';
import path from 'node:path';
import { type PartnerList, partnerListSchema } from '../schema/partners';

const PARTNERS_FILE_ENV = 'AGENTIC_OS_PARTNERS_FILE';
const DEFAULT_PARTNERS_FILE = path.join('engine', 'schema', 'partners.json');

/**
 * Where the partner list is. Commands are run from the repo root, so the default
 * is relative to the working folder; the environment variable lets a test point
 * somewhere else.
 */
export function partnersFile(env: Readonly<Record<string, string | undefined>> = process.env): string {
  const override = env[PARTNERS_FILE_ENV];
  return path.resolve(override && override.length > 0 ? override : DEFAULT_PARTNERS_FILE);
}

/** The partner list. Throws, naming the file and the problem, when it is missing or not a valid list. */
export function readPartners(file: string = partnersFile()): PartnerList {
  if (!fs.existsSync(file)) throw new Error(`there is no partner list at ${file}`);
  let data: unknown;
  try {
    data = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    throw new Error(`the partner list at ${file} is not valid JSON: ${(error as Error).message}`);
  }
  const parsed = partnerListSchema.safeParse(data);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const where = issue !== undefined && issue.path.length > 0 ? `${issue.path.join('.')}: ` : '';
    throw new Error(`the partner list at ${file} is not valid: ${where}${issue?.message ?? 'unknown problem'}`);
  }
  const owner = new Map<string, string>();
  for (const [handle, emails] of Object.entries(parsed.data.partners)) {
    for (const email of emails) {
      const other = owner.get(email.toLowerCase());
      if (other !== undefined && other !== handle) {
        throw new Error(`the partner list at ${file} gives ${email} to both ${other} and ${handle}`);
      }
      owner.set(email.toLowerCase(), handle);
    }
  }
  return parsed.data;
}
