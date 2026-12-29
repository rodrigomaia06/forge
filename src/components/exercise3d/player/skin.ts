// From talktofit-3d-exercises (MIT, see LICENSE here), commit 61230a8; only the correct form plays, and it reads the
// app's own packed files.
import { Matrix4, Quaternion, Vector3 } from 'three'
import { nearby, readMesh, UNIT, type Asset, type BodyHeader, type ClipHeader, type RigHeader } from './asset'

/** One packed unit of a joint's share in a vertex. */
const SHARE = 1 / 4095

export interface Joint {
  name: string
  /** Turning point for blends. Null for joints that blend as plain matrices. */
  pivot: Vector3 | null
  rest: Quaternion
  origin: Vector3
}

/** The poses of a clip, and where its equipment is in each. Lengths in metres, turns as quaternions. */
interface Path {
  keys: number
  /** A 3 by 4 matrix per joint and pose, row by row. */
  samples: Float32Array
  /** Position of the bar. */
  bar: Float32Array | null
  /** Both ends of every moving part. */
  parts: Float32Array | null
  /** Position and turn of every moving machine part. */
  rigid: Float32Array | null
}

const matrix = new Matrix4()
const qa = new Quaternion()
const qb = new Quaternion()
const va = new Vector3()
const vb = new Vector3()

function rotation(m: ArrayLike<number>, k: number, out: Quaternion) {
  matrix.set(m[k], m[k + 1], m[k + 2], 0, m[k + 4], m[k + 5], m[k + 6], 0, m[k + 8], m[k + 9], m[k + 10], 0, 0, 0, 0, 1)
  return out.setFromRotationMatrix(matrix).normalize()
}

function apply(m: ArrayLike<number>, k: number, p: Vector3, out: Vector3) {
  return out.set(
    m[k] * p.x + m[k + 1] * p.y + m[k + 2] * p.z + m[k + 3],
    m[k + 4] * p.x + m[k + 5] * p.y + m[k + 6] * p.z + m[k + 7],
    m[k + 8] * p.x + m[k + 9] * p.y + m[k + 10] * p.z + m[k + 11],
  )
}

/** Blend around the joint centre. A plain lerp of two rotations would shrink the limb. */
function blend(a: ArrayLike<number>, i: number, b: ArrayLike<number>, j: number, t: number, pivot: Vector3, out: Float64Array, k: number) {
  if (t <= 0 || t >= 1) {
    const [from, at] = t <= 0 ? [a, i] : [b, j]
    for (let c = 0; c < 12; c++) out[k + c] = from[at + c]
    return
  }
  rotation(a, i, qa)
  rotation(b, j, qb)
  apply(a, i, pivot, va)
  apply(b, j, pivot, vb)
  qa.slerp(qb, t)
  va.lerp(vb, t).sub(vb.copy(pivot).applyQuaternion(qa))
  const e = matrix.makeRotationFromQuaternion(qa).elements
  for (let r = 0; r < 3; r++) {
    out[k + 4 * r] = e[r]
    out[k + 4 * r + 1] = e[4 + r]
    out[k + 4 * r + 2] = e[8 + r]
    out[k + 4 * r + 3] = va.getComponent(r)
  }
}

export function makeJoint(name: string, rig: string): Joint {
  const open = rig.includes('-palm-')
  const height = 1.82
  const s = name.endsWith('L') ? -1 : 1
  const at = (x: number, y: number, z: number) => new Vector3(s * x, y, z).multiplyScalar(height)
  const joint: Joint = { name, pivot: null, rest: new Quaternion(), origin: new Vector3() }
  if (name.startsWith('upper')) joint.pivot = at(0.106, 0.782, -0.029)
  if (name.startsWith('fore')) joint.pivot = at(0.162, 0.641, -0.032)
  if (name.startsWith('grip')) {
    // Hands are sculpted in their own axes, so they turn about their own origin.
    const along = new Vector3(s * (open ? 0.38 : 0.35), -1, open ? 0.12 : 0.1).normalize()
    const side = new Vector3().crossVectors(along, new Vector3(0, 0, open ? -1 : 1)).normalize()
    joint.rest.setFromRotationMatrix(new Matrix4().makeBasis(side, along, new Vector3().crossVectors(side, along)))
    joint.origin
      .copy(at(0.212, 0.52, -0.004))
      .add(new Vector3(0, 0.09, open ? 0 : 0.015).applyQuaternion(joint.rest))
    joint.pivot = new Vector3()
  }
  return joint
}

