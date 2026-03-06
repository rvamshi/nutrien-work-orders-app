/**
 * @jest-environment node
 *
 * authService.test.ts
 *
 * expo-secure-store is mocked so tests run in Node without a native module.
 */

// ─── Mock expo-secure-store ──────────────────────────────────────────────────
const store: Record<string, string> = {};

jest.mock('expo-secure-store', () => ({
  setItemAsync: jest.fn(async (key: string, value: string) => {
    store[key] = value;
  }),
  getItemAsync: jest.fn(async (key: string) => store[key] ?? null),
  deleteItemAsync: jest.fn(async (key: string) => {
    delete store[key];
  }),
}));

import { login, logout, restoreSession } from '../auth/authService';

beforeEach(() => {
  // Clear the in-memory store before each test
  Object.keys(store).forEach((k) => delete store[k]);
  jest.clearAllMocks();
});

describe('login()', () => {
  it('resolves with a Session for valid credentials', async () => {
    const session = await login('john.smith', 'pass123');
    expect(session.userId).toBe('user-001');
    expect(session.username).toBe('john.smith');
    expect(session.displayName).toBe('John Smith');
    expect(session.role).toBe('Technician');
    expect(typeof session.loggedInAt).toBe('string');
  });

  it('is case-insensitive for username', async () => {
    const session = await login('JOHN.SMITH', 'pass123');
    expect(session.username).toBe('john.smith');
  });

  it('trims leading/trailing whitespace from username', async () => {
    const session = await login('  john.smith  ', 'pass123');
    expect(session.username).toBe('john.smith');
  });

  it('throws for unknown username', async () => {
    await expect(login('nobody', 'pass123')).rejects.toThrow();
  });

  it('throws for wrong password', async () => {
    await expect(login('john.smith', 'wrongpass')).rejects.toThrow();
  });

  it('throws for empty credentials', async () => {
    await expect(login('', '')).rejects.toThrow();
  });

  it('persists the session to SecureStore', async () => {
    const SecureStore = require('expo-secure-store');
    await login('admin', 'admin123');
    expect(SecureStore.setItemAsync).toHaveBeenCalledTimes(1);
  });

  it('accepts all 4 demo accounts', async () => {
    const accounts = [
      { username: 'john.smith',    password: 'pass123',  id: 'user-001' },
      { username: 'sarah.johnson', password: 'pass123',  id: 'user-002' },
      { username: 'mike.davis',    password: 'pass123',  id: 'user-003' },
      { username: 'admin',         password: 'admin123', id: 'user-004' },
    ];
    for (const acc of accounts) {
      const session = await login(acc.username, acc.password);
      expect(session.userId).toBe(acc.id);
    }
  });
});

describe('logout()', () => {
  it('removes the session from SecureStore', async () => {
    await login('john.smith', 'pass123');
    await logout();
    const SecureStore = require('expo-secure-store');
    expect(SecureStore.deleteItemAsync).toHaveBeenCalledTimes(1);
  });
});

describe('restoreSession()', () => {
  it('returns null when no session is stored', async () => {
    const session = await restoreSession();
    expect(session).toBeNull();
  });

  it('returns the stored Session after login', async () => {
    await login('sarah.johnson', 'pass123');
    const session = await restoreSession();
    expect(session).not.toBeNull();
    expect(session!.username).toBe('sarah.johnson');
    expect(session!.role).toBe('Supervisor');
  });

  it('returns null after logout', async () => {
    await login('admin', 'admin123');
    await logout();
    const session = await restoreSession();
    expect(session).toBeNull();
  });
});
