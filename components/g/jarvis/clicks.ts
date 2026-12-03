// How Jarvis tells a click it takes over from one the browser should keep.
import type { MouseEvent } from 'react';

/** A click the page takes over: the main button with no key held, which would open a new tab or window. */
export function isPlainClick(event: MouseEvent): boolean {
  return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}
