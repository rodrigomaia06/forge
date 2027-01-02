import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

// Execute the sheet's native component wiring with native bridges stubbed. This
// checks gesture ownership without pretending to simulate UIKit recognition.
function loadSheet(reducedMotion = true) {
  // Hooks keep their values only for the sheet drawn by `mount`.
  const slots: any[] = [];
  let cursor = -1;
  let dirty = false;
  const effects: (() => void)[] = [];
  const timers: (() => void)[] = [];
  const reactions: (() => void)[] = [];
  const keyboard: ((height: number, event: unknown) => void)[] = [];
  const slot = (make: () => any) => (cursor < 0 ? make() : (slots[cursor++] ??= make()));
  const contexts: { value: unknown }[] = [];
  const callbacks: Record<string, (...args: any[]) => void>[] = [];
  const shared: { value: any }[] = [];
  const springs: any[] = [];
  const react = {
    createContext: (value: unknown) => {
      const context = { value, Provider: 'Provider' };
      contexts.push(context);
      return context;
    },
    createElement: (type: unknown, props: any, ...children: unknown[]) => ({
      type,
      props: { ...props, children },
    }),
    useContext: (context: { value: unknown }) => context.value,
    useMemo: (fn: () => unknown) => fn(),
    useCallback: (fn: unknown, deps: unknown[]) => {
      const held = slot(() => ({}));
      if (!held.deps?.every((value: unknown, index: number) => Object.is(value, deps[index]))) Object.assign(held, { fn, deps });
      return held.fn;
    },
    useEffect: (run: () => void | (() => void), deps?: unknown[]) => {
      if (cursor < 0) return;
      const held = slot(() => ({}));
      if (held.deps && deps?.every((value, index) => Object.is(value, held.deps[index]))) return;
      effects.push(() => {
        held.undo?.();
        held.deps = deps;
        held.undo = run();
      });
    },
    useRef: (value: unknown) => slot(() => ({ current: value })),
    useState: (value: unknown) => {
      const held = slot(() => ({ value: typeof value === 'function' ? value() : value }));
      held.set ??= (next: any) => {
        next = typeof next === 'function' ? next(held.value) : next;
        if (!Object.is(next, held.value)) dirty = true;
        held.value = next;
      };
      return [held.value, held.set];
    },
  };
  const Gesture = {
    Pan: () => {
      const handlers: Record<string, (...args: any[]) => void> = {};
      callbacks.push(handlers);
      const gesture: any = new Proxy(
        {},
        {
          get: (_target, key) => (value: any) => {
            if (String(key).startsWith('on')) handlers[String(key)] = value;
            return gesture;
          },
        },
      );
      return gesture;
    },
  };
  const mocks: Record<string, unknown> = {
    react,
    'react-native-worklets': {
      scheduleOnRN: (fn: (...args: any[]) => unknown, ...args: any[]) => fn(...args),
    },
    'react-native': {
      Platform: { OS: 'ios' },
      StyleSheet: {
        create: (styles: unknown) => styles,
        absoluteFill: {},
        flatten: (style: unknown) =>
          Array.isArray(style) ? Object.assign({}, ...style.filter(Boolean)) : style,
      },
      View: 'View',
      Modal: 'Modal',
      Pressable: 'Pressable',
      Keyboard: { dismiss: () => undefined },
      LayoutAnimation: {},
      UIManager: {},
      useWindowDimensions: () => ({ height: 900, width: 420 }),
    },
    'react-native-gesture-handler': { Gesture, GestureDetector: 'GestureDetector' },
    'react-native-reanimated': {
      View: 'AnimatedView',
      LinearTransition: { duration: () => undefined },
      useSharedValue: (value: unknown) =>
        slot(() => {
          const state = { value };
          shared.push(state);
          return state;
        }),
      useAnimatedStyle: () => ({}),
      useAnimatedReaction: (prepare: () => unknown, react: (now: unknown, before: unknown) => void) => {
        const held = slot(() => ({ before: null }));
        reactions[0] = () => {
          const now = prepare();
          react(now, held.before);
          held.before = now;
        };
      },
      // The value lands at once; the spring it came with is kept for the test.
      withSpring: (value: unknown, config: unknown) => {
        springs.push({ to: value, ...(config as object) });
        return value;
      },
      withTiming: (value: unknown) => value,
    },
    '../../theme/ThemeProvider': { useForgeTheme: () => ({}) },
    '../../theme/motion': {
      useForgeReducedMotion: () => reducedMotion,
      sheetResizeDuration: { value: 180 },
      forgeMotion: { sheetSpring: {}, sheetEnter: 0, sheetExit: 0 },
    },
    '../../theme/scale': { scaleUI: (value: unknown) => value },
    './haptics': { lightHaptic: () => undefined },
    '../../state/NoticeContext': { NoticeLayer: 'NoticeLayer' },
    './forgeKeyboard': {
      dismissForgeKeyboard: () => undefined,
      addForgeSheetKeyboardListener: (listener: (height: number, event: unknown) => void) => {
        keyboard.push(listener);
        return { remove: () => undefined };
      },
    },
    './ForgeControlSurface': { ForgeControlSurface: { Provider: 'SurfaceProvider' } },
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) },
  };
  const source = ts.transpileModule(
    readFileSync('src/components/ui/ForgeBottomSheet.tsx', 'utf8'),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        jsx: ts.JsxEmit.React,
        esModuleInterop: true,
      },
    },
  ).outputText;
  const exports: any = {};
  runInNewContext(source, {
    exports,
    require: (name: string) => {
      if (!(name in mocks)) throw new Error(`Unstubbed native import: ${name}`);
      return mocks[name];
    },
    setTimeout: (run: () => void) => timers.push(run),
    clearTimeout: () => undefined,
    requestAnimationFrame: () => 0,
    cancelAnimationFrame: () => undefined,
  });
  /** Draws the sheet with working state and effects, until it settles. */
  const mount = (props: any) => {
    const draw = () => {
      let tree;
      do {
        dirty = false;
        cursor = 0;
        tree = exports.ForgeBottomSheet(props);
        cursor = -1;
        for (const run of effects.splice(0)) run();
      } while (dirty);
      return tree;
    };
    return { draw, set: (next: any) => { props = { ...props, ...next }; } };
  };
  return { exports, contexts, callbacks, shared, springs, timers, reactions, keyboard, mount };
}
function providers(node: any): any[] {
  if (!node || typeof node !== 'object') return [];
  return [
    node.type === 'Provider' ? node : null,
    ...(node.props?.children ?? []).flat().flatMap(providers),
  ].filter(Boolean);
}
test('native handle, header and compact body own different handlers but share dismissal state', () => {
  const { exports, contexts, callbacks, shared } = loadSheet();
  let closed = 0;
  const tree = exports.ForgeBottomSheet({
    visible: true,
    onClose: () => closed++,
    children: 'Content',
    dismissThreshold: 80,
  });
  const factory = providers(tree)[0].props.value;
  contexts[0].value = factory;
  const handle = exports.ForgeBottomSheetHandle();
  const header = exports.ForgeBottomSheetDragArea({ children: 'Header' });
  const body = exports.ForgeBottomSheetDragArea({ children: 'Choices' });
  expect(handle.props.gesture).not.toBe(header.props.gesture);
  expect(header.props.gesture).not.toBe(body.props.gesture);
  expect(body.props.gesture).not.toBe(handle.props.gesture);
  const pans = callbacks.filter((callback) => callback.onUpdate);
  expect(pans).toHaveLength(3);
  shared[0].value = 0;
  pans[0].onStart();
  pans[0].onUpdate({ translationY: 10 });
  expect(shared[0].value).toBe(10);
  pans[2].onStart();
  pans[2].onUpdate({ translationY: 90 });
  expect(shared[0].value).toBe(100);
  pans[2].onEnd({ translationY: 90, velocityY: 0 }, true);
  expect(closed).toBe(1);
});

