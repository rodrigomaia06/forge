# Exercise catalogue audit, 2026-12-24

Issue #19, step 19a. Advisory record on branch `feat/19-catalog-audit`; read-only (no app code, catalogue data or rules changed). Findings are proposals for per-item approval, not requirements. Recheck against the current code before acting.

## Summary

- `npm run catalog:audit` passes (608 exercises). It checks structure, not coverage, so it does not see the gaps below.
- Bayesian curl is confirmed missing: no name, alias or search term contains "bayes", and the `curl` family has no cable-behind-the-body variant.
- Many movements named in the brief already exist: Spider Curl, Pendlay Row, Meadows Row, JM Press, Pec Deck, Reverse Pec Deck, Nordic Hamstring Curl, Copenhagen Plank, Reverse Hyperextension, Machine Hack Squat, Pendulum Squat, Sissy Squat, Pistol Squat, Zercher Squat, Thruster, Tibialis Raise (bodyweight and machine), Single-Arm Landmine Press, Pike and Handstand Push-Up. They are not listed under A.
- Larger problem than missing exercises: common import names fail to match because aliases are generic and shared (D1, D2). "Squat (Barbell)", Strong/Hevy's default squat, matches nothing.
- Distance is stored and entered only as km or mi. Carries, sprints, rowing and swimming are normally logged in metres; the importer accepts metres but the app cannot enter or display them (C1).
- Counts: A 41 add, B 7 tracking fixes, C 6 unit gaps, D 9 other data issues.
- Catalogue changes need a catalogue version bump or devices on the current version never reseed. See `.agents/docs/history/2026-09-22-catalogue-version-incident.md`.

## Method

1. Ran `direnv exec . npm run catalog:audit`.
2. Loaded the flat catalogue (608 rows; fields as in `loadCatalog.ts`) in scratch Node scripts under `$TMPDIR` (not committed).
3. Ran the real importer matcher `importExerciseMatcher` (`src/data/csvImport/exerciseMatching.ts`, run with `node --experimental-strip-types`) over every exercise name in `tests/fixtures/csv-import/*.csv` and `tests/fixtures/import-compat/*.csv` (20 distinct names), then over about 295 names written from memory in the style of Strong, Hevy and FitNotes default libraries. Unmatched names were then searched by name, alias and searchTerms to separate "not in catalogue" (A) from "in catalogue, alias gap" (D).
4. Scanned every row for tracking-type mismatches by name, equipment and category, and for category/muscle mismatches.
5. Read the set entry, display, aggregation and import code for each tracking type.
6. Part (b) of the exercise list uses the auditor's own knowledge; no web access.

Limits: the Strive fixture has no real `exercises` table (only an inline `Bench Press` row in `tests/unit/strive-import.spec.ts`), so Strive library names were not checked. Fixture names are small and partly invented ("Face Pull Rope Thing"), so the 295-name list is the main evidence for matching gaps. Nothing was run on a device; unit findings come from reading code, except where stated.

## catalog:audit result

```
Variation audit passed: 608 exercises across 313 movement families; 273 distinct Strength movements.
Classification audit passed: 608 exercises; category, workout type, measurements, and apparatus checked.
```

## Fixture names the real matcher does not match

| Name (file) | Cause |
| --- | --- |
| `Bench Press` (FitNotes samples) | alias `bench`/`press` shared, no `bench press` alias on `barbell-bench-press` (D1) |
| `Deadlift` (fitnotes-android-units) | alias `deadlift` shared by 5 exercises (D1) |
| `Squat (Barbell)` (3 Strong files) | alias `squat` shared by 4 exercises (D1) |
| `Flat Barbell Bench Press` (fitnotes-android-units) | extra token `flat`; `Flat` is only a searchTerm (D3) |
| `Treadmill` (FitNotes) | no alias on treadmill exercises (D3) |
| `Seated Cable Row - V Grip (Cable)`, `Triceps Pushdown (Cable - Straight Bar)` | extra grip/attachment tokens (D3) |
| `Cable Crossover Something`, `Face Pull Rope Thing`, `My Custom Cable Row`, `Hip Stretch`, `Bankdrücken` | intentionally custom or non-English in the fixtures; correct to leave unmatched |

## A. Exercises to add (ranked)

