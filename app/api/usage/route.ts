// GET /api/usage: token burn per plan, per model and per machine from this
// machine's agent transcripts, and Ollama's status on the loopback address,
// for Jarvis's Usage panel. Read-only; see engine/routes/usage.ts. `?range=7|30`.
import { respond } from '@/engine/routes/answer';
import { usageAnswer } from '@/engine/routes/usage';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(request: Request): Promise<Response> {
  return respond(await usageAnswer(request.url));
}
