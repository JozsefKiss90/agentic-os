---
type: tool
id: skylos
name: Skylos
aliases:
  - Skylos
kind: CLI
tier: T5
cluster: 5F
needs:
  - N01
  - N02
used_by:
  - A
decision_class: Optional / benchmark
status: catalogued
---

<!-- generated:start -->

# Skylos

Local PR gate for dead code, secrets and AI-code mistakes; needs no LLM

Tier: [[T5|Ontology engineering and formal verification]]

Cluster: [[5F|Code review and change-risk verification]]

Needs: [[N01|Multi-reviewer code review aggregation]], [[N02|Blast-radius classification of changes]]

Repository: [duriantaco/skylos](https://github.com/duriantaco/skylos)

<!-- generated:end -->
