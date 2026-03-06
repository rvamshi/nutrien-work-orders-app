import { useState, useEffect, useCallback, useRef } from 'react';
import { AppState } from 'react-native';
import { WorkOrderRepository } from '../repositories/workOrderRepository';
import { AuditLogRepository } from '../repositories/auditLogRepository';
import { type WorkOrder, type AuditLog, type WorkOrderStatus } from '../models/types';
import { AppEventBus, Events } from '../utils/eventBus';

export function useWorkOrders() {
  const [workOrders, setWorkOrders] = useState<WorkOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const data = await WorkOrderRepository.getAll();
      setWorkOrders(data);
      setError(null);
    } catch (err: any) {
      console.error('[useWorkOrders]', err);
      setError(err?.message ?? 'Failed to load work orders');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();

    const unsubBus = AppEventBus.on(Events.WORK_ORDERS_CHANGED, refresh);

    const appStateSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });

    const interval = setInterval(refresh, 60_000);

    return () => {
      unsubBus();
      appStateSub.remove();
      clearInterval(interval);
    };
  }, [refresh]);

  return { workOrders, loading, error, refresh };
}

export function useWorkOrder(id: string) {
  const [workOrder, setWorkOrder]         = useState<WorkOrder | null>(null);
  const [loading, setLoading]             = useState(true);
  const [error, setError]                 = useState<string | null>(null);
  const [hasServerUpdate, setHasServerUpdate] = useState(false);

  const displayedRef = useRef<WorkOrder | null>(null);
  const latestRef    = useRef<WorkOrder | null>(null);

  useEffect(() => { displayedRef.current = workOrder; });

  const load = useCallback(async () => {
    try {
      const data = await WorkOrderRepository.getById(id);
      setWorkOrder(data);
      latestRef.current    = data;
      displayedRef.current = data;
      setHasServerUpdate(false);
      setError(null);
    } catch (err: any) {
      setError(err?.message ?? 'Failed to load work order');
    } finally {
      setLoading(false);
    }
  }, [id]);

  const checkForUpdates = useCallback(async () => {
    try {
      const fresh = await WorkOrderRepository.getById(id);
      if (!fresh) return;
      latestRef.current = fresh;

      const displayed = displayedRef.current;
      if (!displayed) { setWorkOrder(fresh); return; }

      if (
        fresh.updatedAt       === displayed.updatedAt       &&
        fresh.serverUpdatedAt === displayed.serverUpdatedAt &&
        fresh.isDirty         === displayed.isDirty         &&
        fresh.isPersisted     === displayed.isPersisted     &&
        fresh.hasConflict     === displayed.hasConflict
      ) return;

      const contentChanged =
        fresh.title       !== displayed.title       ||
        fresh.description !== displayed.description ||
        fresh.notes       !== displayed.notes       ||
        fresh.status      !== displayed.status      ||
        fresh.assignedTo  !== displayed.assignedTo  ||
        fresh.location    !== displayed.location    ||
        fresh.priority    !== displayed.priority;

      if (fresh.serverUpdatedAt !== displayed.serverUpdatedAt && contentChanged) {
        setHasServerUpdate(true);
        return;
      }

      displayedRef.current = fresh;
      setWorkOrder(fresh);
    } catch {
      // Non-critical background check
    }
  }, [id]);

  const applyServerUpdate = useCallback(() => {
    if (latestRef.current) {
      setWorkOrder(latestRef.current);
      displayedRef.current = latestRef.current;
      setHasServerUpdate(false);
    }
  }, []);

  const dismissServerUpdate = useCallback(() => {
    if (latestRef.current) {
      displayedRef.current = latestRef.current;
    }
    setHasServerUpdate(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    const unsubBus = AppEventBus.on(Events.WORK_ORDERS_CHANGED, checkForUpdates);
    const interval = setInterval(checkForUpdates, 30_000);
    return () => { unsubBus(); clearInterval(interval); };
  }, [checkForUpdates]);

  return { workOrder, loading, error, refresh: load, hasServerUpdate, applyServerUpdate, dismissServerUpdate };
}

export function useAuditLogs(workOrderId: string) {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const data = await AuditLogRepository.getByWorkOrderId(workOrderId);
      setLogs(data);
    } finally {
      setLoading(false);
    }
  }, [workOrderId]);

  useEffect(() => {
    refresh();
    const unsubBus = AppEventBus.on(Events.WORK_ORDERS_CHANGED, refresh);
    const interval = setInterval(refresh, 60_000);
    return () => {
      unsubBus();
      clearInterval(interval);
    };
  }, [refresh]);

  return { logs, loading, refresh };
}


