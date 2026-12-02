// GET /api/notes/<id>: one note as validated frontmatter, rendered HTML and its
// vault path. Read-only; see engine/routes/note.ts.
import { respond } from '@/engine/routes/answer';
import { noteAnswer } from '@/engine/routes/note';

export const dynamic = 'force-dynamic';

export async function GET(_request: Request, { params }: { params: { id: string } }): Promise<Response> {
  return respond(noteAnswer(params.id));
}
