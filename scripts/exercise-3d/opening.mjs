// Chooses how an exercise opens, and draws it. It runs in the page of browser.mjs, with the app's own player.
import { Color, ShaderMaterial, Vector3, WebGLRenderTarget } from 'three';
import { ExercisePlayer } from '/player/index';
import { ASPECT, FADE } from '/player/view';

const TAN = Math.tan((3 * Math.PI) / 180);
/** The empty share at each edge: the picture fades there. */
const MARGIN = FADE + 0.005;
/** How near a hand, a foot or the body a moving part must come, in metres, to count as what the body moves. */
const REACH = 0.4;
/** The same for the parts of a machine, which have the plates a little further from the feet or hands. */
const REACH_MACHINE = 0.5;
/** The size of the pictures the views are compared by. */
const [WIDE, HIGH] = [96, 80];
const radians = (degrees) => (degrees * Math.PI) / 180;

const player = new ExercisePlayer(document.querySelector('canvas'), {
  accent: '#000000',
  background: '#000000',
  onTurn: () => {},
  read: async (name) => {
    const response = await fetch(`/assets/${name}`);
    if (!response.ok) throw new Error(`${response.status} for "${name}"`);
    return response.arrayBuffer();
  },
});
player.pause();

const ANYWHERE = { center: [0, 1, 0], angle: 0, height: 10, tall: 2, aspect: ASPECT, at: 0, turn: [0] };

function show(frame) {
  player.clock = frame;
  player.draw();
}

/** The vertices of an object in the scene, one in `step`. */
function* vertices(object, step) {
  object.updateMatrixWorld(true);
  const points = object.geometry.getAttribute('position');
  for (let i = 0; i < points.count; i += step) {
    yield new Vector3().fromBufferAttribute(points, i).applyMatrix4(object.matrixWorld);
  }
}

/**
 * What must stay in the picture over the whole loop: the body, what it holds, and the parts that move close to it. One
 * list of points per moment; in each the first `body` points are the skin, in the same order every time.
 */
function moments(count = 16) {
  const { skin, props, parts, rigid } = player.loaded;
  const bones = skin.joints.map(({ name }) => name);
  const limbs = [];
  for (let i = 0, c = 0; i < skin.spans.length; c += skin.spans[i++]) {
    if (/^(grip|foot)/.test(bones[skin.bones[c]]) && i % 40 === 0) limbs.push(i);
  }
  const all = [];
  let body = 0;
  for (let m = 0; m < count; m++) {
    show(Math.floor((m * skin.frames) / count));
    const points = [];
    const at = (i) => new Vector3().fromArray(skin.points, 3 * i);
    for (let i = 0; i < skin.points.length / 3; i += 9) points.push(at(i));
    body = points.length;
    const near = [...limbs.map(at), ...points.filter((_, i) => i % 12 === 0)];
    const touches = (point) => near.some((other) => other.distanceToSquared(point) < REACH ** 2);
    for (const [, object] of props) points.push(...vertices(object, 5));
    parts.forEach((part, i) => {
      if (!part.visible) return;
      for (const end of [0, 3]) {
        const point = new Vector3().fromArray(skin.ends, 6 * i + end);
        if (touches(point)) points.push(point);
      }
    });
    const hands = limbs.map(at);
    for (const part of rigid) {
      for (const point of vertices(part, 23)) {
        if (hands.some((hand) => hand.distanceToSquared(point) < REACH_MACHINE ** 2)) points.push(point);
      }
    }
    all.push(points);
  }
  return { all, body };
}

function axes(angle, height) {
  const [a, h] = [radians(angle), radians(height)];
  const from = new Vector3(Math.sin(a) * Math.cos(h), Math.sin(h), Math.cos(a) * Math.cos(h));
  const right = new Vector3(Math.cos(a), 0, -Math.sin(a));
  return { from, right, top: new Vector3().crossVectors(from, right) };
}

/** Half the width and height that points take up around a centre, and the middle of them, as seen from a view. */
function extent(points, center, { from, right, top }, tall) {
  const distance = tall / (2 * TAN);
  const box = [Infinity, -Infinity, Infinity, -Infinity];
  for (const point of points) {
    const [dx, dy, dz] = [point.x - center.x, point.y - center.y, point.z - center.z];
    const scale = distance / (distance - (dx * from.x + dy * from.y + dz * from.z));
    const x = scale * (dx * right.x + dy * right.y + dz * right.z);
    const y = scale * (dx * top.x + dy * top.y + dz * top.z);
    box[0] = Math.min(box[0], x);
    box[1] = Math.max(box[1], x);
    box[2] = Math.min(box[2], y);
    box[3] = Math.max(box[3], y);
  }
  return box;
}

