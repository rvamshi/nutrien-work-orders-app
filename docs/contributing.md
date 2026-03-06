# Contributing

This document covers the development workflow, code conventions, IDE setup,
and common development tasks for WorkOrder Pro.

---

## Table of Contents

1. [Prerequisites](#1-prerequisites)
2. [IDE Setup](#2-ide-setup)
3. [Project Scripts](#3-project-scripts)
4. [Code Conventions](#4-code-conventions)
5. [File Naming & Structure](#5-file-naming--structure)
6. [Adding a New Screen](#6-adding-a-new-screen)
7. [Adding a New Repository Method](#7-adding-a-new-repository-method)
8. [Adding a SQLite Migration](#8-adding-a-sqlite-migration)
9. [Debugging Tips](#9-debugging-tips)
10. [Common Gotchas](#10-common-gotchas)

---

## 1. Prerequisites

| Tool | Version | Install |
|------|---------|---------|
| Node.js | 18 LTS or 22.x | [nodejs.org](https://nodejs.org) or `nvm install 22` |
| npm | ≥ 9.x | Bundled with Node |
| Expo CLI | latest | `npm install -g expo-cli` *(optional — `npx expo` works too)* |
| Expo Go | SDK 54 | [iOS App Store](https://apps.apple.com/app/expo-go/id982107779) / [Play Store](https://play.google.com/store/apps/details?id=host.exp.exponent) |
| iOS Simulator | Xcode 15+ | macOS only — install via Xcode > Preferences > Platforms |
| Android Emulator | Android Studio | Install via Android Studio SDK Manager |

> You only need either Expo Go **or** a simulator — not both.

---

## 2. IDE Setup

### VS Code (recommended)

Install these extensions for the best experience:

| Extension | ID |
|-----------|----|
| ESLint | `dbaeumer.vscode-eslint` |
| Prettier | `esbenp.prettier-vscode` |
| Tailwind CSS IntelliSense | `bradlc.vscode-tailwindcss` |
| React Native Tools | `msjsdiag.vscode-react-native` |
| TypeScript Hero | *(built-in in VS Code)* |

Recommended workspace settings (`.vscode/settings.json`):

```json
{
  "editor.formatOnSave": true,
  "editor.defaultFormatter": "esbenp.prettier-vscode",
  "editor.codeActionsOnSave": {
    "source.fixAll.eslint": "explicit"
  },
  "typescript.tsdk": "node_modules/typescript/lib",
  "tailwindCSS.experimental.classRegex": [
    ["cva\\(([^)]*)\\)", "[\"'`]([^\"'`]*).*?[\"'`]"],
    ["cx\\(([^)]*)\\)", "(?:'|\"|`)([^']*)(?:'|\"|`)"]
  ]
}
```

### WebStorm / IntelliJ

- Enable **ESLint**: Settings → Languages & Frameworks → JavaScript → Code Quality Tools → ESLint → Automatic
- Enable **TypeScript service**: Settings → Languages & Frameworks → TypeScript → Use TypeScript service
- Install **Tailwind CSS plugin** from the JetBrains Marketplace

---

## 3. Project Scripts

```bash
npm start                # Start Metro bundler (Expo dev server)
npm start -- --tunnel    # Start with ngrok tunnel (physical device on different network)
npm run android          # Start + open Android emulator
npm run ios              # Start + open iOS simulator
npm run web              # Start + open browser (limited RN support)
npm test                 # Run Jest test suite once
npm run test:watch       # Jest in watch mode
npm run test:coverage    # Jest with coverage report (outputs to coverage/)
npm run lint             # Run ESLint across all .ts/.tsx files
npx tsc --noEmit         # TypeScript type-check (no output files)
```

---

## 4. Code Conventions

### TypeScript

- **`strict: false`** — the project does not use strict mode (see `tsconfig.json`).
- **No DOM lib** — `window`, `document`, `crypto` (global) require explicit
  casting. Use `(global as { crypto?: ... }).crypto` — never `window.crypto`.
- All timestamps are **ISO-8601 strings** (UTC). Never store `Date` objects
  in SQLite or state.
- Prefer `interface` over `type` for object shapes. Use `type` for unions
  and aliases.
- Use `unknown` instead of `any` in catch blocks: `catch (err: unknown)`.

### Imports

- Group imports: (1) React/RN, (2) Expo, (3) third-party, (4) local — with a
  blank line between groups.
- Use the `@/` alias for imports from the project root:
  ```typescript
  import { WorkOrder } from '@/src/models/types';
  import { cva } from '@/lib/cva';
  ```

### Comments

Keep comments minimal. The codebase intentionally strips non-essential comments.
Retain only:

- Safety-critical notes (deadlock warnings, transaction constraints)
- `__DEV__`-guarded `console.warn/log` calls for debug output
- `// non-critical` on intentionally-suppressed catch blocks
- JSDoc on public API boundaries (repository methods, hooks)

### Styling

- All styles via **NativeWind** (Tailwind class names on RN components).
- Never use `StyleSheet.create` — use `className` props.
- Use the `cva()` helper from `lib/cva.ts` for conditional variants.
- Design tokens are defined in `theme.ts` and `tailwind.config.js`.

### Console output

Wrap all `console.warn` / `console.log` / `console.error` calls in `__DEV__`:

```typescript
if (__DEV__) console.warn('[Queue] Retryable failure …');
```

This ensures debug output is tree-shaken from production builds.

---

## 5. File Naming & Structure

| Asset | Convention | Example |
|-------|-----------|---------|
| Screen | `kebab-case.tsx` in `app/` | `create-order.tsx` |
| Component | `PascalCase.tsx` in `src/components/` | `WorkOrderCard.tsx` |
| Hook | `camelCase.ts` starting with `use` | `useSyncStatus.ts` |
| Repository | `camelCase.ts` ending with `Repository` | `workOrderRepository.ts` |
| Utility | `camelCase.ts` | `dateUtils.ts` |
| Test | `<dir>.<file>.test.ts` | `utils.dateUtils.test.ts` |
| Type | Exported from `src/models/types.ts` | — |

All new source files go under `src/`. App screens (expo-router routes) go under
`app/`.

---

## 6. Adding a New Screen

expo-router uses file-system routing. Adding a file to `app/` automatically
creates a route.

### Steps

1. **Create the file**: `app/my-new-screen.tsx`

2. **Add a `Stack.Screen`** in `app/_layout.tsx` if you need custom navigation
   options (presentation style, header, etc.):

   ```tsx
   <Stack.Screen
     name="my-new-screen"
     options={{ presentation: 'modal', animation: 'slide_from_bottom' }}
   />
   ```

3. **Navigate to it**:

   ```tsx
   import { useRouter } from 'expo-router';
   const router = useRouter();
   router.push('/my-new-screen');
   // or with params:
   router.push({ pathname: '/my-new-screen', params: { id: workOrder.id } });
   ```

4. **Read params** inside the screen:

   ```tsx
   import { useLocalSearchParams } from 'expo-router';
   const { id } = useLocalSearchParams<{ id: string }>();
   ```

5. **Add an auth guard** if the screen should be protected. Update the
   `inProtectedArea` check in `app/_layout.tsx`:

   ```typescript
   const inProtectedArea =
     segments[0] === '(tabs)' ||
     segments[0] === 'create-order' ||
     segments[0] === 'order-details' ||
     segments[0] === 'my-new-screen';   // ← add here
   ```

---

## 7. Adding a New Repository Method

All repository methods follow the same pattern:

```typescript
// src/repositories/workOrderRepository.ts

static async myNewMethod(id: string, value: string): Promise<void> {
  return runSerialDbOp(async () => {
    const db = await getDatabase();
    await db.withTransactionAsync(async () => {
      // 1. Mutate the work order
      await db.runAsync(
        `UPDATE work_orders SET my_column = ?, updated_at = ? WHERE id = ?`,
        [value, now(), id]
      );

      // 2. Write an audit log entry (must be inside transaction)
      const before = await db.getFirstAsync<RawRow>(
        `SELECT * FROM work_orders WHERE id = ?`, [id]
      );
      await _writeAuditLog(db, {
        workOrderId: id,
        actorUserId: actor.userId,
        actorUsername: actor.username,
        actionType: 'UPDATE',
        changedFields: JSON.stringify(['myField']),
        before: JSON.stringify(before),
        after: JSON.stringify({ ...before, myColumn: value }),
      });

      // 3. Enqueue the sync operation (must be inside transaction)
      await _enqueueSync(db, id, 'UPDATE', { myField: value });
    });
  });
}
```

**Rules:**
- Always use `runSerialDbOp` as the outer wrapper (Android race prevention).
- Always use `withTransactionAsync` for any multi-step write.
- Always write an audit log entry for every mutation.
- Always call `_enqueueSync` inside the transaction.
- After the method returns, call `syncEngine.notifyQueued()` in the hook or
  component that invoked it.

---

## 8. Adding a SQLite Migration

See [Data Model — Migration System](data-model.md#5-migration-system) for full
details.

**Quick steps:**

1. Open `src/db/migrations.ts`.

2. Append a new entry to the `MIGRATIONS` array:

   ```typescript
   {
     version: 3,   // must be exactly previous max + 1
     description: 'Add estimated_hours to work_orders',
     up: async (db) => {
       await db.execAsync(
         'ALTER TABLE work_orders ADD COLUMN estimated_hours REAL DEFAULT 0;'
       );
     },
   },
   ```

3. If the new column is on `WorkOrder`, add it to:
   - `SQL_CREATE_WORK_ORDERS_TABLE` in `src/db/schema.ts` (for fresh installs)
   - `WorkOrder` interface in `src/models/types.ts`
   - `mapRow` function in `src/repositories/workOrderRepository.ts`

4. Run `npx tsc --noEmit` to confirm no TypeScript errors.

---

## 9. Debugging Tips

### Inspect SQLite on device

Use the **Expo dev tools** or connect via **Flipper** with the
`react-native-flipper` plugin to browse SQLite tables at runtime.

### Force a fresh database

Delete the app from the simulator/device and reinstall. This wipes the
SQLite file and the SecureStore session, giving a clean slate.

### Simulate offline mode

On iOS Simulator: **Features → Network Link Conditioner → 100% Loss**

On Android Emulator: **Extended Controls → Cellular → Network type → None**

On physical device: Enable Airplane Mode.

### Inspect the sync queue

In `__DEV__` mode, add a temporary log in `processQueue()` or query the
`sync_queue` table directly using a SQLite browser.

### View audit logs

The order-details screen has a pull-to-refresh audit log at the bottom of
the page. All mutations — including sync events and conflict resolutions — appear
there in chronological order.

### TypeScript errors

```bash
npx tsc --noEmit
```

The project uses `strict: false`. The most common error is using `window.crypto`
(DOM type) instead of `(global as { crypto?: CryptoCompat }).crypto`.

---

## 10. Common Gotchas

### Nested `runSerialDbOp` deadlock

**Problem:** Calling a repository method (e.g., `getById()`) from inside
another `runSerialDbOp` call causes a deadlock — the inner call queues behind
the outer call, which is waiting for the inner call to finish.

**Solution:** Use `db.getFirstAsync` / `db.runAsync` directly inside
`runSerialDbOp` callbacks. Do not call other repository methods that themselves
use `runSerialDbOp`.

The most notable example is `applySyncedUpdate` — it reads the local work order
with raw `db.getFirstAsync` rather than calling `this.getById()`.

### `withTransactionAsync` inside `runSerialDbOp`

Always wrap `withTransactionAsync` inside `runSerialDbOp`, not the other way
around. `runSerialDbOp` serialises the entire operation (including the
transaction) through the promise queue.

### `__DEV__` is undefined in tests

Tests run in the Node environment. If your code uses `if (__DEV__)`, you must
set it in your test file:

```typescript
beforeAll(() => {
  (global as any).__DEV__ = true;
});
```

### Date comparison

All conflict resolution uses `new Date(isoString).getTime()` for comparison.
Ensure all `updatedAt` / `serverUpdatedAt` values are valid ISO-8601 strings
before comparison — invalid strings produce `NaN` which compares unexpectedly.

### Mock API error rate in tests

`MockAPI` has a 10% random 500 error rate. Tests that call `MockAPI` directly
should mock `Math.random` to control this:

```typescript
jest.spyOn(Math, 'random').mockReturnValue(0.5); // below 0.1 threshold → no error
```

Or mock `MockAPI` entirely with `jest.mock('../api/mockApi', () => ({ MockAPI: { ... } }))`.
