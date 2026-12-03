// GET /api/brain: the radial of the markdown store the brain observatory is
// pointed at, for Jarvis's lower row. Read-only; see engine/routes/brain.ts.
import { respond } from '@/engine/routes/answer';
import { brainAnswer } from '@/engine/routes/brain';

export const dynamic = 'force-dynamic';

export async function GET(_request: Request): Promise<Response> {
  return respond(brainAnswer());
}
