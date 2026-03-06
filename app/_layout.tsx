import React, { useEffect } from 'react';
import { Stack, useRouter, useSegments } from 'expo-router';
import { ThemeProvider } from '@/components/ThemeProvider';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { View, ActivityIndicator } from 'react-native';
import { AuthProvider, useAuth } from '../src/context/AuthContext';
import { getDatabase } from '../src/db/database';
import { syncEngine } from '../src/sync/syncEngine';
import { ErrorBoundary } from '../src/components/ErrorBoundary';
import '@/global.css';


function AppContent() {
  const { session, loading } = useAuth();
  const router = useRouter();
  const segments = useSegments();

  useEffect(() => {
    getDatabase().then(() => syncEngine.start());
    return () => syncEngine.stop();
  }, []);

  useEffect(() => {
    if (loading) return;

    const inProtectedArea =
      segments[0] === '(tabs)' ||
      segments[0] === 'create-order' ||
      segments[0] === 'order-details';

    if (!session && inProtectedArea) {
      router.replace('/login');
    } else if (session && (segments[0] === 'login' || segments[0] === undefined)) {
      router.replace('/(tabs)');
    }
  }, [session, loading, segments, router]);

  if (loading) {
    return (
      <View className="flex-1 items-center justify-center bg-background">
        <ActivityIndicator size="large" color="#22c55e" />
      </View>
    );
  }

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="login" />
      <Stack.Screen name="(tabs)" />
      <Stack.Screen
        name="create-order"
        options={{ presentation: 'modal', animation: 'slide_from_bottom' }}
      />
      <Stack.Screen name="order-details" />
    </Stack>
  );
}


export default function RootLayout() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <ThemeProvider>
          <SafeAreaProvider>
            <AppContent />
          </SafeAreaProvider>
        </ThemeProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}