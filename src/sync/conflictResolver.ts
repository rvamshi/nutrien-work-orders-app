import { type WorkOrder } from '../models/types';

export type ConflictResolution = 'LOCAL_WINS' | 'SERVER_WINS' | 'CONFLICT';

export function resolveConflict(
  local: WorkOrder,
  serverUpdatedAt: string,
): ConflictResolution {
  if (!local.isDirty) return 'SERVER_WINS';

  const localTs = new Date(local.updatedAt).getTime();
  const serverTs = new Date(serverUpdatedAt).getTime();

  if (localTs > serverTs) return 'LOCAL_WINS';
  if (localTs < serverTs) return 'SERVER_WINS';
  return 'CONFLICT';
}
