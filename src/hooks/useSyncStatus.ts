import { useState, useEffect } from 'react';
import { syncEngine, type SyncStatus } from '../sync/syncEngine';
import { SyncQueueRepository } from '../repositories/syncQueueRepository';

export function useSyncStatus() {
  const [status,       setStatus]       = useState<SyncStatus>(syncEngine.getStatus());
  const [pendingCount, setPendingCount] = useState(syncEngine.getStatus().pendingCount);

  // subscribe to sync-engine status events
  useEffect(() => {
    const unsubscribe = syncEngine.subscribe((s) => {
      setStatus(s);
      setPendingCount(s.pendingCount);
    });
    return unsubscribe;
  }, []);

  // poll DB every 2 s so the badge updates immediately after a mutation
  useEffect(() => {
    const timer = setInterval(async () => {
      const count = await SyncQueueRepository.getCount();
      setPendingCount(count);
    }, 2_000);
    return () => clearInterval(timer);
  }, []);

  return {
    isOnline:    status.isOnline,
    isSyncing:   status.isSyncing,
    lastSyncAt:  status.lastSyncAt,
    pendingCount,
    lastError:   status.lastError,
    triggerSync: () => syncEngine.triggerSync(),
  };
}
