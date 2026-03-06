// theme.ts
import { vars } from "nativewind";

export interface ThemeFonts {
  heading: {
    family: string;
    weights: Record<string, string>;
  };
  body: {
    family: string;
    weights: Record<string, string>;
  };
  mono: {
    family: string;
    weights: Record<string, string>;
  };
}

// Professional theme fonts: Inter for clean, modern typography
export const themeFonts: ThemeFonts = {
  heading: {
    family: 'Inter',
    weights: {
      normal: 'Inter_400Regular',
      medium: 'Inter_500Medium',
      semibold: 'Inter_600SemiBold',
      bold: 'Inter_700Bold',
    },
  },
  body: {
    family: 'Inter',
    weights: {
      normal: 'Inter_400Regular',
      medium: 'Inter_500Medium',
      semibold: 'Inter_600SemiBold',
    },
  },
  mono: {
    family: 'JetBrainsMono',
    weights: {
      normal: 'JetBrainsMono_400Regular',
      medium: 'JetBrainsMono_500Medium',
    },
  },
};

// Nutrient Ag Solutions theme - Agricultural, growth-focused with earthy greens
export const lightTheme = vars({
  "--radius": "12",

  // Core semantic colors
  "--background": "250 252 250", // Light green-tinted white
  "--foreground": "30 41 59", // Slate text

  "--card": "255 255 255",
  "--card-foreground": "30 41 59",

  "--popover": "255 255 255",
  "--popover-foreground": "30 41 59",

  "--primary": "22 101 52", // Rich agricultural green (#166634)
  "--primary-foreground": "255 255 255",

  "--secondary": "240 253 244", // Light green background
  "--secondary-foreground": "21 128 61",

  "--muted": "241 245 243",
  "--muted-foreground": "100 116 129",

  "--accent": "245 158 11", // Amber for harvest/sun
  "--accent-foreground": "255 255 255",

  "--destructive": "220 38 38",

  "--border": "227 233 228",
  "--input": "227 233 228",
  "--ring": "22 101 52",

  // Chart colors - agricultural tones
  "--chart-1": "34 197 94", // Green
  "--chart-2": "245 158 11", // Amber
  "--chart-3": "59 130 246", // Blue (water)
  "--chart-4": "139 92 246", // Purple
  "--chart-5": "236 72 153", // Pink

  // Sidebar colors
  "--sidebar": "248 250 249",
  "--sidebar-foreground": "30 41 59",
  "--sidebar-primary": "22 101 52",
  "--sidebar-primary-foreground": "255 255 255",
  "--sidebar-accent": "240 253 244",
  "--sidebar-accent-foreground": "21 128 61",
  "--sidebar-border": "227 233 228",
  "--sidebar-ring": "22 101 52",
});

export const darkTheme = vars({
  "--radius": "12",

  // Core semantic colors
  "--background": "15 23 42", // Deep slate
  "--foreground": "248 250 252",

  "--card": "30 41 59",
  "--card-foreground": "248 250 252",

  "--popover": "30 41 59",
  "--popover-foreground": "248 250 252",

  "--primary": "74 222 128", // Brighter green for dark mode
  "--primary-foreground": "15 23 42",

  "--secondary": "51 65 85",
  "--secondary-foreground": "248 250 252",

  "--muted": "51 65 85",
  "--muted-foreground": "148 163 184",

  "--accent": "251 191 36", // Bright amber
  "--accent-foreground": "15 23 42",

  "--destructive": "248 113 113",

  "--border": "51 65 85",
  "--input": "51 65 85",
  "--ring": "74 222 128",

  // Chart colors - agricultural tones (brighter for dark mode)
  "--chart-1": "74 222 128",
  "--chart-2": "251 191 36",
  "--chart-3": "96 165 250",
  "--chart-4": "167 139 250",
  "--chart-5": "244 114 182",

  // Sidebar colors
  "--sidebar": "30 41 59",
  "--sidebar-foreground": "248 250 252",
  "--sidebar-primary": "74 222 128",
  "--sidebar-primary-foreground": "15 23 42",
  "--sidebar-accent": "51 65 85",
  "--sidebar-accent-foreground": "248 250 252",
  "--sidebar-border": "51 65 85",
  "--sidebar-ring": "74 222 128",
});