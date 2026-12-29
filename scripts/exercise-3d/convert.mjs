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
const { unpack, UNIT } = await import(`${PLAYER}/asset.ts`);
const { makeJoint, Body, Skin } = await import(`${PLAYER}/skin.ts`);

/** Metres a pose, a hold or the skin may move by packing. */
const TOLERANCE = 0.0003;
/** Quaternions are kept to one part in this. */
const TURN = 16000;
const SHARE = 4095;

const triples = (values) => Array.from({ length: values.length / 3 }, (_, i) => values.slice(3 * i, 3 * i + 3));
const buffer = (bytes) => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length);

/**
 * Upstream draws cables in the near-black of its grips, and thin ropes in that of its pads. They are about a pixel wide
 * on a phone, too thin to stand out from a dark card, so they get a middle grey, which reads on a light card too.
 */
const CABLE = { from: 0x1f2328, rope: 0x2b2f36, to: 0x8b939a, width: 0.012 };

/** Which triangles belong to cables: thin round tubes at least 30 cm long. `corners` are in units of 0.1 mm. */
function cables(triangles, corners) {
  const up = corners.map((_, i) => i);
  const top = (i) => {
    while (up[i] !== i) i = up[i] = up[up[i]];
    return i;
  };
  const faces = triples(triangles);
  for (const [a, b, c] of faces) {
    up[top(a)] = top(b);
    up[top(b)] = top(c);
  }
  const bodies = new Map();
  for (const face of faces) {
    const [a, b, c] = face.map((vertex) => new Vector3(...corners[vertex]).multiplyScalar(UNIT));
    const body = bodies.get(top(face[0])) ?? { volume: 0, area: 0, facet: 0 };
    body.volume += a.dot(new Vector3().crossVectors(b, c)) / 6;
    body.area += new Vector3().crossVectors(b.clone().sub(a), c.clone().sub(a)).length() / 2;
    body.facet = Math.max(body.facet, Math.min(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)));
    bodies.set(top(face[0]), body);
  }
  return faces.map(([a]) => {
    const { volume, area, facet } = bodies.get(top(a));
    const radius = (2 * Math.abs(volume)) / area;
    // The faces of a mat are as thin, but wide.
    return 2 * radius <= CABLE.width && facet <= CABLE.width / 2 && area / (2 * Math.PI * radius) >= 0.3;
  });
}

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
  const colors = [...header.colors];
  const grip = colors.indexOf(CABLE.from);
  if (grip >= 0) {
    const start = 3 * counts.slice(0, grip).reduce((sum, size) => sum + size, 0);
    const own = triangles.splice(start, 3 * counts[grip]);
    const cable = cables(own, corners);
    const pick = (wanted) => triples(own).filter((_, i) => cable[i] === wanted);
    const groups = [[pick(false), CABLE.from], [pick(true), CABLE.to]].filter(([faces]) => faces.length);
    triangles.splice(start, 0, ...groups.flatMap(([faces]) => faces.flat()));
    counts.splice(grip, 1, ...groups.map(([faces]) => faces.length));
    colors.splice(grip, 1, ...groups.map(([, color]) => color));
  }
  const { sections, vertices, near } = mesh(triangles, counts);
  return pack(
    { counts, colors },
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
  const parts = header.parts?.map(([shape, width, depth, color, ...ends]) => {
    const cable = shape === 0 && width <= CABLE.width && [CABLE.from, CABLE.rope].includes(color);
    return [shape, width, depth, cable ? CABLE.to : color, ...ends];
  });
  const kept = {};
  for (const key of ['rig', 'fps', 'prop', 'propJoints', 'stationary', 'pieces', 'rigid', 'water']) {
    if (header[key] && header[key].length !== 0) kept[key] = header[key];
  }
  if (parts?.length) kept.parts = parts;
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
