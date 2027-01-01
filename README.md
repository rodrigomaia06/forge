<h1><img src="assets/forge-app-icon-ios.png" alt="" width="40" height="40" align="absmiddle" /> Forge: Training Journal</h1>

I’m building Forge, a workout journal for iOS and Android. Log sets, time and distance, organize routines and plans, and review your training history. Workouts stay on your device and work offline, without an account.

I use TypeScript, React Native and Expo, with native integrations for rest timers and numeric entry.

<p>
  <a href="https://rodrigomaia06.github.io/forge/"><img src="docs/readme/website.svg" alt="Website" width="144" height="44" /></a>
  <a href="https://rodrigomaia06.github.io/forge/privacy.html"><img src="docs/readme/privacy.svg" alt="Privacy policy" width="206" height="44" /></a>
  <a href="https://rodrigomaia06.github.io/forge/support.html"><img src="docs/readme/support.svg" alt="Support" width="144" height="44" /></a>
</p>

## What you can do

- **Record different kinds of training:** weight, reps, duration and distance, with workout types for strength, cardio, mobility and other activities.
- **Log a session:** exercise notes, set types, effort (RIR), next-session targets, unilateral sets and rest timers. iOS supports a rest-timer Live Activity; Android has native timer notifications.
- **Prepare your training:** reusable standalone routines, plans and custom exercises, with searchable exercise variations and 3D animations that show the movement and the muscles it works.
- **Review progress:** workout history, calendar, per-exercise progress charts, muscle heatmaps and daily measurements. Add the widgets you want to your dashboard.
- **Move your data:** portable JSON/`.forge` backups and shareable workouts, routines and plans, with selection and conflict review before saving.
- **Import another tracker:** Hevy, Strong and FitNotes Android/iOS CSV exports, plus Strive SQLite backups on iOS and Android. Strive history and active routines import together; uncertain exercise matches stay reviewable.

## Screenshots

| Dashboard                                                                                         | History                                                                                       | Live workout                                                                                            |
| ------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| <img src="docs/screenshots/dashboard-dark.webp" alt="Forge dashboard in dark mode" width="240" /> | <img src="docs/screenshots/history-dark.webp" alt="Forge history in dark mode" width="240" /> | <img src="docs/screenshots/live-workout-dark.webp" alt="Forge live workout in dark mode" width="240" /> |

| Plans                                                                                     | Workout details                                                                                               | Exercise library                                                                                         |
| ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| <img src="docs/screenshots/plans-dark.webp" alt="Forge plans in dark mode" width="240" /> | <img src="docs/screenshots/workout-details-dark.webp" alt="Forge workout details in dark mode" width="240" /> | <img src="docs/screenshots/exercises-dark.webp" alt="Forge exercise library in dark mode" width="240" /> |

<details>
<summary>View Light theme</summary>

| Dashboard                                                                                           | History                                                                                         | Live workout                                                                                              |
| --------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| <img src="docs/screenshots/dashboard-light.webp" alt="Forge dashboard in light mode" width="240" /> | <img src="docs/screenshots/history-light.webp" alt="Forge history in light mode" width="240" /> | <img src="docs/screenshots/live-workout-light.webp" alt="Forge live workout in light mode" width="240" /> |

| Plans                                                                                       | Workout details                                                                                                 | Exercise library                                                                                           |
| ------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| <img src="docs/screenshots/plans-light.webp" alt="Forge plans in light mode" width="240" /> | <img src="docs/screenshots/workout-details-light.webp" alt="Forge workout details in light mode" width="240" /> | <img src="docs/screenshots/exercises-light.webp" alt="Forge exercise library in light mode" width="240" /> |

</details>

<sub>Preview captures use fictional sample workouts and browser rendering. These are not native-device screenshots.</sub>

## Data and privacy

Forge stores training data in a local SQLite database on your device. Forge has no account system, cloud sync, advertising SDK or analytics SDK. Imports and exports are initiated by you. On iPhone, an optional iCloud copy (off by default) also saves each backup to Forge's folder in your own iCloud Drive.

Use **Settings → Backup & Export** to create a portable backup. Full SQLite backup and restore are available in native builds and include preferences, dashboard layout and notes, timer recovery, diagnostics, and backup history. The same area contains **Import from another app** and **Delete all app data**.

> [!IMPORTANT]
> Keep backups outside the app. Uninstalling Forge or deleting app data can remove your local journal.

## Native development

You need Node.js **22.13 or newer** and npm. Clone the repository and install dependencies:

```sh
npm ci
```

Use a development build containing Forge's local native module. Start Metro with `npm start`, or use `npm run ios` / `npm run android` to start Expo for the respective platform. Expo Go does not contain Forge's custom native functionality.

Local iOS builds require macOS, Xcode and CocoaPods; Android builds require the Android SDK and JDK. Follow the platform workflows below for the project's toolchain setup and compatibility steps.

## Check changes

Run `nice -n 10 npm run typecheck` and the automated tests directly affected by your change. See [the test guide](tests/README.md) for coverage and commands. Use up to two-thirds of available CPU cores, run one resource-heavy suite at a time, and preserve memory headroom.

Verify native keyboards, file access, SQLite persistence and rest-timer integrations on iOS and Android devices. Automated checks do not replace device verification.

## Native test builds

Manual workflows in GitHub Actions generate device builds without using EAS build quota:

| Platform | Workflow                                                  | Download artifact        | Distribution                                                                           |
| -------- | --------------------------------------------------------- | ------------------------ | -------------------------------------------------------------------------------------- |
| iOS      | [Build unsigned iOS IPA](.github/workflows/build-ipa.yml) | `Forge-unsigned-ios-ipa` | Unsigned IPA; requires signing before installation. The app targets iOS 16.4 or newer. |
| iOS (Ad Hoc) | [Build signed iOS IPA](.github/workflows/build-ipa-signed.yml), `ad-hoc` | `Forge-signed-adhoc-ios-ipa` | Signed IPA for devices included in the Apple provisioning profiles. |
| iOS (App Store) | [Build signed iOS IPA](.github/workflows/build-ipa-signed.yml), `app-store` | `Forge-signed-appstore-ios-ipa` | Uploaded to App Store Connect for TestFlight. Submitting it for review stays a manual step there. |
| Android  | [Build Android APK](.github/workflows/build-apk.yml)      | `Forge-android-apk`      | ARM64 APK signed with a debug key, for testing on compatible devices.                  |

Choose the workflow in **Actions → Run workflow**, select the branch, and download the artifact when it finishes. These workflows upload artifacts to the workflow run, rather than publishing GitHub Releases.

The signed Apple workflow uses these GitHub Actions repository secrets:

- `BUILD_CERTIFICATE_BASE64`: Base64-encoded Apple Distribution `.p12`.
- `P12_PASSWORD`: the `.p12` export password.
- `APP_PROVISION_PROFILE_BASE64`: Base64-encoded Ad Hoc profile for `com.rodrigo.forge.training`.
- `WIDGET_PROVISION_PROFILE_BASE64`: Base64-encoded Ad Hoc profile for `com.rodrigo.forge.training.resttimer`.

The `app-store` distribution uses App Store profiles and an App Store Connect API key (App Manager role) instead of the two Ad Hoc profiles:

- `APP_STORE_APP_PROFILE_BASE64`, `APP_STORE_WIDGET_PROFILE_BASE64`: Base64-encoded App Store profiles for the same two identifiers.
- `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_BASE64`: the key's ID, its issuer ID and the Base64-encoded `.p8` file.

The workflow decodes the files into a temporary directory, imports the signing identity into a temporary keychain, and validates the profiles' identifiers, expiry, distribution certificate and, for Ad Hoc, common registered device before archiving. The app profile must enable Push Notifications and Time Sensitive Notifications. The signed build configures production APNs entitlements, exports the IPA, checks both signatures and Bundle IDs, and reports the IDs in its logs and run summary. Credentials are removed even if the build fails. Keep signing files outside Git; they are not workflow artifacts. See [GitHub's signing guide](https://docs.github.com/en/actions/how-tos/deploy/deploy-to-third-party-platforms/sign-xcode-applications).

Run **Build signed iOS IPA** for registered devices or the App Store, or **Build unsigned iOS IPA** for the existing sideloading route. These are separate manual workflows with separate artifacts, and neither uses EAS. Adding an iPhone requires updated profiles containing its UDID and another signed build. Changing the iOS Bundle ID creates a different app installation; this configuration leaves the Android application ID and Forge document type unchanged.

For iOS sideloading, I recommend [iLoader](https://github.com/nab138/iloader). Download it from the official repository or [iloader.app](https://iloader.app/), extract the workflow artifact, then import the unsigned `.ipa` and follow iLoader's device and Apple Account prompts. iLoader handles signing for installation; the downloaded IPA itself is unsigned.

> [!NOTE]
> The unsigned, Ad Hoc and Android artifacts are test builds and cannot be uploaded to a store.

### Releasing a version

1. Set the version in `app.json`, `package.json` and `package-lock.json`. The build number is the workflow's run number.
2. Update the store texts in `store/ios/` (`metadata/` follows fastlane's `deliver` layout) and run `npm run test:visual -- tests/unit/store-listing.spec.ts`, which checks Apple's limits.
3. Retake the store screens with `tests/e2e/visual/capture-store.spec.ts`; its header has the command.
4. Run **Build signed iOS IPA** with `app-store`, test the build in TestFlight, then submit it with the notes in [store/ios/review-notes.md](store/ios/review-notes.md).

## Working in the repository

| Location                                        | Purpose                                                          |
| ----------------------------------------------- | ---------------------------------------------------------------- |
| `src/screens/`, `src/components/`, `src/theme/` | Screens, shared Forge controls and visual tokens                 |
| `src/domain/`                                   | Training and exercise logic independent of UI and storage        |
| `src/data/`, `src/state/`                       | Repositories, transfer/import logic and React providers          |
| `src/navigation/`                               | React Navigation stacks, tabs and opened-file routing            |
| `modules/forge-rest-timer/`, `plugins/`         | Native rest timers and Expo config plugins                       |
| `tests/`                                        | Automated checks, fixtures and visual baselines                  |
| `data/catalog/`, `scripts/`                     | Exercise source data, catalogue and 3D animation tooling         |

`npm run catalog:audit` checks catalogue variations and classifications.

For repository maintenance, start with [AGENTS.md](AGENTS.md). It routes to the active rules and accepted product requirements under `.agents/`; research and audit documents are advisory. The project uses the [GNU GPL v3 or later](LICENSE).