Priority: P1 = requested or a default name in Strong/Hevy that has no catalogue equivalent; P2 = common hypertrophy or strength movement; P3 = niche or low demand. Tracking type uses the existing 9 types. "Family" is the existing `familyId` unless marked new.

| # | Name | Tracking | Equipment | Muscle | Family | Evidence / why | Pri |
| --- | --- | --- | --- | --- | --- | --- | --- |
| A1 | Bayesian Cable Curl | weight-reps | cable | biceps | curl (variation Bayesian) | Requested; searches for "bayes" find nothing; `cable-curl` is the only cable curl besides single-arm | P1 |
| A2 | Barbell Skull Crusher | weight-reps | barbell | triceps | triceps-extension | Strong/Hevy `Skullcrusher (Barbell)` has no match; only EZ-bar, dumbbell, cable exist | P1 |
| A3 | Barbell Preacher Curl | weight-reps | barbell | biceps | curl | Hevy `Preacher Curl (Barbell)` unmatched; only EZ-bar and machine preacher exist | P1 |
| A4 | Dumbbell Preacher Curl | weight-reps | dumbbell | biceps | curl | Same; common gym variant | P2 |
| A5 | Machine Dip (Seated Dip) | weight-reps | machine | triceps | dip (new variation) | Hevy/Strong `Seated Dip (Machine)`; the only machine dip is assisted (assisted-bodyweight) | P1 |
| A6 | Machine Chest Fly | weight-reps | machine | chest | chest-fly | `Chest Fly (Machine)` unmatched; `pec-deck` is the same machine but has no such alias (could be fixed as D3 instead) | P1 (or D3) |
| A7 | Z Press | weight-reps | barbell | front-delts | overhead-press | Requested | P2 |
| A8 | Seal Row | weight-reps | barbell | upper-back | row | Requested | P2 |
| A9 | Belt Squat | weight-reps | machine | quads | squat (new family belt-squat) | Requested | P2 |
| A10 | Larsen Press | weight-reps | barbell | chest | horizontal press (bench variation) | Requested | P3 |
| A11 | Cossack Squat | weight-reps | dumbbell | quads | squat (new) | Requested; only `cossack-squat-mobility` (duration, hip-mobility) exists. weight-reps accepts 0 kg | P2 |
| A12 | Jefferson Curl | weight-reps | barbell | lower-back | new | Requested; loaded spinal-flexion, weight-reps | P3 |
| A13 | Glute-Ham Raise | bodyweight-reps | machine (GHD) | hamstrings | nordic-curl or new | `Glute Ham Raise` unmatched, no GHD item anywhere | P1 |
| A14 | Side Bend (Dumbbell) | weight-reps | dumbbell | obliques | new family side-bend | Strong/Hevy default; no side bend exists | P1 |
| A15 | Side Bend (Cable) | weight-reps | cable | obliques | side-bend | Companion of A14 | P3 |
| A16 | Dead Bug | reps-only | none | abs | new (anti-extension) | Unmatched; common core drill | P2 |
| A17 | Bird Dog | reps-only | none | lower-back | new | Unmatched | P2 |
| A18 | Hollow Body Hold | duration | none | abs | new | Unmatched; isometric | P2 |
| A19 | Dragon Flag | bodyweight-reps | bench | abs | leg-raise | Unmatched | P3 |
| A20 | V-Up | bodyweight-reps | none | abs | crunch | Unmatched | P3 |
| A21 | Bicycle Crunch | bodyweight-reps | none | abs | crunch | Unmatched | P3 |
| A22 | Hanging Windshield Wiper | bodyweight-reps | pull-up-bar | abs | leg-raise | Unmatched | P3 |
| A23 | Wall Sit | duration | none | quads | new | Unmatched; isometric | P2 |
| A24 | Cable Pull-Through | weight-reps | cable | glutes | hip hinge (new) | Unmatched | P2 |
| A25 | Donkey Calf Raise | weight-reps | machine | calves | calf-raise | Unmatched; free-weight standing double-leg calf raise also absent (see A26) | P3 |
| A26 | Dumbbell Standing Calf Raise | weight-reps | dumbbell | calves | calf-raise | Only single-leg dumbbell version exists | P2 |
| A27 | Reverse Hack Squat | weight-reps | machine | glutes | hack-squat | `Hack Squat (Barbell)` unmatched | P3 |
| A28 | Barbell Lunge (Walking) | weight-reps | barbell | quads | lunge | Only a barbell reverse lunge exists | P2 |
| A29 | Barbell Step-Up | weight-reps | barbell | quads | step-up | Only dumbbell and bodyweight | P3 |
| A30 | Smith Machine Split Squat | weight-reps | smith-machine | quads | split-squat | Common machine variant; none exist | P3 |
| A31 | Reverse-Grip Lat Pulldown | weight-reps | cable | lats | lat-pulldown | Unmatched; underhand pulldown is a standard variant | P2 |
| A32 | Machine Pullover | weight-reps | machine | lats | chest-pullover | `Pullover (Machine)` unmatched | P3 |
| A33 | Cable Upright Row | weight-reps | cable | side-delts | upright-row | Unmatched | P3 |
| A34 | Barbell Reverse Curl | weight-reps | barbell | forearms | reverse-curl | Only EZ-bar and cable | P3 |
| A35 | Zottman Curl | weight-reps | dumbbell | biceps | curl | Unmatched | P3 |
| A36 | Drag Curl | weight-reps | barbell | biceps | curl | Unmatched | P3 |
| A37 | Snatch-Grip Deadlift | weight-reps | barbell | hamstrings | deadlift | Unmatched; `kinetic-snatch-deadlift` is a different lift | P3 |
| A38 | Turkish Get-Up | weight-reps | kettlebell | full-body | new | Unmatched; very common kettlebell movement | P2 |
| A39 | Kettlebell Row | weight-reps | kettlebell | upper-back | row | Unmatched | P3 |
| A40 | Hiking | distance-duration | none | cardiovascular | walking (hike) | Unmatched; Hevy has `Hiking` (km + time) | P2 |
| A41 | Rope Climb | reps-only | rope | lats | new | Unmatched | P3 |

