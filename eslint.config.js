// https://docs.expo.dev/guides/using-eslint/
const { defineConfig, globalIgnores } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  globalIgnores(['dist/*']),
  expoConfig,
  {
    rules: {
      'react/no-unescaped-entities': 'off',
    },
  },
  {
    // Edge Functions run on Deno, which resolves `npm:` imports itself.
    files: ['supabase/functions/**'],
    rules: {
      'import/no-unresolved': ['error', { ignore: ['^npm:'] }],
    },
  },
]);
