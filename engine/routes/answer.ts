/** What a read-only route answers: an HTTP status and a JSON body. */
export type RouteAnswer<T> = { status: number; body: T | RouteRefusal };

/** A refusal: what went wrong, in a sentence, and the details where there are any. */
export type RouteRefusal = { error: string; path?: string; problems?: string[] };

/** The answer as a JSON response. */
export function respond<T>(answer: RouteAnswer<T>): Response {
  return Response.json(answer.body, { status: answer.status, headers: { 'Cache-Control': 'no-store' } });
}
