/**
 * The app's one bottom notice bar. `useNotice()` shows, updates and dismisses it; `noticeQueue.ts`
 * decides which notice shows. A native `Modal` covers the app, so each one wraps its content in a
 * `NoticeLayer`: only the newest layer draws the bar. Controls fixed to the bottom of a screen or
 * sheet keep the bar above them with `useNoticeInset`.
 */
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AccessibilityInfo, AppState, Platform, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ForgeNoticeBar } from '../components/ui/ForgeNoticeBar';
import { addForgeSheetKeyboardListener } from '../components/ui/forgeKeyboard';
import {
  NOTICE_DURATION,
  NOTICE_DURATION_SCREEN_READER,
  isTemporary,
  pushNotice,
  removeNotice,
  replaceNotice,
  type Notice,
  type NoticeInput,
} from './noticeQueue';

export type { NoticeInput, NoticeTone } from './noticeQueue';

interface NoticeApi {
  showNotice(input: NoticeInput): string;
  updateNotice(id: string, input: NoticeInput): void;
  dismissNotice(id: string): void;
}

interface Registry {
  addLayer(layer: string): () => void;
  addInset(layer: string, height: number): () => void;
}

interface HostState {
  notice: Notice | null;
  topLayer: string;
  insets: Record<string, number[]>;
  keyboardHeight: number;
  /** Notices already on screen once, which move to another layer without entering again. */
  entered: Set<string>;
  close(notice: Notice): void;
  act(notice: Notice): void;
  setDragging(dragging: boolean): void;
}

const ROOT = 'root';
const GAP = 8;
/** The tallest bar, to tell whether it fits above a sheet. */
const BAR_ROOM = 88;
const ApiContext = createContext<NoticeApi | null>(null);
const RegistryContext = createContext<Registry | null>(null);
const HostContext = createContext<HostState | null>(null);
const LayerContext = createContext(ROOT);

export function useNotice(): NoticeApi {
  const api = useContext(ApiContext);
  if (!api) throw new Error('useNotice must be used inside NoticeProvider.');
  return api;
}

/** A notice whose action belongs to this screen: leaving the screen, or `dismiss`, takes it away. */
export function useScreenNotice(): { show(input: NoticeInput): void; dismiss(): void } {
  const { showNotice, dismissNotice } = useNotice();
  const id = useRef('');
  const dismiss = useCallback(() => dismissNotice(id.current), [dismissNotice]);
  useEffect(() => dismiss, [dismiss]);
  return useMemo(
    () => ({
      show(input: NoticeInput) {
        dismiss();
        id.current = showNotice(input);
      },
      dismiss,
    }),
    [dismiss, showNotice],
  );
}

/** While the screen is focused, keeps the bar at least `height` above the bottom of its layer. */
export function useNoticeInset(height: number) {
  const registry = useContext(RegistryContext);
  const layer = useContext(LayerContext);
  useFocusEffect(
    useCallback(() => registry?.addInset(layer, height), [registry, layer, height]),
  );
}

/**
 * Wraps the content of a native `Modal`, so that the bar shows over it. `surface` is the height of
 * a sheet attached to the bottom: the bar goes above it while there is room, so it hides no action.
 */
export function NoticeLayer({
  active = true,
  surface = 0,
  children,
}: {
  active?: boolean;
  surface?: number;
  children: React.ReactNode;
}) {
  const id = useId();
  const registry = useContext(RegistryContext);
  useLayoutEffect(() => (active ? registry?.addLayer(id) : undefined), [active, id, registry]);
  return (
    <LayerContext.Provider value={id}>
      {children}
      <NoticeHost layer={id} surface={surface} />
    </LayerContext.Provider>
  );
}

function NoticeHost({ layer, surface = 0 }: { layer: string; surface?: number }) {
  const host = useContext(HostContext);
  const safeArea = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const top = host?.topLayer === layer;
  const notice = top ? host.notice : null;
  // The last notice stays drawn while it leaves.
  const [last, setLast] = useState<Notice | null>(null);
  if (notice && last !== notice) setLast(notice);
  if (!top && last) setLast(null);
  const shown = notice ?? last;
  if (!host || !top || !shown) return null;
  const inset = Math.max(0, ...(host.insets[layer] ?? []));
  const resting = host.keyboardHeight
    ? host.keyboardHeight + Math.max(GAP, layer === ROOT ? 0 : inset)
    : Math.max(inset, safeArea.bottom, 12);
  // A sheet raised by the keyboard keeps a 16 pt gap above it.
  const aboveSheet = (host.keyboardHeight ? host.keyboardHeight + 16 : 0) + surface + GAP;
  const bottom =
    surface && aboveSheet + BAR_ROOM <= windowHeight - safeArea.top ? aboveSheet : resting;
  return (
    <View pointerEvents="box-none" style={[styles.host, { bottom }]}>
      <ForgeNoticeBar
        notice={shown}
        leaving={!notice}
        entered={host.entered.has(shown.id)}
        onEntered={() => host.entered.add(shown.id)}
        onLeft={() => setLast(null)}
        onClose={() => host.close(shown)}
        onAction={() => host.act(shown)}
        onDragChange={host.setDragging}
      />
    </View>
  );
}

