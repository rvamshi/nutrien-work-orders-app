import * as SecureStore from 'expo-secure-store';
import { DEMO_ACCOUNTS } from './demoAccounts';
import { type Session } from '../models/types';

const SESSION_KEY = 'workorder_pro_session_v1';

export async function login(
  username: string,
  password: string,
): Promise<Session> {
  const trimUser = username.trim().toLowerCase();
  const user = DEMO_ACCOUNTS.find(
    (u) => u.username === trimUser && u.password === password,
  );

  if (!user) {
    throw new Error('Invalid username or password. Check the demo accounts below.');
  }

  const session: Session = {
    userId: user.id,
    username: user.username,
    displayName: user.displayName,
    role: user.role,
    loggedInAt: new Date().toISOString(),
  };

  await SecureStore.setItemAsync(SESSION_KEY, JSON.stringify(session));
  return session;
}

export async function logout(): Promise<void> {
  await SecureStore.deleteItemAsync(SESSION_KEY);
}

export async function restoreSession(): Promise<Session | null> {
  try {
    const raw = await SecureStore.getItemAsync(SESSION_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as Session;
  } catch {
    return null;
  }
}
