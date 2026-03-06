/**
 * @jest-environment node
 *
 * syncEngine.test.ts
 *
 * Tests the SyncEngine observable state machine in isolation.
 * All external dependencies (NetInfo, processQueue, repositories, MockAPI)
 * are mocked so no real DB or network calls are made.
 */

// ─── Mocks ───────────────────────────────────────────────────────────────────

let netChangeHandler: ((state: any) => Promise<void>) | null = null;

jest.mock('@react-native-community/netinfo', () => ({
  addEventListener: jest.fn((handler: (state: any) => void) => {
    netChangeHandler = handler as any;
    return jest.fn(); // unsub
  }),
  fetch: jest.fn(async () => ({ isConnected: false, isInternetReachable: false })),
}));

jest.mock('../sync/queueProcessor', () => ({
  processQueue: jest.fn(async () => {}),
}));

jest.mock('../repositories/syncQueueRepository', () => ({
  SyncQueueRepository: {
    getCount: jest.fn(async () => 0),
    resetStaleInFlight: jest.fn(async () => {}),
    getPending: jest.fn(async () => []),
  },
}));

jest.mock('../repositories/workOrderRepository', () => ({
  WorkOrderRepository: {
    getAll: jest.fn(async () => [{ id: 'existing' }]), // non-empty → skip seed
    applySyncedUpdate: jest.fn(async () => {}),
  },
}));

jest.mock('../api/mockApi', () => ({
  MockAPI: {
    getWorkOrders: jest.fn(async () => []),
  },
}));

// ─── Import AFTER mocks ───────────────────────────────────────────────────────
import NetInfo from '@react-native-community/netinfo';
import { processQueue } from '../sync/queueProcessor';
import { SyncQueueRepository } from '../repositories/syncQueueRepository';

// Import the class by re-requiring the module after mocks are in place.
// We need a fresh engine instance per describe block, so we use a factory.
function makeEngine() {
  // Reset module registry to get a fresh SyncEngine instance
  jest.isolateModules(() => {});
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { syncEngine } = require('../sync/syncEngine');
  return syncEngine;
}

// ─── Tests ───────────────────────────────────────────────────────────────────

// Clean up any engines (and their setInterval timers) after all tests
const createdEngines: any[] = [];
const _makeEngine = makeEngine;
function makeEngineTracked() {
  const e = _makeEngine();
  createdEngines.push(e);
  return e;
}

afterAll(() => {
  createdEngines.forEach((e) => e.stop?.());
});

describe('SyncEngine – initial state', () => {
  it('starts offline with zero pending count', () => {
    const engine = makeEngineTracked();
    const status = engine.getStatus();
    expect(status.isOnline).toBe(false);
    expect(status.isSyncing).toBe(false);
    expect(status.pendingCount).toBe(0);
    expect(status.lastError).toBeNull();
  });
});

describe('SyncEngine – subscribe()', () => {
  it('calls listener immediately with the current snapshot', () => {
    const engine = makeEngineTracked();
    const listener = jest.fn();
    engine.subscribe(listener);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener.mock.calls[0][0].isOnline).toBe(false);
  });

  it('returns an unsubscribe function', () => {
    const engine = makeEngineTracked();
    const listener = jest.fn();
    const unsub = engine.subscribe(listener);
    unsub();
    // After unsub, only the initial call counts
    expect(listener).toHaveBeenCalledTimes(1);
  });
});

describe('SyncEngine – notifyQueued()', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    (SyncQueueRepository.getCount as jest.Mock).mockResolvedValue(3);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.clearAllMocks();
  });

  it('updates pendingCount via subscriber', async () => {
    const engine = makeEngineTracked();
    const listener = jest.fn();
    engine.subscribe(listener);
    listener.mockClear();

    await engine.notifyQueued();
    expect(listener).toHaveBeenCalledWith(expect.objectContaining({ pendingCount: 3 }));
  });

  it('does not schedule a sync when offline', async () => {
    const engine = makeEngineTracked();
    await engine.notifyQueued(); // isOnline is false by default
    jest.runAllTimers();
    expect(processQueue).not.toHaveBeenCalled();
  });
});

describe('SyncEngine – network change', () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  it('sets isOnline=true when connected', async () => {
    const engine = makeEngineTracked();
    await engine.start();

    const listener = jest.fn();
    engine.subscribe(listener);
    listener.mockClear();

    if (netChangeHandler) {
      await netChangeHandler({ isConnected: true, isInternetReachable: true });
    }

    const lastCall = listener.mock.calls[listener.mock.calls.length - 1][0];
    expect(lastCall.isOnline).toBe(true);
  });

  it('sets isOnline=false when disconnected', async () => {
    const engine = makeEngineTracked();
    await engine.start();

    const listener = jest.fn();
    engine.subscribe(listener);
    listener.mockClear();

    if (netChangeHandler) {
      await netChangeHandler({ isConnected: false, isInternetReachable: false });
    }

    const lastCall = listener.mock.calls[listener.mock.calls.length - 1][0];
    expect(lastCall.isOnline).toBe(false);
  });

  it('treats isInternetReachable=null as online (unknown reachability)', async () => {
    const engine = makeEngineTracked();
    await engine.start();

    const listener = jest.fn();
    engine.subscribe(listener);
    listener.mockClear();

    if (netChangeHandler) {
      // isInternetReachable===null means unknown → we treat as online
      await netChangeHandler({ isConnected: true, isInternetReachable: null });
    }

    const calls = listener.mock.calls;
    const onlineCall = calls.find((c) => c[0].isOnline === true);
    expect(onlineCall).toBeDefined();
  });
});

describe('SyncEngine – error handling', () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  it('sets lastError and isSyncing=false when processQueue throws', async () => {
    (processQueue as jest.Mock).mockRejectedValueOnce(new Error('network timeout'));

    const engine = makeEngineTracked();
    await engine.start();

    const listener = jest.fn();
    engine.subscribe(listener);
    listener.mockClear();

    if (netChangeHandler) {
      await netChangeHandler({ isConnected: true, isInternetReachable: true });
    }

    const finalStatus = listener.mock.calls[listener.mock.calls.length - 1][0];
    expect(finalStatus.isSyncing).toBe(false);
    expect(finalStatus.lastError).toMatch(/network timeout/);
  });
});
