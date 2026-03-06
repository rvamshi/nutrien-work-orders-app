/**
 * @jest-environment node
 *
 * queueProcessor.test.ts
 *
 * Tests the queue processing logic: routing, back-off, single-flight guard,
 * and permanent 4xx failure handling. All I/O is mocked.
 */

// ─── Mocks ───────────────────────────────────────────────────────────────────

const mockGetPending   = jest.fn(async () => [] as any[]);
const mockMarkInFlight = jest.fn(async () => {});
const mockMarkFailed   = jest.fn(async () => {});
const mockRemove       = jest.fn(async () => {});

jest.mock('../repositories/syncQueueRepository', () => ({
  SyncQueueRepository: {
    getPending:   mockGetPending,
    markInFlight: mockMarkInFlight,
    markFailed:   mockMarkFailed,
    remove:       mockRemove,
  },
}));

const mockCreate  = jest.fn(async () => ({ serverUpdatedAt: '2026-01-01T00:00:00.000Z' }));
const mockUpdate  = jest.fn(async () => ({ serverUpdatedAt: '2026-01-01T00:00:00.000Z' }));
const mockDelete  = jest.fn(async () => {});

jest.mock('../api/mockApi', () => ({
  MockAPI: {
    createWorkOrder: mockCreate,
    updateWorkOrder: mockUpdate,
    deleteWorkOrder: mockDelete,
  },
}));

const mockMarkAsSynced = jest.fn(async () => {});

jest.mock('../repositories/workOrderRepository', () => ({
  WorkOrderRepository: {
    markAsSynced: mockMarkAsSynced,
  },
}));

// ─── Helpers ─────────────────────────────────────────────────────────────────

function makeItem(overrides: Partial<Record<string, any>> = {}): any {
  return {
    id: 'queue-item-1',
    entityId: 'wo-abc',
    entityType: 'WORK_ORDER',
    operation: 'UPDATE',
    payload: JSON.stringify({ title: 'Test' }),
    attemptCount: 0,
    nextRetryAt: new Date(Date.now() - 1000).toISOString(), // already due
    inFlight: 0,
    createdAt: new Date().toISOString(),
    lastError: null,
    ...overrides,
  };
}

// ─── Tests ───────────────────────────────────────────────────────────────────

// We need a fresh _processing flag for each test; re-require between tests.
let processQueue: () => Promise<void>;

beforeEach(() => {
  jest.resetModules();
  // Re-set mocks after resetModules
  jest.mock('../repositories/syncQueueRepository', () => ({
    SyncQueueRepository: {
      getPending: mockGetPending,
      markInFlight: mockMarkInFlight,
      markFailed: mockMarkFailed,
      remove: mockRemove,
    },
  }));
  jest.mock('../api/mockApi', () => ({
    MockAPI: {
      createWorkOrder: mockCreate,
      updateWorkOrder: mockUpdate,
      deleteWorkOrder: mockDelete,
    },
  }));
  jest.mock('../repositories/workOrderRepository', () => ({
    WorkOrderRepository: { markAsSynced: mockMarkAsSynced },
  }));

  processQueue = require('../sync/queueProcessor').processQueue;
  jest.clearAllMocks();
});

describe('processQueue() – CREATE', () => {
  it('calls MockAPI.createWorkOrder and marks as synced', async () => {
    mockGetPending.mockResolvedValueOnce([makeItem({ operation: 'CREATE' })]);
    await processQueue();
    expect(mockCreate).toHaveBeenCalledTimes(1);
    expect(mockMarkAsSynced).toHaveBeenCalledWith('wo-abc', '2026-01-01T00:00:00.000Z');
    expect(mockRemove).toHaveBeenCalledTimes(1);
  });
});

