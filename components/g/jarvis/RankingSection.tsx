'use client';

// The Ranking section (the Jarvis spec, "Metrics", stories 24 and 36): every
// node with its kind, tier, cluster, status, degree, authority, betweenness and
// days since its last move, sortable by each column from the mouse and the
// keyboard, the sorted column marked with aria-sort and read out by a status
// line. A click on a row focuses its node through the page state. The rows are
// one stop in the tab order: the arrows move between them, Enter or Space
// focuses the node, as in the galaxy.
import { useMemo, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { ArrowDown, ArrowUp, ChevronsUpDown } from 'lucide-react';
import type { KnowledgeGraph } from '@/engine/schema/graph';
import { RANKING_COLUMNS, nextRankingSort, rankingRows, sortAnnouncement, sortRanking, type RankingKey, type RankingRow, type RankingSort } from './ranking-rows';

/** The most central first: the column the radial layout is built on. */
const FIRST_SORT: RankingSort = { key: 'authority', dir: 'desc' };

export type RankingSectionProps = {
  graph: KnowledgeGraph;
  focusId: string | null;
  onFocus: (id: string) => void;
};

function cell(row: RankingRow, key: RankingKey): string {
  switch (key) {
    case 'label':
      return row.label;
    case 'kind':
      return row.kindLabel;
    case 'authority':
      return row.authority.toFixed(3);
    case 'betweenness':
      return row.betweenness.toFixed(1);
    default: {
      const value = row[key];
      return value === null ? '' : String(value);
    }
  }
}

export function RankingSection({ graph, focusId, onFocus }: RankingSectionProps) {
  const [sort, setSort] = useState<RankingSort>(FIRST_SORT);
  const [sorted, setSorted] = useState(false);
  const rows = useMemo(() => sortRanking(rankingRows(graph), sort), [graph, sort]);

  // One tab stop for the rows: the row last moved to, else the focused node's, else the first.
  const [cursor, setCursor] = useState<string | null>(null);
  const has = (id: string | null): id is string => id !== null && rows.some((r) => r.id === id);
  const stop = has(cursor) ? cursor : has(focusId) ? focusId : (rows[0]?.id ?? null);

  const sortBy = (key: RankingKey) => {
    setSort((current) => nextRankingSort(current, key));
    setSorted(true);
  };

  const moveTo = (id: string, from: HTMLElement) => {
    setCursor(id);
    from.closest('tbody')?.querySelector<HTMLElement>(`[data-ranking-row="${CSS.escape(id)}"]`)?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTableSectionElement>) => {
    const target = event.target as HTMLElement;
    const id = target.getAttribute('data-ranking-row');
    if (id === null) return;
    const i = rows.findIndex((r) => r.id === id);
    let next: number | null = null;
    if (event.key === 'ArrowDown') next = Math.min(i + 1, rows.length - 1);
    else if (event.key === 'ArrowUp') next = Math.max(i - 1, 0);
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = rows.length - 1;
    const to = next === null ? undefined : rows[next];
    if (to === undefined) return;
    event.preventDefault();
    moveTo(to.id, target);
  };

  const onRowClick = (event: MouseEvent<HTMLTableRowElement>, id: string) => {
    // The name's button focuses on its own; a click anywhere else on the row does the same.
    if ((event.target as HTMLElement).closest('button')) return;
    setCursor(id);
    onFocus(id);
  };

  return (
    <div className="jv-ranking" data-ranking>
      <p role="status" className="jv-ranking-status">
        {sorted ? sortAnnouncement(sort) : `${rows.length} nodes. ${sortAnnouncement(sort)}`}
      </p>
      <div className="jv-ranking-scroll">
        <table className="g-table jv-ranking-table" data-sticky>
          <caption className="g-sr">Ranking of every node: select a column heading to sort by it, and a row to focus its node.</caption>
          <thead>
            <tr>
              {RANKING_COLUMNS.map((c) => {
                const on = sort.key === c.key;
                return (
                  <th key={c.key} scope="col" data-align={c.numeric ? 'right' : 'left'} aria-sort={on ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
                    <button type="button" className="g-th-sort" data-sort-key={c.key} onClick={() => sortBy(c.key)}>
                      {c.label}
                      {on ? (
                        sort.dir === 'asc' ? <ArrowUp size={12} strokeWidth={1.75} aria-hidden /> : <ArrowDown size={12} strokeWidth={1.75} aria-hidden />
                      ) : (
                        <ChevronsUpDown size={12} strokeWidth={1.5} aria-hidden className="g-th-idle" />
                      )}
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody onKeyDown={onKeyDown}>
            {rows.map((row) => (
              <tr
                key={row.id}
                data-row={row.id}
                data-action=""
                data-selected={row.id === focusId ? '' : undefined}
                onClick={(event) => onRowClick(event, row.id)}
              >
                {RANKING_COLUMNS.map((c) => (
                  <td key={c.key} data-align={c.numeric ? 'right' : 'left'} data-col={c.key}>
                    {c.key === 'label' ? (
                      <button
                        type="button"
                        className="jv-ranking-row"
                        data-ranking-row={row.id}
                        tabIndex={row.id === stop ? 0 : -1}
                        aria-current={row.id === focusId ? 'true' : undefined}
                        onFocus={() => setCursor(row.id)}
                        onClick={() => onFocus(row.id)}
                      >
                        {row.label}
                      </button>
                    ) : (
                      cell(row, c.key)
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
