# 0015 — Command palette with seven search methods

Status: **accepted** · 2026-12-06

## Context

The Notes Manager's search box (ADR 0010) uses the FTS5 index: every word as a prefix, no
ranking, no way to find a misspelt word. The owner's other app, salariez, has a search with
seven methods (D141, D142) that users can pick from, and wanted the same here, as a quick
"find a note" box that opens from anywhere.

## Decision

- A palette dialog inside the Notes Manager (not its own window): `Ctrl+K` in the manager, the
  `search` global hotkey (default `Ctrl+Alt+K`, shows the manager first), and a search button on
  Android. Enter opens the note on the desktop (Android: in the editor).
- `features/search/methods.ts` is a straight port of salariez's `domain/shared/search.py`:
  keywords, as typed, whole words, close spelling (difflib's `SequenceMatcher.ratio()` ≥ 0.75,
  ported too), starts with, exact, and closest first (letter-trigram cosine ≥ 0.3, best first).
  `!word` leaves notes with that word out. Its tests are salariez's, ported.
- It runs in memory over each note's title and each line of its text, like salariez's search
  columns hold one spelling a line, so "starts with" and "exact" mean a title or a line.
- Folding is `normalizeArabic` plus what arapy also folds (Persian ک ی ہ, invisible marks), lower
  case, one space. The FTS index keeps its own folding, so it doesn't have to be rebuilt.
- The chosen method is a device setting (`searchMethod`).

## Consequences

- No index: every keystroke scores every note (deferred behind typing). Fine for a few thousand
  notes; close spelling is the slowest (it compares each word), so it skips words whose length
  alone rules them out.
- The manager's search box and the palette can find different notes for the same text. That's
  on purpose: the box filters the list, the palette is for jumping to one note.
