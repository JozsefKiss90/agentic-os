// GET /api/graph: the Knowledge Visualizer's graph of the catalogue. Read-only;
// see engine/routes/graph.ts.
import { respond } from '@/engine/routes/answer';
import { graphAnswer } from '@/engine/routes/graph';

export const dynamic = 'force-dynamic';

export async function GET(_request: Request): Promise<Response> {
  return respond(graphAnswer());
}