function readPath(clip: Asset<ClipHeader>, joints: number, moving: number): Path {
  const { prop, propJoints, rigid = [] } = clip.header
  const metres = (key: string, stride: number) => Float32Array.from(clip.series(key, stride), (value) => value * UNIT)
  const poses = metres('path', 7 * joints)
  const samples = new Float32Array((poses.length / 7) * 12)
  for (let i = 0; i < poses.length / 7; i++) {
    const e = matrix.makeRotationFromQuaternion(qa.fromArray(poses, 7 * i + 3).normalize()).elements
    for (let r = 0; r < 3; r++) {
      samples[12 * i + 4 * r] = e[r]
      samples[12 * i + 4 * r + 1] = e[4 + r]
      samples[12 * i + 4 * r + 2] = e[8 + r]
      samples[12 * i + 4 * r + 3] = poses[7 * i + r]
    }
  }
  return {
    keys: poses.length / (7 * joints),
    samples,
    bar: prop && !propJoints ? metres('bar', 3) : null,
    parts: moving ? metres('parts', 6 * moving) : null,
    rigid: rigid.length ? metres('rigid', 7 * rigid.length) : null,
  }
}

/** What the bodies of all clips share: the triangles, their place in the skin picture, and the area of each muscle. */
export class Body {
  readonly triangles: Uint16Array
  /** For every drawn vertex, the vertex of the seamless skin below it. */
  readonly weld: Uint16Array
  /** Two numbers for every drawn vertex, 0 to 4096 from the top left of the picture. */
  readonly uv: Int32Array
  /** For each vertex of the seamless skin, those it lies near (see `Mesh`). */
  readonly near: Int32Array
  private readonly zones = new Map<string, Uint16Array>()

  constructor(asset: Asset<BodyHeader>) {
    const { triangles, near } = readMesh(asset, asset.header.counts)
    this.triangles = triangles
    this.uv = nearby(asset, 'uv', 2, near)
    this.weld = new Uint16Array(this.uv.length / 2)
    let count = 0
    asset.integers('weld', 1).forEach((back, i) => {
      this.weld[i] = back ? count - back : count++
    })
    this.near = new Int32Array(3 * count)
    for (let i = this.weld.length - 1; i >= 0; i--) {
      for (let k = 0; k < 3; k++) this.near[3 * this.weld[i] + k] = near[3 * i] < 0 ? -1 : this.weld[near[3 * i + k]]
    }
    const faces = asset.integers('zones', 1)
    let at = 0
    for (const [muscle, size] of Object.entries(asset.header.zones)) {
      let face = 0
      this.zones.set(muscle, Uint16Array.from(faces.subarray(at, (at += size)), (step) => (face += step)))
    }
  }

  /** The triangles of a muscle. */
  zone(muscle: string) {
    const zone = this.zones.get(muscle)
    if (!zone) throw new Error(`No skin area for "${muscle}"`)
    return zone
  }
}

/**
 * The body of one clip. `pose` moves the skin and the equipment to a frame.
 * It knows nothing about the scene, so it also runs in the packing script.
 */
