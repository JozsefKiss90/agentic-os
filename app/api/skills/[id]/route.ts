// Adapted from FounderOS (https://github.com/Bennettxai/FounderOS), commit e26392c,
// app/api/skills/[slug]/route.ts. MIT licence, Copyright (c) 2026 FounderOS: see THIRD-PARTY-NOTICES.md.
//
// GET /api/skills/<id>: one skill's full SKILL.md, read-only, only for an id
// the listing gives (engine/routes/skills.ts); anything else is a 404.
import { respond } from '@/engine/routes/answer';
import { skillAnswer } from '@/engine/routes/skills';

export const dynamic = 'force-dynamic';

export async function GET(_request: Request, { params }: { params: { id: string } }): Promise<Response> {
  return respond(skillAnswer(params.id));
}
