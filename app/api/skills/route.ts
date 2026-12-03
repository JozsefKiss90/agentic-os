// GET /api/skills: the skills installed in the local skills folder, each with
// its group and description, for Jarvis's skills catalogue. Read-only; a
// missing folder is an answer that says so. See engine/routes/skills.ts.
import { respond } from '@/engine/routes/answer';
import { skillsAnswer } from '@/engine/routes/skills';

export const dynamic = 'force-dynamic';

export async function GET(_request: Request): Promise<Response> {
  return respond(skillsAnswer());
}
