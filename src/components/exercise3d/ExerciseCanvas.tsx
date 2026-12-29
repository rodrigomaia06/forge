'use dom';
// The WebGL canvas of an exercise animation. On iOS and Android Expo runs this component in a
// web view, so it gets only serialisable props and async callbacks; on the web it renders in place.
import { useEffect, useRef } from 'react';
import type { DOMProps } from 'expo/dom';

import { ExercisePlayer } from './player';

export default function ExerciseCanvas({
  clip,
  strengths,
  accent,
  background,
  playing,
  readFile,
  onReady,
  onTurn,
  onFail,
}: {
  clip: string;
  /** How strongly to colour each muscle of the clip, from 0 to 1. */
  strengths: number[];
  accent: string;
  background: string;
  playing: boolean;
  /** The bytes of a packed file, or its base64 text when they cross the web-view bridge. */
  readFile: (name: string) => Promise<ArrayBuffer | string>;
  onReady: () => Promise<void>;
  /** The first time a drag turns the body. */
  onTurn: () => Promise<void>;
  onFail: (reason: string) => Promise<void>;
  dom?: DOMProps;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const player = useRef<ExercisePlayer | null>(null);
  const callbacks = useRef({ readFile, onReady, onTurn, onFail });
  callbacks.current = { readFile, onReady, onTurn, onFail };
  const wantsToPlay = useRef(playing);
  wantsToPlay.current = playing;

  useEffect(() => {
    let current = true;
    const fail = (error: unknown) => {
      if (current) void callbacks.current.onFail(String(error));
    };
    try {
      const next = new ExercisePlayer(canvas.current!, {
        accent,
        background,
        onTurn: () => void callbacks.current.onTurn(),
        read: async (name) => bytesOf(await callbacks.current.readFile(name)),
      });
      player.current = next;
      if (!wantsToPlay.current) next.pause();
      next.load(clip, strengths).then((shown) => {
        if (shown && current) void callbacks.current.onReady();
      }, fail);
    } catch (error) {
      // No WebGL.
      fail(error);
    }
    return () => {
      current = false;
      player.current?.dispose();
      player.current = null;
    };
    // The colours have their own effect; `strengths` belongs to the clip.
  }, [clip]);

  useEffect(() => player.current?.setColors(accent, background), [accent, background]);
  useEffect(() => {
    if (playing) player.current?.play();
    else player.current?.pause();
  }, [playing]);

  return (
    <div style={{ position: 'absolute', inset: 0, background, overflow: 'hidden' }}>
      <canvas ref={canvas} aria-hidden style={{ display: 'block', width: '100%', height: '100%' }} />
    </div>
  );
}

function bytesOf(file: ArrayBuffer | string): ArrayBuffer {
  if (typeof file !== 'string') return file;
  const text = atob(file);
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  return bytes.buffer;
}
