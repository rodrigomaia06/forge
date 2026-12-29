// The surfaces of the equipment. Its files keep each corner once and no normals: a corner is round where the faces that
// meet there lie within 40 degrees of each other, and sharp otherwise, as in the models they come from.
import { nearby, readMesh, UNIT, type Asset, type MeshHeader } from './asset';

const CREASE = Math.cos((40 * Math.PI) / 180);

export interface Surface {
  positions: Float32Array;
  normals: Float32Array;
  indices: Uint16Array | Uint32Array;
}

export function readSurface(asset: Asset<MeshHeader>): Surface {
  const { triangles, near } = readMesh(asset, asset.header.counts);
  const corners = nearby(asset, 'positions', 3, near);
  const faces = triangles.length / 3;
  const count = corners.length / 3;
  // The normal of each face, and how much it counts at each of its corners: its area times its angle there.
  const face = new Float32Array(3 * faces);
  const share = new Float32Array(3 * faces);
  const edge = new Float64Array(9);
  const long = new Float64Array(3);
  for (let t = 0; t < faces; t++) {
    for (let k = 0; k < 3; k++) {
      const from = 3 * triangles[3 * t + k];
      const to = 3 * triangles[3 * t + ((k + 1) % 3)];
      for (let c = 0; c < 3; c++) edge[3 * k + c] = corners[to + c] - corners[from + c];
      long[k] = Math.hypot(edge[3 * k], edge[3 * k + 1], edge[3 * k + 2]) || 1;
    }
    const x = edge[1] * edge[5] - edge[2] * edge[4];
    const y = edge[2] * edge[3] - edge[0] * edge[5];
    const z = edge[0] * edge[4] - edge[1] * edge[3];
    const area = Math.hypot(x, y, z) || 1;
    face[3 * t] = x / area;
    face[3 * t + 1] = y / area;
    face[3 * t + 2] = z / area;
    for (let k = 0; k < 3; k++) {
      const a = 3 * ((k + 2) % 3);
      const b = 3 * k;
      const dot = -(edge[a] * edge[b] + edge[a + 1] * edge[b + 1] + edge[a + 2] * edge[b + 2]);
      share[3 * t + k] = area * Math.acos(Math.min(1, Math.max(-1, dot / (long[(k + 2) % 3] * long[k]))));
    }
  }
  // The triangle corners at each vertex, one after the other.
  const start = new Uint32Array(count + 1);
  for (const vertex of triangles) start[vertex + 1]++;
  for (let i = 0; i < count; i++) start[i + 1] += start[i];
  const at = new Uint32Array(triangles.length);
  const filled = start.slice();
  triangles.forEach((vertex, corner) => (at[filled[vertex]++] = corner));

  // At most one drawn vertex per triangle corner.
  const positions = new Float32Array(3 * triangles.length);
  const normals = new Float32Array(3 * triangles.length);
  const indices = new Uint32Array(triangles.length);
  let end = 0;
  for (let vertex = 0; vertex < count; vertex++) {
    const first = end;
    for (let i = start[vertex]; i < start[vertex + 1]; i++) {
      const own = 3 * Math.floor(at[i] / 3);
      let x = 0;
      let y = 0;
      let z = 0;
      for (let j = start[vertex]; j < start[vertex + 1]; j++) {
        const other = 3 * Math.floor(at[j] / 3);
        const cos = face[own] * face[other] + face[own + 1] * face[other + 1] + face[own + 2] * face[other + 2];
        if (cos < CREASE) continue;
        x += share[at[j]] * face[other];
        y += share[at[j]] * face[other + 1];
        z += share[at[j]] * face[other + 2];
      }
      const length = Math.hypot(x, y, z) || 1;
      x /= length;
      y /= length;
      z /= length;
      // Corners with the same normal share a drawn vertex.
      let drawn = first;
      while (drawn < end && normals[3 * drawn] * x + normals[3 * drawn + 1] * y + normals[3 * drawn + 2] * z < 0.9999) drawn++;
      if (drawn === end) {
        for (let c = 0; c < 3; c++) positions[3 * end + c] = corners[3 * vertex + c] * UNIT;
        normals[3 * end] = x;
        normals[3 * end + 1] = y;
        normals[3 * end + 2] = z;
        end++;
      }
      indices[at[i]] = drawn;
    }
  }
  return {
    positions: positions.slice(0, 3 * end),
    normals: normals.slice(0, 3 * end),
    indices: end > 0xffff ? indices : Uint16Array.from(indices),
  };
}
