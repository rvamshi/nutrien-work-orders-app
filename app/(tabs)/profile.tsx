import React from 'react';
import { View, Text, ScrollView, TouchableOpacity, Alert, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../../src/context/AuthContext';
import { OfflineBanner } from '../../src/components/OfflineBanner';
import { formatDisplayDate } from '../../src/utils/dateUtils';
import { useResponsive } from '../../src/utils/responsive';

export default function ProfileScreen() {
  const { session, logout } = useAuth();
  const { isTablet, hp, maxContentWidth } = useResponsive();

  if (!session) return null;

  const initials = session.displayName
    .split(' ')
    .map((n) => n[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const handleLogout = () => {
    Alert.alert('Sign Out', 'Are you sure you want to sign out?', [
      { text: 'Cancel',   style: 'cancel'      },
      { text: 'Sign Out', style: 'destructive', onPress: logout },
    ]);
  };

  const roleColorBg = {
    Technician: 'bg-blue-100 dark:bg-blue-900/40',
    Supervisor: 'bg-violet-100 dark:bg-violet-900/40',
    Admin:      'bg-rose-100 dark:bg-rose-900/40',
  }[session.role] ?? 'bg-stone-100 dark:bg-stone-800';

  const roleColorText = {
    Technician: 'text-blue-700 dark:text-blue-300',
    Supervisor: 'text-violet-700 dark:text-violet-300',
    Admin:      'text-rose-700 dark:text-rose-300',
  }[session.role] ?? 'text-stone-600';

  const avatarSize = isTablet ? 120 : 96;
  const nameFontSize = isTablet ? 28 : 22;

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['bottom', 'left', 'right']}>
      <OfflineBanner />
      <ScrollView
        className="flex-1"
        contentContainerStyle={styles.scrollContent}
      >
        <View style={{ alignItems: 'center' }}>
          <View style={{ width: '100%', maxWidth: maxContentWidth, paddingHorizontal: hp }}>

            <View style={[styles.avatarSection, { paddingTop: isTablet ? 40 : 28 }]}>
              <View style={[
                styles.avatarCircle,
                {
                  width: avatarSize, height: avatarSize,
                  borderRadius: avatarSize / 2,
                  marginBottom: isTablet ? 20 : 14,
                },
              ]}>
                <Text style={[styles.avatarText, { fontSize: isTablet ? 44 : 34 }]}>
                  {initials}
                </Text>
              </View>
              <Text
                style={{ fontSize: nameFontSize, fontWeight: '700' }}
                className="text-foreground"
              >
                {session.displayName}
              </Text>
              <Text className="text-muted-foreground text-sm mt-0.5">
                @{session.username}
              </Text>
              <View className={`mt-3 px-4 py-1.5 rounded-full ${roleColorBg}`}>
                <Text className={`text-xs font-semibold ${roleColorText}`}>
                  {session.role}
                </Text>
              </View>
            </View>

            <View style={{ gap: 10, marginTop: 4 }}>
              <InfoRow label="User ID"      value={session.userId}                    isTablet={isTablet} />
              <InfoRow label="Username"     value={session.username}                  isTablet={isTablet} />
              <InfoRow label="Display Name" value={session.displayName}               isTablet={isTablet} />
              <InfoRow label="Role"         value={session.role}                      isTablet={isTablet} />
              <InfoRow label="Last Login"   value={formatDisplayDate(session.loggedInAt)} isTablet={isTablet} />
            </View>

            <View style={{ marginTop: isTablet ? 36 : 24 }}>
              <TouchableOpacity
                onPress={handleLogout}
                className="rounded-2xl items-center"
                style={{ paddingVertical: isTablet ? 18 : 15, backgroundColor: '#166634' }}
                activeOpacity={0.8}
              >
                <Text
                  className="text-white font-bold"
                  style={{ fontSize: isTablet ? 17 : 15 }}
                >
                  Sign Out
                </Text>
              </TouchableOpacity>
            </View>

            <Text className="text-muted-foreground text-xs text-center" style={{ marginTop: 24, marginBottom: 8 }}>
              Nutrien WorkOrder · Field service management
            </Text>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function InfoRow({ label, value, isTablet }: { label: string; value: string; isTablet: boolean }) {
  return (
    <View className="bg-card border border-border rounded-xl px-4 flex-row items-center justify-between"
      style={{ paddingVertical: isTablet ? 14 : 12 }}>
      <Text className="text-muted-foreground" style={{ fontSize: isTablet ? 15 : 13 }}>
        {label}
      </Text>
      <Text
        className="text-foreground font-medium"
        style={{ fontSize: isTablet ? 15 : 13, maxWidth: '60%' }}
        numberOfLines={1}
      >
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    paddingBottom: 48,
  },
  avatarSection: {
    alignItems: 'center',
    paddingBottom: 24,
  },
  avatarCircle: {
    backgroundColor: '#166634',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#166634',
    shadowOpacity: 0.4,
    shadowRadius: 14,
    elevation: 6,
  },
  avatarText: {
    color: '#ffffff',
    fontWeight: '700',
  },
});
