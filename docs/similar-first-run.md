# The `similar` kind: first run against the real catalogue

The Jarvis spec has `similar` pairs and the possible-overlap finding start at FounderOS's thresholds, run once against the real catalogue, and be cut if that run is mostly noise. This is that run. **Verdict: kept, thresholds unchanged.**

## What was run

- `GET /api/graph` on the committed `matrix-snapshot/` (roadmap commit `ae8859cc103bf7a876969ce640af6fcddac11289`) and `vault/` (day one: every tool catalogued), on 2026-12-03.
- Settings (`engine/graph/settings.ts`), all FounderOS's (commit e26392c): a pair is kept when its TF-IDF cosine is at least 0.34, it shares at least 3 distinctive terms, and either tool ranks it among its 5 strongest. Terms in more than 45% of sentences are dropped, and each sentence keeps its 24 strongest terms. A pair is a possible overlap when its cosine is above 0.62 and its tools share no overlap group. That 0.62 is a second threshold the spec does not name: it is FounderOS's duplicate cut-off (its near-duplicates finding), held as `possibleOverlapAbove` beside the `similar` thresholds and kept until the owner confirms it.
- The text is each tool's capability sentence (the `Capability` column), 842 sentences.

## Result

| | Count |
|---|---|
| `similar` pairs kept | 110 |
| of them, tools already in a shared overlap group | 0 |
| cosine 0.34 to 0.62 (drawing only, off by default) | 64 |
| above 0.62: possible-overlap targets | 46 |

That no kept pair shares an overlap group means `similar` is not restating the matrix. The overlap groups were written for tools whose sentences are worded differently, and `similar` finds other pairs.

### The 46 possible-overlap pairs

- **24 do the same job and have no overlap group.** These are the groups the matrix lacks: the three managed embeddings (`jina-embeddings`, `openai-embeddings`, `voyage-embeddings`, 3 pairs), the three rerankers (`cohere-reranker`, `jina-reranker`, `voyage-reranker`, 3), the three job queues (`celery`, `dramatiq`, `redis-queue-rq`, 3), `dagster`/`prefect`, `opensearch`/`tantivy`, `ltx-video`/`wan-2-2`, `codestral`/`devstral`, `llama`/`qwen`, `gpt-mini-class`/`ministral`, `mypy`/`pyright` (0.73), `pyshacl-pyshacl`/`shacl-validate-py`, `github`/`github-mcp-github-github-mcp-server` (0.69), `mcp-auditor`/`mcp-candidate-audit`, `citation-audit`/`citation-correctness-citation-precision-recall`, `modal`/`no-agent`, `codex-cli`/`opencode-opencode`, `hermes-rag-new`/`rag-new` and `hermes-rag-new`/`rag-blueprint-new`.
- **4 are related but do different jobs:** `python-lsp`/`typescript-lsp`, `canvas-design-skill`/`front-end-design-skill`, `hookify-plugin`/`plugin-dev-plugin` and `ga4-mcp`/`google-ads-mcp`. A partner reads these and declines them.
- **18 are noise, all from placeholder sentences.** Six plugins share the sentence "Listed in claude-plugins-official; contents not inspected" (15 pairs) and three share "Anthropic plugin in claude-plugins-official" (3 pairs). The sentences are identical, so the cosine is 1.00 and no threshold removes them. They say the catalogue has no capability sentence for these plugins. They say nothing about overlap.

So 24 of 46 (52%) are true finds, 4 (9%) are near misses and 18 (39%) are noise. That is not mostly noise, so the kind and the finding stay.

### Strongest and weakest kept pairs

Shared terms are listed by what each adds to the cosine, ties by term.

| Cosine | Pair | Shared terms |
|---|---|---|
| 1.00 | `claude-md-management-plugin` / `claude-security-plugin` | contents, inspected, listed, claude-plugins-official (placeholder) |
| 1.00 | `cohere-reranker` / `jina-reranker` | rerank, retrieved, chunks |
| 1.00 | `celery` / `dramatiq` | queue, background, alternative, job |
| 0.89 | `python-lsp` / `typescript-lsp` | navigation, symbol, error, type, context, agents |
| 0.36 | `riskfolio-lib` / `skfolio` | risk, portfolio, optimisation, models |
| 0.35 | `graph-metrics` / `ontology-harness` | duplicate, relation, schema |
| 0.34 | `jev` / `laya-decision-model` | yes, decisions, typed, model |
| 0.34 | `gpt-5-5` / `opus-4-8` | extract, video, model |

The 64 pairs below 0.62 are about half noise. 18 match only on staleness notes added to the sentence ("no commits since Aug 2026"), 6 on provenance text ("model choice in video extract"), and a few on licence remarks ("check the licence terms"). The rest are real neighbours, for example `riskfolio-lib`/`skfolio`, `jesse`/`lean`, `alpaca-py`/`ccxt` and `claude-code-router`/`switchyard`. These pairs are only drawn, and the drawing has `similar` off by default.

## Why the thresholds were not changed

- Raising the possible-overlap threshold does not help. The placeholder pairs score 1.00, so they stay at any threshold. Raising it to 0.75 would drop `mypy`/`pyright` and the GitHub pair and keep all 18 noise pairs.
- Lowering it to 0.5 would add mostly staleness-note matches.
- The noise comes from what the capability sentences say, so the fix is in the matrix, not in the thresholds: give the placeholder plugins a capability sentence, and keep staleness and provenance notes out of the `Capability` column (the `Note` column exists for that). If the matrix is cleaned, run this again.
