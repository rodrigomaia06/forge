const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
// expo-sqlite's web driver loads this binary as an asset rather than JavaScript.
config.resolver.assetExts.push('wasm');
// The packed 3D exercise animations (scripts/pack-exercise-3d.mjs).
if (!config.resolver.assetExts.includes('bin')) config.resolver.assetExts.push('bin');
module.exports = config;
