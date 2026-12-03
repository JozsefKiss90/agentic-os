// The knowledge graph's three metrics: PageRank (shown as authority),
// betweenness and articulation points. Copied from FounderOS
// (lib/knowledge-metrics.ts at commit e26392c) as FounderOS wrote them; only
// the adjacency is adapted, to read this graph's `from` and `to` ends, an
// indexed read the compiler cannot see is in range carries a `!`, and each
// node's degree is read off the same adjacency for the Ranking section.
//
// MIT License
//
// Copyright (c) 2026 FounderOS
//
// Permission is hereby granted, free of charge, to any person obtaining a copy
// of this software and associated documentation files (the "Software"), to deal
// in the Software without restriction, including without limitation the rights
// to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
// copies of the Software, and to permit persons to whom the Software is
// furnished to do so, subject to the following conditions:
//
// The above copyright notice and this permission notice shall be included in all
// copies or substantial portions of the Software.
//
// THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
// IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
// FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
// AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
// LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
// OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
// SOFTWARE.

/** A node's metrics: its three measures and its degree. */
export type NodeMetrics = { degree: number; authority: number; betweenness: number; articulation: boolean };

/** The metrics of a node of a kind that enters none. */
export const ZERO_METRICS: Readonly<NodeMetrics> = { degree: 0, authority: 0, betweenness: 0, articulation: false };

/** Undirected adjacency over the given ids; an edge with an end outside them, or a loop, is passed over. */
function adjacency(ids: readonly string[], edges: readonly { from: string; to: string }[]) {
  const index = new Map<string, number>();
  ids.forEach((id, i) => index.set(id, i));
  const adj: number[][] = ids.map(() => []);
  for (const e of edges) {
    const a = index.get(e.from);
    const b = index.get(e.to);
    if (a === undefined || b === undefined || a === b) continue;
    adj[a]!.push(b);
    adj[b]!.push(a);
  }
  // dedupe — a pair can be joined by more than one edge kind
  return { index, adj: adj.map((l) => [...new Set(l)]) };
}

function pagerank(adj: number[][], damping = 0.85, iters = 60): number[] {
  const n = adj.length;
  if (n === 0) return [];
  let pr = new Array(n).fill(1 / n);
  for (let it = 0; it < iters; it++) {
    const next = new Array(n).fill((1 - damping) / n);
    let dangling = 0;
    for (let i = 0; i < n; i++) {
      const d = adj[i]!.length;
      if (d === 0) {
        dangling += pr[i];
        continue;
      }
      const share = (damping * pr[i]) / d;
      for (const j of adj[i]!) next[j] += share;
    }
    // dangling mass is redistributed evenly rather than lost
    const spread = (damping * dangling) / n;
    for (let i = 0; i < n; i++) next[i] += spread;
    pr = next;
  }
  return pr;
}

/** Brandes betweenness centrality, unweighted, undirected. */
function betweenness(adj: number[][]): number[] {
  const n = adj.length;
  const cb = new Array(n).fill(0);
  for (let s = 0; s < n; s++) {
    const stack: number[] = [];
    const preds: number[][] = Array.from({ length: n }, () => []);
    const sigma = new Array(n).fill(0);
    const dist = new Array(n).fill(-1);
    sigma[s] = 1;
    dist[s] = 0;
    const queue: number[] = [s];
    let qi = 0;
    while (qi < queue.length) {
      const v = queue[qi++]!;
      stack.push(v);
      for (const w of adj[v]!) {
        if (dist[w] < 0) {
          dist[w] = dist[v] + 1;
          queue.push(w);
        }
        if (dist[w] === dist[v] + 1) {
          sigma[w] += sigma[v];
          preds[w]!.push(v);
        }
      }
    }
    const delta = new Array(n).fill(0);
    while (stack.length) {
      const w = stack.pop()!;
      for (const v of preds[w]!) delta[v] += (sigma[v] / sigma[w]) * (1 + delta[w]);
      if (w !== s) cb[w] += delta[w];
    }
  }
  // undirected: each pair counted twice
  return cb.map((v) => v / 2);
}

/** Tarjan articulation points, iterative (the graph is shallow but not tiny). */
function articulationPoints(adj: number[][]): boolean[] {
  const n = adj.length;
  const isArt = new Array(n).fill(false);
  const disc = new Array(n).fill(-1);
  const low = new Array(n).fill(0);
  const parent = new Array(n).fill(-1);
  let timer = 0;

  for (let root = 0; root < n; root++) {
    if (disc[root] !== -1) continue;
    let rootChildren = 0;
    // iterative DFS: [node, index into adj[node]]
    const stack: [number, number][] = [[root, 0]];
    disc[root] = low[root] = timer++;
    while (stack.length) {
      const frame = stack[stack.length - 1]!;
      const [v, i] = frame;
      if (i < adj[v]!.length) {
        frame[1]++;
        const w = adj[v]![i]!;
        if (disc[w] === -1) {
          parent[w] = v;
          disc[w] = low[w] = timer++;
          if (v === root) rootChildren++;
          stack.push([w, 0]);
        } else if (w !== parent[v]) {
          low[v] = Math.min(low[v], disc[w]);
        }
      } else {
        stack.pop();
        const p = parent[v];
        if (p !== -1) {
          low[p] = Math.min(low[p], low[v]);
          if (p !== root && low[v] >= disc[p]) isArt[p] = true;
        }
      }
    }
    if (rootChildren > 1) isArt[root] = true;
  }
  return isArt;
}

/**
 * The metrics of each id, over the edges between them taken as undirected and
 * unweighted, each pair of ids once however many edges join it. The degree is
 * the number of other ids a node is joined to, read off the same adjacency.
 */
export function graphMetrics(ids: readonly string[], edges: readonly { from: string; to: string }[]): Map<string, NodeMetrics> {
  const { adj } = adjacency(ids, edges);
  const pr = pagerank(adj);
  const bt = betweenness(adj);
  const art = articulationPoints(adj);
  return new Map(ids.map((id, i) => [id, { degree: adj[i]?.length ?? 0, authority: pr[i] ?? 0, betweenness: bt[i] ?? 0, articulation: art[i] ?? false }]));
}
