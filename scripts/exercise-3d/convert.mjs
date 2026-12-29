// Turns one body, machine or clip of talktofit-3d-exercises into a packed Forge file, and checks the result with the
// app's own reader.
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { Matrix4, Quaternion, Vector3 } from 'three';

import { integers, mesh, nearby, pack, series, units } from './encode.mjs';
import { transpile } from './browser.mjs';

// The player's files are TypeScript that imports without extensions.
registerHooks({
  resolve: (specifier, context, next) =>
    next(/^\.\/\w+$/.test(specifier) && context.parentURL?.includes('/player/') ? `${specifier}.ts` : specifier, context),
  load: (url, context, next) =>
    url.includes('/exercise3d/player/')
      ? { format: 'module', source: transpile(readFileSync(new URL(url), 'utf8')), shortCircuit: true }
      : next(url, context),
});
const PLAYER = '../../src/components/exercise3d/player';
const { unpack } = await import(`${PLAYER}/asset.ts`);
const { makeJoint, Body, Skin } = await import(`${PLAYER}/skin.ts`);

/** Metres a pose, a hold or the skin may move by packing. */
const TOLERANCE = 0.0003;
/** Quaternions are kept to one part in this. */
const TURN = 16000;
const SHARE = 4095;

const triples = (values) => Array.from({ length: values.length / 3 }, (_, i) => values.slice(3 * i, 3 * i + 3));
const buffer = (bytes) => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length);

/** A machine or a weight: each corner once, without normals (see player/equipment.ts). */
export function equipment({ header, read }) {
  const places = Array.from(read('positions', Float32Array), units);
  const numbers = new Map();
  const weld = triples(places).map((place) => {
    const key = place.join();
    if (!numbers.has(key)) numbers.set(key, numbers.size);
    return numbers.get(key);
  });
  const corners = [...numbers.keys()].map((key) => key.split(',').map(Number));
  const indices = read('indices', Uint16Array);
  const triangles = [];
  let at = 0;
  const counts = header.counts.map((size) => {
    const before = triangles.length;
    for (const end = at + size; at < end; at += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => weld[indices[at + k]]);
      if (a !== b && b !== c && a !== c) triangles.push(a, b, c);
    }
    return (triangles.length - before) / 3;
  });
  const { sections, vertices, near } = mesh(triangles, counts);
  return pack(
    { counts, colors: header.colors },
    { ...sections, positions: nearby(vertices.flatMap((vertex) => corners[vertex]), 3, near) },
  );
}

/** What all bodies share, and the order its vertices and triangles now have. */
export function body(rig, zones) {
  const weld = rig.read('weld', Uint16Array);
  const uv = rig.read('uv', Uint16Array);
  const indices = Array.from(rig.read('indices', Uint16Array));
  const { sections, order, vertices, near } = mesh(indices, [indices.length / 3]);
  const skin = new Map();
  const welds = vertices.map((drawn) => {
    const vertex = weld[drawn];
    if (skin.has(vertex)) return skin.size - skin.get(vertex);
    skin.set(vertex, skin.size);
    return 0;
  });
  const faces = new Map(order.map((face, i) => [face, i]));
  const steps = Object.values(zones).flatMap((zone) => {
    const sorted = Array.from(zone, (face) => faces.get(face)).sort((a, b) => a - b);
    return sorted.map((face, i) => face - (i ? sorted[i - 1] : 0));
  });
  return {
    vertices: [...skin.keys()],
    file: pack(
      { counts: [order.length], zones: Object.fromEntries(Object.entries(zones).map(([name, zone]) => [name, zone.length])) },
      {
        ...sections,
        weld: integers(welds, 1),
        uv: nearby(vertices.flatMap((drawn) => [0, 1].map((k) => Math.round(uv[2 * drawn + k] / 16))), 2, near),
        zones: integers(steps, 1),
      },
    ),
  };
}

/** A body's own shape: where its skin is, and the joints that move it. */
export function rig(name, { header, read }, vertices, shared) {
  const joints = header.joints.map((joint) => makeJoint(joint, name));
  const spans = read('spans', Uint8Array);
  const bones = read('bones', Uint8Array);
  const bind = read('bind', Float32Array);
  const starts = [];
  spans.reduce((at, span, i) => ((starts[i] = at), at + span), 0);
  const rest = [];
  const [kept, moved, shares] = [[], [], []];
  for (const vertex of vertices) {
    const place = new Vector3();
    kept.push(spans[vertex]);
    for (let j = 0; j < spans[vertex]; j++) {
      const at = starts[vertex] + j;
      const joint = joints[bones[at]];
      const weight = bind[4 * at + 3];
      place.add(new Vector3().fromArray(bind, 4 * at).applyQuaternion(joint.rest)).addScaledVector(joint.origin, weight);
      moved.push(bones[at]);
      if (j) shares.push(Math.round(weight * SHARE));
    }
    rest.push(...place.toArray().map(units));
  }
  return pack(
    { joints: header.joints },
    {
      spans: Buffer.from(kept),
      bones: Buffer.from(moved),
      shares: integers(shares, 1),
      rest: nearby(rest, 3, triples(shared.near)),
    },
  );
}

