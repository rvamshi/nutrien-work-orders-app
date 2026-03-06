# Testing

This document describes the test suite for WorkOrder Pro — how to run tests,
what is covered, how the test environment is configured, and how to add new tests.

---

## Table of Contents

1. [Quick Start](#1-quick-start)
2. [Test Suite Structure](#2-test-suite-structure)
3. [Test Files](#3-test-files)
4. [Jest Configuration](#4-jest-configuration)
5. [Mocking Strategy](#5-mocking-strategy)
6. [Coverage](#6-coverage)
7. [Adding New Tests](#7-adding-new-tests)
8. [Known Limitations](#8-known-limitations)

---

## 1. Quick Start

```bash
# Run all tests once
npm test

# Run in watch mode (re-runs on file change)
npm run test:watch

# Run with coverage report
npm run test:coverage
```

All commands run from the project root.

---

## 2. Test Suite Structure

```
src/__tests__/
├── __mocks__/
│   └── expoWinterStub.js              ← stubs expo runtime internals for Node env
├── auth.authService.test.ts           ← login / logout / session restore logic
├── repositories.workOrderRepository.test.ts  ← CRUD, deduplication, conflict apply
├── sync.queueProcessor.test.ts        ← routing, back-off, single-flight guard
├── sync.syncEngine.test.ts            ← lifecycle, triggers, status broadcasting
├── utils.dateUtils.test.ts            ← now(), timeAgo(), formatDisplayDate()
├── utils.diff.test.ts                 ← computeDiff(before, after)
├── utils.eventBus.test.ts             ← subscribe / emit / unsubscribe
└── utils.uuid.test.ts                 ← UUID v4 format, uniqueness, fallback path
```

The suite runs in the **Node** test environment (not jsdom, not react-native).
This means no React, no native modules, and no DOM — only pure TypeScript logic.

---

## 3. Test Files

### `utils.uuid.test.ts`

Tests `generateUUID()` from `src/utils/uuid.ts`.

| Test | Description |
|------|-------------|
| Format | Output matches RFC-4122 v4 regex `^[0-9a-f]{8}-…-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-…$` |
| Uniqueness | 1000 consecutive calls produce no duplicates |
| Fallback path | Works when `global.crypto` is `undefined` (Math.random fallback) |

### `utils.eventBus.test.ts`

Tests `EventBus` from `src/utils/eventBus.ts`.

| Test | Description |
|------|-------------|
| Basic emit | Subscriber receives correct payload |
| Multiple subscribers | All subscribers called |
| Unsubscribe | Removed subscriber no longer receives events |
| No cross-talk | Event A does not trigger subscribers for Event B |

### `utils.dateUtils.test.ts`

Tests `now()`, `timeAgo()`, and `formatDisplayDate()`.

| Test | Description |
|------|-------------|
| `now()` | Returns ISO-8601 string |
| `timeAgo()` | "just now", "2 minutes ago", "3 hours ago", "yesterday", "Jan 1" |
| `formatDisplayDate()` | Locale-formatted date string |

### `utils.diff.test.ts`

Tests `computeDiff(before, after)` from `src/utils/diff.ts`.

| Test | Description |
|------|-------------|
| Changed fields | Returns array of changed field names |
| No changes | Returns empty array |
| New fields | Added field is included |
| Removed fields | Removed field is included |

### `auth.authService.test.ts`

Tests `AuthService` — `login()`, `logout()`, `restoreSession()`.

`expo-secure-store` is mocked with an in-memory map.

| Test | Description |
|------|-------------|
| Login success | Returns session with correct userId / role |
| Login failure | Throws with "Invalid credentials" for bad password |
| Login failure | Throws for unknown username |
| Logout | Clears stored session |
| Restore session | Returns previously stored session |
| Restore session (empty) | Returns `null` when nothing stored |

### `sync.queueProcessor.test.ts`

Tests `processQueue()` — mocks `SyncQueueRepository`, `MockAPI`, and
`WorkOrderRepository`.

| Test | Description |
|------|-------------|
| CREATE routing | Calls `MockAPI.createWorkOrder` with correct payload |
| UPDATE routing | Calls `MockAPI.updateWorkOrder` with entity ID + payload |
| DELETE routing | Calls `MockAPI.deleteWorkOrder`, removes from queue |
| Success path | Calls `markAsSynced` + `remove` on success |
| Permanent 4xx | Removes item from queue (no retry) |
| 429 / 5xx | Marks item failed with `nextRetryAt` |
| Max attempts | Skips items with `attemptCount >= 5` |
| Single-flight | Second concurrent call returns immediately |
| Back-off values | `calcNextRetryAt(n)` produces values within expected range |

### `sync.syncEngine.test.ts`

Tests `SyncEngine` — mocks NetInfo, `SyncQueueRepository`, `WorkOrderRepository`,
`MockAPI`, and `processQueue`.

| Test | Description |
|------|-------------|
| Start / stop | Subscribes / unsubscribes from NetInfo |
| Online → sync | Going online triggers `_runSync()` |
| Offline | Does not call `_runSync()` |
| `notifyQueued` debounce | 800 ms delay before sync fires |
| `notifyQueued` during sync | Sets `_pendingReSync` flag |
| `triggerSync` | Calls `_runSync()` when online |
| `triggerSync` offline | Does nothing |
| Status broadcasting | Subscribers receive status updates |

### `repositories.workOrderRepository.test.ts`

Tests `WorkOrderRepository` CRUD methods, `_enqueueSync` deduplication, and
`applySyncedUpdate` LWW matrix.

`expo-sqlite` is mocked with an in-memory implementation.

| Test group | Tests |
|------------|-------|
| `create` | Inserts row, enqueues CREATE, writes audit log |
| `update` | Updates row, collapses UPDATE into existing queue item |
| `delete` | Sets `is_deleted=1`, enqueues DELETE, cancels pending UPDATE |
| `applySyncedUpdate — SERVER_WINS` | Applies server fields, writes SYNC_APPLIED audit |
| `applySyncedUpdate — LOCAL_WINS` | Does not overwrite local row |
| `applySyncedUpdate — CONFLICT` | Sets `has_conflict=1`, writes CONFLICT_FLAGGED audit |
| `applySyncedUpdate — idempotent` | Applying same `serverUpdatedAt` twice is a no-op |
| Deduplication | 10 rapid UPDATE calls → 1 queue item |

---

## 4. Jest Configuration

File: `jest.config.js`

The config uses Jest's **projects** feature with two project definitions:

### Project 1: `node` — pure-logic tests (active)

```javascript
{
  displayName: 'node',
  testEnvironment: 'node',
  testMatch: ['<rootDir>/src/__tests__/**/*.test.ts'],
  transform: {
    '\\.[jt]sx?$': ['babel-jest', { caller: { name: 'metro', bundler: 'metro', platform: 'ios' } }]
  },
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/$1',
    '^expo/src/winter(.*)$': '<rootDir>/src/__tests__/__mocks__/expoWinterStub.js',
    '^expo/build/winter(.*)$': '<rootDir>/src/__tests__/__mocks__/expoWinterStub.js',
  },
  setupFiles: [],   // ← no RN native mocks; not needed for pure logic
}
```

**Why Node environment?**

The `jest-expo` preset injects `import.meta` / `ImportMetaRegistry` via its
`setupFiles`. This causes a crash (`lazy-getter` error) in the Node test
environment. By running pure-logic tests in the plain Node environment we avoid
this entirely — no RN native module setup needed for utils, auth, sync, or
repository tests.

### Project 2: `react-native` — component tests (future, commented out)

```javascript
// {
//   displayName: 'react-native',
//   preset: 'jest-expo',
//   testMatch: ['<rootDir>/src/__tests__/components/**/*.test.tsx'],
// }
```

Uncomment when React component / hook tests are added. Uses the full
`jest-expo` preset which provides RN native module mocks.

### `expoWinterStub.js`

Located at `src/__tests__/__mocks__/expoWinterStub.js`. Exports an empty object
to satisfy any `import.meta` usages that leak through the transform pipeline
in the Node environment.

---

## 5. Mocking Strategy

### expo-secure-store

Mocked in `auth.authService.test.ts` with a plain `Map<string, string>`:

```typescript
const store = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  setItemAsync: (key: string, value: string) => { store.set(key, value); },
  getItemAsync: (key: string) => Promise.resolve(store.get(key) ?? null),
  deleteItemAsync: (key: string) => { store.delete(key); },
}));
```

### expo-sqlite

Mocked in repository tests with an in-memory implementation that supports:
- `execAsync` (DDL — no-op in tests)
- `runAsync` (DML — stores rows in a JS `Map`)
- `getFirstAsync` (SELECT one — looks up from `Map`)
- `getAllAsync` (SELECT many — filters from `Map`)
- `withTransactionAsync` (runs callback synchronously in tests)

### MockAPI / SyncQueueRepository / WorkOrderRepository

Mocked in queue processor and sync engine tests with `jest.fn()` factories,
allowing per-test control over return values and call tracking.

### NetInfo

Mocked in sync engine tests:

```typescript
jest.mock('@react-native-community/netinfo', () => ({
  addEventListener: jest.fn(() => jest.fn()), // returns unsubscribe fn
  fetch: jest.fn(() => Promise.resolve({ isConnected: true })),
}));
```

---

## 6. Coverage

```bash
npm run test:coverage
```

Coverage reports are written to `coverage/` (HTML, LCOV, text).

### Coverage scope

Only files in `src/` are included. Expo/React Native framework files are
excluded. Component files (`src/components/`, `app/`) are excluded from the
Node test project — they require RN mocks.

### Adding to coverage

Set `collectCoverageFrom` in `jest.config.js`:

```javascript
collectCoverageFrom: [
  'src/**/*.{ts,tsx}',
  '!src/__tests__/**',
  '!src/models/**',     // pure type definitions — nothing to test
]
```

---

## 7. Adding New Tests

### Pure-logic test (utils, auth, sync, repository)

1. Create `src/__tests__/<module>.<file>.test.ts`
   - Naming convention: `<directory>.<filename>.test.ts`
   - e.g., `utils.responsive.test.ts`, `repositories.auditLogRepository.test.ts`

2. Use `jest.mock(…)` at the top of the file to mock any `expo-*` dependencies.

3. Tests automatically match the `node` Jest project pattern
   (`src/__tests__/**/*.test.ts`).

**Template:**

```typescript
// src/__tests__/utils.myModule.test.ts

import { myFunction } from '../utils/myModule';

describe('myFunction', () => {
  it('returns expected value for input X', () => {
    expect(myFunction('X')).toBe('expected');
  });
});
```

### Component / hook test

1. Uncomment the `react-native` project in `jest.config.js`.
2. Create `src/__tests__/components/<ComponentName>.test.tsx`.
3. Use `@testing-library/react-native` for rendering and interaction.

---

## 8. Known Limitations

| Limitation | Notes |
|------------|-------|
| No component tests yet | The `react-native` Jest project is scaffolded but commented out. Add component tests when needed |
| SQLite mock is in-memory only | Complex SQL (JOINs, window functions) may behave differently from the real SQLite engine |
| MockAPI randomness | Tests that exercise the mock API need to seed `Math.random` to avoid flaky failures from the 10% error rate |
| `__DEV__` global | Tests set `global.__DEV__ = true` at the top or in `beforeEach` to prevent undefined-reference errors in guarded `console.warn` calls |
