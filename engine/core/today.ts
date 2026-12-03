// Today's date, as the moves record it and the graph counts days from it.
import type { Env, Refusable } from './command-result';

const TODAY_ENV = 'AGENTIC_OS_TODAY';

/** Today as YYYY-MM-DD in local time, unless the environment names the day. */
export function today(env: Env): Refusable<string> {
  const named = env[TODAY_ENV];
  if (named !== undefined && named !== '') {
    return /^\d{4}-\d{2}-\d{2}$/.test(named) ? named : { problem: `${TODAY_ENV} is "${named}", not a date as YYYY-MM-DD.` };
  }
  const now = new Date();
  const pad = (number: number) => String(number).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}
