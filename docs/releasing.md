# Builds and releases

## Test builds

Manual workflows in GitHub Actions generate device builds without using EAS build quota:

| Platform | Workflow                                                  | Download artifact        | Distribution                                                                           |
| -------- | --------------------------------------------------------- | ------------------------ | -------------------------------------------------------------------------------------- |
| iOS      | [Build unsigned iOS IPA](../.github/workflows/build-ipa.yml) | `Forge-unsigned-ios-ipa` | Unsigned IPA; requires signing before installation. The app targets iOS 16.4 or newer. |
| iOS (Ad Hoc) | [Build signed Apple Ad Hoc IPA](../.github/workflows/build-ipa-signed.yml) | `Forge-signed-adhoc-ios-ipa` | Signed IPA for devices included in the Apple provisioning profiles. |
| iOS (App Store) | [Upload iOS build to TestFlight](../.github/workflows/build-ipa-appstore.yml) | `Forge-signed-appstore-ios-ipa` | Uploaded to App Store Connect for TestFlight. Submitting it for review stays a manual step there. |
| Android  | [Build Android APK](../.github/workflows/build-apk.yml)      | `Forge-android-apk`      | ARM64 APK signed with a debug key, for testing on compatible devices.                  |

Choose the workflow in **Actions → Run workflow**, select the branch, and download the artifact when it finishes. These workflows upload artifacts to the workflow run, rather than publishing GitHub Releases.

The Ad Hoc workflow uses these GitHub Actions repository secrets:

- `BUILD_CERTIFICATE_BASE64`: Base64-encoded Apple Distribution `.p12`.
- `P12_PASSWORD`: the `.p12` export password.
- `APP_PROVISION_PROFILE_BASE64`: Base64-encoded Ad Hoc profile for `com.rodrigo.forge.training`.
- `WIDGET_PROVISION_PROFILE_BASE64`: Base64-encoded Ad Hoc profile for `com.rodrigo.forge.training.resttimer`.

The TestFlight workflow uses App Store profiles and an App Store Connect API key (App Manager role) instead of the two Ad Hoc profiles:

- `APP_STORE_APP_PROFILE_BASE64`, `APP_STORE_WIDGET_PROFILE_BASE64`: Base64-encoded App Store profiles for the same two identifiers.
- `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_BASE64`: the key's ID, its issuer ID and the Base64-encoded `.p8` file.

Both run the same steps: the workflow decodes the files into a temporary directory, imports the signing identity into a temporary keychain, and validates the profiles' identifiers, expiry, distribution certificate and, for Ad Hoc, common registered device before archiving. The app profile must enable Push Notifications and Time Sensitive Notifications. The signed build configures production APNs entitlements, exports the IPA, checks both signatures and Bundle IDs, and reports the IDs in its logs and run summary. Credentials are removed even if the build fails. Keep signing files outside Git; they are not workflow artifacts. See [GitHub's signing guide](https://docs.github.com/en/actions/how-tos/deploy/deploy-to-third-party-platforms/sign-xcode-applications).

Run **Build signed Apple Ad Hoc IPA** for registered devices, **Upload iOS build to TestFlight** for the App Store, or **Build unsigned iOS IPA** for the existing sideloading route. These are separate manual workflows with separate artifacts, and neither uses EAS. Adding an iPhone requires updated profiles containing its UDID and another signed build. Changing the iOS Bundle ID creates a different app installation; this configuration leaves the Android application ID and Forge document type unchanged.

For iOS sideloading, I recommend [iLoader](https://github.com/nab138/iloader). Download it from the official repository or [iloader.app](https://iloader.app/), extract the workflow artifact, then import the unsigned `.ipa` and follow iLoader's device and Apple Account prompts. iLoader handles signing for installation; the downloaded IPA itself is unsigned.

> [!NOTE]
> The unsigned, Ad Hoc and Android artifacts are test builds and cannot be uploaded to a store.

## Releasing a version

1. Set the version in `app.json`, `package.json` and `package-lock.json`. The build number is the workflow's run number.
2. Update the store texts in `store/ios/` (`metadata/` follows fastlane's `deliver` layout) and run `npm run test:visual -- tests/unit/store-listing.spec.ts`, which checks Apple's limits.
3. Retake the store screens with `tests/e2e/visual/capture-store.spec.ts`; its header has the command. The README uses the English ones:
   `magick mogrify -path docs/screenshots -resize 660x -quality 82 -format webp <folder>/en/{dashboard,live,exercise,progress,plans,history}-{light,dark}.png`.
4. Run **Upload iOS build to TestFlight**, test the build in TestFlight, then submit it with the notes in [store/ios/review-notes.md](../store/ios/review-notes.md).
