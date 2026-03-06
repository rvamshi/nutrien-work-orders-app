import NetInfo, { type NetInfoState } from '@react-native-community/netinfo';
import { processQueue } from './queueProcessor';
import { SyncQueueRepository } from '../repositories/syncQueueRepository';
import { WorkOrderRepository } from '../repositories/workOrderRepository';
import { MockAPI } from '../api/mockApi';

export interface SyncStatus {
  isOnline: boolean;
  isSyncing: boolean;
  lastSyncAt: string | null;
  pendingCount: number;
  lastError: string | null;
}

type SyncStatusListener = (status: SyncStatus) => void;

class SyncEngine {
  private _status: SyncStatus = {
    isOnline: false,
    isSyncing: false,
    lastSyncAt: null,
    pendingCount: 0,
    lastError: null,
  };

  private _listeners = new Set<SyncStatusListener>();
  private _netInfoUnsub: (() => void) | null = null;
  private _ticker: ReturnType<typeof setInterval> | null = null;
  private _queuedSyncTimer: ReturnType<typeof setTimeout> | null = null;
  private _pendingReSync = false;

  getStatus(): SyncStatus {
    return { ...this._status };
  }

  subscribe(listener: SyncStatusListener): () => void {
    this._listeners.add(listener);
    listener(this._status);
    return () => this._listeners.delete(listener);
  }

  async start(): Promise<void> {
    await SyncQueueRepository.resetStaleInFlight();
    await this._seedIfNeeded();
    this._netInfoUnsub = NetInfo.addEventListener(this._onNetChange);
    this._ticker = setInterval(() => {
      if (this._status.isOnline) this._runSync();
    }, 15_000);
    const state = await NetInfo.fetch();
    await this._onNetChange(state);
  }

  stop(): void {
    this._netInfoUnsub?.();
    if (this._ticker) clearInterval(this._ticker);
    if (this._queuedSyncTimer) clearTimeout(this._queuedSyncTimer);
  }

  async notifyQueued(): Promise<void> {
    const count = await SyncQueueRepository.getCount();
    this._notify({ pendingCount: count });

    if (!this._status.isOnline) return;

    if (this._status.isSyncing) {
      this._pendingReSync = true;
      return;
    }

    if (this._queuedSyncTimer) clearTimeout(this._queuedSyncTimer);
    this._queuedSyncTimer = setTimeout(() => {
      this._queuedSyncTimer = null;
      this._runSync();
    }, 800);
  }

  async triggerSync(): Promise<void> {
    if (!this._status.isOnline) return;
    await this._runSync();
  }

  private _notify(patch: Partial<SyncStatus>): void {
    this._status = { ...this._status, ...patch };
    for (const l of this._listeners) l(this._status);
  }

  private _onNetChange = async (state: NetInfoState): Promise<void> => {
    const isOnline =
      state.isConnected === true && state.isInternetReachable !== false;
    this._notify({ isOnline, lastError: null });
    if (isOnline) await this._runSync();
  };

  private async _runSync(): Promise<void> {
    if (this._status.isSyncing) return;
    this._notify({ isSyncing: true, lastError: null });

    try {
      await processQueue();

      const countAfterPush = await SyncQueueRepository.getCount();
      this._notify({ pendingCount: countAfterPush });

      await this._pullRemoteChanges();

      const pendingCount = await SyncQueueRepository.getCount();
      this._notify({
        isSyncing: false,
        lastSyncAt: new Date().toISOString(),
        pendingCount,
      });

      if (this._pendingReSync) {
        this._pendingReSync = false;
        setTimeout(() => this._runSync(), 100);
      }
    } catch (err: unknown) {
      this._pendingReSync = false;
      const message = err instanceof Error ? err.message : 'Unknown error';
      if (__DEV__) console.warn('[SyncEngine] sync cycle error:', message);
      this._notify({ isSyncing: false, lastError: message });
    }
  }

  private async _pullRemoteChanges(): Promise<void> {
    try {
      const serverOrders = await MockAPI.getWorkOrders();
      for (const serverOrder of serverOrders) {
        await WorkOrderRepository.applySyncedUpdate({
          id: serverOrder.id,
          title: serverOrder.title,
          description: serverOrder.description,
          notes: serverOrder.notes,
          status: serverOrder.status,
          assignedTo: serverOrder.assignedTo,
          location: serverOrder.location,
          priority: serverOrder.priority,
          createdAt: serverOrder.createdAt,
          serverUpdatedAt: serverOrder.serverUpdatedAt,
        });
      }
    } catch (err) {
      if (__DEV__) console.warn('[SyncEngine] pull failed (will retry):', err);
    }
  }

  private async _seedIfNeeded(): Promise<void> {
    try {
      const existing = await WorkOrderRepository.getAll();
      if (existing.length > 0) return;

      const serverOrders = await MockAPI.getWorkOrders();
      for (const serverOrder of serverOrders) {
        await WorkOrderRepository.applySyncedUpdate({
          id: serverOrder.id,
          title: serverOrder.title,
          description: serverOrder.description,
          notes: serverOrder.notes,
          status: serverOrder.status,
          assignedTo: serverOrder.assignedTo,
          location: serverOrder.location,
          priority: serverOrder.priority,
          createdAt: serverOrder.createdAt,
          serverUpdatedAt: serverOrder.serverUpdatedAt,
        });
      }
      if (__DEV__) console.log('[SyncEngine] Cold-start seed complete');
    } catch {
      if (__DEV__) console.log('[SyncEngine] Cold-start seed skipped (offline)');
    }
  }
}

export const syncEngine = new SyncEngine();