Not proposed (already present, only alias or naming gaps): Assault Bike (`air-bike`, family cycling), Incline Walk (`incline-treadmill-walking`), Spider Curl, Pendlay Row, Meadows Row, JM Press, Nordic Curl, Copenhagen Plank, Reverse Hyper, Tibialis Raise, Landmine Press (single-arm only; a two-arm landmine press is a P3 candidate), Face Pull, Dumbbell Row.

## B. Tracking-type fixes (ranked)

Types in use: weight-reps 233, duration 174, reps-only 91, bodyweight-reps 49, distance-duration 35, weight-distance 11, weighted-bodyweight 6, assisted-bodyweight 5, duration-weight 4. No carry, plank, hold, weighted pull-up, assisted machine or cardio-with-distance entry is wrongly typed in the clear cases. The items below are consistency fixes.

| # | Id | Current | Proposed | Reason | Pri |
| --- | --- | --- | --- | --- | --- |
| B1 | `weighted-plank` | duration-weight | weighted-bodyweight-duration | Every other weighted bodyweight movement (`weighted-pull-up`, `weighted-dip`, `weighted-push-up`, `weighted-chin-up`, `weighted-handstand-push-up`) uses `addedWeight`. This one logs `weight`, so labels, progress "Added weight" and CSV weight mapping differ. Also the first real use for an unused type | P2 |
| B2 | `weighted-dead-hang` | duration-weight | weighted-bodyweight-duration | Same reasoning as B1 | P2 |
| B3 | `weighted-sit-up` | weight-reps | weighted-bodyweight | Name and pattern match the weighted-bodyweight group; the weight is added to bodyweight | P3 |
| B4 | `weighted-back-extension` | weight-reps | weighted-bodyweight | Same as B3 | P3 |
| B5 | `neck-extension`, `neck-flexion`, `neck-lateral-flexion` | reps-only | weight-reps | Neck work is normally done with a plate or harness; no way to log load today. weight-reps accepts 0 | P3 |
| B6 | `hip-cars` | duration | reps-only | `shoulder-cars` is reps-only; CARs are counted in rotations | P3 |
| B7 | `kinetic-split-squats` | reps-only (plyometrics) | weight-reps, and recategorize | Sits in plyometrics with reps-only while the catalogue has `split-squat-dumbbell` as weight-reps; check source intent before changing | P3 |

