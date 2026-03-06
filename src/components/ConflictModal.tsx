import React from 'react';
import { View, Text, Modal, TouchableOpacity, StyleSheet } from 'react-native';
import { type WorkOrder } from '../models/types';
import { MAX_CONTENT_WIDTH, IS_TABLET } from '../utils/responsive';

interface ConflictModalProps {
  workOrder: WorkOrder | null;
  visible: boolean;
  onKeepLocal: () => void;
  onAcceptServer: () => void;
  onDismiss: () => void;
}

export function ConflictModal({
  workOrder, visible, onKeepLocal, onAcceptServer, onDismiss,
}: ConflictModalProps) {
  if (!workOrder) return null;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onDismiss}>
      <View style={styles.overlay}>
        <View style={styles.card} className="bg-card border border-border rounded-2xl">
          {/* Header */}
          <View style={styles.header}>
            <Text style={styles.headerIcon}>⚠️</Text>
            <Text className="text-foreground font-bold flex-1" style={styles.headerTitle}>
              Sync Conflict
            </Text>
          </View>

          <Text className="text-muted-foreground leading-5" style={styles.body}>
            This work order was modified both locally and on the server at the same
            time. Choose which version to keep:
          </Text>

          <Text className="text-foreground font-semibold" style={styles.woLabel}>
            Work Order
          </Text>
          <Text className="text-muted-foreground" style={styles.woTitle}>
            {workOrder.title}
          </Text>

          {/* Actions */}
          <TouchableOpacity
            onPress={onKeepLocal}
            style={[styles.btn, styles.btnGreen]}
          >
            <Text style={styles.btnText}>Keep My Local Changes</Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={onAcceptServer}
            style={[styles.btn, styles.btnBlue]}
          >
            <Text style={styles.btnText}>Accept Server Version</Text>
          </TouchableOpacity>

          <TouchableOpacity onPress={onDismiss} style={styles.dismiss}>
            <Text className="text-muted-foreground" style={styles.dismissText}>
              Decide Later
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: IS_TABLET ? 0 : 24,
  },
  card: {
    width: '100%',
    maxWidth: MAX_CONTENT_WIDTH,
    padding: IS_TABLET ? 28 : 24,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 12,
  },
  headerIcon: { fontSize: IS_TABLET ? 28 : 22 },
  headerTitle: { fontSize: IS_TABLET ? 20 : 17 },
  body: {
    fontSize: IS_TABLET ? 15 : 13,
    marginBottom: IS_TABLET ? 20 : 16,
  },
  woLabel: {
    fontSize: IS_TABLET ? 15 : 13,
    marginBottom: 4,
  },
  woTitle: {
    fontSize: IS_TABLET ? 13 : 12,
    marginBottom: IS_TABLET ? 20 : 16,
  },
  btn: {
    borderRadius: 12,
    paddingVertical: IS_TABLET ? 16 : 13,
    alignItems: 'center',
    marginBottom: 10,
  },
  btnGreen: { backgroundColor: '#166634' },
  btnBlue: { backgroundColor: '#3b82f6' },
  btnText: {
    color: '#ffffff',
    fontWeight: '600',
    fontSize: IS_TABLET ? 16 : 14,
  },
  dismiss: {
    alignItems: 'center',
    paddingVertical: IS_TABLET ? 12 : 8,
  },
  dismissText: { fontSize: IS_TABLET ? 15 : 13 },
});