export class Skin {
  readonly clip: Asset<ClipHeader>
  readonly body: Body
  readonly frames: number
  /** Vertices of the seamless skin, three numbers each. */
  readonly points: Float32Array
  readonly normals: Float32Array
  /** The drawn triangles, on the seamless skin. */
  readonly triangles: Uint16Array
  /** Position of the bar, for clips with one bar. */
  readonly bar = new Vector3()
  /** Both ends of every moving part, six numbers each. */
  readonly ends: Float32Array
  /** Position and turn of every moving machine part, seven numbers each. */
  readonly places: Float32Array
  readonly propJoints: number[]
  readonly joints: Joint[]
  /** The matrix of every joint in the frame shown, 3 by 4, row by row. */
  readonly now: Float64Array

  private readonly path: Path
  private readonly spans: Uint8Array
  private readonly bones: Uint8Array
  /** Each vertex in the axes of its joints times its weight, and the weight. */
  private readonly bind: Float32Array
  private readonly arm: Uint8Array
  private readonly rest: Float32Array
  private readonly real: Float64Array
  private readonly dual: Float64Array

  constructor(clip: Asset<ClipHeader>, body: Body, rig: Asset<RigHeader>) {
    this.clip = clip
    this.body = body
    const { header } = clip
    const names = rig.header.joints
    const n = names.length
    this.joints = names.map((name) => makeJoint(name, header.rig))
    this.propJoints = (header.propJoints ?? []).map((name) => {
      const index = names.indexOf(name)
      if (index < 0) throw new Error(`Unknown joint "${name}"`)
      return index
    })
    this.now = new Float64Array(n * 12)
    this.real = new Float64Array(n * 4)
    this.dual = new Float64Array(n * 4)
    this.frames = header.frames
    const moving = (header.parts ?? []).filter((part) => part.length === 4).length
    this.ends = new Float32Array(moving * 6)
    this.places = new Float32Array((header.rigid ?? []).length * 7)
    this.path = readPath(clip, n, moving)

    this.triangles = body.triangles.map((i) => body.weld[i])
    this.spans = rig.section('spans')
    this.bones = rig.section('bones')
    const count = this.spans.length
    this.points = new Float32Array(count * 3)
    this.normals = new Float32Array(count * 3)
    this.arm = new Uint8Array(count)
    this.rest = Float32Array.from(nearby(rig, 'rest', 3, body.near), (value) => value * UNIT)
    this.bind = new Float32Array(4 * this.bones.length)
    // The first joint of a vertex has what the others leave.
    const shares = rig.integers('shares', 1)
    const back = this.joints.map(({ rest }) => rest.clone().conjugate())
    for (let i = 0, c = 0, s = -1; i < count; i++) {
      const span = this.spans[i]
      let left = 1
      for (let j = span - 1; j >= 0; j--) {
        const w = j ? shares[s + j] * SHARE : left
        left -= w
        const bone = this.bones[c + j]
        va.fromArray(this.rest, 3 * i).sub(this.joints[bone].origin).applyQuaternion(back[bone]).multiplyScalar(w)
        va.toArray(this.bind, 4 * (c + j))
        this.bind[4 * (c + j) + 3] = w
        if (span > 1 && /^(upper|fore)/.test(this.joints[bone].name)) this.arm[i] = 1
      }
      s += span - 1
      c += span
    }
  }

  pose(frame: number) {
    const { joints, now, ends, places, path } = this
    const n = joints.length
    const x = (frame / this.frames) * (path.keys - 1)
    const key = Math.min(Math.floor(x), path.keys - 2)
    const t = x - key
    for (let i = 0; i < n; i++) {
      const a = 12 * (n * key + i)
      const b = a + 12 * n
      const k = 12 * i
      const pivot = joints[i].pivot
      if (pivot) blend(path.samples, a, path.samples, b, t, pivot, now, k)
      else for (let c = 0; c < 12; c++) now[k + c] = path.samples[a + c] + t * (path.samples[b + c] - path.samples[a + c])
    }
    const between = (values: Float32Array, out: Float32Array) => {
      const start = out.length * key
      for (let c = 0; c < out.length; c++) out[c] = values[start + c] + t * (values[start + out.length + c] - values[start + c])
    }
    if (path.bar) this.bar.lerpVectors(va.fromArray(path.bar, 3 * key), vb.fromArray(path.bar, 3 * key + 3), t)
    if (path.parts) between(path.parts, ends)
    if (path.rigid) between(path.rigid, places)
    this.bend()
    this.shade()
  }

