// From talktofit-3d-exercises (MIT, see LICENSE here), commit 61230a8; only the correct form plays, the packed files are the app's own, and the view fits whole machines.
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { Library, type Asset, type Framing, type Header } from './asset'
import { paintMuscles } from './paint'
import { Skin } from './skin'

export interface PlayerOptions {
  /** The first time a drag turns the body. */
  onTurn: () => void
  /** Reads a packed file by its name. */
  read: (name: string) => Promise<ArrayBuffer>
  /** Colour of the working muscles. */
  accent: THREE.ColorRepresentation
  background: THREE.ColorRepresentation
}

const FOV = 6
const STEEL = [0xd4dcde, 0xbac1c2]

interface View {
  target: THREE.Vector3
  /** From the target to the camera, one unit long. */
  from: THREE.Vector3
  distance: number
}

interface Loaded {
  skin: Skin
  group: THREE.Group
  body: THREE.BufferGeometry
  props: [joint: number | null, object: THREE.Object3D][]
  parts: THREE.Mesh[]
  rigid: THREE.Mesh[]
}

/** Plays one exercise at a time in a canvas. */
export class ExercisePlayer {
  readonly library: Library
  private readonly renderer: THREE.WebGLRenderer
  private readonly scene = new THREE.Scene()
  private readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 200)
  private readonly controls: OrbitControls
  private readonly size: ResizeObserver
  private readonly paint = {
    tint: { value: new THREE.Color() },
    bias: { value: 0 },
    gain: { value: 0 },
    most: { value: 0 },
  }
  private readonly accent = new THREE.Color()
  private skin: Promise<THREE.Texture> | null = null
  private loaded: Loaded | null = null
  private request = 0
  private raf = 0
  private last = 0
  private clock = 0
  private running = true
  private framing: Framing | null = null
  /** The angle around the body that the clip opens at. */
  private front = 0
  private opacity: number[] = []

  constructor(
    readonly canvas: HTMLCanvasElement,
    private readonly options: PlayerOptions,
  ) {
    this.library = new Library(options.read)
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })
    this.renderer.setPixelRatio(Math.min(2, devicePixelRatio))
    this.setColors(options.accent, options.background)
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0xb9c3cf, 1.5))
    for (const [strength, ...at] of [[2.1, -2.5, 5, 3.5], [0.9, 2, 2, -3], [0.5, 1, 0, 2]]) {
      const light = new THREE.DirectionalLight(0xffffff, strength)
      light.position.set(at[0], at[1], at[2])
      this.scene.add(light)
    }
    this.controls = new OrbitControls(this.camera, canvas)
    this.controls.enablePan = false
    this.controls.enableZoom = false
    // Dragging sideways turns the body; dragging up or down scrolls the page around it.
    canvas.style.touchAction = 'pan-y'
    this.controls.addEventListener('change', () => this.wake())
    const turned = () => {
      // The controls also report a change on the first touch, before anything turns.
      if (Math.abs(this.controls.getAzimuthalAngle() - this.front) < 0.01) return
      this.controls.removeEventListener('change', turned)
      options.onTurn()
    }
    this.controls.addEventListener('change', turned)
    this.size = new ResizeObserver(() => this.resize())
    this.size.observe(canvas)
  }

  get frame() {
    return Math.floor(this.clock)
  }

  get frames() {
    return this.loaded?.skin.frames ?? 0
  }

  get fps() {
    return this.loaded?.skin.clip.header.fps ?? 30
  }

  /** `opacity` is the strength of each muscle of the clip, from 0 to 1. */
  async load(id: string, opacity: number[] = []) {
    const request = ++this.request
    const clip = await this.library.clip(id)
    const { rig, prop, stationary, pieces = [], rigid = [] } = clip.header
    const [bones, moving, fixed, texture, ...machine] = await Promise.all([
      this.library.rig(rig),
      prop ? this.library.equipment(prop) : null,
      stationary ? this.library.equipment(stationary) : null,
      this.texture(),
      ...[...pieces.map(([name]) => name), ...rigid].map((name) => this.library.equipment(name)),
    ])
    if (request !== this.request) return false
    const skin = new Skin(clip, bones)
    this.clear()

    const group = new THREE.Group()
    const body = new THREE.BufferGeometry()
    const count = skin.weld.length
    for (const [name, size] of [['position', 3], ['normal', 3], ['paint', 1]] as const) {
      body.setAttribute(name, new THREE.BufferAttribute(new Float32Array(count * size), size))
    }
    body.setAttribute('uv', new THREE.BufferAttribute(bones.array('uv', Uint16Array), 2, true))
    body.setIndex(new THREE.BufferAttribute(skin.indices, 1))
    const figure = new THREE.Mesh(body, this.skinMaterial(texture))
    figure.frustumCulled = false
    group.add(figure)

    if (fixed) group.add(equipment(fixed))
    const props: Loaded['props'] = []
    if (moving) {
      const mesh = equipment(moving)
      const joints = skin.propJoints.length ? skin.propJoints : [null]
      joints.forEach((joint, i) => props.push([joint, i ? mesh.clone() : mesh]))
      group.add(...props.map(([, object]) => object))
    }
    const parts: THREE.Mesh[] = []
    for (const part of clip.header.parts ?? []) {
      const mesh = primitive(part)
      group.add(mesh)
      if (part.length === 4) parts.push(mesh)
      else stretch(mesh, part, 4)
    }
    machine.forEach((asset, i) => {
      const mesh = equipment(asset)
      if (i < pieces.length) place(mesh, pieces[i].slice(1) as number[], 0)
      group.add(mesh)
    })
    const turning = rigid.length ? (group.children.slice(-rigid.length) as THREE.Mesh[]) : []
    if (clip.header.water) group.add(surface(clip.header.water))
    if (clip.header.shadows && !clip.header.water) group.add(floor(clip.header.shadows))
    this.scene.add(group)
    this.loaded = { skin, group, body, props, parts, rigid: turning }

    this.clock = 0
    this.last = 0
    this.opacity = opacity.map((o) => 0.8 * o)
    this.framing = whole(clip.header.camera, group)
    this.look(this.view(this.framing))
    this.draw()
    this.repaint()
    this.wake()
    return true
  }

  play() {
    this.running = true
    this.wake()
  }

  pause() {
    this.running = false
    this.wake()
  }

  setColors(accent: THREE.ColorRepresentation, background: THREE.ColorRepresentation) {
    this.accent.set(accent)
    this.scene.background = new THREE.Color(background)
    this.repaint()
    this.wake()
  }

  dispose() {
    this.request++
    cancelAnimationFrame(this.raf)
    this.size.disconnect()
    this.controls.dispose()
    this.clear()
    this.skin?.then((texture) => texture.dispose(), () => {})
    this.renderer.dispose()
  }

  private clear() {
    if (!this.loaded) return
    this.scene.remove(this.loaded.group)
    this.loaded.group.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return
      object.geometry.dispose()
      for (const material of [object.material].flat() as THREE.Material[]) {
        if (material instanceof THREE.MeshBasicMaterial) material.map?.dispose()
        material.dispose()
      }
    })
    this.loaded = null
  }

  private texture() {
    this.skin ??= this.library.read('skin-male.jpg').then(async (bytes) => {
      const url = URL.createObjectURL(new Blob([bytes], { type: 'image/jpeg' }))
      const texture = await new THREE.TextureLoader().loadAsync(url).finally(() => URL.revokeObjectURL(url))
      texture.colorSpace = THREE.SRGBColorSpace
      // The rigs count v from the top of the picture.
      texture.flipY = false
      texture.needsUpdate = true
      texture.anisotropy = 4
      return texture
    })
    return this.skin
  }

  private skinMaterial(map: THREE.Texture) {
    const material = new THREE.MeshStandardMaterial({ map, color: 0xcad5e1, roughness: 0.6, side: THREE.DoubleSide })
    material.onBeforeCompile = (shader) => {
      for (const [name, uniform] of Object.entries(this.paint)) shader.uniforms['paint_' + name] = uniform
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float paint;\nvarying float vPaint;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPaint = paint;')
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          '#include <common>\nvarying float vPaint;\nuniform vec3 paint_tint;\nuniform float paint_bias, paint_gain, paint_most;',
        )
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
          float mark = smoothstep(0.0, 1.0, clamp(paint_bias + vPaint * paint_gain, 0.0, 1.0));
          diffuseColor.rgb = mix(diffuseColor.rgb, paint_tint, paint_most * mark);`,
        )
    }
    return material
  }

  private repaint() {
    if (!this.loaded) return
    const { skin, body } = this.loaded
    const weights = paintMuscles(skin, this.opacity)
    const { tint, bias, gain, most } = this.paint
    tint.value.copy(this.accent)
    most.value = 0.8
    bias.value = 0
    gain.value = 1
    const paint = body.getAttribute('paint') as THREE.BufferAttribute
    skin.weld.forEach((id, i) => paint.setX(i, weights[id]))
    paint.needsUpdate = true
  }

  private draw() {
    if (!this.loaded) return
    const { skin, body, props, parts, rigid } = this.loaded
    skin.pose(this.frame)
    const position = body.getAttribute('position').array as Float32Array
    const normal = body.getAttribute('normal').array as Float32Array
    for (let i = 0; i < skin.weld.length; i++) {
      const k = 3 * skin.weld[i]
      for (let c = 0; c < 3; c++) {
        position[3 * i + c] = skin.points[k + c]
        normal[3 * i + c] = skin.normals[k + c]
      }
    }
    body.getAttribute('position').needsUpdate = true
    body.getAttribute('normal').needsUpdate = true
    for (const [joint, object] of props) {
      if (joint === null) object.position.copy(skin.bar)
      else skin.hold(joint, object.position, object.quaternion)
    }
    parts.forEach((part, i) => stretch(part, skin.ends, 6 * i))
    rigid.forEach((part, i) => place(part, skin.places, 7 * i))
  }

  private wake() {
    this.raf ||= requestAnimationFrame((time) => this.tick(time))
  }

  private tick(time: number) {
    this.raf = 0
    // A tab in the background must not jump ahead when it comes back.
    const dt = Math.min(1 / 12, this.last ? (time - this.last) / 1000 : 0)
    this.last = time
    if (this.loaded && this.running) {
      const before = this.frame
      this.clock = (this.clock + dt * this.fps) % this.frames
      if (before !== this.frame) this.draw()
    }
    this.renderer.render(this.scene, this.camera)
    if (this.loaded && this.running) this.wake()
    else this.last = 0
  }

  private view({ center, from, height, width }: Framing): View {
    const tall = Math.max(height, width / this.camera.aspect)
    return {
      target: new THREE.Vector3(...center),
      from: new THREE.Vector3(...from).normalize(),
      distance: tall / (2 * Math.tan(THREE.MathUtils.degToRad(FOV / 2))),
    }
  }

  private look({ target, from, distance }: View) {
    // A turntable: the camera keeps the clip's height, so an up or down drag never tilts the body.
    this.controls.minPolarAngle = this.controls.maxPolarAngle = from.angleTo(this.camera.up)
    this.controls.target.copy(target)
    this.camera.position.copy(target).addScaledVector(from, distance)
    this.camera.lookAt(target)
    this.front = Math.atan2(from.x, from.z)
  }

  private resize() {
    const { clientWidth, clientHeight } = this.canvas
    if (!clientWidth || !clientHeight) return
    this.renderer.setSize(clientWidth, clientHeight, false)
    this.camera.aspect = clientWidth / clientHeight
    this.camera.updateProjectionMatrix()
    if (this.framing) this.look(this.view(this.framing))
    this.wake()
  }
}

/** Widens a clip's framing, made for wide screens, until its machines fit on a phone too. */
function whole(framing: Framing, group: THREE.Group): Framing {
  const from = new THREE.Vector3(...framing.from).normalize()
  const right = new THREE.Vector3(0, 1, 0).cross(from).normalize()
  const top = new THREE.Vector3().crossVectors(from, right)
  const center = new THREE.Vector3(...framing.center)
  const x = [-framing.width / 2, framing.width / 2]
  const y = [-framing.height / 2, framing.height / 2]
  const point = new THREE.Vector3()
  group.updateMatrixWorld(true)
  // The first mesh is the body, which the framing already covers. Shadows and water may be cut.
  for (const object of group.children.slice(1)) {
    if (!(object instanceof THREE.Mesh) || [object.material].flat()[0].transparent) continue
    const points = object.geometry.getAttribute('position')
    for (let i = 0; i < points.count; i++) {
      point.fromBufferAttribute(points, i).applyMatrix4(object.matrixWorld).sub(center)
      const [across, along] = [point.dot(right), point.dot(top)]
      x[0] = Math.min(x[0], across)
      x[1] = Math.max(x[1], across)
      y[0] = Math.min(y[0], along)
      y[1] = Math.max(y[1], along)
    }
  }
  center.addScaledVector(right, (x[0] + x[1]) / 2).addScaledVector(top, (y[0] + y[1]) / 2)
  const margin = 1.06
  return { ...framing, center: center.toArray(), width: margin * (x[1] - x[0]), height: margin * (y[1] - y[0]) }
}

function equipment(asset: Asset<Header>) {
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(asset.floats('positions'), 3))
  geometry.setAttribute('normal', new THREE.BufferAttribute(asset.floats('normals'), 3))
  geometry.setIndex(new THREE.BufferAttribute(asset.array('indices', Uint16Array), 1))
  let start = 0
  const materials = asset.header.colors.map((color, i) => {
    geometry.addGroup(start, asset.header.counts[i], i)
    start += asset.header.counts[i]
    return new THREE.MeshStandardMaterial({ color, roughness: 0.6, side: THREE.DoubleSide })
  })
  return new THREE.Mesh(geometry, materials)
}

/** Benches, bands and machines are made of cylinders, boxes and balls. */
function primitive([shape, width, depth, color]: number[]) {
  const geometry =
    shape === 0 ? new THREE.CylinderGeometry(0.5, 0.5, 1, 24) : shape === 1 ? new THREE.BoxGeometry() : new THREE.SphereGeometry(0.5, 24, 16)
  const roughness = STEEL.includes(color) ? 0.35 : 0.72
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color, roughness }))
  mesh.scale.set(width, 1, depth)
  return mesh
}

const up = new THREE.Vector3(0, 1, 0)
const head = new THREE.Vector3()
const tail = new THREE.Vector3()

function stretch(mesh: THREE.Mesh, ends: ArrayLike<number>, at: number) {
  tail.set(ends[at], ends[at + 1], ends[at + 2])
  head.set(ends[at + 3], ends[at + 4], ends[at + 5])
  const length = tail.distanceTo(head)
  mesh.visible = length > 0.0001
  if (!mesh.visible) return
  mesh.position.lerpVectors(tail, head, 0.5)
  mesh.scale.y = length
  mesh.quaternion.setFromUnitVectors(up, head.sub(tail).divideScalar(length))
}

function place(mesh: THREE.Mesh, at: ArrayLike<number>, i: number) {
  mesh.position.set(at[i], at[i + 1], at[i + 2])
  mesh.quaternion.set(at[i + 3], at[i + 4], at[i + 5], at[i + 6]).normalize()
}

/** The surface of a pool: see-through, so the body stays visible above and below it. */
function surface(height: number) {
  const water = new THREE.MeshStandardMaterial({ color: 0x4aa3d8, roughness: 0.15, transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide })
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 3.3), water)
  mesh.rotation.x = -Math.PI / 2
  mesh.position.y = height
  mesh.renderOrder = 5
  return mesh
}

function floor(spots: [number, number, number, number][]) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 512
  const ctx = canvas.getContext('2d')!
  for (const [x, z, radius, opacity] of spots) {
    const [cx, cy, r] = [(x + 1.25) * 204.8, (z + 1.25) * 204.8, radius * 204.8]
    const fade = ctx.createRadialGradient(cx, cy, 0, cx, cy, r)
    fade.addColorStop(0, `rgba(0, 0, 0, ${opacity})`)
    fade.addColorStop(1, 'rgba(0, 0, 0, 0)')
    ctx.fillStyle = fade
    ctx.fillRect(0, 0, 512, 512)
  }
  const map = new THREE.CanvasTexture(canvas)
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(2.5, 2.5),
    new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false }),
  )
  mesh.rotation.x = -Math.PI / 2
  return mesh
}
