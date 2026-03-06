import React, { useState } from 'react';
import {
  View, Text, FlatList, ScrollView, TouchableOpacity,
  TextInput, RefreshControl, ActivityIndicator, StyleSheet, useColorScheme,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Plus, Search } from 'lucide-react-native';
import { cssInterop } from 'nativewind';
import { useWorkOrdersPaged, useSyncStats, useStatusCounts, useDebounce } from '../../src/hooks/useWorkOrders';
import { WorkOrderCard } from '../../src/components/WorkOrderCard';
import { ErrorBoundary, InlineError } from '../../src/components/ErrorBoundary';
import { OfflineBanner } from '../../src/components/OfflineBanner';
import { useResponsive } from '../../src/utils/responsive';
import { useSyncStatus } from '../../src/hooks/useSyncStatus';
import { syncEngine } from '../../src/sync/syncEngine';
import { type WorkOrder, type WorkOrderStatus } from '../../src/models/types';

cssInterop(Plus,   { className: { target: 'style', nativeStyleToProp: { color: true } } });
cssInterop(Search, { className: { target: 'style', nativeStyleToProp: { color: true } } });

const STATUS_FILTERS: Array<{ key: WorkOrderStatus | 'ALL'; label: string }> = [
  { key: 'ALL',         label: 'All'       },
  { key: 'PENDING',     label: 'Pending'   },
  { key: 'IN_PROGRESS', label: 'In Progress' },
  { key: 'COMPLETED',   label: 'Completed' },
  { key: 'CANCELLED',   label: 'Cancelled' },
];

export default function WorkOrdersListScreen() {
  const router = useRouter();
  const { isTablet, hp, numColumns } = useResponsive();
  const { isSyncing, isOnline, lastError: syncError } = useSyncStatus();

  const [search,       setSearch]       = useState('');
  const [statusFilter, setStatusFilter] = useState<WorkOrderStatus | 'ALL'>('ALL');

  const debouncedSearch = useDebounce(search, 300);

  const {
    workOrders,
    loading,
    refreshing,
    error:       loadError,
    refresh,
    loadMore,
    loadingMore,
  } = useWorkOrdersPaged({ status: statusFilter, search: debouncedSearch });

  const { unsyncedCount, conflictCount } = useSyncStats();
  const statusCounts = useStatusCounts();

  const fabSize = isTablet ? 62 : 56;

  return (
    <ErrorBoundary>
      <SafeAreaView className="flex-1 bg-background" edges={['bottom', 'left', 'right']}>

        <View style={{ flexShrink: 0 }}>

          <OfflineBanner offlineOnly />

          {loadError ? (
            <InlineError message={loadError} onRetry={refresh} />
          ) : null}

          {syncError && !loadError ? (
            <InlineError
              message={`Sync error: ${syncError}`}
              onRetry={() => syncEngine.triggerSync()}
            />
          ) : null}

          <View style={{ paddingHorizontal: hp, paddingTop: 12, paddingBottom: 8 }}>
            <View className="flex-row items-center bg-card border border-border rounded-xl px-3">
              <Search size={16} color="#a8a29e" />
              <TextInput
                className="flex-1 text-foreground text-sm py-3 pl-2"
                style={{ fontSize: isTablet ? 15 : 13 }}
                placeholder="Search by title, location, assignee\u2026"
                placeholderTextColor="#a8a29e"
                value={search}
                onChangeText={setSearch}
              />
            </View>
          </View>

          <FilterChips
            filters={STATUS_FILTERS}
            selected={statusFilter}
            onSelect={setStatusFilter}
            isTablet={isTablet}
            hp={hp}
            countMap={statusCounts}
          />

          <SyncSummaryBar
            unsyncedCount={unsyncedCount}
            conflictCount={conflictCount}
            isSyncing={isSyncing}
            isOnline={isOnline}
            hp={hp}
            isTablet={isTablet}
            onSyncNow={() => syncEngine.triggerSync()}
          />

        </View>

        {loading && workOrders.length === 0 ? (
          <View className="flex-1 items-center justify-center">
            <ActivityIndicator size="large" color="#22c55e" />
            <Text className="text-muted-foreground text-sm mt-3">Loading work orders…</Text>
          </View>
        ) : (
          <FlatList
            key={numColumns}
            style={{ flex: 1 }}
            data={workOrders}
            keyExtractor={(item: WorkOrder) => item.id}
            numColumns={numColumns}
            columnWrapperStyle={
              numColumns > 1
                ? { paddingHorizontal: hp - 4, gap: 10 }
                : undefined
            }
            renderItem={({ item }: { item: WorkOrder }) => (
              <WorkOrderCard
                workOrder={item}
                inGrid={numColumns > 1}
                isSyncing={isSyncing}
                onPress={() =>
                  router.push({ pathname: '/order-details', params: { id: item.id } })
                }
              />
            )}
            refreshControl={
              <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor="#22c55e" />
            }
            maintainVisibleContentPosition={{ minIndexForVisible: 0 }}
            onEndReached={loadMore}
            onEndReachedThreshold={0.4}
            ListFooterComponent={
              loadingMore ? (
                <View style={{ paddingVertical: 16, alignItems: 'center' }}>
                  <ActivityIndicator size="small" color="#22c55e" />
                </View>
              ) : null
            }
            contentContainerStyle={{
              paddingTop: 4,
              paddingBottom: isTablet ? 130 : 100,
              paddingHorizontal: numColumns > 1 ? 0 : 0,
            }}
            ListEmptyComponent={
              <View style={styles.emptyContainer}>
                <Text style={{ fontSize: 40 }}>📋</Text>
                <Text className="text-foreground font-semibold text-base mt-3">No work orders</Text>
                <Text className="text-muted-foreground text-sm mt-1">
                  {search ? 'No results for your search.' : 'Tap + to create one.'}
                </Text>
              </View>
            }
          />
        )}

        <TouchableOpacity
          onPress={() => router.push('/create-order')}
          style={[
            styles.fab,
            {
              bottom: isTablet ? 36 : 26,
              right:  isTablet ? 36 : 20,
              width:  fabSize,
              height: fabSize,
              borderRadius: fabSize / 2,
            },
          ]}
          activeOpacity={0.85}
          accessibilityLabel="Create new work order"
          accessibilityRole="button"
        >
          <Plus size={isTablet ? 28 : 26} color="white" />
        </TouchableOpacity>
      </SafeAreaView>
    </ErrorBoundary>
  );
}


