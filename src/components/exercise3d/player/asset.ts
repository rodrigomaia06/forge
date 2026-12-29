// Reads the files scripts/exercise-3d/encode.mjs packs. The header fields are those of
// talktofit-3d-exercises (MIT, see LICENSE here), commit 61230a8; the packing is Forge's own.
//
// A file is one zlib stream: the length of a JSON header as uint32, the header, then its sections. Numbers are small
// integers split into byte planes, because runs of like bytes compress best.

export type Vec3 = [number, number, number];

/** One packed unit of length is a tenth of a millimetre. */
export const UNIT = 1e-4;

interface Header {
  layout: Record<string, [offset: number, bytes: number]>;
}

export interface MeshHeader extends Header {
  /** Triangles per colour. */
  counts: number[];
  colors: number[];
}

export interface BodyHeader extends Header {
  counts: number[];
  /** The number of triangles of each muscle, in the order of the section `zones`. */
  zones: Record<string, number>;
}

export interface RigHeader extends Header {
  joints: string[];
}

export interface ClipHeader extends Header {
  rig: string;
  fps: number;
  frames: number;
  prop?: string;
  propJoints?: string[];
  stationary?: string;
  /** Machines that stand still: name, position, and turn as a quaternion. */
  pieces?: [string, number, number, number, number, number, number, number][];
  /** Machine parts that move as they are. */
  rigid?: string[];
  parts?: number[][];
  /** Height of a water surface. */
  water?: number;
  /** Spots of the shadow on the floor: x and z, one after the other, in steps of 12 cm. */
  shadows?: number[];
}

export class Asset<H extends Header = Header> {
  readonly header: H;
  private readonly bytes: Uint8Array;
  private readonly start: number;

  constructor(bytes: Uint8Array) {
    const length = new DataView(bytes.buffer, bytes.byteOffset).getUint32(0, true);
    this.header = JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + length)));
    this.bytes = bytes;
    this.start = 4 + length;
  }

  has(key: string) {
    return key in this.header.layout;
  }

  section(key: string) {
    const span = this.header.layout[key];
    if (!span) throw new Error(`Missing section "${key}"`);
    const from = this.start + span[0];
    if (from + span[1] > this.bytes.length) throw new Error(`Damaged section "${key}"`);
    return this.bytes.subarray(from, from + span[1]);
  }

  /** Signed integers of `stride` numbers per item. */
  integers(key: string, stride: number) {
    const bytes = this.section(key);
    const count = bytes.length / (3 * stride);
    const out = new Int32Array(count * stride);
    for (let c = 0; c < stride; c++) {
      const low = 3 * c * count;
      for (let i = 0; i < count; i++) {
        const value = bytes[low + i] | (bytes[low + count + i] << 8) | (bytes[low + 2 * count + i] << 16);
        out[i * stride + c] = (value >>> 1) ^ -(value & 1);
      }
    }
    return out;
  }

  /** Integers kept as the change of their change from one item to the next. */
  series(key: string, stride: number) {
    const out = this.integers(key, stride);
    for (let pass = 0; pass < 2; pass++) {
      for (let i = stride; i < out.length; i++) out[i] += out[i - stride];
    }
    return out;
  }
}

/** Unpacks a file with the browser's own zlib (iOS 16.4, Chrome 80). */
export async function unpack<H extends Header>(bytes: ArrayBuffer): Promise<Asset<H>> {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'));
  return new Asset<H>(new Uint8Array(await new Response(stream).arrayBuffer()));
}

export interface Mesh {
  /** Vertices are numbered in the order the triangles first use them. */
  triangles: Uint16Array;
  /** For each vertex, the corners a, b and o of a triangle before it: it lies near a + b - o. Minus one is the origin. */
  near: Int32Array;
}

/**
 * The triangles of a mesh. Most share an edge with one just before them, so a byte names that edge (of the last 15) and
 * the third corner: 0 is a new vertex, 1 to 14 one just used, 15 one in the section `far`. An edge of 15 starts afresh,
 * with three corners in `far`. There 0 is a new vertex, and n the n-th before it.
 */
export function readMesh(asset: Asset, counts: number[]): Mesh {
  const codes = asset.section('codes');
  const far = asset.integers('far', 1);
  const triangles = new Uint16Array(3 * codes.length);
  const near: number[] = [];
  const edges = new Int32Array(45);
  const used = new Int32Array(14);
  let next = 0;
  let from = 0;
  const push = (a: number, b: number, o: number) => {
    edges.copyWithin(3, 0, 42);
    edges[0] = a;
    edges[1] = b;
    edges[2] = o;
  };
  const use = (vertex: number) => {
    used.copyWithin(1, 0, 13);
    used[0] = vertex;
    return vertex;
  };
  let t = 0;
  for (const count of counts) {
    for (const end = t + count; t < end; t++) {
      const code = codes[t];
      let a: number, b: number, c: number;
      if (code === 240) {
        const corner = () => {
          const back = far[from++];
          if (back) return use(next - back);
          near.push(next - 1, next - 1, next - 1);
          return use(next++);
        };
        a = corner();
        b = corner();
        c = corner();
        push(b, a, c);
      } else {
        const edge = 3 * (code >> 4);
        const low = code & 15;
        a = edges[edge];
        b = edges[edge + 1];
        if (low === 0) {
          near.push(a, b, edges[edge + 2]);
          c = use(next++);
        } else c = low < 15 ? used[low - 1] : use(next - far[from++]);
      }
      push(a, c, b);
      push(c, b, a);
      triangles[3 * t] = a;
      triangles[3 * t + 1] = b;
      triangles[3 * t + 2] = c;
    }
  }
  return { triangles, near: Int32Array.from(near) };
}

/** Integers that belong to the vertices of a mesh, each kept as the distance from where its neighbours point. */
export function nearby(asset: Asset, key: string, stride: number, near: Int32Array) {
  const out = asset.integers(key, stride);
  for (let i = 0; i < out.length / stride; i++) {
    const a = near[3 * i];
    if (a < 0) continue;
    const b = near[3 * i + 1];
    const o = near[3 * i + 2];
    for (let c = 0; c < stride; c++) {
      out[i * stride + c] += out[a * stride + c] + out[b * stride + c] - out[o * stride + c];
    }
  }
  return out;
}

/** Reads the packed files of an exercise, and keeps what many share. */
export class Library {
  private readonly files: Map<string, Promise<Asset>> = new Map();
  readonly read: (name: string) => Promise<ArrayBuffer>;

  constructor(read: (name: string) => Promise<ArrayBuffer>) {
    this.read = read;
  }

  get<H extends Header>(name: string): Promise<Asset<H>> {
    let asset = this.files.get(name);
    if (!asset) {
      asset = this.read(`${name}.bin`).then((bytes) => unpack(bytes));
      // A failed read may be tried again.
      asset.catch(() => this.files.delete(name));
      this.files.set(name, asset);
    }
    return asset as Promise<Asset<H>>;
  }
}
