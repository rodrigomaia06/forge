// Writes the files src/components/exercise3d/player/asset.ts reads; the format is described there. Everything is kept to
// a tenth of a millimetre, which the packing script checks against the source.
import { deflateSync } from 'node:zlib';

const UNITS = 1e4;
export const units = (metres) => Math.round(metres * UNITS);

/** A file from its header and its sections, given as arrays of bytes. */
export function pack(header, sections) {
  const layout = {};
  let size = 0;
  for (const [key, bytes] of Object.entries(sections)) {
    layout[key] = [size, bytes.length];
    size += bytes.length;
  }
  const json = Buffer.from(JSON.stringify({ ...header, layout }));
  const length = Buffer.alloc(4);
  length.writeUInt32LE(json.length);
  return deflateSync(Buffer.concat([length, json, ...Object.values(sections)]), { level: 9 });
}

/** Signed integers as the low, the middle and the high bytes of each of the `stride` numbers of an item. */
export function integers(values, stride) {
  const count = values.length / stride;
  const out = Buffer.alloc(3 * values.length);
  for (let i = 0; i < count; i++) {
    for (let c = 0; c < stride; c++) {
      const value = values[i * stride + c];
      const folded = (value << 1) ^ (value >> 31);
      if (folded < 0 || folded > 0xffffff) throw new Error(`${value} does not fit in a packed number`);
      for (let plane = 0; plane < 3; plane++) out[(3 * c + plane) * count + i] = (folded >> (8 * plane)) & 255;
    }
  }
  return out;
}

export function series(values, stride) {
  let out = Array.from(values);
  for (let pass = 0; pass < 2; pass++) out = out.map((value, i) => (i < stride ? value : value - out[i - stride]));
  return integers(out, stride);
}

/** Integers of the vertices of a mesh, as the distance from where `near` points. */
export function nearby(values, stride, near) {
  return integers(
    values.map((value, k) => {
      const c = k % stride;
      const i = (k - c) / stride;
      const [a, b, o] = near[i];
      return a < 0 ? value : value - values[a * stride + c] - values[b * stride + c] + values[o * stride + c];
    }),
    stride,
  );
}

/**
 * Packs triangles so that each shares an edge with one just before it where it can. `counts` are the triangles per
 * colour, which stay together. Returns the sections, the order the triangles and vertices now have, and `near`.
 */
export function mesh(triangles, counts) {
  const total = triangles.length / 3;
  const byEdge = new Map();
  const key = (a, b) => a * 65536 + b;
  for (let t = 0; t < total; t++) {
    for (let k = 0; k < 3; k++) {
      const edge = key(triangles[3 * t + k], triangles[3 * t + ((k + 1) % 3)]);
      if (!byEdge.has(edge)) byEdge.set(edge, []);
      byEdge.get(edge).push(t);
    }
  }
  const numbers = new Map();
  const done = new Uint8Array(total);
  const codes = [];
  const far = [];
  const near = [];
  const order = [];
  const edges = [];
  const used = [];
  const push = (...edge) => {
    edges.unshift(edge);
    if (edges.length > 15) edges.pop();
  };
  const use = (vertex) => {
    used.unshift(vertex);
    if (used.length > 14) used.pop();
  };
  /** Numbers a vertex that is new, or says how far back it was. */
  const back = (vertex) => {
    if (numbers.has(vertex)) return numbers.size - numbers.get(vertex);
    numbers.set(vertex, numbers.size);
    return 0;
  };
  let start = 0;
  for (const count of counts) {
    const end = start + count;
    let first = start;
    const follow = () => {
      for (let k = 0; k < edges.length; k++) {
        const [a, b, o] = edges[k];
        const t = byEdge.get(key(a, b))?.find((face) => !done[face] && face >= start && face < end);
        if (t !== undefined) return [k, a, b, o, t];
      }
      return null;
    };
    for (let n = 0; n < count; n++) {
      const hit = follow();
      let a, b, c, t;
      if (hit) {
        let k, o;
        [k, a, b, o, t] = hit;
        const corners = [0, 1, 2].map((i) => triangles[3 * t + i]);
        c = corners[(corners.findIndex((v, i) => v === a && corners[(i + 1) % 3] === b) + 2) % 3];
        const recent = used.indexOf(c);
        if (!numbers.has(c)) {
          near.push([a, b, o].map((vertex) => numbers.get(vertex)));
          back(c);
          use(c);
          codes.push(k << 4);
        } else if (recent >= 0) codes.push((k << 4) | (recent + 1));
        else {
          far.push(back(c));
          use(c);
          codes.push((k << 4) | 15);
        }
      } else {
        while (done[first]) first++;
        t = first;
        [a, b, c] = triangles.slice(3 * t, 3 * t + 3);
        for (const vertex of [a, b, c]) {
          if (!numbers.has(vertex)) near.push(Array(3).fill(numbers.size - 1));
          far.push(back(vertex));
          use(vertex);
        }
        codes.push(240);
        push(b, a, c);
      }
      done[t] = 1;
      order.push(t);
      push(a, c, b);
      push(c, b, a);
    }
    start = end;
  }
  return {
    sections: { codes: Buffer.from(codes), far: integers(far, 1) },
    order,
    vertices: [...numbers.keys()],
    near,
  };
}