function useScreenReader(): boolean {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    // The web always answers true.
    if (Platform.OS === 'web') return undefined;
    void AccessibilityInfo.isScreenReaderEnabled().then(setEnabled);
    const subscription = AccessibilityInfo.addEventListener('screenReaderChanged', setEnabled);
    return () => subscription.remove();
  }, []);
  return enabled;
}

export function NoticeProvider({ children }: { children: React.ReactNode }) {
  const [queue, setQueue] = useState<Notice[]>([]);
  const [layers, setLayers] = useState<string[]>([]);
  const [insets, setInsets] = useState<Record<string, number[]>>({});
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [active, setActive] = useState(AppState.currentState !== 'background');
  const [dragging, setDragging] = useState(false);
  const screenReader = useScreenReader();
  const counter = useRef(0);
  const entered = useRef(new Set<string>()).current;
  const remaining = useRef({ key: '', ms: 0 });
  const used = useRef('');
  const notice = queue[queue.length - 1] ?? null;
  const key = notice ? `${notice.id}:${notice.revision}` : '';

  const api = useMemo<NoticeApi>(
    () => ({
      showNotice(input) {
        counter.current += 1;
        const id = `notice-${counter.current}`;
        setQueue((current) => pushNotice(current, { ...input, id, revision: 0 }));
        return id;
      },
      updateNotice: (id, input) => setQueue((current) => replaceNotice(current, id, input)),
      dismissNotice: (id) => setQueue((current) => removeNotice(current, id)),
    }),
    [],
  );
  const registry = useMemo<Registry>(
    () => ({
      addLayer(layer) {
        setLayers((current) => [...current, layer]);
        return () => setLayers((current) => current.filter((item) => item !== layer));
      },
      addInset(layer, height) {
        setInsets((current) => ({ ...current, [layer]: [...(current[layer] ?? []), height] }));
        return () =>
          setInsets((current) => {
            const heights = [...(current[layer] ?? [])];
            heights.splice(heights.indexOf(height), 1);
            return { ...current, [layer]: heights };
          });
      },
    }),
    [],
  );

  const close = useCallback(
    (closed: Notice) => {
      setDragging(false);
      api.dismissNotice(closed.id);
      closed.onDismiss?.();
    },
    [api],
  );
  const act = useCallback(
    (chosen: Notice) => {
      // A second tap can arrive before the bar has gone.
      if (used.current === `${chosen.id}:${chosen.revision}`) return;
      used.current = `${chosen.id}:${chosen.revision}`;
      api.dismissNotice(chosen.id);
      chosen.action?.onPress();
    },
    [api],
  );

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) =>
      setActive(state === 'active'),
    );
    return () => subscription.remove();
  }, []);
  useEffect(() => {
    const subscription = addForgeSheetKeyboardListener(setKeyboardHeight);
    return () => subscription.remove();
  }, []);

  // A bar replaced or moved to another layer mid-drag never reports the end of the drag.
  useEffect(() => setDragging(false), [key, layers]);

  // A temporary notice counts down only while it can be seen and is not being dragged.
  const duration = screenReader ? NOTICE_DURATION_SCREEN_READER : NOTICE_DURATION;
  useEffect(() => {
    if (!notice || !isTemporary(notice)) return undefined;
    if (remaining.current.key !== key) remaining.current = { key, ms: duration };
    if (!active || dragging) return undefined;
    const started = Date.now();
    const timer = setTimeout(() => close(notice), remaining.current.ms);
    return () => {
      clearTimeout(timer);
      if (remaining.current.key === key) remaining.current.ms -= Date.now() - started;
    };
  }, [active, close, dragging, duration, key]);

  // Android and the web read the live region; iOS has none.
  useEffect(() => {
    if (!notice || Platform.OS !== 'ios') return;
    AccessibilityInfo.announceForAccessibility(
      [notice.text, notice.detail].filter(Boolean).join('. '),
    );
  }, [key]);

  const host = useMemo<HostState>(
    () => ({
      notice,
      topLayer: layers[layers.length - 1] ?? ROOT,
      insets,
      keyboardHeight,
      entered,
      close,
      act,
      setDragging,
    }),
    [notice, layers, insets, keyboardHeight, entered, close, act],
  );

  return (
    <ApiContext.Provider value={api}>
      <RegistryContext.Provider value={registry}>
        <HostContext.Provider value={host}>
          {children}
          <NoticeHost layer={ROOT} />
        </HostContext.Provider>
      </RegistryContext.Provider>
    </ApiContext.Provider>
  );
}

const styles = StyleSheet.create({
  host: {
    position: 'absolute',
    left: 16,
    right: 16,
    alignItems: 'center',
    zIndex: 20,
  },
});
