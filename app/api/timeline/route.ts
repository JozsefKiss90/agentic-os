// GET /api/timeline: the moves of the move log per month, stacked by tier, for
// Jarvis's Timeline section. Read-only; see engine/routes/timeline.ts.
import { respond } from '@/engine/routes/answer';
import { timelineAnswer } from '@/engine/routes/timeline';

export const dynamic = 'force-dynamic';

export async function GET(_request: Request): Promise<Response> {
  return respond(timelineAnswer());
}