function SyncSummaryBar({
  unsyncedCount,
  conflictCount,
  isSyncing,
  isOnline,
  hp,
  isTablet,
  onSyncNow,
}: {
  unsyncedCount: number;
  conflictCount: number;
  isSyncing: boolean;
  isOnline: boolean;
  hp: number;
  isTablet: boolean;
  onSyncNow: () => void;
}) {
  const colorScheme = useColorScheme();
  const isDark = colorScheme === 'dark';

  if (unsyncedCount === 0 && conflictCount === 0) return null;

  const orangePillBg   = isDark ? 'rgba(120, 53, 15, 0.40)' : '#fef3c7';
  const orangePillText = isDark ? '#fbbf24'                  : '#92400e';
  const redPillBg      = isDark ? 'rgba(127, 29, 29, 0.40)' : '#fee2e2';
  const redPillText    = isDark ? '#fca5a5'                  : '#991b1b';

  return (
    <View
      style={[
        summaryStyles.bar,
        {
          marginHorizontal: hp,
          marginBottom: isTablet ? 10 : 8,
          backgroundColor: isDark ? '#1e293b' : '#ffffff',
          borderColor:     isDark ? '#334155' : '#e3e9e4',
        },
      ]}
    >
      <View style={summaryStyles.pills}>
        {unsyncedCount > 0 && (
          <View style={[summaryStyles.pill, { backgroundColor: orangePillBg }]}>
            <Text style={[summaryStyles.pillText, { color: orangePillText }]}>
              ⬆{' '}{unsyncedCount} not synced
            </Text>
          </View>
        )}
        {conflictCount > 0 && (
          <View style={[summaryStyles.pill, { backgroundColor: redPillBg }]}>
            <Text style={[summaryStyles.pillText, { color: redPillText }]}>
              ⚠{' '}{conflictCount} conflict{conflictCount !== 1 ? 's' : ''}
            </Text>
          </View>
        )}
      </View>

      {isOnline && !isSyncing && (
        <TouchableOpacity
          onPress={onSyncNow}
          style={summaryStyles.syncBtn}
          activeOpacity={0.7}
        >
          <Text style={summaryStyles.syncBtnText}>Sync now</Text>
        </TouchableOpacity>
      )}
      {isSyncing && (
        <ActivityIndicator size="small" color="#22c55e" style={{ marginLeft: 8 }} />
      )}
    </View>
  );
}