const tallFor = (across, along, aspect = ASPECT) => Math.max((along * aspect) / ASPECT, across / ASPECT) / (1 - 2 * MARGIN);

/** The closest view from an angle that shows all points. It turns around the middle of the body. */
function fit(points, middle, angle, height) {
  const view = axes(angle, height);
  const center = middle.clone();
  let tall = 3;
  for (let pass = 0; pass < 5; pass++) {
    const [left, right, low, high] = extent(points, center, view, tall);
    center.addScaledVector(view.right, (left + right) / 2).addScaledVector(view.top, (low + high) / 2);
    tall = tallFor(right - left, high - low);
  }
  return { center, tall };
}

/** How tall the picture must be to show all points around a fixed centre. */
function needed(points, center, angle, height, aspect) {
  let tall = 3;
  for (let pass = 0; pass < 4; pass++) {
    const [left, right, low, high] = extent(points, center, axes(angle, height), tall);
    tall = tallFor(2 * Math.max(-left, right), 2 * Math.max(-low, high), aspect);
  }
  return tall;
}

const target = new WebGLRenderTarget(WIDE, HIGH);
const pixels = new Uint8Array(4 * WIDE * HIGH);
/** Red is a worked muscle, green the body; equipment is black. */
const flat = (code) =>
  new ShaderMaterial({
    side: 2,
    vertexShader: `attribute float paint; varying float mark;
      void main() { mark = paint; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `varying float mark; void main() { gl_FragColor = ${code}; }`,
  });
const BODY = flat('vec4(clamp(mark, 0.0, 1.0), 1.0, 0.0, 1.0)');
const THING = flat('vec4(0.0, 0.0, 0.0, 1.0)');

/** The body and muscle pixels of the current view, with the equipment in front of them or without it. */
function count(equipment) {
  const { group } = player.loaded;
  const kept = group.children.map((child) => [child, child.material, child.visible]);
  group.children.forEach((child, i) => {
    if (i && (!equipment || [child.material].flat()[0].transparent)) child.visible = false;
    child.material = i ? THING : BODY;
  });
  player.renderer.setRenderTarget(target);
  player.renderer.render(player.scene, player.camera);
  player.renderer.readRenderTargetPixels(target, 0, 0, WIDE, HIGH, pixels);
  player.renderer.setRenderTarget(null);
  kept.forEach(([child, material, visible]) => Object.assign(child, { material, visible }));
  let [body, muscle] = [0, 0];
  for (let i = 0; i < pixels.length; i += 4) {
    if (!pixels[i + 1]) continue;
    body++;
    muscle += pixels[i] / 255;
  }
  return { body, muscle };
}

const apart = (a, b) => Math.abs(((((a - b) % 360) + 540) % 360) - 180);
const round = (value, digits = 3) => Number(value.toFixed(digits));

/**
 * How an exercise opens. `source` is the camera direction its author chose. Without an angle in `wanted`, the best of 24
 * around the body: one that shows much of the body and of the worked muscles, large, clear of the machine, and the
 * movement from the side it goes along.
 */
async function open(exercise, strengths, source, wanted = {}) {
  await player.load({ ...exercise, view: ANYWHERE }, strengths);
  const { all, body } = moments();
  const points = all.flat();
  const middle = new Vector3();
  for (const list of all) for (let i = 0; i < body; i++) middle.add(list[i]);
  middle.divideScalar(all.length * body);
  const authored = (Math.atan2(source[0], source[2]) * 180) / Math.PI;
  const level = (Math.asin(source[1] / Math.hypot(...source)) * 180) / Math.PI;
  const height = wanted.height ?? round(Math.min(24, Math.max(5, level)), 1);

  let angle = wanted.angle;
  let scores;
  if (angle === undefined) {
    const length = (delta) => Math.hypot(delta.x, delta.y, delta.z);
    const moves = [];
    all.forEach((list, m) => {
      const next = all[(m + 1) % all.length];
      for (let i = 0; i < body; i += 7) moves.push(new Vector3().subVectors(next[i], list[i]));
    });
    const whole = moves.reduce((sum, move) => sum + length(move), 0) || 1;
    const views = Array.from({ length: 24 }, (_, i) => {
      const turned = ((authored + 15 * i + 540) % 360) - 180;
      const { center, tall } = fit(points, middle, turned, height);
      const { from } = axes(turned, height);
      return {
        angle: turned,
        view: { ...ANYWHERE, center: center.toArray(), angle: turned, height, tall },
        motion: moves.reduce((sum, move) => sum + Math.sqrt(Math.max(0, move.lengthSq() - move.dot(from) ** 2)), 0) / whole,
        clear: { body: 0, muscle: 0 },
        seen: { body: 0, muscle: 0 },
      };
    });
    for (const share of [0, 0.25, 0.5]) {
      show(Math.floor(share * player.frames));
      for (const item of views) {
        player.exercise = { ...exercise, view: item.view };
        player.camera.aspect = ASPECT;
        player.look();
        for (const [key, equipment] of [['clear', false], ['seen', true]]) {
          const { body: shown, muscle } = count(equipment);
          item[key].body += shown;
          item[key].muscle += muscle;
        }
      }
    }
    // Half by how much of the card the body fills, half by how much of it shows: a lying body seen from its feet fills a
    // card, but shows little.
    for (const { seen, view } of views) seen.spread = seen.body * view.tall ** 2;
    const most = (pick) => Math.max(1e-6, ...views.map(pick));
    const [size, spread] = [most((v) => v.seen.body), most((v) => v.seen.spread)];
    const [muscle, motion] = [most((v) => v.seen.muscle), most((v) => v.motion)];
    for (const view of views) {
      const open = view.seen.body / Math.max(1, view.clear.body);
      view.score =
        open ** 1.5 *
          (0.2 * (view.seen.body / size) +
            0.2 * (view.seen.spread / spread) +
            0.3 * (view.seen.muscle / muscle) +
            0.3 * (view.motion / motion)) +
        0.12 * Math.cos(radians(apart(view.angle, authored)));
    }
    views.sort((a, b) => b.score - a.score);
    angle = views[0].angle;
    scores = views.map((view) => [Math.round(view.angle), round(view.score, 2)]);
  }
  const { center, tall } = fit(points, middle, angle, height);
  const closer = tall / (wanted.zoom ?? 1);
  if (wanted.center) {
    const { right, top } = axes(angle, height);
    center.addScaledVector(right, -wanted.center[0] * closer * ASPECT).addScaledVector(top, -wanted.center[1] * closer);
  }
  const view = {
    center: center.toArray().map((value) => round(value)),
    angle: round(angle, 1),
    height,
    tall: round(closer),
    aspect: ASPECT,
    at: Math.floor((wanted.at ?? 0) * player.frames) % player.frames,
    turn: [round(closer)],
  };
  const empty = emptyRows(await loop({ ...exercise, view }, strengths));
  // In whole pixels, so that the still picture has the shape of the live one.
  const tallest = player.canvas.clientWidth / ASPECT;
  const lowest = player.canvas.clientWidth / WIDEST;
  const tight = Math.max(lowest, Math.ceil((tallest * (1 - 2 * empty)) / (1 - 2 * MARGIN)));
  if (tight < tallest * TRIM) view.aspect = round(player.canvas.clientWidth / Math.round(tight));
  for (let i = 1; i < 12; i++) view.turn.push(round(needed(points, center, angle + 30 * i, height, view.aspect), 2));
  return { view, hint: emptyCorner(await loop({ ...exercise, view }, strengths)), scores };
}

/** The widest picture, and how much lower than usual one must be to be worth another shape. */
const WIDEST = 1.7;
const TRIM = 0.95;

/** The opacity of the card's picture, at one pixel per point: at each point the most of some moments of the loop. */
async function loop(exercise, strengths, count = 8) {
  let most;
  for (let m = 0; m < count; m++) {
    const drawn = m ? snapshot((m * player.frames) / count) : await draw(exercise, strengths, { accent: '#000000' });
    const [width, height] = [player.canvas.clientWidth, player.canvas.clientHeight];
    const small = new OffscreenCanvas(width, height).getContext('2d');
    small.drawImage(drawn, 0, 0, width, height);
    const { data } = small.getImageData(0, 0, width, height);
    most ??= { width, height, opacity: new Uint8Array(width * height) };
    for (let i = 0; i < most.opacity.length; i++) most.opacity[i] = Math.max(most.opacity[i], data[4 * i + 3]);
  }
  return most;
}

/** Less than this is the soft edge of a shadow. */
const SEEN = 40;

/** The share of the height that is empty both at the top and at the bottom. */
function emptyRows({ width, height, opacity }) {
  const filled = (row) => opacity.subarray(row * width, (row + 1) * width).some((value) => value > SEEN);
  let rows = 0;
  while (rows < height / 2 && !filled(rows) && !filled(height - 1 - rows)) rows++;
  return rows / height;
}

/** The corner where the hint to drag covers least; the first one of equals. Its box fits the longest translation. */
function emptyCorner({ width, height, opacity }) {
  const [inset, wide, high] = [12, 160, 18];
  let best;
  for (const corner of ['top-left', 'top-right', 'bottom-left', 'bottom-right']) {
    const left = corner.endsWith('left') ? inset : width - inset - wide;
    const top = corner.startsWith('top') ? inset : height - inset - high;
    let covered = 0;
    for (let y = top; y < top + high; y++) for (let x = left; x < left + wide; x++) covered += opacity[y * width + x] > SEEN;
    if (!best || covered < best.covered) best = { corner, covered };
  }
  return best.corner;
}

/** Draws an exercise as it opens, or at another moment of the loop, on a background or on none. */
async function draw(exercise, strengths, { accent, background = null, at, turn = 0 }) {
  player.setColors(accent, '#000000');
  await player.load(exercise, strengths);
  player.scene.background = background && new Color(background);
  if (at !== undefined) show(Math.floor(at * player.frames) % player.frames);
  player.canvas.style.height = `${Math.round(player.canvas.clientWidth / exercise.view.aspect)}px`;
  player.resize();
  const { target: middle } = player.controls;
  player.camera.position.sub(middle).applyAxisAngle(player.camera.up, radians(turn)).add(middle);
  player.camera.lookAt(middle);
  return snapshot();
}

/** The picture as the card shows it now, or at a frame of the loop. */
function snapshot(frame) {
  if (frame !== undefined) show(Math.floor(frame));
  player.step();
  player.renderer.render(player.scene, player.camera);
  const { width, height } = player.canvas;
  const picture = new OffscreenCanvas(width, height);
  const context = picture.getContext('2d');
  context.drawImage(player.canvas, 0, 0);
  // The app fades the live picture into the card in the same way.
  context.globalCompositeOperation = 'destination-in';
  for (const [x, y] of [[width, 0], [0, height]]) {
    const fade = context.createLinearGradient(0, 0, x, y);
    fade.addColorStop(0, 'transparent');
    fade.addColorStop(FADE, 'black');
    fade.addColorStop(1 - FADE, 'black');
    fade.addColorStop(1, 'transparent');
    context.fillStyle = fade;
    context.fillRect(0, 0, width, height);
  }
  return picture;
}

async function base64(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let text = '';
  for (const byte of bytes) text += String.fromCharCode(byte);
  return btoa(text);
}

/** The still picture of an exercise, as WebP in base64. */
async function still(exercise, strengths, { accent, scale, quality }) {
  const drawn = await draw(exercise, strengths, { accent });
  const picture = new OffscreenCanvas(Math.round(drawn.width * scale), Math.round(drawn.height * scale));
  const context = picture.getContext('2d');
  context.imageSmoothingQuality = 'high';
  context.drawImage(drawn, 0, 0, picture.width, picture.height);
  return base64(await picture.convertToBlob({ type: 'image/webp', quality }));
}

/** A picture made smaller and packed again as WebP, in base64. */
async function shrink(url, size, quality) {
  const bitmap = await createImageBitmap(await (await fetch(url)).blob());
  const picture = new OffscreenCanvas(size, size);
  const context = picture.getContext('2d');
  context.imageSmoothingQuality = 'high';
  context.drawImage(bitmap, 0, 0, size, size);
  return base64(await picture.convertToBlob({ type: 'image/webp', quality }));
}

/** One card of a sheet: the picture as the app shows it, `width` pixels wide. */
async function card(exercise, strengths, options, width) {
  const drawn = await draw(exercise, strengths, options);
  const picture = new OffscreenCanvas(width, Math.round((width * drawn.height) / drawn.width));
  const context = picture.getContext('2d');
  context.imageSmoothingQuality = 'high';
  context.fillStyle = options.background;
  context.fillRect(0, 0, picture.width, picture.height);
  context.drawImage(drawn, 0, 0, picture.width, picture.height);
  return base64(await picture.convertToBlob({ type: 'image/png' }));
}

/** Cards with their names, as one PNG in base64. */
async function sheet(cards, { columns, width, height, background, dark }) {
  const [gap, line] = [12, 22];
  const rows = Math.ceil(cards.length / columns);
  const picture = new OffscreenCanvas(gap + columns * (width + gap), gap + rows * (height + line + gap));
  const context = picture.getContext('2d');
  context.fillStyle = dark ? '#000000' : '#ffffff';
  context.fillRect(0, 0, picture.width, picture.height);
  context.font = '14px sans-serif';
  for (const [i, [name, data]] of cards.entries()) {
    const [x, y] = [gap + (i % columns) * (width + gap), gap + Math.floor(i / columns) * (height + line + gap)];
    context.save();
    context.beginPath();
    context.roundRect(x, y, width, height + line, 14);
    context.fillStyle = background;
    context.fill();
    context.clip();
    context.drawImage(await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob()), x, y);
    context.fillStyle = dark ? '#ffffff' : '#000000';
    context.fillText(name, x + 10, y + height + 14, width - 20);
    context.restore();
  }
  return base64(await picture.convertToBlob({ type: 'image/png' }));
}

window.exercise3d = { open, still, shrink, card, sheet };
