export type WorkOrderStatus = 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';
export type WorkOrderPriority = 'LOW' | 'MEDIUM' | 'HIGH';
export type UserRole = 'Technician' | 'Supervisor' | 'Admin';

export type AuditActionType =
  | 'CREATE'
  | 'UPDATE'
  | 'STATUS_CHANGE'
  | 'NOTE_ADD'
  | 'DELETE'
  | 'SYNC_APPLIED'
  | 'CONFLICT_FLAGGED'
  | 'MERGE_RESOLVED';

export type SyncOperation = 'CREATE' | 'UPDATE' | 'DELETE';

export interface WorkOrder {
  id: string;
  title: string;
  description: string;
  notes: string;
  status: WorkOrderStatus;
  assignedTo: string;
  location: string;
  priority: WorkOrderPriority;
  createdAt: string;
  updatedAt: string;
  serverUpdatedAt: string | null;
  lastSyncedAt: string | null;
  isPersisted: number; // 1 = exists on server
  isDirty: number;     // 1 = local changes pending sync
  isDeleted: number;   // 1 = soft-deleted
  hasConflict: number; // 1 = conflict needs resolution
  imagesPending: string; // JSON string[]
}

export interface AuditLog {
  id: string;
  workOrderId: string;
  actorUserId: string;
  actorUsername: string;
  actionType: AuditActionType;
  changedFields: string; // JSON string[]
  before: string | null;
  after: string | null;
  createdAt: string;
  serverCreatedAt: string | null;
  isPersisted: number;
  isDirty: number;
}

export interface SyncQueueItem {
  id: string;
  entityType: 'WORK_ORDER';
  entityId: string;
  operation: SyncOperation;
  payload: string; // JSON body
  attemptCount: number;
  nextRetryAt: string;
  lastError: string | null;
  inFlight: number; // 0/1
  createdAt: string;
}

export interface DemoUser {
  id: string;
  username: string;
  password: string;
  displayName: string;
  role: UserRole;
}

export interface Session {
  userId: string;
  username: string;
  displayName: string;
  role: UserRole;
  loggedInAt: string;
}