const summaryStyles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  pills: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
    flexWrap: 'wrap',
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  pillText: {
    fontSize: 11,
    fontWeight: '700',
    includeFontPadding: false,
  },
  syncBtn: {
    marginLeft: 8,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: '#166634',
  },
  syncBtnText: {
    color: '#ffffff',
    fontSize: 11,
    fontWeight: '700',
    includeFontPadding: false,
  },
});


function FilterChips({
  filters, selected, onSelect, isTablet, hp, countMap,
}: {
  filters: typeof STATUS_FILTERS;
  selected: WorkOrderStatus | 'ALL';
  onSelect: (k: WorkOrderStatus | 'ALL') => void;
  isTablet: boolean;
  hp: number;
  countMap: Record<string, number>;
}) {
  const colorScheme = useColorScheme();
  const isDark = colorScheme === 'dark';

  const chipHeight = isTablet ? 36 : 32;
  const fontSize   = isTablet ? 13 : 11;
  const cardBg     = isDark ? '#1c1917' : '#ffffff';
  const borderClr  = isDark ? '#44403c' : '#e7e5e4';

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ paddingHorizontal: hp, gap: 8 }}
      style={{ flexShrink: 0, marginBottom: 8 }}
    >
      {filters.map((item) => {
        const active = selected === item.key;
        const count  = countMap[item.key] ?? 0;
        return (
          <TouchableOpacity
            key={item.key}
            onPress={() => onSelect(item.key)}
            style={[
              chipStyles.chip,
              { height: chipHeight },
              active
                ? { backgroundColor: '#166634', borderColor: '#166634' }
                : { backgroundColor: cardBg,     borderColor: borderClr },
            ]}
            activeOpacity={0.75}
          >
            <Text
              style={[
                chipStyles.label,
                { fontSize },
                active ? { color: '#ffffff' } : { color: isDark ? '#a8a29e' : '#78716c' },
              ]}
            >
              {item.label}
            </Text>

            <View
              style={[
                chipStyles.badge,
                {
                  backgroundColor: active
                    ? 'rgba(255,255,255,0.25)'
                    : isDark ? '#292524' : '#f0ece8',
                },
              ]}
            >
              <Text
                style={[
                  chipStyles.badgeText,
                  { color: active ? '#ffffff' : isDark ? '#a8a29e' : '#78716c' },
                ]}
              >
                {count}
              </Text>
            </View>
          </TouchableOpacity>
        );
      })}
    </ScrollView>
  );
}

const chipStyles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    gap: 5,
    borderRadius: 999,
    borderWidth: 1,
    justifyContent: 'center',
  },
  label: {
    fontWeight: '600',
    includeFontPadding: false,
  },
  badge: {
    borderRadius: 999,
    paddingHorizontal: 5,
    paddingVertical: 1,
    minWidth: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    fontSize: 9,
    fontWeight: '800',
    includeFontPadding: false,
  },
});

const styles = StyleSheet.create({
  emptyContainer: {
    alignItems: 'center',
    paddingVertical: 64,
  },
  fab: {
    position: 'absolute',
    backgroundColor: '#166634',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#166634',
    shadowOpacity: 0.5,
    shadowRadius: 12,
    elevation: 8,
  },
});
