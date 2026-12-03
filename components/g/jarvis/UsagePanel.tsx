'use client';

// The Usage panel (the Jarvis spec, stories 54, 55 and 59): token burn over
// the last seven days per plan, per model and per machine, and where on this
// machine it burned, from GET /api/usage. A plan no source reported reads
// "Not reported" with the reason, never zero, and when no transcript folder
// is found the panel says so plainly, naming the folders it looked in. Each
// counted list (per plan, model, machine and lane) is the kit's bar list, as
// the design direction decided (docs/design/jarvis-direction.md, item 7).
// Nothing here acts.
import { formatCompact, formatFull } from '@/lib/format-number';
import type { OllamaSource, Usage, UsagePlanAnswer } from '@/engine/routes/usage';
import { GDriverBars } from '../GDriverBars';
import { GEmpty } from '../States';
import { polledRoute } from './polled-route';
import { PolledScroller } from './PolledScroller';

// The route keeps its own 60-second cache, so a poll costs it a stat.
const USAGE = polledRoute<Usage>('/api/usage', 'usage');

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
  return (
    <PolledScroller route={USAGE} subject="Usage" loading="Reading the agent transcripts…" last="reading" label="Usage readings" className="jv-usage" attributes={() => ({ 'data-usage': '' })}>
      {(usage) => <UsageBody usage={usage} />}
    </PolledScroller>
  );
}

function UsageBody({ usage }: { usage: Usage }) {
  const days = `the last ${usage.range} days`;
  const reported = usage.plans.filter((plan): plan is UsagePlanAnswer & { burn: number } => plan.burn !== null);
  const unreported = usage.plans.filter((plan) => plan.burn === null);
  return (
    <>
      {usage.state === 'missing' && (
        <div data-usage-missing="">
          <GEmpty inline title="No usage source found" body={usage.message} />
        </div>
      )}
      <p className="jv-usage-summary">
        {usage.totalBurn === null ? `No burn reported for ${days}.` : `${tokens(usage.totalBurn)} burned in ${days} on ${usage.machine}.`}
      </p>
      <div className="jv-usage-block">
        <h3 className="jv-usage-heading">Per plan</h3>
        {/* The bar list of the design direction (item 7): a bar only for a plan a source reported, never a zero bar. */}
        {reported.length > 0 && (
          <GDriverBars
            label="Burn per plan"
            labelWidth={132}
            rows={reported.map((plan) => ({
              id: plan.plan,
              label: plan.label,
              value: plan.burn,
              title: `${plan.label}: ${formatFull(plan.burn)} tokens`,
              display: (
                <span data-plan={plan.plan} data-reported="true" data-burn={plan.burn}>
                  {formatCompact(plan.burn)}
                </span>
              ),
            }))}
          />
        )}
        {reported.map(
          (plan) =>
            plan.official?.weekly && (
              <p key={plan.plan} className="jv-usage-reason" data-plan-limit={plan.plan}>
                {`${plan.label}: weekly limit ${plan.official.weekly.usedPercent} % used, as Codex reports it.`}
              </p>
            ),
        )}
        {unreported.length > 0 && (
          <ul className="jv-usage-unreported" aria-label="Plans not reported">
            {unreported.map((plan) => (
              <li key={plan.plan} data-plan={plan.plan} data-reported="false">
                <span className="jv-usage-plan">{plan.label}</span>
                {` ${NOT_REPORTED}`}
                {plan.reason !== null && <span className="jv-usage-reason">{plan.reason}</span>}
              </li>
            ))}
          </ul>
        )}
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
    </>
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
