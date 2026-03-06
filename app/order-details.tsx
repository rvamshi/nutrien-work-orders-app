import React, { useState, useCallback } from 'react';
import {
  View, Text, ScrollView, TextInput, TouchableOpacity,
  Alert, ActivityIndicator, KeyboardAvoidingView, Platform, StyleSheet, useColorScheme, Modal,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowLeft, Trash2 } from 'lucide-react-native';
import { cssInterop } from 'nativewind';
import { useWorkOrder, useAuditLogs } from '../src/hooks/useWorkOrders';
import { WorkOrderRepository } from '../src/repositories/workOrderRepository';
import { AuditLogList } from '../src/components/AuditLogList';
import { ConflictModal } from '../src/components/ConflictModal';
import { useAuth } from '../src/context/AuthContext';
import { OfflineBanner } from '../src/components/OfflineBanner';
import { useResponsive } from '../src/utils/responsive';
import { syncEngine } from '../src/sync/syncEngine';
import { useSyncStatus } from '../src/hooks/useSyncStatus';
import { type WorkOrderStatus, type WorkOrderPriority } from '../src/models/types';
import { formatDisplayDate, timeAgo } from '../src/utils/dateUtils';

cssInterop(ArrowLeft, { className: { target: 'style', nativeStyleToProp: { color: true } } });
cssInterop(Trash2,    { className: { target: 'style', nativeStyleToProp: { color: true } } });

