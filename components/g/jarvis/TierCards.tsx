'use client';

// The eight tier cards (the Jarvis spec, story 8): T0 to T7 left to right,
// each with its catalogued, implemented and retired counts from GET
// /api/summary. A click anywhere on a card, or Enter or Space on its heading's
// button, focuses the tier through the page state. A card carries an
// attention mark only when live readings put a tool of the tier in attention,
// and no route provides them yet, so none is drawn.
import { GSectionHeader } from '../Frame';
import { GCard } from '../Surfaces';
import { usePageState } from './page-state';
import { tierCards } from './strip-numbers';
import { useGraph } from './use-graph';
import { useSummary } from './use-summary';

const NOT_READ = '…';

export function TierCards() {
  const { summary } = useSummary();
  const { graph } = useGraph();
  const [state, change] = usePageState();
  const cards = tierCards(summary, graph);

  return (
    <ul className="jarvis-tier-cards">
      {cards.map((card) => {
        const id = `jarvis-tier-${card.id}-title`;
        const focused = state.focus === card.id;
        const title = card.focusable ? (
          <button type="button" className="jv-tier-card-button" aria-current={focused ? 'true' : undefined} onClick={() => change({ focus: card.id })}>
            {card.id}
          </button>
        ) : (
          card.id
        );
        return (
          <GCard
            key={card.id}
            as="li"
            p={16}
            className="jarvis-panel jv-tier-card"
            aria-labelledby={id}
            data-tier={card.id}
            data-focused={focused ? 'true' : undefined}
            data-attention={card.attention ? 'true' : undefined}
          >
            <GSectionHeader title={title} size={22} as="h3" id={id} />
            {card.name !== null && <p className="jv-tier-card-name">{card.name}</p>}
            <dl className="jv-tier-card-counts">
              {(['catalogued', 'implemented', 'retired'] as const).map((status) => (
                <div key={status} data-count={status}>
                  <dt>{status}</dt>
                  <dd>{card.counts === null ? NOT_READ : card.counts[status]}</dd>
                </div>
              ))}
            </dl>
            {card.attention && <p className="jv-tier-card-attention">In attention</p>}
          </GCard>
        );
      })}
    </ul>
  );
}
