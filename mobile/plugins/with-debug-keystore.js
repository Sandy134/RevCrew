const { withDangerousMod } = require('expo/config-plugins');
const fs = require('node:fs');
const path = require('node:path');

// Google sign-in only accepts builds signed with a fingerprint registered in Google Cloud.
// `expo prebuild` brings Expo's shared debug key, so swap in RevCrew's own.
module.exports = (config) =>
  withDangerousMod(config, [
    'android',
    (mod) => {
      const { projectRoot, platformProjectRoot } = mod.modRequest;
      const key = path.join(projectRoot, 'credentials/revcrew-debug.keystore');
      if (!fs.existsSync(key)) throw new Error('credentials/revcrew-debug.keystore is missing. See "Build the test app" in README.md.');
      fs.copyFileSync(key, path.join(platformProjectRoot, 'app/debug.keystore'));
      return mod;
    },
  ]);
