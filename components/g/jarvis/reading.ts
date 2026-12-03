// What Jarvis shows for ticket 04's three axes (the Jarvis spec, "What Jarvis
// shows for the three axes"). A tool's status comes from its note. Health and
// active are live readings no route provides yet, so they read "not checked"
// and no attention, active or idle mark is drawn. The derivation is written
// once, here: when the health-check route lands, the page passes its readings
// as `live` and every reading switches on.
import type { GraphNode } from '@/engine/schema/graph';

export type Health = 'pass' | 'fail' | 'not-checked';
/** null: catalogued or retired, so no live state is shown. */
export type Reading = 'attention' | 'active' | 'idle' | null;

export type ToolNode = Extract<GraphNode, { kind: 'tool' }>;

/** The reading of a tool from its status, presence and live readings; the shape is the ticket 08 prototype's, trimmed. */
export function reading(status: ToolNode['status'], presence: ToolNode['presence'], health: Health, active: boolean): Reading {
  if (status !== 'implemented') return null;
  if (health !== 'pass') return 'attention';
  return presence === 'standing' && active ? 'active' : 'idle';
}

/** One tool's live readings, from the health-check route once it exists. */
export type LiveReading = { health: Health; active: boolean };
/** Every tool's live readings by id; null while no route provides them. */
export type LiveReadings = ReadonlyMap<string, LiveReading> | null;

/**
 * A tool's three axes as the page shows them: health, active (null when not
 * checked) and the reading. With no live readings, health is not checked,
 * active is not checked and there is no reading: ticket 04 counts "not
 * checked" as attention, which would put every implemented tool in attention
 * from its first promotion, so the spec holds the dimension back until a
 * route can check.
 */
export function readingsOf(tool: ToolNode, live: LiveReadings): { health: Health; active: boolean | null; reading: Reading } {
  const found = live?.get(tool.id);
  if (found === undefined) return { health: 'not-checked', active: null, reading: null };
  return { health: found.health, active: found.active, reading: reading(tool.status, tool.presence, found.health, found.active) };
}