Unused types:

- `weighted-bodyweight-duration`: use for B1 and B2. Already reachable as an override for any `weighted-bodyweight*` exercise through `trackingChoices` (`src/domain/exercises/tracking.ts:142`).
- `assisted-bodyweight-duration`: no catalogue exercise needs it; keep as override only.
- `distance`: no catalogue exercise needs it, but Strive import produces it (`src/data/striveImport.ts:419-424`) and cardio exercises can switch to it. Keep.
- `bodyweight-reps` and `reps-only` have identical fields (`['reps']`, `tracking.ts:3`) and labels; only the default choice list differs. Not a defect, but the 49/91 split carries no behavioural meaning.

## C. Unit gaps (ranked)

Trace: entry `SetRow.tsx`/`SetDetailsCard.tsx` and `tracking.ts` (`canonicalMeasurementText`, `displayMeasurementText`); display `HistorySetRow.tsx`, `tracking.ts` summaries; aggregation `progress.ts`, `progressPresentation.ts`, `recordedSets.ts`, `dashboardSummary.ts`; import `csvImport/parse.ts`, `striveImport.ts`. Canonical storage is kg, km, seconds. Weight (kg/lb), reps, duration (mm:ss) and RPE work consistently for all 9 types. Distance is the weak point.

| # | Gap | Where | Effect | Pri |
| --- | --- | --- | --- | --- |
| C1 | Distance can only be entered, shown and totalled in km or mi (`measurementUnit.distance = 'km'`, `displayMeasurementUnit` returns `mi`). No metre or yard entry | `src/domain/exercises/tracking.ts:9,24-26,50` | A 40 m farmer's carry or 25 m sled push must be typed as `0.04` km / `0.025` mi. Affects all 11 weight-distance exercises, sprints, swimming (distance-duration) and rowing | P1 |
| C2 | Distance totals rounded to 2 decimals in the progress chart | `src/domain/exercises/progressPresentation.ts:14` | Three sets of 25 m show as `0.08 km`; 20 m sets lose precision (`0.02`). Gets worse with C1 | P1 |
| C3 | Plausibility warnings hardcode kg and km, ignoring the user's unit | `src/domain/workouts/setPlausibility.ts:103-104` | An imperial user sees "1,000 kg" for a value they entered in lb | P2 |
| C4 | Exercise progress `volume` metric is weight-reps only, but workout volume includes weighted-bodyweight | `progress.ts:64` (`mode === 'weight-reps'`) vs `recordedSets.ts:36` | Weighted pull-up and dip have a workout volume contribution but no Volume series on the exercise page | P2 |
| C5 | Warm-up generator works in kg with a 2.5 kg step and 20 kg floor, then prints `displayMeasurementText` (3 decimals) | `src/domain/workouts/warmup.ts:40`, `ExerciseOptionSheets.tsx:113` | Imperial users get values like `44.092 lb` (read from code, not run on device) | P2 |
| C6 | Strive import: a duration set with weight always becomes `duration-weight`, even for loaded or assisted bodyweight categories; CSV `inferTracking` never returns weighted/assisted types | `striveImport.ts:405-408`, `csvImport/parse.ts:206-221` | Imported weighted planks or assisted holds log as plain weight, and unmatched weighted pull-ups import as weight-reps | P3 |

Checked and fine: CSV weight units (kg, lb, `lbs`, missing unit asks the user), CSV distance units (`km m cm in ft yd mi`, `parse.ts:43-45,395-399`), Hevy `weight_lbs`/`distance_miles`, Strive `is_weight_unit_metric`/`is_distance_unit_metric` (`striveImport.ts:325,343`), pace in `/mi` (`progressPresentation.ts:16`), dashboard volume in lb (`dashboardSummary.ts:132-134`).

## D. Other data issues

