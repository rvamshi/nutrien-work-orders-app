import { SyncQueueRepository } from '../repositories/syncQueueRepository';
import { WorkOrderRepository } from '../repositories/workOrderRepository';
import { MockAPI } from '../api/mockApi';
import { type SyncQueueItem } from '../models/types';

const MAX_ATTEMPTS = 5;
const BASE_BACKOFF_SECONDS = 2;

function extractError(err: unknown): { statusCode?: number; message: string } {
  if (err instanceof Error) {
    return {
      statusCode: (err as Error & { statusCode?: number }).statusCode,
      message: err.message,
    };
  }
  if (err != null && typeof err === 'object') {
    const o = err as Record<string, unknown>;
    return {
      statusCode: typeof o.statusCode === 'number' ? o.statusCode : undefined,
      message: typeof o.message === 'string' ? o.message : 'Unknown error',
    };
  }
  return { message: 'Unknown error' };
}

function calcNextRetryAt(attemptCount: number): string {
  const base = BASE_BACKOFF_SECONDS * Math.pow(2, attemptCount);
  const jitter = base * 0.2 * Math.random();
  const ms = (base + jitter) * 1000;
  return new Date(Date.now() + ms).toISOString();
}

let _processing = false;

export async function processQueue(): Promise<void> {
  if (_processing) return;
  _processing = true;

  try {
    const pending = await SyncQueueRepository.getPending();
    for (const item of pending) {
      if (item.attemptCount >= MAX_ATTEMPTS) continue;
      await _processItem(item);
    }
  } finally {
    _processing = false;
  }
}

async function _processItem(item: SyncQueueItem): Promise<void> {
  await SyncQueueRepository.markInFlight(item.id);

  try {
    const payload = JSON.parse(item.payload);
    let serverResponse: { serverUpdatedAt: string } | null = null;

    switch (item.operation) {
      case 'CREATE':
        serverResponse = await MockAPI.createWorkOrder(payload);
        break;

      case 'UPDATE':
        serverResponse = await MockAPI.updateWorkOrder(item.entityId, payload);
        break;

      case 'DELETE':
        await MockAPI.deleteWorkOrder(item.entityId);
        await SyncQueueRepository.remove(item.id);
        return;
    }

    if (serverResponse) {
      await WorkOrderRepository.markAsSynced(item.entityId, serverResponse.serverUpdatedAt);
      await SyncQueueRepository.remove(item.id);
    }
  } catch (err: unknown) {
    const { statusCode, message } = extractError(err);

    if (statusCode !== undefined && statusCode >= 400 && statusCode < 500 && statusCode !== 429) {
      await SyncQueueRepository.remove(item.id);
      if (__DEV__) console.warn(`[Queue] Permanent failure for ${item.entityId} (${statusCode}):`, message);
      return;
    }

    const nextRetryAt = calcNextRetryAt(item.attemptCount);
    await SyncQueueRepository.markFailed(item.id, message, nextRetryAt);
    if (__DEV__) console.warn(`[Queue] Retryable failure for ${item.entityId}, retry at ${nextRetryAt}:`, message);
  }
}
