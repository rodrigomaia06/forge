import { typography } from './fonts';
export { typography } from './fonts';
import type { TextStyle } from 'react-native';
import type { ForgeTheme } from '../types';
import { moderateScale } from './scale';

// Round to a whole pixel so scaled type/spacing never land on fractional dp.
const scaleTextStyle = <T extends TextStyle>(style: T): T => ({
  ...style,
  ...(typeof style.fontSize === 'number' ? { fontSize: Math.round(moderateScale(style.fontSize)) } : {}),
  ...(typeof style.lineHeight === 'number' ? { lineHeight: Math.round(moderateScale(style.lineHeight)) } : {}),
  ...(typeof style.letterSpacing === 'number' ? { letterSpacing: moderateScale(style.letterSpacing) } : {}),
});

const shared = {
  actionPrimary: '#1D252D',
  onActionPrimary: '#FFFFFF',
  setTargetIndicator: '#FFFFFF',
  selectionIndicator: '#1D252D',
  success: '#4D7B67',
  onSuccess: '#FFFFFF',
  successSurface: '#E3EEE8',
  successSurfacePressed: '#D5E5DB',
  marker: '#4D7B67',
  cardRadius: 24,
  topBar: true as const,
  headerVariant: 'greeting' as const,
  startButtonVariant: 'outline-compact',
  summaryGradientStart: '#F8F8F8',
  summaryGradientEnd: '#ECECEC',
  summaryBorder: '#E2E2E2',
  summaryGlow: '#FFFFFF',
};

/** An outline, then three drops of the same ink, each given as its alpha in hex. */
const balloonShadow = (edge: string, ink: string, [near, mid, far]: [string, string, string]) => [
  { offsetX: 0, offsetY: 0, blurRadius: 0, spreadDistance: 1, color: edge },
  { offsetX: 0, offsetY: 1, blurRadius: 2, color: `${ink}${near}` },
  { offsetX: 0, offsetY: 4, blurRadius: 8, color: `${ink}${mid}` },
  { offsetX: 0, offsetY: 12, blurRadius: 28, color: `${ink}${far}` },
];

export const lightTheme: ForgeTheme = {
  ...shared,
  colorScheme: 'light',
  background: '#FFFFFF',
  header: '#FFFFFF',
  surface: '#F1F1F1',
  surfaceElevated: '#FFFFFF',
  balloon: {
    fill: '#2B323B',
    text: '#FFFFFF',
    textSecondary: '#A1A1AA',
    shadow: balloonShadow('#FFFFFF38', '#141C26', ['3D', '33', '47']),
  },
  surfaceInset: '#E3E3E3',
  input: '#E9E9E9',
  dock: '#F7F7F7',
  overlay: 'rgba(23,25,28,0.24)',
  surfaceMuted: '#E3E3E3',
  ink: '#17191C',
  textPrimary: '#17191C',
  textSecondary: '#55585C',
  textDisabled: '#A0A3A4',
  textDestructive: '#D64848',
  textWarning: '#875311',
  destructiveSurface: '#F6DCDD',
  destructiveSurfacePressed: '#E9AEB2',
  slate: '#55585C',
  muted: '#8A969E',
  // Divider stays a hairline tone for row separators; `border` is deepened so the
  // few elements that keep an outline (search/text fields) actually show one on light.
  divider: '#CACACA',
  border: '#CECECE',
  pressed: 'rgba(23,25,28,0.14)',
  focus: '#1D252D',
  shadow: '#17191C',
  ...shared,
  // The shared default is white (for dark chips); in light the next-session target dot
  // needs a dark tone to read on the light set-number chip. (After the 2nd `...shared`.)
  setTargetIndicator: '#55585C',
  calendarDay: '#FFFFFF',
  calendarSelectionRing: '#1D252D',
  selected: '#1D252D',
  selectedText: '#FFFFFF',
  calendarWorkoutDay: 'rgba(31,41,50,0.07)',
  calendarWorkoutBorder: 'rgba(31,41,50,0.1)',
  cardShadowOpacity: 0.08,
  dockSelected: '#1D252D',
  dockForeground: '#FFFFFF',
  dockMuted: '#687078',
};

