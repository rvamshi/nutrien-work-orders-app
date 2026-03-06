import React from 'react';
import { View, Text, FlatList, ActivityIndicator } from 'react-native';
import { type AuditLog, type AuditActionType } from '../models/types';
import { formatDisplayDate } from '../utils/dateUtils';


function actionLabel(type: AuditActionType): string {
  switch (type) {
    case 'CREATE': return 'Created';
    case 'UPDATE': return 'Updated';
    case 'STATUS_CHANGE': return 'Status Changed';
    case 'NOTE_ADD': return 'Note Added';
    case 'DELETE': return 'Deleted';
    case 'SYNC_APPLIED': return 'Synced from Server';
    case 'CONFLICT_FLAGGED': return 'Conflict Detected';
    case 'MERGE_RESOLVED': return 'Conflict Resolved';
  }
}

function actionIcon(type: AuditActionType): string {
  switch (type) {
    case 'CREATE': return '✨';
    case 'UPDATE': return '✏️';
    case 'STATUS_CHANGE': return '🔄';
    case 'NOTE_ADD': return '📝';
    case 'DELETE': return '🗑️';
    case 'SYNC_APPLIED': return '☁️';
    case 'CONFLICT_FLAGGED': return '⚠️';
    case 'MERGE_RESOLVED': return '✅';
  }
}

function actionBg(type: AuditActionType): string {
  switch (type) {
    case 'CREATE': return 'bg-violet-50 dark:bg-violet-950/40 border-violet-200 dark:border-violet-800';
    case 'UPDATE': return 'bg-blue-50 dark:bg-blue-950/40 border-blue-200 dark:border-blue-800';
    case 'STATUS_CHANGE': return 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800';
    case 'NOTE_ADD': return 'bg-green-50 dark:bg-green-950/40 border-green-200 dark:border-green-800';
    case 'DELETE': return 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-800';
    case 'SYNC_APPLIED': return 'bg-sky-50 dark:bg-sky-950/40 border-sky-200 dark:border-sky-800';
    case 'CONFLICT_FLAGGED': return 'bg-orange-50 dark:bg-orange-950/40 border-orange-200 dark:border-orange-800';
    case 'MERGE_RESOLVED': return 'bg-teal-50 dark:bg-teal-950/40 border-teal-200 dark:border-teal-800';
  }
}

function AuditEntry({ entry }: { entry: AuditLog }) {
  let changedFields: string[] = [];
  try { changedFields = JSON.parse(entry.changedFields); } catch { /* noop */ }

  return (
    <View className={`border rounded-xl p-3 mb-2 ${actionBg(entry.actionType)}`}>
      <View className="flex-row items-center gap-2 mb-1">
        <Text className="text-sm">{actionIcon(entry.actionType)}</Text>
        <Text className="text-foreground font-semibold text-sm flex-1">
          {actionLabel(entry.actionType)}
        </Text>
        <Text className="text-muted-foreground text-xs">
          {formatDisplayDate(entry.createdAt)}
        </Text>
      </View>

      <Text className="text-muted-foreground text-xs">
        By: <Text className="font-medium text-foreground">{entry.actorUsername}</Text>
      </Text>

      {changedFields.length > 0 && (
        <Text className="text-muted-foreground text-xs mt-1">
          Fields: {changedFields.join(', ')}
        </Text>
      )}
    </View>
  );
}

interface AuditLogListProps {
  logs: AuditLog[];
  loading?: boolean;
}

const USER_VISIBLE_ACTIONS: AuditActionType[] = [
  'CREATE',
  'UPDATE',
  'STATUS_CHANGE',
  'NOTE_ADD',
  'DELETE',
  'CONFLICT_FLAGGED',
  'MERGE_RESOLVED',
];

export function AuditLogList({ logs, loading }: AuditLogListProps) {
  if (loading) {
    return (
      <View className="items-center py-8">
        <ActivityIndicator />
      </View>
    );
  }

  if (logs.length === 0) {
    return (
      <View className="items-center py-8">
        <Text className="text-muted-foreground text-sm">No changes recorded yet.</Text>
      </View>
    );
  }

  return (
    <FlatList
      data={logs}
      keyExtractor={(item) => item.id}
      renderItem={({ item }) => <AuditEntry entry={item} />}
      scrollEnabled={false}
    />
  );
}
