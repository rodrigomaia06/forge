/**
 * The (i) beside a heading and the balloon it opens: a short explanation next to the button, never a pop-up.
 * The balloon is drawn by `ForgeBalloonHost` (inside `AppScreen`), above the screen's scroll content and without a
 * scrim. It is as wide as its longest line (`domain/balloonFit`), hangs from the button inside the page paddings,
 * its arrow points at the button's centre, it opens below or above, and it keeps clear of the safe area and the dock.
 * It closes on a tap outside (which does only that), a second tap, a scroll, Android Back, Escape, the screen losing
 * focus and a window change. A scroll also scrolls: no view covers the screen.
 */
import React from 'react';
import {
  AccessibilityInfo,
  BackHandler,
  Platform,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
  type GestureResponderEvent,
  type StyleProp,
  type TextLayoutEvent,
  type ViewStyle,
} from 'react-native';
import Animated, { FadeOut, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useIsFocused, useNavigation } from '@react-navigation/native';

import { balloonSpan, balloonWidth } from '../../domain/balloonFit';
import { useT } from '../../state/LanguageContext';
import { forgeMotion, useForgeReducedMotion } from '../../theme/motion';
import { scaleUI } from '../../theme/scale';
import { useForgeTheme } from '../../theme/ThemeProvider';
import { typeScale } from '../../theme/tokens';
import { useForgeDockScrollInset } from '../DockChrome';
import { resolveForgeControlFill, useForgeControlSurface } from './ForgeControlSurface';
import { ForgePressable as Pressable } from './ForgePressable';
import { ForgeText as Text } from './ForgeText';
import { lightHaptic } from './haptics';
import { Icon } from './Icon';
import { pressedFeedback } from './pressFeedback';

const BUTTON = 32;
/** The screen's page padding: the balloon never passes the cards' edges. */
const MARGIN = 20;
/** Between the button's edge and the box. The arrow sits inside this gap. */
const OFFSET = 10;
/** The side of the square whose turned corner is the arrow, and how far that corner reaches out of the box. */
const ARROW_SIDE = 9;
const ARROW = ARROW_SIDE / Math.SQRT2;
/** Small enough for the arrow of a button beside the page padding to start on the straight edge. */
const RADIUS = scaleUI(12);
const MAX_WIDTH = scaleUI(290);
const PADDING = scaleUI(13);
/** How far the balloon's outer edge reaches past the button's. */
const OVERHANG = 8;
const BULLET_GAP = 8;

interface Rect { x: number; y: number; width: number; height: number }
type Info = string | readonly string[];

interface OpenBalloon {
  id: string;
  info: Info;
  /** The button, and the host, in window coordinates. */
  anchor: Rect;
  host: Rect;
  /** Room to leave at the bottom: the dock on a tab, else the safe area. */
  bottom: number;
  button: View;
}

const BalloonContext = React.createContext<{
  openId: string | null;
  open: (id: string, info: Info, button: View, bottom: number) => void;
  close: (id: string) => void;
} | null>(null);

const within = (rect: Rect | null, x: number, y: number) =>
  rect !== null && x >= rect.x && x <= rect.x + rect.width && y >= rect.y && y <= rect.y + rect.height;

/** Screen readers and keyboards: move to the balloon on opening, back to the button on closing. */
function focus(node: View | null) {
  if (!node) return;
  if (Platform.OS === 'web') (node as unknown as HTMLElement).focus({ preventScroll: true });
  else AccessibilityInfo.sendAccessibilityEvent(node, 'focus');
}

/** Word by word, so that the space a wrapped line ends in does not count. */
function webLineWidths(node: Element): number[] {
  const text = node.firstChild as globalThis.Text;
  const range = document.createRange();
  const lines = new Map<number, { left: number; right: number }>();
  for (const word of text.data.matchAll(/\S+/g)) {
    range.setStart(text, word.index);
    range.setEnd(text, word.index + word[0].length);
    for (const rect of range.getClientRects()) {
      const line = lines.get(Math.round(rect.top));
      lines.set(Math.round(rect.top), {
        left: Math.min(rect.left, line?.left ?? rect.left),
        right: Math.max(rect.right, line?.right ?? rect.right),
      });
    }
  }
  return Array.from(lines.values(), ({ left, right }) => right - left);
}

