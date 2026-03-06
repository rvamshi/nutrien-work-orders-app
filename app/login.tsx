import React, { useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, ScrollView,
  KeyboardAvoidingView, Platform, ActivityIndicator, StyleSheet,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../src/context/AuthContext';
import { DEMO_ACCOUNTS } from '../src/auth/demoAccounts';
import { useResponsive } from '../src/utils/responsive';

export default function LoginScreen() {
  const { login } = useAuth();
  const { isTablet, hp, maxContentWidth } = useResponsive();

  const [username,  setUsername]  = useState('');
  const [password,  setPassword]  = useState('');
  const [loading,   setLoading]   = useState(false);
  const [error,     setError]     = useState('');

  const handleLogin = async () => {
    if (!username.trim() || !password) {
      setError('Please enter username and password.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      await login(username.trim(), password);
    } catch (e: any) {
      setError(e.message ?? 'Login failed.');
    } finally {
      setLoading(false);
    }
  };

  const quickFill = (user: (typeof DEMO_ACCOUNTS)[0]) => {
    setUsername(user.username);
    setPassword(user.password);
    setError('');
  };

  const roleIcon = (role: string) =>
    role === 'Supervisor' ? '\u{1F477}' : role === 'Admin' ? '\u2699\uFE0F' : '\u{1F527}';

  const logoSize   = isTablet ? 108 : 80;
  const logoRadius = isTablet ? 30  : 24;
  const logoFont   = isTablet ? 50  : 36;

  return (
    <SafeAreaView className="flex-1 bg-background">
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ flexGrow: 1, alignItems: 'center' }}
          keyboardShouldPersistTaps="handled"
        >
          <View style={{ width: '100%', maxWidth: maxContentWidth }}>

            <View style={[styles.heroSection, { paddingHorizontal: hp }]}>
              <View style={{
                width: logoSize, height: logoSize,
                borderRadius: logoRadius,
                backgroundColor: '#166634',
                alignItems: 'center', justifyContent: 'center',
                marginBottom: isTablet ? 24 : 18,
                shadowColor: '#166634', shadowOpacity: 0.45,
                shadowRadius: 14, elevation: 8,
              }}>
                <Text style={{
                  fontSize: logoFont, color: '#ffffff',
                  fontWeight: '900', letterSpacing: -1,
                  includeFontPadding: false,
                }}>N</Text>
              </View>
              <Text
                style={{ fontSize: isTablet ? 36 : 28, fontWeight: '700', letterSpacing: -0.5 }}
                className="text-foreground"
              >
                Nutrien WorkOrder
              </Text>
              <Text className="text-muted-foreground text-sm mt-1">
                Field service management · Nutrien Ag Solutions
              </Text>
            </View>

            <View style={{ paddingHorizontal: hp, gap: 14 }}>
              {!!error && (
                <View className="bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800 rounded-xl px-4 py-3">
                  <Text className="text-red-600 dark:text-red-400 text-sm">{error}</Text>
                </View>
              )}

              <View>
                <Text className="text-foreground font-semibold text-sm mb-1.5">Username</Text>
                <TextInput
                  className="bg-card border border-border rounded-xl px-4 text-foreground"
                  style={{ paddingVertical: isTablet ? 16 : 14, fontSize: isTablet ? 16 : 15 }}
                  placeholder="e.g. john.smith"
                  placeholderTextColor="#a8a29e"
                  autoCapitalize="none"
                  autoCorrect={false}
                  returnKeyType="next"
                  value={username}
                  onChangeText={setUsername}
                />
              </View>

              <View>
                <Text className="text-foreground font-semibold text-sm mb-1.5">Password</Text>
                <TextInput
                  className="bg-card border border-border rounded-xl px-4 text-foreground"
                  style={{ paddingVertical: isTablet ? 16 : 14, fontSize: isTablet ? 16 : 15 }}
                  placeholder="Password"
                  placeholderTextColor="#a8a29e"
                  secureTextEntry
                  returnKeyType="done"
                  value={password}
                  onChangeText={setPassword}
                  onSubmitEditing={handleLogin}
                />
              </View>

              <TouchableOpacity
                onPress={handleLogin}
                disabled={loading}
                className="rounded-xl items-center"
                style={{ paddingVertical: isTablet ? 18 : 16, marginTop: 4, opacity: loading ? 0.7 : 1, backgroundColor: '#166634' }}
              >
                {loading
                  ? <ActivityIndicator color="white" />
                  : <Text className="text-white font-bold tracking-wide" style={{ fontSize: isTablet ? 17 : 15 }}>
                      Sign In
                    </Text>
                }
              </TouchableOpacity>
            </View>

            <View style={{ paddingHorizontal: hp, marginTop: isTablet ? 40 : 28, paddingBottom: isTablet ? 48 : 32 }}>
              <View style={styles.dividerRow}>
                <View className="flex-1 h-px bg-border" />
                <Text className="text-muted-foreground text-xs font-medium uppercase tracking-widest">
                  Demo Accounts
                </Text>
                <View className="flex-1 h-px bg-border" />
              </View>

              <View style={[styles.accountGrid, { gap: 8 }]}>
                {DEMO_ACCOUNTS.map((account) => (
                  <TouchableOpacity
                    key={account.id}
                    onPress={() => quickFill(account)}
                    className="bg-card border border-border rounded-xl px-4 py-3 flex-row items-center justify-between"
                    style={isTablet ? styles.accountItemHalf : styles.accountItemFull}
                    activeOpacity={0.7}
                  >
                    <View className="flex-row items-center" style={{ gap: 10, flex: 1 }}>
                      <View className="w-9 h-9 rounded-full bg-green-100 dark:bg-green-900/40 items-center justify-center flex-shrink-0">
                        <Text style={{ fontSize: 18 }}>{roleIcon(account.role)}</Text>
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text className="text-foreground font-semibold text-sm" numberOfLines={1}>
                          {account.displayName}
                        </Text>
                        <Text className="text-muted-foreground text-xs" numberOfLines={1}>
                          {account.username} \u00B7 {account.role}
                        </Text>
                      </View>
                    </View>
                    <View className="bg-secondary rounded-md px-2 py-1 ml-2 flex-shrink-0">
                      <Text className="text-muted-foreground text-xs font-mono">{account.password}</Text>
                    </View>
                  </TouchableOpacity>
                ))}
              </View>

              <Text className="text-muted-foreground text-xs text-center mt-4">
                Tap any account card to auto-fill credentials
              </Text>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  heroSection: {
    alignItems: 'center',
    paddingTop: 52,
    paddingBottom: 32,
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 16,
  },
  accountGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  accountItemFull: {
    width: '100%',
  },
  accountItemHalf: {
    flexBasis: '49%',
    flexGrow: 1,
  },
});
