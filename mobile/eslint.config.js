const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([expoConfig, { ignores: ['dist/*', '.expo/*'] },
  {
    rules: {
      // Works in browsers, but the phone's JavaScript engine (Hermes) doesn't have it and crashes.
      'no-restricted-properties': ['error', { property: 'toSorted', message: 'Not on phones. Use [...list].sort() instead.' }],
    },
  },
]);
