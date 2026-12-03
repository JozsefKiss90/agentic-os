// The `similar` pairs: tools whose capability sentences share distinctive
// vocabulary, by TF-IDF cosine. Copied from FounderOS (lib/knowledge-index.ts
// at commit e26392c: the tokeniser and its stop words, `buildTfIdf`, `cosine`
// and the similarity pass of `buildKnowledgeIndex`) as FounderOS wrote them;
// only the pass is lifted into a function of its own, with its thresholds
// passed in as settings, its ties put in id order, and the shared terms of a
// pair (and the order its cosine is summed in) made independent of the order
// the documents come in.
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
import { compareText, pairKey } from '../core/order';

const STOP = new Set(
  ('a an the and or but if then than that this these those is are was were be been being it its of to in on ' +
    'for with as at by from into out up down over under again further once here there when where why how all ' +
    'any both each few more most other some such no nor not only own same so too very can will just should now ' +
    'we you they he she i our your their his her them us me my me do does did doing have has had having would ' +
    'could may might must shall about after before between during without within because while against page ' +
    'every never always one two three which what who whom whose also per via each rather instead every').split(/\s+/),
);

function tokenize(text: string): string[] {
  return (text.toLowerCase().match(/[a-z][a-z-]{2,}/g) ?? []).filter((w) => !STOP.has(w) && w.length < 24);
}

type Doc = { id: string; tf: Map<string, number>; len: number };

function buildTfIdf(docs: { id: string; text: string }[]): {
  terms: Map<string, string[]>;
  vectors: Map<string, Map<string, number>>;
} {
  const parsed: Doc[] = docs.map((d) => {
    const tf = new Map<string, number>();
    const toks = tokenize(d.text);
    for (const t of toks) tf.set(t, (tf.get(t) ?? 0) + 1);
    return { id: d.id, tf, len: Math.max(1, toks.length) };
  });
  const df = new Map<string, number>();
  for (const d of parsed) for (const t of d.tf.keys()) df.set(t, (df.get(t) ?? 0) + 1);

  const N = Math.max(1, parsed.length);
  const terms = new Map<string, string[]>();
  const vectors = new Map<string, Map<string, number>>();

  for (const d of parsed) {
    const scored: [string, number][] = [];
    for (const [t, c] of d.tf) {
      const n = df.get(t) ?? 1;
      // Terms in more than 45% of documents describe the corpus, not the doc.
      if (n / N > 0.45) continue;
      scored.push([t, (c / d.len) * Math.log(N / n)]);
    }
    scored.sort((x, y) => y[1] - x[1]);
    const top = scored.slice(0, 24);
    terms.set(d.id, top.slice(0, 8).map(([t]) => t));
    // unit-normalised vector over the top terms, for cosine
    const norm = Math.sqrt(top.reduce((s, [, v]) => s + v * v, 0)) || 1;
    vectors.set(d.id, new Map(top.map(([t, v]) => [t, v / norm])));
  }
  return { terms, vectors };
}

function cosine(a: Map<string, number>, b: Map<string, number>): { score: number; shared: string[] } {
  const products: [string, number][] = [];
  const [small, large] = a.size < b.size ? [a, b] : [b, a];
  for (const [t, v] of small) {
    const w = large.get(t);
    if (w !== undefined) products.push([t, v * w]);
  }
  // The shared terms by what each adds to the cosine, ties by term, so neither
  // they nor the sum depend on which document came first.
  products.sort((x, y) => y[1] - x[1] || compareText(x[0], y[0]));
  return { score: products.reduce((s, [, p]) => s + p, 0), shared: products.map(([t]) => t) };
}

/** FounderOS's thresholds for keeping a pair. */
export type SimilaritySettings = {
  /** The least cosine a pair needs (FounderOS's SIM_MIN). */
  min: number;
  /** The fewest distinctive terms a pair must share. */
  minShared: number;
  /** How many of its strongest pairs each document keeps (FounderOS's SIM_PER_NODE). */
  perDocument: number;
};

/** A kept pair, `a` before `b` in id order, with its cosine and the terms it shares, strongest first. */
export type SimilarPair = { a: string; b: string; score: number; shared: string[] };

/**
 * The pairs of documents that share distinctive vocabulary. A pair is kept if
 * its cosine reaches `min`, it shares at least `minShared` terms, and either
 * end ranks it among its `perDocument` strongest. Pairs come strongest first,
 * then in id order.
 */
export function similarPairs(docs: { id: string; text: string }[], settings: SimilaritySettings): SimilarPair[] {
  const { vectors } = buildTfIdf(docs);
  const ids = [...vectors.keys()];
  const SIM_MIN = settings.min;
  const SIM_PER_NODE = settings.perDocument;
  // Similarity is dense by nature: without a cap the inferred edges outnumber
  // the observed ones several times over and the graph stops being readable.
  // Each document keeps only its strongest few neighbours; an edge survives if
  // EITHER end ranked it, so a hub cannot crowd out a small page's best match.
  const candidates = new Map<string, { other: string; score: number; shared: string[] }[]>();
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      const { score, shared } = cosine(vectors.get(ids[i]!)!, vectors.get(ids[j]!)!);
      if (score < SIM_MIN || shared.length < settings.minShared) continue;
      (candidates.get(ids[i]!) ?? candidates.set(ids[i]!, []).get(ids[i]!)!).push({ other: ids[j]!, score, shared });
      (candidates.get(ids[j]!) ?? candidates.set(ids[j]!, []).get(ids[j]!)!).push({ other: ids[i]!, score, shared });
    }
  }
  const keptPairs = new Map<string, { score: number; shared: string[] }>();
  for (const [id, list] of candidates) {
    // Equal scores in id order, so the cap never depends on the order the documents came in.
    list.sort((x, y) => y.score - x.score || compareText(x.other, y.other));
    for (const c of list.slice(0, SIM_PER_NODE)) {
      const key = pairKey(id, c.other);
      if (!keptPairs.has(key)) keptPairs.set(key, { score: c.score, shared: c.shared });
    }
  }
  return [...keptPairs]
    .map(([key, v]) => {
      const [a, b] = key.split('\0') as [string, string];
      return { a, b, score: v.score, shared: v.shared };
    })
    .sort((x, y) => y.score - x.score || compareText(x.a, y.a) || compareText(x.b, y.b));
}
