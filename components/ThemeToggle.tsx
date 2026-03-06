import { useColorScheme, cssInterop } from 'nativewind';
import { TouchableOpacity } from 'react-native';
import { Sun, Moon } from 'lucide-react-native';

cssInterop(Sun,  { className: { target: 'style', nativeStyleToProp: { color: true } } });
cssInterop(Moon, { className: { target: 'style', nativeStyleToProp: { color: true } } });

export function ThemeToggle() {
  const { colorScheme, setColorScheme } = useColorScheme();

  return (
    <TouchableOpacity onPress={() => setColorScheme(colorScheme === 'dark' ? 'light' : 'dark')}>
      {colorScheme === 'dark' ? (
        <Sun className="text-foreground" size={24} />
      ) : (
        <Moon className="text-foreground" size={24} />
      )}
    </TouchableOpacity>
  );
}