| # | Issue | Evidence | Proposed fix |
| --- | --- | --- | --- |
| D1 | Generic aliases are shared across many exercises, so the unique-alias matcher returns nothing: `squat` (5), `deadlift` (5), `bench`/`press` (6), `curl` (11), `shoulder press`/`ohp` (9), `dip` (4), `lunge` (5), `pullup`/`chin` (9), `hyperextension` (3). 126 aliases are shared by 2+ exercises | Matcher run: `Squat (Barbell)`, `Deadlift`, `Bench Press`, `Lunge (Dumbbell)`, `Bulgarian Split Squat`, `Face Pull`, `Dip` all return no match | Give the default lift an explicit unique alias (`squat` to `barbell-squat`, `deadlift` to `barbell-deadlift`, `bench press` to `barbell-bench-press`) and drop the generic ones. Most valuable single data fix for imports |
| D2 | `kinetic-overhead-squat` carries alias `squat`, blocking `Squat (Barbell)`; curation sets `aliases: [identity.group]` on all Kinetic rows (`scripts/curate-kinetic-catalog.mjs:165`) | `barbell-squat`, `box-squat`, `low-bar-back-squat`, `smith-machine-squat`, `kinetic-overhead-squat` share it | Curate Kinetic aliases to be specific, or none |
| D3 | Missing import aliases for names already in the catalogue: `Bent Over Row (Barbell)` (`barbell-row`), `Dumbbell Row` (`dumbbell-row`), `Overhead Press (Dumbbell)` (`dumbbell-shoulder-press`), `Rear Delt Reverse Fly (Dumbbell/Machine)`, `Triceps Extension (Cable)`, `Triceps Dip`/`Chest Dip` (`parallel-bar-dip`), `Muscle Up` (ambiguous with band-assisted), `Iso-Lateral Row (Machine)`, `Treadmill`, `Farmer's Walk`, `Assault Bike`, `Incline Walk`, `Hyperextension` | Matcher run | Add per-exercise aliases; no new exercises |
| D4 | Seven rows have no `aliases` field: `burpee`, `clean`, `crunch`, `kettlebell-swing`, `leg-press`, `plank`, `snatch`. The loader tolerates it (`loadCatalog.ts:54`), but other scripts reading the JSON directly break | JSON scan | Add `"aliases": []` |
| D5 | Duplicate cardio entries from the Kinetic import next to curated ones, all distance-duration or duration: `treadmill-running`/`kinetic-running-treadmill`/`kinetic-jogging-treadmill`; `treadmill-walking`/`kinetic-walking-treadmill`; `elliptical`/`kinetic-elliptical-trainer`; `stationary-bike`/`kinetic-bicycling-stationary`/`kinetic-recumbent-bike`; `cycling`/`kinetic-bicycling`; `jump-rope`/`kinetic-rope-jumping`; `rowing-machine`/`kinetic-rowing-stationary`; `stair-climber`/`kinetic-stairmaster`/`kinetic-step-mill`; `trail-running`/`kinetic-trail-running-walking` | ids listed | Not an error by itself; a history/progress split across duplicates. Decide merge or hide |
| D6 | Duplicate stretch and foam-roll entries: `foam-roll-hamstrings`/`kinetic-hamstring-smr`; `foam-roll-calves`/`kinetic-calves-smr`; `foam-roll-quads`/`kinetic-quadriceps-smr`; `hip-flexor-stretch`/`kinetic-kneeling-hip-flexor`/`kinetic-standing-hip-flexors`; `hamstring-stretch`/`kinetic-lying-hamstring`; `triceps-stretch`/`kinetic-overhead-triceps`; `chest-stretch`/`kinetic-behind-head-chest-stretch` | ids listed | Same as D5 |
| D7 | Wrong primary muscle: `kinetic-intermediate-groin-stretch` hamstrings (should be adductors); `kinetic-crossover-reverse-lunge` lower-back and category mobility (a lunge, quads/glutes); `kinetic-push-press-behind-the-neck` side-delts (`push-press` is front-delts); `kinetic-rowing-stationary` quads while `rowing-machine` is cardiovascular | muscle/name scan | Correct in the curation script, not the JSON |
| D8 | Real `Plank` and `Clean` have no aliases beyond group, and `Treadmill Running` aliases `run`/`jog` also describe `kinetic-running-treadmill` | alias scan | Covered by D1 cleanup |
| D9 | `cable-kickback` is named "Cable Triceps Kickback" and `dumbbell-kickback` "Dumbbell Triceps Kickback" under generic ids; `kickback` alias is shared with the glute kickbacks | alias scan | Rename ids only with legacy-id map; otherwise remove alias `kickback` from the glute items |

