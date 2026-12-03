// The named views the screenshot script opens (tests/browser/screenshots.shots.ts),
// moved from the roadmap repo's framework-map/scripts/screenshot-states.mjs
// and adapted to Jarvis: a view is a page state in the address (`section`,
// `focus` and `note`, components/g/jarvis/page-state.ts) on one of the two
// browser fixtures, at the viewports the design loop compares. Use these names
// in a pass record so a capture can be repeated. A ticket that adds something
// visible adds its view here.
import type { FixtureName } from './fixtures';

export type Viewport = { width: number; height: number };

export type ScreenshotView = {
  /** Used in the screenshot's file name. */
  name: string;
  /** The page state, as the query string the page reads, without the leading "?". */
  query: string;
  /** The fixture served: `vault` (a plausible later state) or `day-one` (every tool catalogued). */
  fixture: FixtureName;
  /** What the view is for, in one line. */
  shows: string;
};

/** The wide layout the spec designs for first. */
export const WIDE: Viewport = { width: 1440, height: 900 };
/** The narrowest width Jarvis is drawn at; the two-column layout (ticket 38) applies here. */
export const NARROW: Viewport = { width: 1024, height: 768 };

export const VIEWPORTS: readonly Viewport[] = [WIDE, NARROW];

export const VIEWS: readonly ScreenshotView[] = [
  { name: 'network', query: '', fixture: 'vault', shows: 'the galaxy with every kind and both status marks, nothing focused' },
  { name: 'network-focus-tool', query: 'focus=gamma', fixture: 'vault', shows: "an implemented tool focused: its neighbourhood drawn, the rest dimmed, the focus panel filled" },
  { name: 'network-focus-need', query: 'focus=N01', fixture: 'vault', shows: 'a need focused, with its serving tools' },
  { name: 'network-focus-tier', query: 'focus=T0', fixture: 'vault', shows: 'a tier focused: its wedge outlined' },
  { name: 'matrix', query: 'section=matrix', fixture: 'vault', shows: 'the Matrix section' },
  { name: 'timeline', query: 'section=timeline', fixture: 'vault', shows: 'the Timeline section' },
  { name: 'ranking', query: 'section=ranking', fixture: 'vault', shows: 'the Ranking section' },
  { name: 'findings', query: 'section=findings', fixture: 'vault', shows: 'the Stack findings section' },
  { name: 'note-open', query: 'note=alpha&focus=alpha', fixture: 'vault', shows: "a tool's note open in the centre" },
  { name: 'network-day-one', query: '', fixture: 'day-one', shows: 'day one: every tool catalogued and faint, every need hollow' },
];

/** A view's file name at a viewport: `network-1440.png`. */
export const shotName = (view: ScreenshotView, viewport: Viewport): string => `${view.name}-${viewport.width}.png`;
