import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useColorScheme } from 'nativewind';
import { useSyncStatus } from '../hooks/useSyncStatus';
import { IS_TABLET } from '../utils/responsive';

interface OfflineBannerProps {
  offlineOnly?: boolean;
}

export function OfflineBanner({ offlineOnly = false }: OfflineBannerProps) {
  const { isOnline, isSyncing, pendingCount, lastError } = useSyncStatus();
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === 'dark';

  if (!isOnline) {
    return (
      <View style={[styles.base, isDark ? styles.offlineDark : styles.offlineLight]}>
        <Text style={[styles.text, { color: isDark ? '#fcd34d' : '#92400e' }]}>
          📡{'  '}Offline — changes are saved locally
        </Text>
      </View>
    );
  }

  if (offlineOnly) return null;

  if (isSyncing) {
    return (
      <View style={[styles.base, isDark ? styles.syncingDark : styles.syncingLight]}>
        <Text style={[styles.text, { color: isDark ? '#93c5fd' : '#1e40af' }]}>
          ↻{'  '}Syncing changes…
        </Text>
      </View>
    );
  }

  if (lastError) {
    return (
      <View style={[styles.base, isDark ? styles.errorDark : styles.errorLight]}>
        <Text style={[styles.text, { color: isDark ? '#fca5a5' : '#9f1239' }]} numberOfLines={1}>
          ⚠{'  '}Sync error — {lastError}
        </Text>
      </View>
    );
  }

  if (pendingCount > 0) {
    return (
      <View style={[styles.base, isDark ? styles.pendingDark : styles.pendingLight]}>
        <Text style={[styles.text, { color: isDark ? '#fdba74' : '#9a3412' }]}>
          ⏳{'  '}{pendingCount} change{pendingCount !== 1 ? 's' : ''} pending sync
        </Text>
      </View>
    );
  }

  return null;
}

const styles = StyleSheet.create({
  base: {
    paddingHorizontal: IS_TABLET ? 24 : 16,
    paddingVertical: IS_TABLET ? 9 : 7,
    borderBottomWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: {
    fontWeight: '600',
    fontSize: IS_TABLET ? 13 : 12,
    includeFontPadding: false,
    letterSpacing: 0.2,
  },
  // Light mode
  offlineLight:  { backgroundColor: '#fffbeb', borderBottomColor: '#fde68a' },
  syncingLight:  { backgroundColor: '#eff6ff', borderBottomColor: '#bfdbfe' },
  errorLight:    { backgroundColor: '#fff1f2', borderBottomColor: '#fecdd3' },
  pendingLight:  { backgroundColor: '#fff7ed', borderBottomColor: '#fed7aa' },
  // Dark mode
  offlineDark:   { backgroundColor: 'rgba(120, 53, 15, 0.30)', borderBottomColor: '#78350f' },
  syncingDark:   { backgroundColor: 'rgba(37,  99, 235, 0.20)', borderBottomColor: '#1d4ed8' },
  errorDark:     { backgroundColor: 'rgba(127, 29, 29, 0.30)', borderBottomColor: '#7f1d1d' },
  pendingDark:   { backgroundColor: 'rgba(154, 52, 18, 0.25)', borderBottomColor: '#9a3412' },
});
