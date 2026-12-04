---
title: Decisions (ADRs)
nav_order: 10
nav_exclude: false
---

# Architecture Decision Records

One short file per significant decision, so later readers (you, or Claude in a new session)
know **why** something is the way it is, not just what it is.

- Name: `NNNN-short-title.md`, numbered in order (`0001-transparent-note-windows.md`).
- Never rewrite an accepted ADR. If a decision changes, write a new one and mark the old one
  "Superseded by NNNN".
- Keep it under a page.

## Template

```markdown
# NNNN. Title

- Status: proposed | accepted | superseded by NNNN
- Date: YYYY-MM-DD

## Context
What problem or question forced a decision. Facts, constraints, what was tried (spike results).

## Decision
What we chose, in one or two sentences.

## Consequences
What gets easier, what gets harder, what to watch out for.
```