  /** Where a hand holds its dumbbell. */
  hold(joint: number, position: Vector3, turn: Quaternion) {
    const k = 12 * joint
    position.set(this.now[k + 3], this.now[k + 7], this.now[k + 11])
    rotation(this.now, k, turn)
  }

  private bend() {
    const { joints, now, real, dual, spans, bones, bind, arm, rest, points } = this
    for (let i = 0; i < joints.length; i++) {
      const k = 12 * i
      rotation(now, k, qa).multiply(qb.copy(joints[i].rest).conjugate())
      va.set(now[k + 3], now[k + 7], now[k + 11]).sub(vb.copy(joints[i].origin).applyQuaternion(qa))
      qa.toArray(real, 4 * i)
      qb.set(va.x / 2, va.y / 2, va.z / 2, 0).multiply(qa).toArray(dual, 4 * i)
    }
    for (let i = 0, c = 0; i < spans.length; i++) {
      const end = c + spans[i]
      let x = 0
      let y = 0
      let z = 0
      if (arm[i]) {
        // Dual quaternions keep the shoulder and elbow round.
        let rx = 0, ry = 0, rz = 0, rw = 0, dx = 0, dy = 0, dz = 0, dw = 0
        for (; c < end; c++) {
          const b = 4 * bones[c]
          let w = bind[4 * c + 3]
          if (rx * real[b] + ry * real[b + 1] + rz * real[b + 2] + rw * real[b + 3] < 0) w = -w
          rx += w * real[b]
          ry += w * real[b + 1]
          rz += w * real[b + 2]
          rw += w * real[b + 3]
          dx += w * dual[b]
          dy += w * dual[b + 1]
          dz += w * dual[b + 2]
          dw += w * dual[b + 3]
        }
        const length = Math.hypot(rx, ry, rz, rw) || 1
        qa.set(rx / length, ry / length, rz / length, rw / length)
        va.fromArray(rest, 3 * i).applyQuaternion(qa)
        qb.set(dx / length, dy / length, dz / length, dw / length).multiply(qa.conjugate())
        x = va.x + 2 * qb.x
        y = va.y + 2 * qb.y
        z = va.z + 2 * qb.z
      } else {
        for (; c < end; c++) {
          const k = 12 * bones[c]
          const bx = bind[4 * c]
          const by = bind[4 * c + 1]
          const bz = bind[4 * c + 2]
          const w = bind[4 * c + 3]
          x += now[k] * bx + now[k + 1] * by + now[k + 2] * bz + now[k + 3] * w
          y += now[k + 4] * bx + now[k + 5] * by + now[k + 6] * bz + now[k + 7] * w
          z += now[k + 8] * bx + now[k + 9] * by + now[k + 10] * bz + now[k + 11] * w
        }
      }
      points[3 * i] = x
      points[3 * i + 1] = y
      points[3 * i + 2] = z
    }
  }

  private shade() {
    const { points: p, normals: n, triangles } = this
    n.fill(0)
    for (let i = 0; i < triangles.length; i += 3) {
      const a = 3 * triangles[i]
      const b = 3 * triangles[i + 1]
      const c = 3 * triangles[i + 2]
      const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2]
      const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2]
      const x = uy * vz - uz * vy
      const y = uz * vx - ux * vz
      const z = ux * vy - uy * vx
      for (const k of [a, b, c]) {
        n[k] += x
        n[k + 1] += y
        n[k + 2] += z
      }
    }
    for (let i = 0; i < n.length; i += 3) {
      const length = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1
      n[i] /= length
      n[i + 1] /= length
      n[i + 2] /= length
    }
  }
}
