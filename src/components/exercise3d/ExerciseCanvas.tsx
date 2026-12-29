'use dom';
// The WebGL canvas of an exercise animation. On iOS and Android Expo runs this component in a
// web view, so it gets only serialisable props and async callbacks; on the web it renders in place.
import { useEffect, useRef } from 'react';
import type { DOMProps } from 'expo/dom';

import type { Exercise3dData } from '../../data/readExercise3d';
import { ExercisePlayer, type Exercise } from './player';
import { FADE } from './player/view';

export default function ExerciseCanvas({
  id,
  exercise,
  strengths,
  accent,
  background,
  playing,
  readFiles,
  onReady,
  onTurn,
  onFail,
}: {
  /** The exercise. When it changes, the player stays, with its shaders and the files both use. */
  id: string;
  exercise: Exercise;
  /** How strongly to colour each muscle of the exercise, from 0 to 1. */
  strengths: number[];
  accent: string;
  background: string;
  playing: boolean;
  readFiles: () => Promise<Exercise3dData>;
  /** The opening frame is on the screen. */
  onReady: (id: string) => Promise<void>;
  /** The first time a drag turns the body. */
  onTurn: () => Promise<void>;
  onFail: (id: string, reason: string) => Promise<void>;
  dom?: DOMProps;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const player = useRef<ExercisePlayer | null>(null);
  const callbacks = useRef({ readFiles, onReady, onTurn, onFail });
  callbacks.current = { readFiles, onReady, onTurn, onFail };
  const wantsToPlay = useRef(playing);
  wantsToPlay.current = playing;
  const files = useRef<Promise<Exercise3dData>>(null);

  useEffect(() => {
    let current = true;
    const fail = (error: unknown) => {
      if (current) void callbacks.current.onFail(id, String(error));
    };
    try {
      files.current = callbacks.current.readFiles();
      player.current ??= new ExercisePlayer(canvas.current!, {
        accent,
        background,
        onTurn: () => void callbacks.current.onTurn(),
        read: async (name) => {
          const file = (await files.current!)[name];
          if (file === undefined) throw new Error(`The exercise came without "${name}"`);
          return bytesOf(file);
        },
      });
      if (!wantsToPlay.current) player.current.pause();
      player.current
        .load(exercise, strengths)
        .then((shown) => shown && painted())
        .then((shown) => {
          if (shown && current) void callbacks.current.onReady(id);
        })
        .catch(fail);
    } catch (error) {
      // No WebGL.
      fail(error);
    }
    return () => {
      current = false;
    };
    // The colours have their own effect; the other props belong to the exercise.
  }, [id]);
  useEffect(
    () => () => {
      player.current?.dispose();
      player.current = null;
    },
    [],
  );

  useEffect(() => player.current?.setColors(accent, background), [accent, background]);
  useEffect(() => {
    if (playing) player.current?.play();
    else player.current?.pause();
  }, [playing]);

  // The edges fade into the card, where a machine may be cut. The still pictures have the same fade.
  const fade = (direction: string) =>
    `linear-gradient(${direction}, ${background}, transparent ${100 * FADE}%, transparent ${100 - 100 * FADE}%, ${background})`;
  return (
    <div style={{ position: 'absolute', inset: 0, background, overflow: 'hidden' }}>
      <canvas ref={canvas} aria-hidden style={{ display: 'block', width: '100%', height: '100%' }} />
      <div
        style={{
          position: 'absolute',
          inset: 0,
          pointerEvents: 'none',
          background: `${fade('to right')}, ${fade('to bottom')}`,
        }}
      />
    </div>
  );
}

/** Waits until the frame just drawn is on the screen. A page that is not shown draws no frames, so not for long. */
function painted() {
  return new Promise<true>((done) => {
    requestAnimationFrame(() => requestAnimationFrame(() => done(true)));
    setTimeout(() => done(true), 100);
  });
}

function bytesOf(file: ArrayBuffer | string): ArrayBuffer {
  if (typeof file !== 'string') return file;
  const text = atob(file);
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  return bytes.buffer;
}