export function ForgeBalloonHost({ children }: { children: React.ReactNode }) {
  const host = React.useRef<View>(null);
  const [balloon, setBalloon] = React.useState<OpenBalloon | null>(null);
  /** Where the drawn balloon is, so that touches inside it stay its own. */
  const drawn = React.useRef<Rect | null>(null);

  const open = React.useCallback((id: string, info: Info, button: View, bottom: number) => {
    host.current?.measureInWindow((x, y, width, height) => {
      button.measureInWindow((bx, by, bw, bh) => {
        drawn.current = null;
        // The centre is right even while the press scale settles; the size is the button's own.
        const anchor = { x: bx + bw / 2 - BUTTON / 2, y: by + bh / 2 - BUTTON / 2, width: BUTTON, height: BUTTON };
        setBalloon({ id, info, anchor, host: { x, y, width, height }, bottom, button });
      });
    });
  }, []);
  const close = React.useCallback((id: string) => setBalloon((current) => (current?.id === id ? null : current)), []);
  const context = React.useMemo(() => ({ openId: balloon?.id ?? null, open, close }), [balloon?.id, open, close]);

  // A touch elsewhere only closes. Native scroll views still take over a drag, which ends this claim.
  const claimsTouch = ({ nativeEvent }: GestureResponderEvent) =>
    balloon !== null &&
    !within(balloon.anchor, nativeEvent.pageX, nativeEvent.pageY) &&
    !within(drawn.current, nativeEvent.pageX, nativeEvent.pageY);
  const dismiss = () => setBalloon(null);

  return (
    <BalloonContext.Provider value={context}>
      <View
        ref={host}
        collapsable={false}
        style={styles.host}
        onStartShouldSetResponderCapture={Platform.OS === 'web' ? undefined : claimsTouch}
        onResponderRelease={() => { if (balloon) focus(balloon.button); dismiss(); }}
        onResponderTerminate={dismiss}
      >
        {children}
        {balloon ? <Balloon key={balloon.id} balloon={balloon} drawn={drawn} onClose={dismiss} /> : null}
      </View>
    </BalloonContext.Provider>
  );
}

