import React from 'react';
import { TouchableOpacity, View, Text, StyleSheet } from 'react-native';
import { type WorkOrder, type WorkOrderStatus } from '../models/types';
import { timeAgo } from '../utils/dateUtils';


function statusLabel(status: WorkOrderStatus): string {
  switch (status) {
    case 'PENDING':     return 'Pending';
    case 'IN_PROGRESS': return 'In Progress';
    case 'COMPLETED':   return 'Completed';
    case 'CANCELLED':   return 'Cancelled';
  }
}

function statusBg(status: WorkOrderStatus): string {
  switch (status) {
    case 'PENDING':     return 'bg-amber-100 dark:bg-amber-900/30';
    case 'IN_PROGRESS': return 'bg-blue-100 dark:bg-blue-900/30';
    case 'COMPLETED':   return 'bg-green-100 dark:bg-green-900/30';
    case 'CANCELLED':   return 'bg-stone-100 dark:bg-stone-800';
  }
}

function statusText(status: WorkOrderStatus): string {
  switch (status) {
    case 'PENDING':     return 'text-amber-700 dark:text-amber-400';
    case 'IN_PROGRESS': return 'text-blue-700 dark:text-blue-400';
    case 'COMPLETED':   return 'text-green-700 dark:text-green-400';
    case 'CANCELLED':   return 'text-stone-500 dark:text-stone-400';
  }
}

function priorityDot(priority: string): string {
  switch (priority) {
    case 'HIGH':   return '\u{1F534}';
    case 'MEDIUM': return '\u{1F7E1}';
    default:       return '\u{1F7E2}';
  }
}

interface WorkOrderCardProps {
  workOrder: WorkOrder;
  onPress: () => void;
  inGrid?: boolean;
  noMargin?: boolean;
  isSyncing?: boolean;
}

export function WorkOrderCard({ workOrder, onPress, inGrid = false, noMargin = false, isSyncing = false }: WorkOrderCardProps) {
  const showDirtyBadge    = workOrder.isDirty === 1 && workOrder.isPersisted === 1;
  const showNewBadge      = workOrder.isPersisted === 0;
  const showConflictBadge = workOrder.hasConflict === 1;

  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.75}
      style={inGrid ? styles.gridItem : noMargin ? styles.listItemNoMargin : styles.listItem}
      className="bg-card border border-border rounded-2xl p-4 shadow-sm"
    >
      {/* Header row */}
      <View className="flex-row items-start justify-between mb-2">
        <Text
          className="text-foreground font-semibold text-base flex-1 mr-2"
          numberOfLines={2}
        >
          {workOrder.title}
        </Text>

        {/* Sync-state badges */}
        <View style={styles.badgeRow}>
          {showConflictBadge && (
            <View className="bg-red-500 rounded-full px-2 py-0.5">
              <Text className="text-white text-xs font-bold">\u26A0 CONFLICT</Text>
            </View>
          )}
          {showNewBadge && (
            <View className="bg-violet-500 rounded-full px-2 py-0.5">
              <Text className="text-white text-xs font-bold">NEW</Text>
            </View>
          )}
          {showDirtyBadge && (
            <View className={`rounded-full w-2.5 h-2.5 ${isSyncing ? 'bg-blue-400' : 'bg-orange-400'}`} />
          )}
        </View>
      </View>

      {/* Location */}
      {!!workOrder.location && (
        <Text className="text-muted-foreground text-xs mb-2" numberOfLines={1}>
          {'\u{1F4CD}'} {workOrder.location}
        </Text>
      )}

      {/* Footer row */}
      <View className="flex-row items-center justify-between mt-1">
        <View className={`rounded-full px-2.5 py-1 ${statusBg(workOrder.status)}`}>
          <Text className={`text-xs font-semibold ${statusText(workOrder.status)}`}>
            {statusLabel(workOrder.status)}
          </Text>
        </View>

        <View style={styles.footerRight}>
          <Text
            className="text-xs text-muted-foreground"
            style={{ minWidth: 68, textAlign: 'right', includeFontPadding: false, lineHeight: 16 }}
          >
            {priorityDot(workOrder.priority)} {workOrder.priority}
          </Text>
          <Text
            className="text-xs text-muted-foreground"
            style={{ includeFontPadding: false, lineHeight: 16 }}
          >
            {timeAgo(workOrder.updatedAt)}
          </Text>
        </View>
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  listItem: {
    marginHorizontal: 16,
    marginBottom: 12,
    flex: undefined,
  },
  listItemNoMargin: {
    marginBottom: 12,
    flex: undefined,
  },
  gridItem: {
    flex: 1,
    marginBottom: 12,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 0,
  },
  footerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
});