describe('processQueue() – UPDATE', () => {
  it('calls MockAPI.updateWorkOrder and marks as synced', async () => {
    mockGetPending.mockResolvedValueOnce([makeItem({ operation: 'UPDATE' })]);
    await processQueue();
    expect(mockUpdate).toHaveBeenCalledWith('wo-abc', expect.any(Object));
    expect(mockMarkAsSynced).toHaveBeenCalledWith('wo-abc', '2026-01-01T00:00:00.000Z');
    expect(mockRemove).toHaveBeenCalledTimes(1);
  });
});

describe('processQueue() – DELETE', () => {
  it('calls MockAPI.deleteWorkOrder and removes the queue item (no markAsSynced)', async () => {
    mockGetPending.mockResolvedValueOnce([makeItem({ operation: 'DELETE' })]);
    await processQueue();
    expect(mockDelete).toHaveBeenCalledWith('wo-abc');
    expect(mockMarkAsSynced).not.toHaveBeenCalled();
    expect(mockRemove).toHaveBeenCalledTimes(1);
  });
});

describe('processQueue() – MAX_ATTEMPTS guard', () => {
  it('skips items that have reached MAX_ATTEMPTS (5)', async () => {
    mockGetPending.mockResolvedValueOnce([makeItem({ attemptCount: 5 })]);
    await processQueue();
    expect(mockUpdate).not.toHaveBeenCalled();
    expect(mockMarkInFlight).not.toHaveBeenCalled();
  });
});

describe('processQueue() – 4xx permanent failure', () => {
  it('removes the item and does NOT retry on a 404', async () => {
    const err: any = new Error('Not Found');
    err.statusCode = 404;
    mockUpdate.mockRejectedValueOnce(err);
    mockGetPending.mockResolvedValueOnce([makeItem({ operation: 'UPDATE' })]);

    await processQueue();
    expect(mockRemove).toHaveBeenCalledTimes(1);
    expect(mockMarkFailed).not.toHaveBeenCalled();
  });

  it('removes the item on 400', async () => {
    const err: any = new Error('Bad Request');
    err.statusCode = 400;
    mockUpdate.mockRejectedValueOnce(err);
    mockGetPending.mockResolvedValueOnce([makeItem({ operation: 'UPDATE' })]);

    await processQueue();
    expect(mockRemove).toHaveBeenCalledTimes(1);
  });
});

describe('processQueue() – 5xx retryable failure', () => {
  it('calls markFailed with a future retry timestamp on 500', async () => {
    const err: any = new Error('Internal Server Error');
    err.statusCode = 500;
    mockUpdate.mockRejectedValueOnce(err);
    mockGetPending.mockResolvedValueOnce([makeItem({ operation: 'UPDATE' })]);

    const before = Date.now();
    await processQueue();

    expect(mockMarkFailed).toHaveBeenCalledTimes(1);
    const [, , nextRetryAt] = mockMarkFailed.mock.calls[0] as unknown as [string, string, string];
    expect(new Date(nextRetryAt).getTime()).toBeGreaterThan(before);
    expect(mockRemove).not.toHaveBeenCalled();
  });

  it('does NOT treat 429 (Too Many Requests) as permanent', async () => {
    const err: any = new Error('Too Many Requests');
    err.statusCode = 429;
    mockUpdate.mockRejectedValueOnce(err);
    mockGetPending.mockResolvedValueOnce([makeItem({ operation: 'UPDATE' })]);

    await processQueue();
    expect(mockMarkFailed).toHaveBeenCalledTimes(1);
    expect(mockRemove).not.toHaveBeenCalled();
  });
});

describe('processQueue() – single-flight guard', () => {
  it('does not process a second concurrent call', async () => {
    // Make the first call hang until we unblock it
    let resolve!: (value: any[]) => void;
    const hangPromise = new Promise<any[]>((r) => (resolve = r));
    mockGetPending.mockReturnValueOnce(hangPromise);

    // Fire both concurrently
    const first  = processQueue();
    const second = processQueue(); // should return immediately (single-flight guard)

    resolve([]); // unblock the first with an empty items list
    await Promise.all([first, second]);

    // getPending should only have been called once
    expect(mockGetPending).toHaveBeenCalledTimes(1);
  });
});
