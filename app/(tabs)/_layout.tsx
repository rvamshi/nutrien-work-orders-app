import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Platform, ActivityIndicator } from 'react-native';
import { Tabs, useRouter } from 'expo-router';
import { useColorScheme } from 'nativewind';
import { ClipboardList, RefreshCw, User, ChevronLeft } from 'lucide-react-native';
import { cssInterop } from 'nativewind';
import { useAuth } from '../../src/context/AuthContext';
import { useSyncStatus } from '../../src/hooks/useSyncStatus';
import { ThemeToggle } from '../../components/ThemeToggle';
import { IS_TABLET } from '../../src/utils/responsive';

cssInterop(ClipboardList, { className: { target: 'style', nativeStyleToProp: { color: true } } });
cssInterop(RefreshCw,    { className: { target: 'style', nativeStyleToProp: { color: true } } });
cssInterop(User,         { className: { target: 'style', nativeStyleToProp: { color: true } } });
cssInterop(ChevronLeft,  { className: { target: 'style', nativeStyleToProp: { color: true } } });

const ICON_SIZE   = IS_TABLET ? 26 : 22;
const BTN_SIZE    = IS_TABLET ? 40 : 34;
const BTN_FONT    = IS_TABLET ? 14 : 12;
const BTN_MARGIN  = IS_TABLET ? 20 : 14;
const TAB_HEIGHT  = IS_TABLET ? (Platform.OS === 'ios' ? 78 : 68) : undefined;
const TAB_PADDING_B = IS_TABLET ? 14 : undefined;
const TAB_PADDING_T = IS_TABLET ? 8  : undefined;

const SYNC_SLOT = 22;

function SyncTitleIndicator() {
  const { isSyncing, isOnline, lastError } = useSyncStatus();
  return (
    <View style={{ width: SYNC_SLOT, height: SYNC_SLOT, marginLeft: 6, alignItems: 'center', justifyContent: 'center' }}>
      {isSyncing && (
        <ActivityIndicator size="small" color="#16a34a" />
      )}
      {!isSyncing && !isOnline && (
        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: '#d97706' }} />
      )}
      {!isSyncing && isOnline && !!lastError && (
        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: '#dc2626' }} />
      )}
    </View>
  );
}


function ProfileButton() {
  const router = useRouter();
  const { session } = useAuth();
  if (!session) return null;

  const initials = session.displayName
    .split(' ')
    .map((n) => n[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <TouchableOpacity
      onPress={() => router.push('/(tabs)/profile')}
      style={[styles.profileBtn, { marginRight: BTN_MARGIN }]}
      activeOpacity={0.8}
      accessibilityLabel="Open profile"
      accessibilityRole="button"
    >
      <Text style={[styles.profileBtnText, { fontSize: BTN_FONT }]}>{initials}</Text>
    </TouchableOpacity>
  );
}


const BADGE_SIZE = 16;

function SyncBadge() {
  const { pendingCount, isSyncing, isOnline } = useSyncStatus();

  if (isSyncing) {
    return <View style={[badgeStyles.dot, { backgroundColor: '#3b82f6' }]} />;
  }

  if (pendingCount > 0) {
    const label    = pendingCount > 99 ? '99+' : String(pendingCount);
    const isDouble = pendingCount > 9;
    return (
      <View style={[badgeStyles.badge, isDouble ? badgeStyles.badgeWide : badgeStyles.badgeCircle]}>
        <Text style={badgeStyles.badgeText}>{label}</Text>
      </View>
    );
  }

  if (!isOnline) {
    return <View style={[badgeStyles.dot, { backgroundColor: '#f59e0b' }]} />;
  }

  return null;
}


function ProfileBackButton({ isDark }: { isDark: boolean }) {
  const router = useRouter();
  const color  = isDark ? '#fafaf9' : '#1c1917';
  return (
    <TouchableOpacity
      onPress={() => router.back()}
      style={[styles.backBtn, { marginLeft: BTN_MARGIN - 4 }]}
      activeOpacity={0.7}
      accessibilityLabel="Go back"
      accessibilityRole="button"
    >
      <ChevronLeft size={IS_TABLET ? 26 : 22} color={color} />
    </TouchableOpacity>
  );
}


export default function TabsLayout() {
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === 'dark';

  return (
    <Tabs
      initialRouteName="index"
      screenOptions={{
        headerShown: true,
        headerStyle:      { backgroundColor: isDark ? '#1c1917' : '#fffbfa' },
        headerTintColor:  isDark ? '#fafaf9' : '#1c1917',
        headerTitleStyle: { fontWeight: '700', fontSize: IS_TABLET ? 19 : 17 },
        headerRight: () => (
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <View style={{ marginRight: 10, padding: 6 }}>
              <ThemeToggle />
            </View>
            <ProfileButton />
          </View>
        ),
        tabBarStyle: {
          backgroundColor: isDark ? '#1c1917' : '#fffbfa',
          borderTopColor:  isDark ? '#44403c' : '#f5ebe9',
          height:       TAB_HEIGHT,
          paddingBottom: TAB_PADDING_B,
          paddingTop:    TAB_PADDING_T,
        },
        tabBarActiveTintColor:   '#166634',
        tabBarInactiveTintColor: isDark ? '#a8a29e' : '#78716c',
        tabBarLabelStyle: {
          fontSize:   IS_TABLET ? 13 : 11,
          fontWeight: '600',
          marginTop:  IS_TABLET ? -2 : 0,
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          tabBarLabel: 'Work Orders',
          tabBarIcon: ({ color }) => (
            <View>
              <ClipboardList color={color} size={ICON_SIZE} />
              <SyncBadge />
            </View>
          ),
          headerTitle: ({ tintColor }) => (
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text style={{ fontWeight: '700', fontSize: IS_TABLET ? 19 : 17, color: tintColor }}>Work Orders</Text>
              <SyncTitleIndicator />
            </View>
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Profile',
          tabBarIcon: ({ color }) => <User color={color} size={ICON_SIZE} />,
          headerLeft: () => <ProfileBackButton isDark={isDark} />,
        }}
      />
    </Tabs>
  );
}

const badgeStyles = StyleSheet.create({
  dot: {
    position: 'absolute',
    top: -2,
    right: -2,
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  badge: {
    position: 'absolute',
    top: -6,
    right: -10,
    height: BADGE_SIZE,
    borderRadius: BADGE_SIZE / 2,
    backgroundColor: '#166634',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  badgeCircle: {
    width: BADGE_SIZE,
  },
  badgeWide: {
    paddingHorizontal: 4,
    minWidth: BADGE_SIZE,
  },
  badgeText: {
    color: '#ffffff',
    fontSize: 9,
    fontWeight: '800',
    includeFontPadding: false,
    lineHeight: BADGE_SIZE - 2,
  },
});

const styles = StyleSheet.create({
  backBtn: {
    padding: 6,
  },
  profileBtn: {
    width: BTN_SIZE,
    height: BTN_SIZE,
    borderRadius: BTN_SIZE / 2,
    backgroundColor: '#166634',
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileBtnText: {
    color: '#ffffff',
    fontWeight: '700',
  },
});
