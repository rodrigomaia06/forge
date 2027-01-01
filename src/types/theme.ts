export interface ForgeTheme {
  colorScheme: 'light' | 'dark';
  background: string;
  header: string;
  surface: string;
  surfaceElevated: string;
  /** The (i) balloon: the inverse of the page, so that it never blends with what it covers. */
  balloon: {
    fill: string;
    text: string;
    textSecondary: string;
    /** The 1 px edge, then the drop shadow from near to far. The arrow takes the edge only. */
    shadow: import('react-native').BoxShadowValue[];
  };
  surfaceInset: string;
  input: string;
  dock: string;
  overlay: string;
  surfaceMuted: string;
  ink: string;
  textPrimary: string;
  textSecondary: string;
  textDisabled: string;
  textDestructive: string;
  /** A value that needs a look. */
  textWarning: string;
  slate: string;
  muted: string;
  divider: string;
  border: string;
  pressed: string;
  focus: string;
  shadow: string;
  actionPrimary: string;
  onActionPrimary: string;
  /** High-contrast marker used for a suggested next-session set target. */
  setTargetIndicator: string;
  selectionIndicator: string;
  success: string;
  onSuccess: string;
  successSurface: string;
  successSurfacePressed: string;
  destructiveSurface: string;
  destructiveSurfacePressed: string;
  calendarSurface?: string;
  calendarDay?: string;
  calendarWorkoutDay?: string;
  calendarWorkoutBorder?: string;
  calendarSelectionRing?: string;
  selected?: string;
  selectedText?: string;
  marker?: string;
  navigation?: string;
  dockSurface?: string;
  dockSelected?: string;
  dockBorder?: string;
  dockForeground?: string;
  dockMuted?: string;
  cardRadius?: number;
  topBar?: boolean;
  headerVariant?: 'greeting' | 'archive' | 'month';
  startButtonVariant?: string;
  summaryGradientStart?: string;
  summaryGradientEnd?: string;
  summaryBorder?: string;
  summaryGlow?: string;
  cardShadowOpacity?: number;
}
