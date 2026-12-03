'use client';

// The Usage panel (the Jarvis spec, stories 54, 55 and 59): token burn over
// the last seven days per plan, per model and per machine, and where on this
// machine it burned, from GET /api/usage. A plan no source reported reads
// "Not reported" with the reason, never zero, and when no transcript folder
// is found the panel says so plainly, naming the folders it looked in.
// Nothing here acts.
import { formatCompact, formatFull } from '@/lib/format-number';
import type { OllamaSource, Usage } from '@/engine/routes/usage';
import { GDriverBars } from '../GDriverBars';
import { GKeyValue } from '../Lists';
import { GEmpty, GErrorLine } from '../States';
import { useUsage } from './use-usage';

export const NOT_REPORTED = 'Not reported';

const tokens = (n: number): string => `${formatCompact(n)} tokens`;

function ollamaLine(o: OllamaSource): string {
  if (o.state === 'up') return o.models.length === 0 ? 'Ollama answers, with no model loaded.' : `Ollama answers, with ${o.models.join(', ')} loaded.`;
  if (o.state === 'down') return `Ollama does not answer at ${o.url}.`;
  return `Ollama at ${o.url} is not checked: it is not a loopback address.`;
}

/** Burn per machine over every reported plan, largest first. */
function machines(usage: Usage): { machine: string; burn: number }[] {
  const per = new Map<string, number>();
  for (const plan of usage.plans) for (const m of plan.machines) per.set(m.machine, (per.get(m.machine) ?? 0) + m.burn);
  return [...per.entries()].map(([machine, burn]) => ({ machine, burn })).sort((a, b) => b.burn - a.burn);
}

/** Burn per model over every reported plan, largest first. */
function models(usage: Usage): { model: string; burn: number }[] {
  return usage.plans.flatMap((plan) => plan.byModel).sort((a, b) => b.burn - a.burn);
}

export function UsagePanel() {
  const { usage, error, reload } = useUsage();
  if (usage === null) {
    return error !== null ? <GErrorLine onRetry={reload}>{`Usage could not be read: ${error}`}</GErrorLine> : <p className="jv-loading">Reading the agent transcripts…</p>;
  }
  const days = `the last ${usage.range} days`;
  return (
    // The lower row is short, so the readings scroll inside the panel; the
    // scroller takes the keyboard's focus, so it can be scrolled without a mouse.
    <div className="jv-usage" data-usage="" tabIndex={0} role="group" aria-label="Usage readings">
      {error !== null && <p className="jv-stale">{`Usage could not be refreshed (${error}); this is the last reading.`}</p>}
      {!usage.configured && (
        <div data-usage-missing="">
          <GEmpty inline title="No usage source found" body={usage.message} />
        </div>
      )}
      <p className="jv-usage-summary">
        {usage.totalBurn === null ? `No burn reported for ${days}.` : `${tokens(usage.totalBurn)} burned in ${days} on ${usage.machine}.`}
      </p>
      <div className="jv-usage-block">
        <h3 className="jv-usage-heading">Per plan</h3>
        <GKeyValue
          className="jv-usage-plans"
          items={usage.plans.map((plan) => ({
            key: plan.plan,
            label: plan.label,
            title: plan.burn === null ? (plan.reason ?? NOT_REPORTED) : `${formatFull(plan.burn)} tokens`,
            value:
              plan.burn === null ? (
                <span data-plan={plan.plan} data-reported="false">
                  {NOT_REPORTED}
                  {plan.reason !== null && <span className="jv-usage-reason">{plan.reason}</span>}
                </span>
              ) : (
                <span data-plan={plan.plan} data-reported="true" data-burn={plan.burn}>
                  {tokens(plan.burn)}
                  {plan.official?.weekly && <span className="jv-usage-reason">{`Weekly limit ${plan.official.weekly.usedPercent} % used, as Codex reports it.`}</span>}
                </span>
              ),
          }))}
        />
        <p className="jv-usage-reason" data-ollama={usage.sources.ollama.state}>
          {ollamaLine(usage.sources.ollama)}
        </p>
      </div>
      {usage.totalBurn !== null && (
        <>
          <Bars title="Per model" label="Burn per model" rows={models(usage).map((m) => ({ id: m.model, label: m.model, value: m.burn }))} />
          <Bars title="Per machine" label="Burn per machine" rows={machines(usage).map((m) => ({ id: m.machine, label: m.machine, value: m.burn }))} />
        </>
      )}
      {usage.lanes !== null && usage.totalBurn !== null && <Bars title="Where it burned" label="Burn per lane" rows={usage.lanes.map((l) => ({ id: l.lane, label: l.label, value: l.burn }))} />}
      <p className="jv-usage-note">{usage.footnote}</p>
    </div>
  );
}

function Bars({ title, label, rows }: { title: string; label: string; rows: { id: string; label: string; value: number }[] }) {
  return (
    <div className="jv-usage-block">
      <h3 className="jv-usage-heading">{title}</h3>
      <GDriverBars label={label} labelWidth={132} rows={rows.map((r) => ({ ...r, display: formatCompact(r.value), title: `${r.label}: ${formatFull(r.value)} tokens` }))} />
    </div>
  );
}