function nodes(node: any): any[] {
  if (!node || typeof node !== 'object') return [];
  return [node, ...(node.props?.children ?? []).flat().flatMap(nodes)];
}
test('sheet surface does not capture text-selection touches for keyboard dismissal', () => {
  const { exports } = loadSheet();
  const tree = exports.ForgeBottomSheet({ visible: true, onClose: () => undefined, children: 'Editable content' });
  for (const node of nodes(tree)) {
    expect(node.props.onStartShouldSetResponderCapture).toBeUndefined();
    expect(node.props.onResponderRelease).toBeUndefined();
  }
});

// An open sheet with moving values, measured at 600 points on a 900 point screen.
const moving = (extra: any = {}) => {
  const sheet = loadSheet(false);
  const view = { closes: 0, refuse: false, keepOpen: false };
  const mounted = sheet.mount({
    visible: true,
    onClose: () => {
      view.closes += 1;
      if (!view.keepOpen) mounted.set({ visible: false });
    },
    onBeforeClose: () => !view.refuse,
    children: 'Content',
    dismissThreshold: 190,
    closeDistance: 300,
    ...extra,
  });
  const surface = nodes(mounted.draw()).find((node) => node.props.onLayout);
  surface.props.onLayout({ nativeEvent: { layout: { height: 600 } } });
  // In the order the sheet makes them.
  const [translateY, , closing] = sheet.shared;
  const end = (translationY: number, velocityY: number, completed = true) => {
    providers(mounted.draw())[0].props.value();
    const pan = sheet.callbacks.at(-1)!;
    pan.onStart();
    pan.onUpdate({ translationY });
    expect(translateY.value).toBe(translationY);
    pan.onEnd({ translationY, velocityY }, completed);
    return pan;
  };
  translateY.value = 0;
  return { ...sheet, view, mounted, translateY, closing, end, isMounted: () => mounted.draw() !== null };
};

