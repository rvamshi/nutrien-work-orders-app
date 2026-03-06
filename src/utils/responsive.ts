import { Dimensions, useWindowDimensions } from 'react-native';

const { width: INITIAL_WIDTH } = Dimensions.get('window');

export const IS_TABLET: boolean = INITIAL_WIDTH >= 768;
export const IS_LARGE_TABLET: boolean = INITIAL_WIDTH >= 1024;
export const IS_SMALL_PHONE: boolean = INITIAL_WIDTH < 375;
export const MAX_CONTENT_WIDTH = 720;
export const HP: number = IS_TABLET ? 32 : IS_SMALL_PHONE ? 12 : 16;
export const FONT_SCALE: number = IS_TABLET ? 1.1 : 1;

export function rs<T>(phone: T, tablet: T): T {
  return IS_TABLET ? tablet : phone;
}

export interface ResponsiveValues {
  width: number;
  height: number;
  isTablet: boolean;
  isLargeTablet: boolean;
  isLandscape: boolean;
  hp: number;
  maxContentWidth: number;
  numColumns: number;
}

export function useResponsive(): ResponsiveValues {
  const { width, height } = useWindowDimensions();

  const isTablet = width >= 768;
  const isLargeTablet = width >= 1024;
  const isLandscape = width > height;
  const hp = isTablet ? 32 : width < 375 ? 12 : 16;
  const maxContentWidth = Math.min(width - 2 * hp, MAX_CONTENT_WIDTH);

  let numColumns: number;
  if (isLargeTablet && isLandscape) {
    numColumns = 3;
  } else if (isTablet) {
    numColumns = 2;
  } else {
    numColumns = 1;
  }

  return {
    width,
    height,
    isTablet,
    isLargeTablet,
    isLandscape,
    hp,
    maxContentWidth,
    numColumns,
  };
}