## Next

Approve items by number (for example "A1, A2, A13, B1, B2, C1, D1"). Suggested first batch: A1 (Bayesian), D1/D2 (aliases), A2, A3, A5, A13, A14, B1, B2.

## Outcome 2026-12-24 (step 19c, part 1)

Implemented in catalogue version 8 (648 exercises): A1-A41 (A6 as the alias `machine chest fly` on `pec-deck`, not a duplicate machine; 40 new rows), B1-B6, D1, D2, D3 (except `Triceps Extension (Cable)`: eight cable rows share it and an existing test keeps it unmatched), D4, D7, D8, D9 (aliases only, no renames).

Left out: B7 (the Kinetic source row is a jumping, unloaded split squat, so plyometrics with reps-only is correct), all C items (units, later worker).

Side effects: `Dip (Machine)` now maps to `machine-dip` (was `assisted-dip`); `Cable Kickback` is unmatched (was the cable glute kickback). Curated rows live in `scripts/catalog-additions.mjs`; the flat JSON is generated by `npm run catalog:curate`.

## Outcome 2026-12-24 (step 19c, part 2)

D5 and D6 merged, still catalogue version 8 (628 exercises, 20 rows removed). One shared entry per movement; the curated id is kept, the removed Kinetic names become aliases of the kept row, and each removed id is a `legacyIdMap` entry. Kept <- removed:

- Cardio: `treadmill-running` <- `kinetic-running-treadmill`, `kinetic-jogging-treadmill`; `treadmill-walking` <- `kinetic-walking-treadmill`; `elliptical` <- `kinetic-elliptical-trainer`; `stationary-bike` <- `kinetic-bicycling-stationary`, `kinetic-recumbent-bike`; `cycling` <- `kinetic-bicycling`; `jump-rope` <- `kinetic-rope-jumping`; `rowing-machine` <- `kinetic-rowing-stationary`; `stair-climber` <- `kinetic-stairmaster`, `kinetic-step-mill`; `trail-running` <- `kinetic-trail-running-walking`.
- Stretch and foam roll: `foam-roll-hamstrings` <- `kinetic-hamstring-smr`; `foam-roll-calves` <- `kinetic-calves-smr`; `foam-roll-quads` <- `kinetic-quadriceps-smr`; `hip-flexor-stretch` <- `kinetic-kneeling-hip-flexor`, `kinetic-standing-hip-flexors`; `hamstring-stretch` <- `kinetic-lying-hamstring`; `triceps-stretch` <- `kinetic-overhead-triceps`; `chest-stretch` <- `kinetic-behind-head-chest-stretch`.

Every kept and removed row in a group had the same tracking type, so no Progress mode changes. Stored data is rewritten by the `retired-exercise-ids-v6` migration; settings and saved CSV matches also follow retired ids when loaded or imported.

## Outcome 2026-12-24 (step 19c, part 3)

C1-C6 done, catalogue unchanged (still version 8).

- C1: distance is entered, listed and totalled in metres (yards for imperial) for every `weight-distance` exercise (carries, sleds) and for the cardio ids `sprint`, `shuttle-run`, `soccer-sprint-drills`, `bear-crawl`, `kinetic-linear-3-part-start-technique` and the five `swimming*` rows (`usesShortDistance` in `tracking.ts`). Running, cycling, rowing, hiking and the rest keep km / mi. Storage stays km (40 m is 0.04 km); display rounds to one decimal. A list in code was chosen over a new catalogue field to avoid a schema, snapshot and migration change.
- C2: short-distance totals and the Progress chart use m / yd, so 3 x 25 m shows 75 m. Other distances keep 2 decimals.
- C3: plausibility warnings use the selected unit (lb, mi).
- C4: weighted-bodyweight exercises get a Volume series (added weight x reps), matching workout volume; it is now their default metric.
- C5: imperial warm-ups step in 5 lb above a 45 lb bar and store exact kg, so values read clean (135 lb, not 134.9).
- C6: the audit premise did not match the code. Strive's `duration` category never overlaps its weighted and assisted categories, and CSV rows carry only "weight". Both importers now read Weighted / Assisted in the exercise name, giving `weighted-bodyweight(-duration)` and `assisted-bodyweight(-duration)`; other names are unchanged.