test('a flick leaves with the speed of the finger, past the measured height, and unmounts', () => {
  const sheet = moving();
  const pan = sheet.end(60, 1400);
  expect(sheet.springs.at(-1)).toMatchObject({ to: 600 + 16 + 44, velocity: 1400 });
  expect(sheet.view.closes).toBe(1);
  // The finger still down, or a second flick, changes nothing.
  pan.onUpdate({ translationY: 10 });
  pan.onEnd({ translationY: 10, velocityY: 1400 }, true);
  expect(sheet.translateY.value).toBe(660);
  expect(sheet.view.closes).toBe(1);
  sheet.reactions[0]();
  expect(sheet.isMounted()).toBe(false);
});

test('a lost animation still unmounts the sheet, from the fallback timer', () => {
  const sheet = moving();
  sheet.end(60, 1400);
  expect(sheet.isMounted()).toBe(true);
  sheet.timers.at(-1)!();
  expect(sheet.isMounted()).toBe(false);
});

test('a slow short drag, or a touch the system takes away, comes back with its speed', () => {
  const sheet = moving();
  sheet.end(60, 200);
  expect(sheet.springs.at(-1)).toMatchObject({ to: 0, velocity: 200 });
  sheet.end(260, 1400, false);
  expect(sheet.springs.at(-1)).toMatchObject({ to: 0 });
  expect(sheet.view.closes).toBe(0);
  expect(sheet.isMounted()).toBe(true);
  expect(sheet.closing.value).toBe(false);
});

test('a close refused for unsaved edits brings the flicked sheet back, ready to be dragged again', () => {
  const sheet = moving();
  sheet.view.refuse = true;
  sheet.end(60, 1400);
  expect(sheet.view.closes).toBe(0);
  expect(sheet.translateY.value).toBe(0);
  expect(sheet.closing.value).toBe(false);
  sheet.reactions[0]();
  expect(sheet.isMounted()).toBe(true);
  sheet.view.refuse = false;
  sheet.end(60, 1400);
  expect(sheet.view.closes).toBe(1);
  sheet.reactions[0]();
  expect(sheet.isMounted()).toBe(false);
});

