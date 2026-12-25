# Import compatibility fixtures

Anonymized files written from published format descriptions (help pages, migration guides and
open-source importers), not copied from real exports, except the real files named below
(`strive-real-anonymized.sql` and the public exports at the end). The described files are not
verified against real exports; `.agents/docs/product/import-compatibility.md` names the sample
that would confirm each variant.

- `hevy-imperial.csv` — `weight_lbs`/`distance_miles` columns, multiline description, superset,
  set types, custom exercise, cardio in miles.
- `strong-rest-timer-semicolon.csv` — all-quoted semicolon layout with `Rest Timer` and `Note`
  rows, `W`/`F` set orders, decimal comma, metre distances and a note for an exercise without sets.
- `strong-unit-columns.csv` — semicolon layout with `Weight Unit`/`Distance Unit` (`lbs`, `mi.`).
- `fitnotes-android-units.csv` — `kgs`/`lbs` unit values, `h:mm:ss` times, two dates.
- `strong-localized-headers.csv` — German headers, expected to be rejected with guidance.
- `strong-malformed-rows.csv` — invalid weight, short row and a session with only rest rows.

- `strive-real-anonymized.sql` — the only fixture derived from a real export: the user's own
  Strive backup (exported 2026-10-09, SQLite `user_version` 85; the file does not record the
  platform). Three workouts, three active routines and one deleted routine, with the full original
  schema (every table and column, including those the reader ignores). Unit flags in the source
  are all metric. Names of workouts, routines and custom exercises are generic, notes are
  replaced, all IDs are regenerated, timestamps are shifted by a constant and weights and reps
  are perturbed; catalogue exercises keep their public names. It contains a superset, a duration
  exercise, drop-set and unsupported `partial` sets, workout and exercise notes, and empty
  0 x 0 placeholder sets (the reader skips and reports them). Load it with `node:sqlite` (`db.exec(sql)`), as
  `tests/unit/strive-real-export.spec.ts` does.

## Real exports published under open licences

Checked by `tests/unit/public-real-exports.spec.ts`. Licence texts: `LICENSE-kaiserlift.txt`
(MIT) and `LICENSE-openweight.txt` (Apache-2.0).

- `fitnotes-android-comments-public.csv` — FitNotes Android with `Comment`, lbs, 750 rows.
  Source: https://github.com/douglastkaiser/kaiserlift, `tests/example_use/FitNotes_Export_2025_05_21_08_39_11.csv`
  (branch `main`, fetched 2026-12-24). Licence: MIT, Copyright (c) 2025 Douglas Kaiser. Modified:
  the six comments, one placeholder word, are replaced with `Felt heavy`; rows are otherwise unchanged.
- `hevy-metric-public.csv` — Hevy metric export, 22 rows.
  Source: https://github.com/radupana/openweight, `tools/converters/src/__fixtures__/hevy-real.csv`
  (branch `main`, fetched 2026-12-24), published by GitHub user `radupana`; the upstream licence names no
  copyright holder. Licence: Apache-2.0. Unmodified.
- `strong-classic-public.csv` — Strong classic CSV, 30 rows.
  Source: the same repository, `tools/converters/src/__fixtures__/strong-real.csv`. Licence: Apache-2.0. Unmodified.

Strong exports with `Rest Timer` rows and a FitNotes kg export were verified locally from
repositories without a licence and are deliberately not committed; the spec covers the Strong
shape with a hand-written file.
