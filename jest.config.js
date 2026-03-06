/**
 * jest.config.js
 *
 * Two projects:
 *   1. "node" – pure TypeScript logic (utils, auth, sync, repositories).
 *      Runs in the standard Node test environment without the Expo/React-Native
 *      native-module setup, which avoids the `import.meta` / ImportMetaRegistry
 *      lazy-getter crash that jest-expo introduces via its setupFiles.
 *   2. "react-native" – component / integration tests (none yet, but ready).
 *      Uses the full jest-expo preset including the RN setup files.
 */

/** @type {import('@jest/types').Config.InitialOptions} */
module.exports = {
  projects: [
    // ── Project 1: pure-logic tests ────────────────────────────────────────
    {
      displayName: 'node',
      testEnvironment: 'node',
      testMatch: ['<rootDir>/src/__tests__/**/*.test.ts'],
      // Transform TypeScript with babel-jest using the project's babel config
      transform: {
        '\\.[jt]sx?$': [
          'babel-jest',
          { caller: { name: 'metro', bundler: 'metro', platform: 'ios' } },
        ],
      },
      transformIgnorePatterns: [
        'node_modules/(?!((jest-)?react-native|@react-native(-community)?)|expo(nent)?|@expo(nent)?/.*|@expo-google-fonts/.*|react-navigation|@react-navigation/.*|date-fns)',
      ],
      moduleNameMapper: {
        '^@/(.*)$': '<rootDir>/$1',
        // Stub the Expo winter runtime so it never runs in Node
        '^expo/src/winter(.*)$': '<rootDir>/src/__tests__/__mocks__/expoWinterStub.js',
        '^expo/build/winter(.*)$': '<rootDir>/src/__tests__/__mocks__/expoWinterStub.js',
      },
      // Define globals (e.g. __DEV__) that Metro injects at runtime but are
      // absent in the plain Node test environment.
      setupFiles: ['<rootDir>/src/__tests__/setup.node.js'],
    },

    // ── Project 2: react-native component tests (future) ──────────────────
    // Uncomment when component / hook tests are added.
    // {
    //   displayName: 'react-native',
    //   preset: 'jest-expo',
    //   testMatch: ['<rootDir>/src/__tests__/components/**/*.test.tsx'],
    // },
  ],

  // Shared coverage settings (used by `npm run test:coverage`)
  collectCoverageFrom: [
    'src/**/*.ts',
    'src/**/*.tsx',
    '!src/**/*.d.ts',
    '!src/__tests__/**',
  ],
};