function Balloon({
  balloon: { info, anchor, host, bottom, button },
  drawn,
  onClose,
}: {
  balloon: OpenBalloon;
  drawn: React.MutableRefObject<Rect | null>;
  onClose: () => void;
}) {
  const theme = useForgeTheme();
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const reducedMotion = useForgeReducedMotion();
  const box = React.useRef<View>(null);
  const [natural, setNatural] = React.useState(0);
  const points = typeof info === 'string' ? [info] : info;
  const list = typeof info !== 'string';
  const maxWidth = Math.min(MAX_WIDTH, host.width - MARGIN * 2);
  const [fit, onLines] = useLineWidths(points.length + (list ? 1 : 0));
  const measure = React.useRef<View>(null);
  // The web has no line layout event: read the line boxes of the measuring copy, bullet and point by row.
  React.useLayoutEffect(() => {
    const copy = measure.current as unknown as HTMLElement | null;
    if (Platform.OS !== 'web' || !copy) return;
    const read = (node: Element, index: number) => onLines(index, webLineWidths(node));
    if (!list) read(copy.children[0], 0);
    else {
      Array.from(copy.children[0].children).forEach((row, index) => {
        read(row.children[0], points.length);
        read(row.children[1], index);
      });
    }
  });

  // The button's own box, in the host's coordinates.
  const top = anchor.y - host.y;
  const centre = anchor.x - host.x + anchor.width / 2;
  const below = host.height - bottom - (top + anchor.height + OFFSET);
  const above = top - OFFSET - Math.max(insets.top - host.y, 0) - OFFSET;
  const opensBelow = natural <= below || (natural > above && below >= above);
  const height = Math.min(natural, opensBelow ? below : above);
  const boxTop = opensBelow ? top + anchor.height + OFFSET : top - OFFSET - height;
  // The last measured text of a list is the bullet.
  const lead = fit && list ? Math.max(...fit[points.length]) + BULLET_GAP : 0;
  const { left, width } = balloonSpan({
    width: fit ? balloonWidth(points.map((_, index) => ({ lines: fit[index], lead })), PADDING, maxWidth) : maxWidth,
    button: { x: anchor.x - host.x, width: anchor.width },
    screen: host.width,
    margin: MARGIN,
    overhang: OVERHANG,
    corner: RADIUS + ARROW,
  });
  const placed = fit !== null && natural > 0;
  if (placed) drawn.current = { x: host.x + left, y: host.y + boxTop, width, height };

  const dismiss = React.useCallback(() => { focus(button); onClose(); }, [button, onClose]);

  const progress = useSharedValue(0);
  React.useEffect(() => {
    if (!placed) return;
    progress.value = withTiming(1, { duration: forgeMotion.state, easing: forgeMotion.easing });
    focus(box.current);
  }, [placed, progress]);
  const motion = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ scale: reducedMotion ? 1 : 0.96 + progress.value * 0.04 }],
  }));

  const opened = React.useRef(window);
  React.useEffect(() => {
    const first = opened.current;
    if (window.width !== first.width || window.height !== first.height || window.fontScale !== first.fontScale) onClose();
  }, [window, onClose]);

  React.useEffect(() => {
    if (Platform.OS !== 'web') {
      const back = BackHandler.addEventListener('hardwareBackPress', () => { dismiss(); return true; });
      return () => back.remove();
    }
    // The web has no responder to claim a click with, and scrolls without telling one.
    const inside = (node: View | null, target: EventTarget | null) =>
      (node as unknown as HTMLElement | null)?.contains(target as Node) ?? false;
    const click = (event: Event) => {
      if (inside(button, event.target) || inside(box.current, event.target)) return;
      event.preventDefault();
      event.stopPropagation();
      dismiss();
    };
    const scroll = (event: Event) => { if (!inside(box.current, event.target)) onClose(); };
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') dismiss(); };
    document.addEventListener('click', click, true);
    document.addEventListener('scroll', scroll, true);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('click', click, true);
      document.removeEventListener('scroll', scroll, true);
      document.removeEventListener('keydown', key);
    };
  }, [button, dismiss, onClose]);

  const { fill: fillColor, shadow } = theme.balloon;
  const fill = { backgroundColor: fillColor };
  // A square turned 45 degrees, its centre on the balloon's edge: the outer half is the arrow, its tip softened.
  const arrow = {
    position: 'absolute' as const,
    width: ARROW_SIDE,
    height: ARROW_SIDE,
    left: centre - left - ARROW_SIDE / 2,
    top: (opensBelow ? 0 : height) - ARROW_SIDE / 2,
    transform: [{ rotate: '45deg' }],
    ...(opensBelow ? { borderTopLeftRadius: 2 } : { borderBottomRightRadius: 2 }),
  };
  const text = [typeScale.supporting, { color: theme.balloon.text }];
  const bullet = [typeScale.supporting, { color: theme.balloon.textSecondary }];
  const lines = (index: number) => ({
    textBreakStrategy: 'simple' as const,
    onTextLayout: (event: TextLayoutEvent) => onLines(index, event.nativeEvent.lines.map((line) => line.width)),
  });
  const content = list ? (
    <View style={styles.list}>
      {points.map((point, index) => (
        <View key={point} style={styles.point}>
          <Text {...lines(points.length)} style={bullet}>•</Text>
          <Text {...lines(index)} style={[text, styles.pointText]}>{point}</Text>
        </View>
      ))}
    </View>
  ) : (
    <Text {...lines(0)} style={text}>{points[0]}</Text>
  );

  const drawnBalloon = (
    <Animated.View
      testID="forge-balloon"
      exiting={FadeOut.duration(forgeMotion.feedback)}
      style={[
        styles.balloon,
        { left, width, top: placed ? boxTop : 0, transformOrigin: `${centre - left}px ${opensBelow ? -ARROW : height + ARROW}px` },
        motion,
      ]}
    >
      {/* Both shadows first, then both fills: one shape, with no shadow across the arrow's base. */}
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.shape, fill, { boxShadow: shadow }]} />
      <View pointerEvents="none" style={[arrow, fill, { boxShadow: [shadow[0]] }]} />
      <View testID="forge-balloon-arrow" pointerEvents="none" style={[arrow, fill]} />
      <View
        ref={box}
        testID="forge-balloon-box"
        accessible
        tabIndex={-1}
        onAccessibilityEscape={dismiss}
        style={[styles.shape, styles.box, fill]}
      >
        <ScrollView
          style={{ maxHeight: placed ? height : undefined }}
          contentContainerStyle={styles.content}
          bounces={false}
          scrollEnabled={natural > height}
          onContentSizeChange={(_width, next) => setNatural(Math.ceil(next))}
        >
          {content}
        </ScrollView>
      </View>
    </Animated.View>
  );

  return (
    <>
      {fit ? drawnBalloon : (
        // An unseen copy at the widest the box may be. Its lines set the width, and then it goes.
        <View
          ref={measure}
          pointerEvents="none"
          aria-hidden
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[styles.measure, { width: maxWidth - PADDING * 2 }]}
        >
          {content}
        </View>
      )}
    </>
  );
}

