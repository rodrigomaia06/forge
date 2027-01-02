<h1><img src="assets/forge-app-icon-ios.png" alt="" width="40" height="40" align="absmiddle" /> Forge: Training Journal</h1>

Forge is a workout journal for iPhone and Android.

I started it because most workout apps today either limit how many routines or exercises you can have, or bombard you with ads. I wanted something simple, no BS.

It's free, works offline and has no account, ads or tracking. Your workouts stay on your phone unless you export them or turn on the iCloud copy.

<p>
  <a href="https://rodrigomaia06.github.io/forge/"><img src="docs/readme/website.svg" alt="Website" width="144" height="44" /></a>
  <a href="https://rodrigomaia06.github.io/forge/privacy.html"><img src="docs/readme/privacy.svg" alt="Privacy policy" width="206" height="44" /></a>
  <a href="https://rodrigomaia06.github.io/forge/support.html"><img src="docs/readme/support.svg" alt="Support" width="144" height="44" /></a>
</p>

## What it does

- Logs weight, reps, time and distance, and shows your last result next to each set
- Has more than 600 exercises, with 3D animations and the muscles each one works
- Keeps your routines and plans, and suggests the next workout
- Charts your progress in each exercise
- Runs a rest timer, on the Lock Screen too
- Records body measurements
- Imports your history from Hevy, Strong, FitNotes and Strive

It's in English, Portuguese, Spanish, French, German, Italian and Russian.

## Screenshots

| Dashboard | Live workout | Exercise in 3D |
| --- | --- | --- |
| <img src="docs/screenshots/dashboard-dark.webp" alt="Dashboard with the suggested workout, this week and the muscle heatmap" width="240" /> | <img src="docs/screenshots/live-dark.webp" alt="Live workout with sets, previous results and the rest timer" width="240" /> | <img src="docs/screenshots/exercise-dark.webp" alt="Barbell Back Squat in 3D with the muscles it works" width="240" /> |

| Progress | Plans | History |
| --- | --- | --- |
| <img src="docs/screenshots/progress-dark.webp" alt="Volume chart for Barbell Bench Press" width="240" /> | <img src="docs/screenshots/plans-dark.webp" alt="A plan with its routines" width="240" /> | <img src="docs/screenshots/history-dark.webp" alt="Workout history by week" width="240" /> |

<details>
<summary>Light theme</summary>

| Dashboard | Live workout | Exercise in 3D |
| --- | --- | --- |
| <img src="docs/screenshots/dashboard-light.webp" alt="Dashboard, light theme" width="240" /> | <img src="docs/screenshots/live-light.webp" alt="Live workout, light theme" width="240" /> | <img src="docs/screenshots/exercise-light.webp" alt="Exercise in 3D, light theme" width="240" /> |

| Progress | Plans | History |
| --- | --- | --- |
| <img src="docs/screenshots/progress-light.webp" alt="Progress chart, light theme" width="240" /> | <img src="docs/screenshots/plans-light.webp" alt="Plans, light theme" width="240" /> | <img src="docs/screenshots/history-light.webp" alt="History, light theme" width="240" /> |

</details>

<sub>The screenshots come from the browser version, with made-up workouts.</sub>

## Install

Forge isn't on the App Store yet. Until it is, you can [install a test build](docs/releasing.md#test-builds) on iPhone (iOS 16.4 or newer) or Android.

## Guides

The [guides](docs/guides/README.md) show how to do the main tasks, step by step. One of them is about [using an AI agent with your data](docs/guides/use-an-ai-agent.md), to ask about your training or to write and change routines.

## Your data

Everything is in one database on your phone. Forge backs it up every week. On iPhone it can also keep a copy in your iCloud, which is off by default. You can export your data at any time in **More → Backup & export**.

> [!IMPORTANT]
> Keep a backup outside the app. On iPhone, deleting Forge also deletes the backups in its folder.

## Found a problem?

[Open an issue](https://github.com/rodrigomaia06/forge/issues) with your phone model, the Forge version and the steps. Issues are public, so don't attach your backups.

## Run the code

Forge is written in TypeScript with React Native and Expo. You need Node.js 22.13 or newer.

```sh
npm ci
npm start         # scan the code with Expo Go on your phone
npm run ios       # iOS simulator, needs macOS and Xcode
npm run android   # Android emulator, needs the Android SDK
```

These open Forge in Expo Go, without the Lock Screen rest timer and the iCloud and Files backups. Expo Go has to be for the same Expo SDK as Forge, and the one on the App Store may be for a newer one. If it doesn't open, use a [test build](docs/releasing.md#test-builds).

Before you send a change, run `npm run typecheck` and the tests that cover it. The [test guide](tests/README.md) has the commands. Keyboards, files, backups and the rest timer also need a check on a real phone.

| Folder | What's in it |
| --- | --- |
| `src/screens/`, `src/components/`, `src/theme/` | Screens, shared controls, colours and type |
| `src/domain/` | Training logic, without UI or storage |
| `src/data/`, `src/state/` | Storage, import and export, React providers |
| `src/i18n/` | The seven languages |
| `modules/`, `plugins/` | Native modules and Expo config plugins |
| `data/catalog/`, `scripts/` | Exercise data and its tools |
| `tests/` | Tests and their sample files |

[AGENTS.md](AGENTS.md) has the rules for coding agents, and [docs/releasing.md](docs/releasing.md) explains builds, signing and releases.

## Licence

[GNU GPL v3 or later](LICENSE).
