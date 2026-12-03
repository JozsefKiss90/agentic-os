'use client';

// The body of a lower-row panel that reads one polled route (polled-route.ts):
// until the first answer, a quiet loading line, or the error with a retry when
// that first read fails; then the answer in a box that scrolls inside the
// short lower row. The box is a tab stop, so the keyboard can scroll it too.
// A refresh that fails keeps the last answer shown, under a quiet line that
// says it could not be refreshed. Usage, the skills catalogue and the brain
// observatory share it, so the three say these things the same way.
import type { ReactNode } from 'react';
import { GErrorLine } from '../States';
import { usePolledRoute, type PolledRoute } from './polled-route';

export type PolledScrollerProps<T> = {
  route: PolledRoute<T>;
  /** What the route gives, at the start of a sentence: "Usage", "The skills", "The brain store". */
  subject: string;
  /** The line shown until the first answer. */
  loading: string;
  /** What the kept answer is called after a failed refresh: "this is the last <last>". */
  last: string;
  /** The scrolling box's accessible name. */
  label: string;
  className: string;
  /** Data attributes for the scrolling box, which may depend on the answer. */
  attributes?: (data: T) => { [name: `data-${string}`]: string };
  children: (data: T) => ReactNode;
};

export function PolledScroller<T>({ route, subject, loading, last, label, className, attributes, children }: PolledScrollerProps<T>) {
  const { data, error, reload } = usePolledRoute(route);
  if (data === null) {
    return error !== null ? <GErrorLine onRetry={reload}>{`${subject} could not be read: ${error}`}</GErrorLine> : <p className="jv-loading">{loading}</p>;
  }
  return (
    <div className={`jv-scroll ${className}`} tabIndex={0} role="group" aria-label={label} {...attributes?.(data)}>
      {error !== null && <p className="jv-stale">{`${subject} could not be refreshed (${error}); this is the last ${last}.`}</p>}
      {children(data)}
    </div>
  );
}
