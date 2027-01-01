/**
 * app.json holds the configuration. This only adds the iOS build number, which App Store Connect
 * needs to be higher on every upload of the same version: the signed workflow passes its run number.
 */
module.exports = ({ config }) => ({
  ...config,
  ios: { ...config.ios, buildNumber: process.env.FORGE_BUILD_NUMBER || '1' },
});
