# App Review notes and App Store Connect answers

The store texts are in `metadata/` (fastlane `deliver` layout) and the screenshot headlines in `headlines.json`.

## Notes for App Review (paste into "Notes")

```
Forge is an offline workout journal. There is no account, sign-in, purchase, ad or tracking, so no demo account is needed.

Where to look
1. The bar at the bottom has icons without labels: Dashboard, History, Plans and More. In Plans, + and then New workout starts an empty workout. The same button creates a routine or a plan.
2. During a workout: add an exercise, type weight and reps, and tick a set. The rest timer starts, and shows as a Live Activity on the Lock Screen and in the Dynamic Island. Forge asks for notification permission so it can say when the rest is over.
3. Any exercise, Info tab: a 3D animation of the movement that can be turned by dragging, made from MIT-licensed motion data credited in More > About.
4. More > Backup & export: local backups, an optional copy in the user's own iCloud container (off by default), JSON export and import, and "Delete all data" (press and hold).
5. More > About: the source code, licences and privacy policy.

Diagnostic log: pressing the Forge logo in More > About three times shows or hides a local "Logs" entry in More. It lists technical events only and is never sent anywhere. It changes no other feature.

Forge records training. It does not read or write HealthKit data and gives no medical advice.
```

## App Store Connect answers

| Field | Answer |
| --- | --- |
| Bundle ID | `com.rodrigo.forge.training` |
| SKU | `forge-ios` (any unique text) |
| Primary language | English (U.S.) |
| Category | Health & Fitness |
| Price | Free |
| Privacy Policy URL | `https://rodrigomaia06.github.io/forge/privacy.html` |
| Support URL | `https://rodrigomaia06.github.io/forge/support.html` |
| Marketing URL | `https://rodrigomaia06.github.io/forge/` |
| App Privacy | Data Not Collected. Training data stays on the device; the optional copy goes to the user's own iCloud, which the developer cannot read. |
| Encryption | Already answered in the app (`ITSAppUsesNonExemptEncryption` is false). |
| Content rights | Contains third-party content, with the rights to use it (MIT and SIL OFL, credited in About). |
| Age rating | None or No for every item, except Yes for health or wellness topics. |
| Made for iPhone and iPad | iPhone only. |
| Release | Manual, after approval. |