/** The line widths of `count` texts, once every one has reported. */
function useLineWidths(count: number) {
  const [widths, setWidths] = React.useState<Record<number, number[]>>({});
  const report = React.useCallback((index: number, lines: number[]) => {
    setWidths((current) => (current[index]?.join() === lines.join() ? current : { ...current, [index]: lines }));
  }, []);
  const ready = Object.keys(widths).length === count;
  return [ready ? widths : null, report] as const;
}

/** The (i) beside a heading: a short, non-essential explanation, shown in a balloon only when asked for. */
export function ForgeInfoButton({
  title,
  info,
  style,
}: {
  /** What it explains: "About {title}" for screen readers. */
  title: string;
  /** One paragraph, or a list of points. */
  info: Info;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useForgeTheme();
  const surface = useForgeControlSurface();
  const context = React.useContext(BalloonContext);
  if (!context) throw new Error('ForgeInfoButton needs an AppScreen around it');
  const { openId, open, close } = context;
  const id = React.useId();
  const button = React.useRef<View>(null);
  const t = useT();
  const expanded = openId === id;
  const focused = useIsFocused();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const dockInset = useForgeDockScrollInset();
  React.useEffect(() => { if (!focused) close(id); }, [focused, close, id]);
  React.useEffect(() => () => close(id), [close, id]);

  return (
    <Pressable
      ref={button}
      testID="forge-info-button"
      accessibilityRole="button"
      accessibilityLabel={t('common.aboutNamed', { name: title })}
      accessibilityState={{ expanded }}
      aria-expanded={expanded}
      hitSlop={8}
      onPress={() => {
        lightHaptic();
        if (expanded) close(id);
        else if (button.current) {
          const onTab = navigation.getState()?.type === 'tab';
          open(id, info, button.current, onTab ? dockInset : insets.bottom + OFFSET);
        }
      }}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: resolveForgeControlFill(theme, surface) },
        style,
        pressed && pressedFeedback,
      ]}
    >
      <Icon name="info" size={17} color={theme.textSecondary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  host: { flex: 1, minHeight: 0 },
  button: { width: BUTTON, height: BUTTON, borderRadius: BUTTON / 2, alignItems: 'center', justifyContent: 'center' },
  balloon: { position: 'absolute' },
  measure: { position: 'absolute', left: 0, top: 0, opacity: 0, alignItems: 'flex-start' },
  shape: { borderRadius: RADIUS },
  box: { overflow: 'hidden', outlineWidth: 0 },
  content: { paddingHorizontal: PADDING, paddingTop: scaleUI(7), paddingBottom: scaleUI(8) },
  list: { gap: scaleUI(6) },
  point: { flexDirection: 'row', gap: BULLET_GAP },
  pointText: { flexShrink: 1 },
});
