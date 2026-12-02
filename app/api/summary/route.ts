// GET /api/summary: the vault summary for Jarvis's top strip. Read-only; see
// engine/routes/summary.ts.
import { respond } from '@/engine/routes/answer';
import { summaryAnswer } from '@/engine/routes/summary';

export const dynamic = 'force-dynamic';

export async function GET(_request: Request): Promise<Response> {
  return respond(summaryAnswer());
}
