import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

function keyboardBridge(platform = 'android') {
  const system = new Map<string, (event: unknown) => void>();
  const systemListeners = new Map<string, Set<(event: unknown) => void>>();
  let systemDismissals = 0;
  const lifecycle = new Set<(state: string) => void>();
  const timers = new Map<number, () => void>();
  let timerId = 0;
  const appState = {
    currentState: 'active',
    addEventListener: (_name: string, callback: (state: string) => void) => {
      lifecycle.add(callback);
      return { remove: () => lifecycle.delete(callback) };
    },
  };
  const exports: any = {};
  const source = ts.transpileModule(readFileSync('src/components/ui/forgeKeyboard.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;
  runInNewContext(source, { exports,
    setTimeout: (callback: () => void) => { timers.set(++timerId, callback); return timerId; },
    clearTimeout: (id: number) => timers.delete(id),
    require: (name: string) => {
    if (name === 'react-native') return {
      Platform: { OS: platform }, AppState: appState, Dimensions: { get: () => ({ height: 852 }) },
      Keyboard: { metrics: () => ({ height: 200 }), dismiss: () => systemDismissals++,
        addListener: (name: string, callback: (event: unknown) => void) => {
          const listeners = systemListeners.get(name) ?? new Set();
          listeners.add(callback);
          systemListeners.set(name, listeners);
          system.set(name, event => listeners.forEach(listener => listener(event)));
          return { remove: () => { listeners.delete(callback); if (!listeners.size) system.delete(name); } };
        } },
    };
    throw new Error(`Unexpected import ${name}`);
  } });
  return { exports, system,
    state: (state: string) => { appState.currentState = state; lifecycle.forEach(callback => callback(state)); },
    flush: () => { const pending = [...timers.values()]; timers.clear(); pending.forEach(callback => callback()); },
    lifecycle,
    dismissals: () => systemDismissals,
  };
}

test('iPhone app switching preserves layout and ignores the unchanged returning keyboard', () => {
  const bridge = keyboardBridge('ios');
  const shows: any[] = [], hides: any[] = [];
  const show = bridge.exports.addForgeKeyboardListener('keyboardWillShow', (event: unknown) => shows.push(event));
  const hide = bridge.exports.addForgeKeyboardListener('keyboardWillHide', (event: unknown) => hides.push(event));
  const frame = { height: 300, width: 393, screenX: 0, screenY: 550 };
  const event = { endCoordinates: frame, isEventFromThisApp: true };
  bridge.system.get('keyboardWillShow')!(event);
  bridge.system.get('keyboardWillHide')!(event);
  bridge.state('inactive');
  bridge.flush();
  bridge.state('background');
  bridge.system.get('keyboardWillShow')!({ ...event, endCoordinates: { ...frame, height: 250 } });
  bridge.system.get('keyboardWillHide')!(event);
  bridge.flush();
  bridge.state('active');
  bridge.system.get('keyboardWillShow')!({ ...event, isEventFromThisApp: false });
  bridge.system.get('keyboardWillShow')!(event);
  expect(shows).toHaveLength(1);
  expect(hides).toHaveLength(0);
  bridge.system.get('keyboardWillHide')!(event);
  bridge.flush();
  expect(hides).toHaveLength(1);
  bridge.state('inactive');
  bridge.state('active');
  bridge.system.get('keyboardWillShow')!(event);
  expect(shows).toHaveLength(2);
  show.remove(); hide.remove();
  expect(bridge.lifecycle.size).toBe(0);
});

test('a changed iPhone keyboard frame after app switching still updates layout', () => {
  const bridge = keyboardBridge('ios');
  const events: any[] = [];
  bridge.exports.addForgeKeyboardListener('keyboardWillChangeFrame', (event: unknown) => events.push(event));
  const frame = { height: 300, width: 393, screenX: 0, screenY: 550 };
  bridge.system.get('keyboardWillChangeFrame')!({ endCoordinates: frame });
  bridge.state('inactive');
  bridge.state('active');
  bridge.system.get('keyboardWillChangeFrame')!({ endCoordinates: { ...frame, screenY: 500, height: 350 } });
  expect(events).toHaveLength(2);
  expect(events[1].endCoordinates.height).toBe(350);
});

test('removing an iPhone listener cancels a queued dismissal', () => {
  const bridge = keyboardBridge('ios');
  const events: unknown[] = [];
  const listener = bridge.exports.addForgeKeyboardListener('keyboardWillHide', (event: unknown) => events.push(event));
  bridge.system.get('keyboardWillHide')!({ endCoordinates: { height: 0 } });
  listener.remove();
  bridge.flush();
  expect(events).toHaveLength(0);
});

test('Android forwards system keyboard events and dismisses the system keyboard', () => {
  const bridge = keyboardBridge();
  const shows: unknown[] = [], hides: unknown[] = [];
  const show = bridge.exports.addForgeKeyboardListener('keyboardDidShow', (event: unknown) => shows.push(event));
  const hide = bridge.exports.addForgeKeyboardListener('keyboardDidHide', (event: unknown) => hides.push(event));
  bridge.system.get('keyboardDidShow')!({ endCoordinates: { height: 200 } });
  bridge.system.get('keyboardDidHide')!({ endCoordinates: { height: 0 } });
  expect(shows).toHaveLength(1);
  expect(hides).toHaveLength(1);
  expect(bridge.lifecycle.size).toBe(0);
  bridge.exports.dismissForgeKeyboard();
  expect(bridge.dismissals()).toBe(1);
  show.remove(); hide.remove();
  expect(bridge.system.size).toBe(0);
});


test('a sheet tracks iPhone keyboard resizing and ignores the disappearing frame until hide', () => {
  const bridge = keyboardBridge('ios');
  const heights: number[] = [];
  const subscription = bridge.exports.addForgeSheetKeyboardListener((height: number) => heights.push(height));
  const frame = { height: 300, width: 393, screenX: 0, screenY: 552 };
  bridge.system.get('keyboardWillShow')!({ endCoordinates: frame });
  bridge.system.get('keyboardWillChangeFrame')!({ endCoordinates: frame });
  bridge.system.get('keyboardWillChangeFrame')!({ endCoordinates: { ...frame, height: 350, screenY: 502 } });
  bridge.system.get('keyboardWillChangeFrame')!({ endCoordinates: { ...frame, height: 350, screenY: 852 } });
  expect(heights).toEqual([300, 350]);

  bridge.system.get('keyboardWillHide')!({ endCoordinates: frame });
  bridge.flush();
  expect(heights).toEqual([300, 350, 0]);

  subscription.remove();
  expect(bridge.lifecycle.size).toBe(0);
});
