# 0002 — SQLite FTS5 and Arabic search (spike 0c)

Status: accepted for Windows; Android still to confirm (spike 0b) · 2026-11-29

## Question
Does the SQLite bundled by `tauri-plugin-sql` (sqlx / libsqlite3-sys, bundled) have FTS5, and how
does `unicode61 remove_diacritics 2` handle Arabic?

## Result (Windows)
- SQLite **3.46.0**, `ENABLE_FTS5` in `pragma_compile_options`; `CREATE VIRTUAL TABLE … USING fts5`
  works.
- Latin folding works: `cafe` and `creme*` match "Café crème".
- **Arabic tashkeel is not folded.** With rows `مَرْحَبًا بالعالم` and `مرحبا بالعالم`:
  - `مرحبا*` and `مرحب*` match only the undiacritized row.
  - `مَرْحَبًا` matches only the diacritized row.

## Decision
Keep the plan in CLAUDE.md §10: apply `normalizeArabic()` to text **before** it goes into
`notes_fts` and to every query. The tokenizer alone isn't enough for Arabic. Keep
`unicode61 remove_diacritics 2` for Latin text. Add a test with exactly these strings once
`db/normalize.ts` exists.

## Open
Confirm the same compile options in the Android build (0b).
