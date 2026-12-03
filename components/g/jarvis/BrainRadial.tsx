// Adapted from FounderOS (https://github.com/Bennettxai/FounderOS), commit e26392c,
// components/GBrainRadial.tsx (the ring: the core, the folder pearls, the sector
// arcs and the spokes with their chunk count, health bar, track and pearl).
// MIT licence, Copyright (c) 2026 FounderOS: see THIRD-PARTY-NOTICES.md.
//
// Changed here: the radial is drawn small, for a panel of the lower row. The
// ask bar and its live queries (gbrain-live.ts, GET /api/brain?q=), the
// expanded fan view, the filters, the year rail, the full-screen mode, the
// camera, the portal for notices, the setup link and the FounderOS palette are
// cut; colours are the kit's slots (brain-ring.ts). Every folder and page
// pearl is a button reached by one tab stop and the arrow keys, as the
// galaxy's nodes are; Enter, Space or a click picks one, and what was picked
// is read out in words under the ring, so nothing is told by colour or by
// hovering alone.

'use client';

import { useMemo, useState, type KeyboardEvent, type ReactNode } from 'react';
import type { BrainRadial as BrainRadialData } from '@/engine/brain/radial';
import { RING, VB, buildRing, folderColour, folderName, folderPoint, healthColour, pageName, pearlRadius, ringOrder, sectorPath, stopKey, type RingStop } from './brain-ring';
import { plural } from './words';

export type BrainRadialProps = {
  data: BrainRadialData;
  /** Drawn beside the ring, before the readout of what was picked: the folder legend. */
  aside?: ReactNode;
};