/** A position and a turn per item, with the turns kept from flipping between poses. */
function poses(items, stride) {
  const out = [];
  items.forEach(({ place, turn }, i) => {
    let next = turn.toArray().map((value) => Math.round(value * TURN));
    const before = 7 * (i - stride) + 3;
    if (i >= stride && next.reduce((sum, value, k) => sum + value * out[before + k], 0) < 0) next = next.map((value) => -value);
    out.push(...place.map(units), ...next);
  });
  return out;
}

export function clip({ header, read }) {
  const { paths, propJoints } = header;
  const good = paths.good;
  const matrices = read(good, Float32Array);
  const depth = read('depth', Float32Array);
  if (depth.some((value, i) => Math.abs(value - i / depth.length) > 1e-6)) throw new Error('The clip has a timing of its own');
  const items = [];
  for (let i = 0; i < matrices.length; i += 12) {
    const m = matrices.subarray(i, i + 12);
    const turn = new Quaternion().setFromRotationMatrix(new Matrix4().set(...m, 0, 0, 0, 1));
    items.push({ place: [m[3], m[7], m[11]], turn });
  }
  const joints = 19;
  const sections = { path: series(poses(items, joints), 7 * joints) };
  const metres = (key, stride) => series(Array.from(read(key, Float32Array), units), stride);
  if (header.prop && !propJoints) sections.bar = metres(`${good}Bar`, 3);
  const moving = (header.parts ?? []).filter((part) => part.length === 4).length;
  if (moving) sections.parts = metres(`${good}Parts`, 6 * moving);
  const rigid = header.rigid?.length ?? 0;
  if (rigid) {
    const values = Array.from(read(`${good}Rigid`, Float32Array));
    const places = Array.from({ length: values.length / 7 }, (_, i) => ({
      place: values.slice(7 * i, 7 * i + 3),
      turn: new Quaternion().fromArray(values, 7 * i + 3).normalize(),
    }));
    sections.rigid = series(poses(places, rigid), 7 * rigid);
  }
  const kept = {};
  for (const key of ['rig', 'fps', 'prop', 'propJoints', 'stationary', 'pieces', 'rigid', 'parts', 'water']) {
    if (header[key] && header[key].length !== 0) kept[key] = header[key];
  }
  if (header.shadows?.length && !header.water) {
    kept.shadows = header.shadows.flatMap(([x, z, radius, opacity]) => {
      if (radius !== 0.16 || opacity !== 0.05) throw new Error('The clip has shadows of another kind');
      return [Math.round(x / 0.12), Math.round(z / 0.12)];
    });
  }
  return pack({ ...kept, frames: depth.length }, sections);
}

/** The skin of a source clip at one of its poses, worked out as upstream does for a pose without blending. */
export const read = async (bytes) => unpack(buffer(bytes));
export { Body, Skin };

/** Throws when a packed clip moves a joint, a weight or a machine by more than the tolerance. Returns the largest error. */
export async function check(source, packed, bodies) {
  const file = await read(packed);
  const skin = new Skin(file, bodies.body, bodies.rigs[source.header.rig]);
  const good = source.header.paths.good;
  const matrices = source.read(good, Float32Array);
  const keys = matrices.length / (12 * 19);
  let worst = 0;
  const near = (a, b, what) => {
    const error = Math.abs(a - b);
    worst = Math.max(worst, error);
    if (!(error < TOLERANCE)) throw new Error(`Packing moved ${what} by ${(1000 * error).toFixed(2)} mm`);
  };
  // The frames that fall on a pose, or next to it, where the blend changes little.
  const [a, b] = [new Vector3(), new Vector3()];
  for (let key = 0; key < keys; key++) {
    skin.pose((key / (keys - 1)) * skin.frames - (key === keys - 1 ? 1e-9 : 0));
    for (let j = 0; j < 19; j++) {
      const at = 12 * (19 * key + j);
      // Points of the body as far from the joint's origin as its skin is.
      const reach = skin.joints[j].name.startsWith('grip') ? 0.2 : 1.8;
      for (const corner of [[0, 0, 0], [reach / 9, reach, reach / 9], [reach / 9, reach / 2, -reach / 9]]) {
        const put = (m, k, out) => out.set(...[0, 4, 8].map((r) => m[k + r] * corner[0] + m[k + r + 1] * corner[1] + m[k + r + 2] * corner[2] + m[k + r + 3]));
        put(matrices, at, a);
        put(skin.now, 12 * j, b);
        near(a.distanceTo(b), 0, `the ${skin.joints[j].name} joint`);
      }
    }
    const same = (values, key2, name) => values.forEach((value, c) => near(value, key2[values.length * key + c], name));
    if (skin.ends.length) same(skin.ends, source.read(`${good}Parts`, Float32Array), 'a part');
    if (file.has('bar')) same(skin.bar.toArray(), source.read(`${good}Bar`, Float32Array), 'the bar');
    if (skin.places.length) {
      const places = source.read(`${good}Rigid`, Float32Array);
      for (let i = 0; i < skin.places.length; i += 7) {
        const [one, two] = [skin.places, places.subarray(skin.places.length * key)].map((values) =>
          new Vector3(0, 1, 0).applyQuaternion(new Quaternion().fromArray(values, i + 3).normalize()).add(a.fromArray(values, i)),
        );
        near(one.distanceTo(two), 0, 'a machine part');
      }
    }
  }
  return worst;
}
