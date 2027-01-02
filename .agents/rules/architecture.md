# Architecture rules

Durable boundaries; they do not inventory the codebase.

## Shared-first

React Native is the default layer, and business/domain behavior stays shared. Use targeted
Swift/Kotlin only where it unlocks materially better platform capability (system timers,
background/system integration, widgets and Live Activities, notifications, or performance shared
code cannot reasonably deliver). Keep native code behind a clear module boundary and never fork
business rules across Swift, Kotlin and TypeScript without a strong reason. The iOS deployment
target follows the rest-timer Live Activity pod's minimum (its podspec), not any visual dependency.

## Established stack

Do not migrate navigation, language, state architecture, build system or framework conventions
because an external starter, skill or example prefers another (for example, do not adopt Expo
Router). A migration needs an explicit task or an accepted decision.

## Persistence

UI and screens never own storage mechanics; persistence stays behind `src/data/` repositories so
the storage technology can change. All persistent native state, including preferences and
auxiliary state, lives in the shared SQLite database. Forge serializes all SQLite transactions
through the repository boundary because providers share one connection. Full backups drain
pending provider writes before snapshotting and restore all persistent state; selective transfers
stay independent. Automatic backups save a complete SQLite file on the device and, when iCloud copy
is on, an incremental snapshot of every user-owned row to iCloud
([ADR 0006](../docs/decisions/0006-incremental-snapshot-backups.md)); restores replace only user
rows, so device-only rows (catalogue, diagnostics, timer, backup bookkeeping) stay. Browser adapters
preserve behavior without browser SQLite.

Bundled exercise catalogues are immutable versioned snapshots seeded as Forge-owned baseline rows;
seeding upgrades only those rows and never overwrites custom exercises, preferences, routines or
history. Any change to bundled catalogue content (add, remove, rename, re-identify) must bump
`catalog.version` in `scripts/curate-kinetic-catalog.mjs` and `CATALOG_VERSION` in
`src/data/catalog/loadCatalog.ts`, because devices already on the shipped version never reseed.
Renames and re-identifications also need a `legacyIdMap` entry and the versioned canonical-identity
migration, which may update a recognised exercise's id, display name and snapshot across routines
and history but preserves sets, notes, completion and order and never guesses for custom or
unrecognised records — history progression and "Previous" values match by exercise id. When changing
the catalogue, verify no seeded id is missing, every logged `exerciseId` resolves, and the counts
agree.

## Languages

English is canonical. Exercise names, groups, variations, equipment, muscles, categories and workout
types are stored, snapshotted, exported, compared and matched in English, and translated only where
they are displayed (`useExerciseText()`, `taxonomyText()`), by exercise id where there is one.
Translated text never reaches storage, identity keys or import matching; text the user can edit, such
as a new routine's default name, is written in the interface language. Every interface string goes
through `useT()`, or `currentTranslate()` outside React. English and every other language share one
type, so a missing key fails the typecheck; tests require complete, unique exercise names. A language
enters `INTERFACE_LANGUAGES` or `EXERCISE_LANGUAGES` only once complete, so no screen is half
translated. A new catalogue exercise needs its name in every `src/i18n/exercises/` table.

A new exercise also needs a 3D animation; the header of `scripts/pack-exercise-3d.mjs` says how to add one.

## Navigation

Navigation-focused modules own the navigation structure. Screens request navigation but do not
redefine the global navigation model.

## Render and memory responsiveness

High-frequency state (a per-keystroke live workout, a per-second timer) never shares a context
value, mounted tree or subscription with low-frequency state. The live workout comes through
`useActiveWorkout()`; the archive, actions and identity/start-time scalars through
`useWorkouts()` — do not re-bundle them. Primary tabs are warmed and kept live, with
`freezeOnBlur` only on the ticking Active Workout scene; do not re-enable global tab freezing.
Hot and startup paths look catalogue data up through maps and the cached search index, never a
linear scan. Large or unbounded lists are virtualized, and bundled images ship near display
resolution. Rationale: [ADR 0004](../docs/decisions/0004-render-and-memory-responsiveness.md).

## Presentation and data

Keep mock/sample data distinguishable from domain data so prototype shapes do not become models.
Reuse shared tokens and components where they remove duplication, without speculative
abstraction layers.

## Charts

`react-native-gifted-charts` is the only chart library, behind shared Forge chart components.
Forge keeps domain calculations, actual session dates, selected-session identity and
accessibility. Display-only curve sampling keeps the recorded endpoints and never creates
selectable sessions or changes metrics. Axes, markers and selection guides may use the existing
drawing primitives around the shared renderer.

## Feature-local code

Keep a feature's screens, interactive subcomponents, hooks, formatters and styles together in its
folder. Screens keep orchestration; independently interactive sections, modals, gestures, timers
and validation move into focused modules. Promote code to shared folders only when several
features reuse it.