export function BrainRadial({ data, aside }: BrainRadialProps) {
  const ring = useMemo(() => buildRing(data), [data]);
  const order = useMemo(() => ringOrder(ring), [ring]);
  const keys = useMemo(() => order.map(stopKey), [order]);
  const [picked, setPicked] = useState<RingStop | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const stop = cursor !== null && keys.includes(cursor) ? cursor : (keys[0] ?? null);
  const pickedKey = picked === null ? null : stopKey(picked);
  const pickedCluster = picked === null ? null : picked.kind === 'folder' ? picked.c : (data.pages[picked.pi]?.c ?? null);

  const onKeyDown = (event: KeyboardEvent<SVGSVGElement>) => {
    const key = (event.target as Element).getAttribute('data-brain-stop');
    if (key === null) return;
    const i = keys.indexOf(key);
    let next: number | null = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (i + 1) % keys.length;
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (i - 1 + keys.length) % keys.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = keys.length - 1;
    else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      const chosen = order[i];
      if (chosen !== undefined) setPicked(chosen);
      return;
    }
    const to = next === null ? undefined : keys[next];
    if (to === undefined) return;
    event.preventDefault();
    setCursor(to);
    (event.currentTarget.querySelector(`[data-brain-stop="${to}"]`) as SVGGElement | null)?.focus();
  };

  const stopProps = (s: RingStop, label: string) => {
    const key = stopKey(s);
    return {
      'data-brain-stop': key,
      'data-picked': key === pickedKey ? 'true' : undefined,
      role: 'button',
      tabIndex: key === stop ? 0 : -1,
      'aria-label': label,
      'aria-pressed': key === pickedKey,
      className: 'jv-brain-stop',
      onClick: () => {
        setCursor(key);
        setPicked(s);
      },
      onFocus: () => setCursor(key),
    } as const;
  };

  const dim = (c: number) => (pickedCluster !== null && pickedCluster !== c ? 0.3 : 1);
  const shownNote = ring.shownPages < data.totalPages ? ` The ring shows the ${ring.shownPages} largest pages of ${data.totalPages}.` : '';

  return (
    <div className="jv-brain-radial">
      <div className="jv-brain-ring-row">
        <svg
          data-brain-radial=""
          role="group"
          aria-label={`Brain radial: ${plural(data.totalPages, 'page')} in ${plural(data.clusters.length, 'folder')}.${shownNote} Arrow keys move between folders and pages, Enter picks one.`}
          viewBox={`${-VB / 2} ${-VB / 2} ${VB} ${VB}`}
          preserveAspectRatio="xMidYMid meet"
          onKeyDown={onKeyDown}
        >
          {/* inner disc + ring hairlines */}
          <circle r={RING.disc} fill="var(--g-well)" stroke="var(--g-line)" />
          <circle r={RING.base} fill="none" stroke="var(--g-line)" />

          {/* core */}
          <circle r={46} fill="none" stroke="var(--g-accent)" strokeOpacity={0.3} />
          <circle r={30} fill="var(--g-accent)" fillOpacity={0.85} />
          <text className="jv-brain-core" y={92} textAnchor="middle">
            {plural(data.totalPages, 'page')}
          </text>

          {/* sector arcs */}
          {ring.sectors.map((s) => (
            <path key={`arc-${s.c}`} d={sectorPath(s)} fill="none" stroke={folderColour(s.c)} strokeOpacity={pickedCluster === s.c ? 0.9 : 0.45} strokeWidth={pickedCluster === s.c ? 8 : 4} />
          ))}

          {/* spokes */}
          {ring.spokes.map((sp) => {
            const folder = data.clusters[sp.c]?.name ?? '';
            const isPicked = pickedKey === `page:${sp.pi}`;
            const r = pearlRadius(sp);
            return (
              <g key={sp.pi} opacity={dim(sp.c)} data-brain-spoke={sp.page.t}>
                <g transform={`rotate(${sp.angle.toFixed(2)})`}>
                  <circle cx={RING.base} r={5} fill="var(--g-accent)" />
                  {/* context-health bar: proportional fill */}
                  <rect x={RING.pill} y={-6} width={52} height={12} rx={6} fill="var(--g-track)" />
                  <rect x={RING.pill} y={-6} width={Math.max(4, (52 * sp.page.health) / 100)} height={12} rx={6} fill={healthColour(sp.page.health)} />
                  {/* capsule track: length = relative page size */}
                  <rect x={RING.track} y={-5} width={sp.trackLen} height={10} rx={5} fill="none" stroke={isPicked ? 'var(--g-ink)' : 'var(--g-line)'} strokeWidth={isPicked ? 3 : 1.5} />
                  <g transform={`translate(${r.toFixed(1)},0)`} {...stopProps({ kind: 'page', pi: sp.pi }, pageName(sp.page, folder))}>
                    <circle r={40} fill="transparent" />
                    <circle r={isPicked ? 16 : 12} fill={folderColour(sp.c)} stroke={isPicked ? 'var(--g-ink)' : 'none'} strokeWidth={3} />
                  </g>
                </g>
              </g>
            );
          })}

          {/* folder pearls + dotted spines */}
          {ring.sectors.map((s) => {
            const cl = data.clusters[s.c];
            if (cl === undefined) return null;
            const at = folderPoint(s);
            const isPicked = pickedKey === `folder:${s.c}`;
            return (
              <g key={cl.key} opacity={dim(s.c)} data-brain-folder={cl.name}>
                <line x1={(at.x * 80) / Math.hypot(at.x, at.y)} y1={(at.y * 80) / Math.hypot(at.x, at.y)} x2={at.x} y2={at.y} stroke="var(--g-line)" strokeDasharray="4 8" strokeWidth={2} />
                <g transform={`translate(${at.x.toFixed(1)},${at.y.toFixed(1)})`} {...stopProps({ kind: 'folder', c: s.c }, folderName(cl.name, cl.pages))}>
                  <circle r={isPicked ? 34 : 28} fill={folderColour(s.c)} stroke={isPicked ? 'var(--g-ink)' : 'none'} strokeWidth={4} />
                </g>
              </g>
            );
          })}
        </svg>
        {aside}
      </div>
      <Picked data={data} picked={picked} />
    </div>
  );
}

/** What was picked, in words, read out as it changes. */
function Picked({ data, picked }: { data: BrainRadialData; picked: RingStop | null }) {
  let text: string;
  if (picked === null) text = 'Pick a folder or a page to read its numbers.';
  else if (picked.kind === 'folder') {
    const cl = data.clusters[picked.c];
    text = cl === undefined ? '' : folderName(cl.name, cl.pages);
  } else {
    const page = data.pages[picked.pi];
    text = page === undefined ? '' : pageName(page, data.clusters[page.c]?.name ?? '');
  }
  const page = picked?.kind === 'page' ? data.pages[picked.pi] : undefined;
  return (
    <div className="jv-brain-picked" data-brain-picked="" aria-live="polite">
      <p>{text}</p>
      {page !== undefined && page.excerpt !== '' && <p className="jv-brain-excerpt">{page.excerpt}</p>}
    </div>
  );
}