export const darkTheme: ForgeTheme = {
  ...shared,
  colorScheme: 'dark',
  // Dark uses a neutral zinc grey ramp (no blue-green cast); Light keeps the Forge greys.
  actionPrimary: '#FAFAFA',
  onActionPrimary: '#18181B',
  selectionIndicator: '#FAFAFA',
  success: '#6F9E87',
  onSuccess: '#18181B',
  successSurface: '#293B32',
  successSurfacePressed: '#334B3E',
  background: '#09090B',
  header: '#09090B',
  surface: '#18181B',
  surfaceElevated: '#222225',
  balloon: {
    fill: '#ECECEF',
    text: '#111113',
    textSecondary: '#55585C',
    shadow: balloonShadow('#00000029', '#000000', ['4D', '47', '66']),
  },
  surfaceInset: '#2E2E33',
  input: '#232327',
  dock: '#18181B',
  overlay: 'rgba(0,0,0,0.58)',
  surfaceMuted: '#2C2C31',
  ink: '#FAFAFA',
  textPrimary: '#FAFAFA',
  textSecondary: '#A1A1AA',
  textDisabled: '#66666E',
  textDestructive: '#FF8A8A',
  textWarning: '#C58A45',
  destructiveSurface: '#4A2B2D',
  destructiveSurfacePressed: '#6E3E42',
  slate: '#A1A1AA',
  muted: '#8A8A93',
  divider: '#303036',
  border: '#3F3F46',
  pressed: 'rgba(250,250,250,0.14)',
  focus: '#FAFAFA',
  shadow: '#000000',
  calendarSurface: '#18181B',
  calendarDay: 'rgba(255,255,255,0.08)',
  calendarSelectionRing: 'rgba(250,250,250,0.62)',
  selected: '#2E2E33',
  selectedText: '#FAFAFA',
  calendarWorkoutDay: '#252529',
  calendarWorkoutBorder: '#3F3F46',
  cardShadowOpacity: 0,
  navigation: '#0F0F11',
  dockSurface: '#18181B',
  dockSelected: 'rgba(250,250,250,0.20)',
  dockBorder: '#303036',
  dockForeground: '#FAFAFA',
  dockMuted: 'rgba(250,250,250,0.65)',
  summaryGradientStart: '#222225',
  summaryGradientEnd: '#18181B',
  summaryBorder: '#3F3F46',
  summaryGlow: '#FAFAFA',
};

/** Backwards-compatible light default for components that are not migrated yet. */
export const colors = lightTheme;

export const radii = {
  capsule: 1000,
  control: 12,
  iconButton: 14,
  selectedDay: 13,
  secondaryAction: 10,
};

export const spacing = {
  screen: Math.round(moderateScale(20)),
  section: Math.round(moderateScale(28)),
};

/** Forge's semantic type scale. Use these roles instead of raw text metrics. */
const baseTypeScale = {
  display: { fontFamily: typography.bold, fontSize: 32, lineHeight: 38, fontWeight: '700' },
  screenTitle: {
    fontFamily: typography.bold,
    fontSize: 31,
    // Headroom for the bold ascenders: a tighter line height clips the glyph
    // tops once Android's includeFontPadding is off (and on web), so keep it
    // comfortably above the font's own box.
    lineHeight: 42,
    fontWeight: '700',
    letterSpacing: -0.6,
  },
  headerTitle: { fontFamily: typography.semibold, fontSize: 23, lineHeight: 28, fontWeight: '600' },
  sectionTitle: {
    fontFamily: typography.semibold,
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '600',
  },
  cardTitle: { fontFamily: typography.semibold, fontSize: 16, lineHeight: 22, fontWeight: '600' },
  body: { fontFamily: typography.regular, fontSize: 15, lineHeight: 22 },
  controlLabel: { fontFamily: typography.medium, fontSize: 15, lineHeight: 20, fontWeight: '500' },
  supporting: { fontFamily: typography.medium, fontSize: 14, lineHeight: 20 },
  label: { fontFamily: typography.medium, fontSize: 13, lineHeight: 18 },
  caption: { fontFamily: typography.medium, fontSize: 12, lineHeight: 16 },
  metricLarge: { fontFamily: typography.bold, fontSize: 28, lineHeight: 34, fontWeight: '700' },
  metricMedium: {
    fontFamily: typography.semibold,
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '600',
  },
} as const satisfies Record<string, TextStyle>;

export type ForgeTextRole = keyof typeof baseTypeScale;

// The exported scale is the base metrics run through the responsive UI scale, so
// every `typeScale.role` consumer tightens on smaller canvases automatically.
export const typeScale = Object.fromEntries(
  Object.entries(baseTypeScale).map(([role, style]) => [role, scaleTextStyle(style)]),
) as typeof baseTypeScale;

export const maxFontSizeMultiplier = 0;

/** Fixed timer phases shared by header and sheet, matching the native activity. */
export const restTimerColors = { warning: '#C58A45', overdue: '#C85C5C' } as const;

/** Existing elevation geometry shared by Forge chrome and tonal controls. */
export const shadows = {
  dock: { shadowOpacity: 0.16, shadowRadius: 18, shadowOffset: { width: 0, height: 7 }, elevation: 6 },
  tonalControl: { shadowOpacity: 0.08, shadowRadius: 6, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
} as const;

/** Untrained anatomy remains legible against a Forge card in both themes. */
export const muscleMapNeutrals = {
  light: { fill: '#D4D7D2', border: '#B4B8B4' },
  dark: { fill: darkTheme.surfaceMuted, border: darkTheme.surface },
};