const STATUSES:   WorkOrderStatus[]   = ['PENDING', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'];
const PRIORITIES: WorkOrderPriority[] = ['LOW', 'MEDIUM', 'HIGH'];

function statusColor(s: WorkOrderStatus) {
  return {
    PENDING:     'bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400',
    IN_PROGRESS: 'bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-400',
    COMPLETED:   'bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400',
    CANCELLED:   'bg-stone-100 dark:bg-stone-800 text-stone-500 dark:text-stone-400',
  }[s] ?? '';
}

export default function OrderDetailsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router  = useRouter();
  const { session } = useAuth();
  const { isTablet, hp, maxContentWidth } = useResponsive();

  const { workOrder, loading, error: loadError, refresh, hasServerUpdate, applyServerUpdate, dismissServerUpdate } = useWorkOrder(id ?? '');
  const { logs, loading: logsLoading }  = useAuditLogs(id ?? '');
  const { isOnline, isSyncing } = useSyncStatus();

  const [editing,              setEditing]              = useState(false);
  const [saving,               setSaving]               = useState(false);
  const [conflictModalVisible, setConflictModalVisible] = useState(false);
  const [deleteModalVisible,   setDeleteModalVisible]   = useState(false);
  const [deleteReason,         setDeleteReason]         = useState('');

  const [title,       setTitle]       = useState('');
  const [description, setDescription] = useState('');
  const [notes,       setNotes]       = useState('');
  const [location,    setLocation]    = useState('');
  const [assignedTo,  setAssignedTo]  = useState('');
  const [priority,    setPriority]    = useState<WorkOrderPriority>('MEDIUM');
  const [status,      setStatus]      = useState<WorkOrderStatus>('PENDING');

  const startEditing = useCallback(() => {
    if (!workOrder) return;
    setTitle(workOrder.title);
    setDescription(workOrder.description);
    setNotes(workOrder.notes);
    setLocation(workOrder.location);
    setAssignedTo(workOrder.assignedTo);
    setPriority(workOrder.priority);
    setStatus(workOrder.status);
    setEditing(true);
  }, [workOrder]);

  const handleCancelEdit = useCallback(() => {
    setEditing(false);
  }, []);

  const handleSave = async () => {
    if (!workOrder || !session) return;
    if (!title.trim()) { Alert.alert('Validation', 'Title is required.'); return; }
    setSaving(true);
    try {
      await WorkOrderRepository.update(
        workOrder.id,
        { title: title.trim(), description, notes, location, assignedTo, priority, status },
        session.userId,
        session.username,
      );
      syncEngine.notifyQueued();
      setEditing(false);
      refresh();
    } catch (e: any) {
      Alert.alert('Error', e.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = () => {
    if (!workOrder || !session) return;
    setDeleteReason('');
    setDeleteModalVisible(true);
  };

  const handleDeleteConfirm = async () => {
    if (!workOrder || !session) return;
    setDeleteModalVisible(false);
    await WorkOrderRepository.softDelete(workOrder.id, session.userId, session.username, deleteReason.trim());
    syncEngine.notifyQueued();
    router.back();
  };

  const handleResolveConflict = async (resolution: 'KEEP_LOCAL' | 'ACCEPT_SERVER') => {
    if (!workOrder || !session) return;
    await WorkOrderRepository.resolveConflict(
      workOrder.id, resolution, session.userId, session.username,
    );
    setConflictModalVisible(false);
    refresh();
  };

  if (loadError) {
    return (
      <SafeAreaView className="flex-1 bg-background items-center justify-center p-6" edges={['top', 'bottom', 'left', 'right']}>
        <Text style={{ fontSize: 48, marginBottom: 16 }}>⚠️</Text>
        <Text className="text-foreground font-bold text-lg mb-2">Failed to load</Text>
        <Text className="text-muted-foreground text-sm text-center mb-6">{loadError}</Text>
        <TouchableOpacity onPress={refresh} className="rounded-xl px-6 py-3" style={{ backgroundColor: '#166634' }}>
          <Text className="text-white font-bold">Try again</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  if (loading || !workOrder) {
    return (
      <View className="flex-1 bg-background items-center justify-center">
        <ActivityIndicator size="large" color="#22c55e" />
      </View>
    );
  }

  const inputStyle = {
    paddingVertical: isTablet ? 14 : 11,
    fontSize:        isTablet ? 16 : 14,
  };

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top', 'bottom', 'left', 'right']}>
      <OfflineBanner offlineOnly />

      {hasServerUpdate && (
        <ServerUpdateBanner
          editing={editing}
          onApply={applyServerUpdate}
          onDismiss={dismissServerUpdate}
        />
      )}

      <View
        className="flex-row items-center border-b border-border"
        style={{ paddingHorizontal: hp, paddingVertical: isTablet ? 10 : 8, gap: 8 }}
      >
        <TouchableOpacity onPress={() => router.back()} style={{ padding: 4 }}>
          <ArrowLeft size={isTablet ? 22 : 20} color="#78716c" />
        </TouchableOpacity>
        <Text
          className="text-foreground font-bold flex-1"
          style={{ fontSize: isTablet ? 17 : 14 }}
          numberOfLines={1}
        >
          {workOrder.title}
        </Text>
        {editing ? (
          <>
            <TouchableOpacity
              onPress={handleCancelEdit}
              className="bg-stone-100 dark:bg-stone-800 rounded-full"
              style={styles.hdrBtn}
              activeOpacity={0.7}
            >
              <Text className="text-stone-600 dark:text-stone-300" style={styles.hdrBtnText}>
                Cancel
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={handleSave}
              disabled={saving}
              className="rounded-full"
              style={[styles.hdrBtn, { opacity: saving ? 0.7 : 1, backgroundColor: '#166634' }]}
              activeOpacity={0.8}
            >
              {saving
                ? <ActivityIndicator size="small" color="#fff" />
                : <Text className="text-white" style={styles.hdrBtnText}>Save</Text>
              }
            </TouchableOpacity>
          </>
        ) : (
          <>
            <TouchableOpacity
              onPress={startEditing}
              className="bg-stone-100 dark:bg-stone-800 rounded-full"
              style={styles.hdrBtn}
              activeOpacity={0.7}
            >
              <Text className="text-stone-600 dark:text-stone-300" style={styles.hdrBtnText}>
                Edit
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={handleDelete}
              style={{ padding: 8 }}
              activeOpacity={0.7}
              accessibilityLabel="Delete work order"
              accessibilityRole="button"
            >
              <Trash2 size={isTablet ? 20 : 18} color="#ef4444" />
            </TouchableOpacity>
          </>
        )}
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ alignItems: 'center', paddingBottom: 48 }}
          keyboardShouldPersistTaps="handled"
        >
          <View style={{ width: '100%', maxWidth: maxContentWidth, paddingHorizontal: hp, paddingTop: 14, gap: 14 }}>

            {workOrder.hasConflict === 1 && (
              <TouchableOpacity
                onPress={() => setConflictModalVisible(true)}
                className="bg-orange-50 dark:bg-orange-900/30 border border-orange-300 dark:border-orange-700 rounded-2xl flex-row items-center"
                style={{ paddingHorizontal: isTablet ? 20 : 16, paddingVertical: isTablet ? 14 : 11, gap: 10 }}
              >
                <Text style={{ fontSize: isTablet ? 28 : 22 }}>⚠️</Text>
                <View style={{ flex: 1 }}>
                  <Text className="text-orange-700 dark:text-orange-400 font-semibold" style={{ fontSize: isTablet ? 15 : 13 }}>
                    Sync Conflict
                  </Text>
                  <Text className="text-orange-600 dark:text-orange-500" style={{ fontSize: isTablet ? 13 : 11, marginTop: 2 }}>
                    Tap to resolve
                  </Text>
                </View>
              </TouchableOpacity>
            )}

            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {workOrder.isDirty === 1 && (
                <View className={`rounded-full px-3 py-1 ${isSyncing ? 'bg-blue-100 dark:bg-blue-900/40' : 'bg-orange-100 dark:bg-orange-900/40'}`}>
                  <Text
                    className={`font-semibold ${isSyncing ? 'text-blue-600 dark:text-blue-400' : 'text-orange-600 dark:text-orange-400'}`}
                    style={{ fontSize: isTablet ? 13 : 11 }}
                  >
                    {isSyncing
                      ? '⟳ Syncing…'
                      : workOrder.isPersisted ? '● Unsynced changes' : '● Not yet synced'}
                  </Text>
                </View>
              )}
              {!isOnline && workOrder.isDirty === 0 && (
                <View className="bg-green-100 dark:bg-green-900/40 rounded-full px-3 py-1">
                  <Text className="text-green-600 dark:text-green-400 font-semibold" style={{ fontSize: isTablet ? 13 : 11 }}>
                    {workOrder.lastSyncedAt
                      ? `Synced ${timeAgo(workOrder.lastSyncedAt)}`
                      : 'Never synced'}
                  </Text>
                </View>
              )}
            </View>

            <Section label="Status" isTablet={isTablet}>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {STATUSES.map((s) => {
                  const active = editing ? status === s : workOrder.status === s;
                  const colorClasses = statusColor(s).split(' ');
                  return (
                    <TouchableOpacity
                      key={s}
                      onPress={editing ? () => setStatus(s) : undefined}
                      className={`rounded-xl border ${
                        active
                          ? colorClasses.slice(0, 2).join(' ') + ' border-transparent'
                          : 'bg-card border-border'
                      }`}
                      style={{ paddingHorizontal: 14, paddingVertical: isTablet ? 10 : 8 }}
                    >
                      <Text
                        className={`font-semibold ${active ? colorClasses.slice(2).join(' ') : 'text-muted-foreground'}`}
                        style={{ fontSize: isTablet ? 13 : 11 }}
                      >
                        {s.replace('_', ' ')}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </Section>

            <Section label="Title" isTablet={isTablet}>
              {editing ? (
                <TextInput
                  className="bg-card border border-border rounded-xl px-4 text-foreground"
                  style={inputStyle}
                  value={title}
                  onChangeText={setTitle}
                />
              ) : (
                <Text className="text-foreground" style={{ fontSize: isTablet ? 16 : 14 }}>
                  {workOrder.title}
                </Text>
              )}
            </Section>

            <Section label="Description" isTablet={isTablet}>
              {editing ? (
                <TextInput
                  className="bg-card border border-border rounded-xl px-4 py-3 text-foreground"
                  multiline
                  numberOfLines={isTablet ? 5 : 4}
                  style={{ minHeight: isTablet ? 110 : 90, textAlignVertical: 'top', fontSize: isTablet ? 16 : 14 }}
                  value={description}
                  onChangeText={setDescription}
                />
              ) : (
                <Text className="text-foreground leading-5" style={{ fontSize: isTablet ? 15 : 13 }}>
                  {workOrder.description || '\u2014'}
                </Text>
              )}
            </Section>

            <Section label="Notes" isTablet={isTablet}>
              {editing ? (
                <TextInput
                  className="bg-card border border-border rounded-xl px-4 py-3 text-foreground"
                  multiline
                  numberOfLines={isTablet ? 5 : 4}
                  style={{ minHeight: isTablet ? 110 : 90, textAlignVertical: 'top', fontSize: isTablet ? 16 : 14 }}
                  value={notes}
                  onChangeText={setNotes}
                />
              ) : (
                <Text className="text-foreground leading-5" style={{ fontSize: isTablet ? 15 : 13 }}>
                  {workOrder.notes || '\u2014'}
                </Text>
              )}
            </Section>

            <Section label="Priority" isTablet={isTablet}>
              {editing ? (
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  {PRIORITIES.map((p) => (
                    <TouchableOpacity
                      key={p}
                      onPress={() => setPriority(p)}
                      className={`flex-1 rounded-xl border items-center ${
                        priority === p ? 'bg-green-800 border-green-800' : 'bg-card border-border'
                      }`}
                      style={{ paddingVertical: isTablet ? 12 : 10 }}
                    >
                      <Text
                        className={`font-semibold ${priority === p ? 'text-white' : 'text-muted-foreground'}`}
                        style={{ fontSize: isTablet ? 14 : 12 }}
                      >
                        {p}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              ) : (
                <Text className="text-foreground" style={{ fontSize: isTablet ? 15 : 13 }}>
                  {workOrder.priority}
                </Text>
              )}
            </Section>

            <Section label="Location" isTablet={isTablet}>
              {editing ? (
                <TextInput
                  className="bg-card border border-border rounded-xl px-4 text-foreground"
                  style={inputStyle}
                  value={location}
                  onChangeText={setLocation}
                />
              ) : (
                <Text className="text-foreground" style={{ fontSize: isTablet ? 15 : 13 }}>
                  {workOrder.location || '\u2014'}
                </Text>
              )}
            </Section>

            <Section label="Assigned To" isTablet={isTablet}>
              {editing ? (
                <TextInput
                  className="bg-card border border-border rounded-xl px-4 text-foreground"
                  style={inputStyle}
                  autoCapitalize="none"
                  value={assignedTo}
                  onChangeText={setAssignedTo}
                />
              ) : (
                <Text className="text-foreground" style={{ fontSize: isTablet ? 15 : 13 }}>
                  {workOrder.assignedTo || '\u2014'}
                </Text>
              )}
            </Section>

            <Section label="Timestamps" isTablet={isTablet}>
              <View style={isTablet ? styles.timestampsGrid : styles.timestampsStack}>
                <MetaRow label="Created"      value={formatDisplayDate(workOrder.createdAt)}      isTablet={isTablet} />
                <MetaRow label="Updated"      value={formatDisplayDate(workOrder.updatedAt)}      isTablet={isTablet} />
                <MetaRow label="Server Sync"  value={formatDisplayDate(workOrder.serverUpdatedAt)} isTablet={isTablet} />
                {!isOnline ? (
                  <MetaRow label="Last Synced" value={workOrder.lastSyncedAt ? formatDisplayDate(workOrder.lastSyncedAt) : 'Never'} isTablet={isTablet} />
                ) : null}
              </View>
            </Section>

            <Text className="text-foreground font-bold" style={{ fontSize: isTablet ? 17 : 15, marginTop: 8 }}>
              Change History ({logs.length})
            </Text>
            <AuditLogList logs={logs} loading={logsLoading} />

          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      <ConflictModal
        workOrder={workOrder}
        visible={conflictModalVisible}
        onKeepLocal={() => handleResolveConflict('KEEP_LOCAL')}
        onAcceptServer={() => handleResolveConflict('ACCEPT_SERVER')}
        onDismiss={() => setConflictModalVisible(false)}
      />

      <DeleteReasonModal
        visible={deleteModalVisible}
        reason={deleteReason}
        onChangeReason={setDeleteReason}
        onConfirm={handleDeleteConfirm}
        onCancel={() => setDeleteModalVisible(false)}
        isTablet={isTablet}
      />
    </SafeAreaView>
  );
}


function DeleteReasonModal({
  visible, reason, onChangeReason, onConfirm, onCancel, isTablet,
}: {
  visible:        boolean;
  reason:         string;
  onChangeReason: (v: string) => void;
  onConfirm:      () => void;
  onCancel:       () => void;
  isTablet:       boolean;
}) {
  const isDark = useColorScheme() === 'dark';
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onCancel}
    >
      {/* On iOS wrap in KAV so the sheet slides above the keyboard.
          On Android the Modal already handles keyboard avoidance natively,
          and nesting KAV inside a transparent Modal crashes on Android. */}
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={deleteStyles.overlay}>
          <View style={[
            deleteStyles.sheet,
            { backgroundColor: isDark ? '#1c1917' : '#ffffff',
              borderColor:      isDark ? '#44403c' : '#e7e5e4' },
          ]}>
            <View style={deleteStyles.header}>
              <Text style={[deleteStyles.title, { color: isDark ? '#fca5a5' : '#dc2626' }]}>
                Delete Work Order
              </Text>
              <Text style={[deleteStyles.subtitle, { color: isDark ? '#a8a29e' : '#78716c' }]}>
                This will mark the order as deleted and queue it for removal from the server.
              </Text>
            </View>

            <Text style={[deleteStyles.label, { color: isDark ? '#a8a29e' : '#78716c' }]}>
              Reason <Text style={{ color: isDark ? '#6b7280' : '#9ca3af' }}>(optional)</Text>
            </Text>
            <TextInput
              style={[
                deleteStyles.input,
                { backgroundColor: isDark ? '#292524' : '#f5f5f4',
                  borderColor:      isDark ? '#44403c' : '#d6d3d1',
                  color:            isDark ? '#e7e5e4' : '#1c1917',
                  fontSize:         isTablet ? 15 : 13 },
              ]}
              placeholder="e.g. Duplicate order, completed offline…"
              placeholderTextColor={isDark ? '#57534e' : '#a8a29e'}
              value={reason}
              onChangeText={onChangeReason}
              multiline
              numberOfLines={3}
              textAlignVertical="top"
            />

            <View style={deleteStyles.actions}>
              <TouchableOpacity
                onPress={onCancel}
                style={[deleteStyles.btn, { backgroundColor: isDark ? '#292524' : '#f5f5f4' }]}
                activeOpacity={0.7}
              >
                <Text style={[deleteStyles.btnText, { color: isDark ? '#e7e5e4' : '#44403c' }]}>
                  Cancel
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={onConfirm}
                style={[deleteStyles.btn, { backgroundColor: '#dc2626' }]}
                activeOpacity={0.8}
              >
                <Text style={[deleteStyles.btnText, { color: '#ffffff' }]}>Delete</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const deleteStyles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  sheet: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 24,
    gap: 14,
  },
  header: { gap: 6 },
  title:    { fontSize: 17, fontWeight: '700' },
  subtitle: { fontSize: 13, lineHeight: 18 },
  label:    { fontSize: 12, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.5 },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    minHeight: 80,
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  btn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
  },
  btnText: { fontSize: 14, fontWeight: '700' },
});


function ServerUpdateBanner({
  editing, onApply, onDismiss,
}: {
  editing:   boolean;
  onApply:   () => void;
  onDismiss: () => void;
}) {
  const isDark = useColorScheme() === 'dark';
  return (
    <View
      style={[
        bannerStyles.bar,
        {
          backgroundColor:   isDark ? '#1e3a5f' : '#eff6ff',
          borderBottomColor: isDark ? '#2563eb' : '#bfdbfe',
        },
      ]}
    >
      <Text style={{ fontSize: 16 }}>🔄</Text>
      <View style={{ flex: 1 }}>
        <Text style={[bannerStyles.bannerTitle, { color: isDark ? '#93c5fd' : '#1d4ed8' }]}>
          Server update available
        </Text>
        {editing && (
          <Text style={[bannerStyles.bannerSub, { color: isDark ? '#60a5fa' : '#3b82f6' }]}>
            Save or cancel your edits first
          </Text>
        )}
      </View>
      {!editing && (
        <TouchableOpacity onPress={onApply} style={bannerStyles.loadBtn} activeOpacity={0.8}>
          <Text style={bannerStyles.loadBtnText}>Load</Text>
        </TouchableOpacity>
      )}
      <TouchableOpacity
        onPress={onDismiss}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        activeOpacity={0.7}
      >
        <Text style={{ fontSize: 14, fontWeight: '700', color: isDark ? '#93c5fd' : '#1d4ed8' }}>
          ✕
        </Text>
      </TouchableOpacity>
    </View>
  );
}

const bannerStyles = StyleSheet.create({
  bar: {
    flexDirection:     'row',
    alignItems:        'center',
    paddingHorizontal: 16,
    paddingVertical:   10,
    borderBottomWidth: 1,
    gap:               10,
  },
  bannerTitle: { fontSize: 13, fontWeight: '600' },
  bannerSub:   { fontSize: 11, marginTop: 2 },
  loadBtn: {
    backgroundColor:   '#1d4ed8',
    paddingHorizontal: 14,
    paddingVertical:    5,
    borderRadius:       8,
  },
  loadBtnText: { color: '#ffffff', fontSize: 12, fontWeight: '700' },
});

function Section({
  label, children, isTablet,
}: { label: string; children: React.ReactNode; isTablet: boolean }) {
  return (
    <View>
      <Text
        className="text-muted-foreground font-semibold uppercase tracking-wider"
        style={{ fontSize: isTablet ? 12 : 10, marginBottom: isTablet ? 8 : 6 }}
      >
        {label}
      </Text>
      {children}
    </View>
  );
}

function MetaRow({ label, value, isTablet }: { label: string; value: string; isTablet: boolean }) {
  return (
    <View style={isTablet ? styles.metaRowTablet : styles.metaRowPhone}>
      <Text className="text-muted-foreground" style={{ fontSize: isTablet ? 13 : 11 }}>
        {label}
      </Text>
      <Text
        className="text-foreground font-medium"
        style={{ fontSize: isTablet ? 13 : 11, maxWidth: '65%' }}
        numberOfLines={1}
      >
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  timestampsStack: { gap: 4 },
  timestampsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  metaRowPhone: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 2,
  },
  metaRowTablet: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 3,
    flexBasis: '48%',
    flexGrow: 1,
    backgroundColor: 'transparent',
    borderRadius: 8,
  },

  hdrBtn: {
    paddingHorizontal: 16,
    paddingVertical: 7,
  },
  hdrBtnText: {
    fontSize: 13,
    fontWeight: '700',
    includeFontPadding: false,
  },
});
