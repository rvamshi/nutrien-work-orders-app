import React from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  useColorScheme,
} from 'react-native';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  fallback?: (retry: () => void, error: Error) => React.ReactNode;
  onError?: (error: Error, info: React.ErrorInfo) => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}


export class ErrorBoundary extends React.Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('[ErrorBoundary] Uncaught render error:', error.message);
    console.error('[ErrorBoundary] Component stack:', info.componentStack);
    this.props.onError?.(error, info);
  }

  handleRetry = (): void => {
    this.setState({ hasError: false, error: null });
  };

  render() {
    if (this.state.hasError && this.state.error) {
      if (this.props.fallback) {
        return this.props.fallback(this.handleRetry, this.state.error);
      }
      return (
        <ErrorFallback
          message={this.state.error.message}
          onRetry={this.handleRetry}
        />
      );
    }
    return this.props.children;
  }
}

function ErrorFallback({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  const isDark = useColorScheme() === 'dark';

  return (
    <View
      style={[
        fallbackStyles.container,
        { backgroundColor: isDark ? '#1c1917' : '#fafaf9' },
      ]}
    >
      <Text style={fallbackStyles.emoji}>⚠️</Text>
      <Text
        style={[
          fallbackStyles.title,
          { color: isDark ? '#fafaf9' : '#1c1917' },
        ]}
      >
        Something went wrong
      </Text>
      <Text
        style={[
          fallbackStyles.message,
          { color: isDark ? '#a8a29e' : '#78716c' },
        ]}
        numberOfLines={5}
      >
        {message || 'An unexpected error occurred.'}
      </Text>
      <TouchableOpacity
        style={fallbackStyles.button}
        onPress={onRetry}
        activeOpacity={0.8}
        accessibilityRole="button"
        accessibilityLabel="Retry"
      >
        <Text style={fallbackStyles.buttonText}>Try again</Text>
      </TouchableOpacity>
    </View>
  );
}


export function InlineError({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  const isDark = useColorScheme() === 'dark';
  return (
    <View
      style={[
        inlineStyles.container,
        { backgroundColor: isDark ? '#450a0a' : '#fee2e2' },
      ]}
    >
      <Text
        style={[inlineStyles.text, { color: isDark ? '#fca5a5' : '#b91c1c' }]}
        numberOfLines={2}
      >
        ⚠ {message}
      </Text>
      <TouchableOpacity onPress={onRetry} activeOpacity={0.7}>
        <Text style={inlineStyles.retry}>Retry</Text>
      </TouchableOpacity>
    </View>
  );
}


const fallbackStyles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
  },
  emoji: {
    fontSize: 52,
    marginBottom: 16,
  },
  title: {
    fontSize: 19,
    fontWeight: '700',
    marginBottom: 10,
    textAlign: 'center',
  },
  message: {
    fontSize: 13,
    lineHeight: 20,
    textAlign: 'center',
    marginBottom: 28,
  },
  button: {
    paddingHorizontal: 28,
    paddingVertical: 13,
    backgroundColor: '#166634',
    borderRadius: 14,
  },
  buttonText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '700',
    includeFontPadding: false,
  },
});

const inlineStyles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: 16,
    marginBottom: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
  },
  text: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 18,
  },
  retry: {
    marginLeft: 12,
    fontSize: 12,
    fontWeight: '700',
    color: '#166634',
    includeFontPadding: false,
  },
});