test('a sheet its parent keeps open is shown again instead of staying over the app unseen', () => {
  const sheet = moving();
  sheet.view.keepOpen = true;
  sheet.end(60, 1400);
  sheet.reactions[0]();
  const tree = sheet.mounted.draw();
  expect(sheet.translateY.value).toBe(0);
  expect(sheet.closing.value).toBe(false);
  expect(nodes(tree).find((node) => node.type === 'View').props.pointerEvents).toBe('auto');
});

test('a sheet opened again while it leaves keeps its new state', () => {
  const sheet = moving();
  sheet.end(60, 1400);
  sheet.mounted.draw();
  const fallback = sheet.timers.at(-1)!;
  sheet.mounted.set({ visible: true });
  sheet.mounted.draw();
  fallback();
  expect(sheet.isMounted()).toBe(true);
  expect(sheet.closing.value).toBe(false);
});

test('a sheet closed with the keyboard up leaves the whole screen before it unmounts', () => {
  const sheet = moving();
  sheet.keyboard.at(-1)!(300, { duration: 250 });
  sheet.mounted.draw();
  sheet.mounted.set({ visible: false });
  sheet.mounted.draw();
  // Past its own height, but the keyboard had lifted it: part of it is still on screen.
  sheet.translateY.value = 700;
  sheet.reactions[0]();
  expect(sheet.isMounted()).toBe(true);
  sheet.translateY.value = 900;
  sheet.reactions[0]();
  expect(sheet.isMounted()).toBe(false);
});

test('a sheet that waited for its content to open is still seen while it leaves', () => {
  const sheet = moving({ waitForContentLayoutBeforeEnter: true });
  const surface = () => nodes(sheet.mounted.draw()).find((node) => node.props.onLayout);
  const opacity = () => Object.assign({}, ...surface().props.style.filter(Boolean)).opacity;
  expect(opacity()).toBeUndefined();
  sheet.mounted.set({ visible: false });
  expect(opacity()).toBeUndefined();
  // A layout during the exit must not put the sheet back at the start of its entrance.
  sheet.translateY.value = 100;
  surface().props.onLayout({ nativeEvent: { layout: { height: 500 } } });
  expect(sheet.translateY.value).toBe(100);
});

test('a sheet keeps its size while it leaves, also when closing resets the view inside it', () => {
  const sheet = moving({ style: { height: 600 } });
  sheet.mounted.set({ visible: false, style: { height: 828 } });
  const surface = nodes(sheet.mounted.draw()).find((node) => node.props.onLayout);
  expect(Object.assign({}, ...surface.props.style.filter(Boolean)).height).toBe(600);
});

test('the native size transition holds its target, so the frame Reanimated drops at the end is not the last size', () => {
  const source = ts.transpileModule(readFileSync('src/theme/motion.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true },
  }).outputText;
  const exports: any = {};
  runInNewContext(source, {
    exports,
    require: (name: string) =>
      name === 'react-native'
        ? { Platform: { OS: 'ios' } }
        : {
            Easing: { out: () => 'ease-out', cubic: 'cubic' },
            LinearTransition: { duration: () => ({ easing: () => 'linear' }) },
            makeMutable: (value: unknown) => ({ value }),
            withTiming: (to: number, config: { duration: number }) => ({ to, duration: config.duration }),
            withSequence: (...steps: unknown[]) => steps,
          },
  });
  const { initialValues, animations } = exports.sheetResizeTransition({
    currentOriginX: 0, currentOriginY: 100, currentWidth: 400, currentHeight: 700,
    targetOriginX: 0, targetOriginY: 500, targetWidth: 400, targetHeight: 300,
  });
  expect(initialValues).toMatchObject({ originY: 100, height: 700 });
  expect(animations.height).toHaveLength(2);
  expect(animations.height[0]).toEqual({ to: 300, duration: 180 });
  expect(animations.height[1].to).toBe(300);
  expect(animations.height[1].duration).toBeGreaterThan(50);
  expect(animations.originY.map(({ to }: { to: number }) => to)).toEqual([500, 500]);
});
