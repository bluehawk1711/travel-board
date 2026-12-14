// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require("eslint-config-expo/flat");

module.exports = defineConfig([
  expoConfig,
  {
    // Type safety is a hard requirement across the project: no `any` leaks.
    // Scoped to TS files — the @typescript-eslint plugin is registered by
    // eslint-config-expo for these globs only.
    files: ['**/*.ts', '**/*.tsx', '**/*.d.ts'],
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
    },
  },
  {
    // The pinned ReactiCX implementation uses Reanimated shared values and
    // compound memo components that React's standard hook rules cannot infer.
    files: ['src/components/reacticx/**/*.{ts,tsx}'],
    rules: {
      'react/display-name': 'off',
      'react-hooks/immutability': 'off',
      'react-hooks/refs': 'off',
      'react-hooks/static-components': 'off',
    },
  },
  {
    // Registry source is checked by TypeScript and Metro. It uses Reanimated
    // conventions that the app's React Compiler lint rules flag.
    ignores: [
      'dist/*',
      'src/components/panelui/**',
      'src/lib/panelui/**',
      'src/hooks/panelui/**',
      '!src/components/panelui/skeleton.tsx',
    ],
  }
]);