export function useDebounce<T>(value: T, delay: number): T {
  const [debouncedValue, setDebouncedValue] = useState<T>(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedValue(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debouncedValue;
}

export function useWorkOrdersPaged(params: {
  status: WorkOrderStatus | 'ALL';
  search: string;
  pageSize?: number;
}) {
  const { status, search, pageSize = 50 } = params;
  const [rows, setRows]               = useState<WorkOrder[]>([]);
  const [total, setTotal]             = useState(0);
  const [loading, setLoading]         = useState(true);   // initial load only
  const [refreshing, setRefreshing]   = useState(false);  // user pull-to-refresh only
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError]             = useState<string | null>(null);
  const offsetRef       = useRef(0);
  const fingerprintRef  = useRef('');   // tracks last-rendered page content
  const isInitialLoad   = useRef(true); // suppresses the spinner after first load

  const loadPage = useCallback(
    async (reset: boolean, silent = false) => {
      const offset = reset ? 0 : offsetRef.current;

      if (!silent) {
        if (reset && isInitialLoad.current) setLoading(true);
        else if (reset)                     setRefreshing(true);
        else                                setLoadingMore(true);
      }

      try {
        const result = await WorkOrderRepository.getFiltered({
          status,
          search,
          limit: pageSize,
          offset,
        });

        if (reset) {
          const fp = result.rows.map((r) => `${r.id}:${r.updatedAt}`).join('|');

          if (silent && fp === fingerprintRef.current) {
            setTotal(result.total);
            return;
          }

          fingerprintRef.current = fp;
          setRows(result.rows);
          offsetRef.current = result.rows.length;
        } else {
          setRows((prev) => [...prev, ...result.rows]);
          offsetRef.current = offset + result.rows.length;
        }

        setTotal(result.total);
        setError(null);
      } catch (err: any) {
        console.error('[useWorkOrdersPaged]', err);
        setError(err?.message ?? 'Failed to load work orders');
      } finally {
        setLoading(false);
        setRefreshing(false);
        setLoadingMore(false);
        isInitialLoad.current = false;
      }
    },
    [status, search, pageSize],
  );

  useEffect(() => {
    loadPage(true, false);
  }, [loadPage]);

  useEffect(() => {
    return AppEventBus.on(Events.WORK_ORDERS_CHANGED, () => loadPage(true, true));
  }, [loadPage]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') loadPage(true, true);
    });
    return () => sub.remove();
  }, [loadPage]);

  const hasMore = rows.length < total;

  return {
    workOrders:  rows,
    total,
    loading,
    refreshing,
    loadingMore,
    error,
    hasMore,
    refresh:  () => loadPage(true, false),  // user pull-to-refresh
    loadMore: () => { if (!loadingMore && hasMore) loadPage(false); },
  };
}

export function useSyncStats() {
  const [stats, setStats] = useState({ unsyncedCount: 0, conflictCount: 0 });

  const refresh = useCallback(async () => {
    try {
      const result = await WorkOrderRepository.getSyncStats();
      setStats(result);
    } catch {
      // non-critical
    }
  }, []);

  useEffect(() => {
    refresh();
    return AppEventBus.on(Events.WORK_ORDERS_CHANGED, refresh);
  }, [refresh]);

  return stats;
}

export function useStatusCounts() {
  const [counts, setCounts] = useState<Record<string, number>>({});

  const refresh = useCallback(async () => {
    try {
      const result = await WorkOrderRepository.getStatusCounts();
      setCounts(result);
    } catch {
      // non-critical
    }
  }, []);

  useEffect(() => {
    refresh();
    return AppEventBus.on(Events.WORK_ORDERS_CHANGED, refresh);
  }, [refresh]);

  return counts;
}
