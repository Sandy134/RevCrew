const { withAppBuildGradle } = require('expo/config-plugins');

// Windows can't open paths longer than 260 characters, and some native libraries' object files go past that.
// This makes CMake replace the long ones with a short hash.
const ARGUMENT = '-DCMAKE_OBJECT_PATH_MAX=250';

module.exports = (config) =>
  withAppBuildGradle(config, (mod) => {
    const { contents } = mod.modResults;
    if (contents.includes(ARGUMENT)) return mod;
    if (!/defaultConfig \{\n/.test(contents)) throw new Error('with-short-object-paths: defaultConfig not found in app/build.gradle');
    mod.modResults.contents = contents.replace(
      /defaultConfig \{\n/,
      `defaultConfig {\n        externalNativeBuild { cmake { arguments "${ARGUMENT}" } }\n`,
    );
    return mod;
  });
