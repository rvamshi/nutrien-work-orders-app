import React, { useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, ScrollView,
  KeyboardAvoidingView, Platform, ActivityIndicator, Alert, StyleSheet,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { X } from 'lucide-react-native';
import { cssInterop } from 'nativewind';
import { WorkOrderRepository } from '../src/repositories/workOrderRepository';
import { useAuth } from '../src/context/AuthContext';
import { useResponsive } from '../src/utils/responsive';
import { syncEngine } from '../src/sync/syncEngine';
import { type WorkOrderPriority, type WorkOrderStatus } from '../src/models/types';

cssInterop(X, { className: { target: 'style', nativeStyleToProp: { color: true } } });

const PRIORITIES: WorkOrderPriority[] = ['LOW', 'MEDIUM', 'HIGH'];
const STATUSES:   WorkOrderStatus[]   = ['PENDING', 'IN_PROGRESS'];

export default function CreateOrderScreen() {
  const router = useRouter();
  const { session } = useAuth();
  const { isTablet, hp, maxContentWidth } = useResponsive();

  const [title,       setTitle]       = useState('');
  const [description, setDescription] = useState('');
  const [location,    setLocation]    = useState('');
  const [assignedTo,  setAssignedTo]  = useState(session?.username ?? '');
  const [priority,    setPriority]    = useState<WorkOrderPriority>('MEDIUM');
  const [status,      setStatus]      = useState<WorkOrderStatus>('PENDING');
  const [submitting,  setSubmitting]  = useState(false);

  const handleSubmit = async () => {
    if (!title.trim()) { Alert.alert('Validation', 'Title is required.'); return; }
    if (!session) return;
    setSubmitting(true);
    try {
      await WorkOrderRepository.create(
        { title: title.trim(), description, location, assignedTo, priority, status },
        session.userId,
        session.username,
      );
      syncEngine.notifyQueued();
      router.back();
    } catch (e: any) {
      Alert.alert('Error', e.message ?? 'Could not create work order.');
    } finally {
      setSubmitting(false);
    }
  };

  const inputStyle = {
    paddingVertical:   isTablet ? 16 : 13,
    fontSize:          isTablet ? 16 : 15,
  };

  return (
    <SafeAreaView className="flex-1 bg-background">
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        {/* ── Header ── */}
        <View style={[styles.header, { paddingHorizontal: hp }]}>
          <TouchableOpacity onPress={() => router.back()} style={styles.headerBackBtn}>
            <X size={isTablet ? 24 : 22} color="#78716c" />
          </TouchableOpacity>
          <Text
            className="text-foreground font-bold flex-1"
            style={{ fontSize: isTablet ? 19 : 17 }}
          >
            New Work Order
          </Text>
          <TouchableOpacity
            onPress={handleSubmit}
            disabled={submitting}
            className="rounded-xl"
            style={{
              paddingHorizontal: isTablet ? 20 : 16,
              paddingVertical:   isTablet ? 10 : 8,
              opacity: submitting ? 0.7 : 1,
              backgroundColor: '#166634',
            }}
          >
            {submitting
              ? <ActivityIndicator color="white" size="small" />
              : <Text className="text-white font-semibold" style={{ fontSize: isTablet ? 15 : 13 }}>Create</Text>
            }
          </TouchableOpacity>
        </View>

        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ alignItems: 'center', paddingBottom: 48 }}
          keyboardShouldPersistTaps="handled"
        >
          {/* Centred column */}
          <View style={{ width: '100%', maxWidth: maxContentWidth, paddingHorizontal: hp, paddingTop: 16, gap: 16 }}>

            <FormField label="Title *" isTablet={isTablet}>
              <TextInput
                className="bg-card border border-border rounded-xl px-4 text-foreground"
                style={inputStyle}
                placeholder="e.g. Replace air filter \u2013 Unit 7"
                placeholderTextColor="#a8a29e"
                value={title}
                onChangeText={setTitle}
              />
            </FormField>

            <FormField label="Description" isTablet={isTablet}>
              <TextInput
                className="bg-card border border-border rounded-xl px-4 py-4 text-foreground"
                placeholder="Describe the work to be done\u2026"
                placeholderTextColor="#a8a29e"
                multiline
                numberOfLines={isTablet ? 5 : 4}
                style={{ minHeight: isTablet ? 120 : 96, textAlignVertical: 'top', fontSize: isTablet ? 16 : 15 }}
                value={description}
                onChangeText={setDescription}
              />
            </FormField>

            <FormField label="Location" isTablet={isTablet}>
              <TextInput
                className="bg-card border border-border rounded-xl px-4 text-foreground"
                style={inputStyle}
                placeholder="e.g. Building A \u2013 Floor 2"
                placeholderTextColor="#a8a29e"
                value={location}
                onChangeText={setLocation}
              />
            </FormField>

            <FormField label="Assigned To" isTablet={isTablet}>
              <TextInput
                className="bg-card border border-border rounded-xl px-4 text-foreground"
                style={inputStyle}
                placeholder="Username"
                placeholderTextColor="#a8a29e"
                autoCapitalize="none"
                value={assignedTo}
                onChangeText={setAssignedTo}
              />
            </FormField>

            {/* Priority — always row, grows on tablet */}
            <FormField label="Priority" isTablet={isTablet}>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {PRIORITIES.map((p) => (
                  <TouchableOpacity
                    key={p}
                    onPress={() => setPriority(p)}
                    className={`flex-1 rounded-xl border items-center ${
                      priority === p ? 'bg-green-800 border-green-800' : 'bg-card border-border'
                    }`}
                    style={{ paddingVertical: isTablet ? 14 : 11 }}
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
            </FormField>

            {/* Initial Status */}
            <FormField label="Initial Status" isTablet={isTablet}>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {STATUSES.map((s) => (
                  <TouchableOpacity
                    key={s}
                    onPress={() => setStatus(s)}
                    className={`flex-1 rounded-xl border items-center ${
                      status === s ? 'bg-green-800 border-green-800' : 'bg-card border-border'
                    }`}
                    style={{ paddingVertical: isTablet ? 14 : 11 }}
                  >
                    <Text
                      className={`font-semibold ${status === s ? 'text-white' : 'text-muted-foreground'}`}
                      style={{ fontSize: isTablet ? 14 : 12 }}
                    >
                      {s.replace('_', ' ')}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </FormField>

          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function FormField({
  label, children, isTablet,
}: { label: string; children: React.ReactNode; isTablet: boolean }) {
  return (
    <View>
      <Text
        className="text-foreground font-semibold"
        style={{ fontSize: isTablet ? 15 : 13, marginBottom: isTablet ? 8 : 6 }}
      >
        {label}
      </Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'transparent', // overridden by className border-border
    gap: 8,
  },
  headerBackBtn: {
    padding: 6,
    marginRight: 2,
  },
});
