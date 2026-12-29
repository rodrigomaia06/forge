// From talktofit-3d-exercises (MIT, see LICENSE here), commit 61230a8; only the correct form plays, the packed files are the app's own, and
// each exercise opens at the view the packing script chose for it.
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { Library, type Asset, type BodyHeader, type ClipHeader, type MeshHeader, type RigHeader } from './asset'
import { readSurface } from './equipment'
import { equipmentMaterial } from './material'
import { paintMuscles } from './paint'
import { Body, Skin } from './skin'
import { ASPECT, tallAt, type View } from './view'

/** An exercise as the app knows it: a clip, the muscles it colours, and how it opens. */
export interface Exercise {
  clip: string
  muscles: readonly string[]
  view: View
}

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
  /** They stay with the machine as the body turns, but start from where the exercise opens. */
  private readonly lights = new THREE.Group()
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
  /** Whether the scene has changed since it was drawn. */
  private stale = false
  private last = 0
  private clock = 0
  private running = true
  private exercise: Exercise | null = null
  private strengths: readonly number[] = []
  /** The angle around the body that the clip opens at. */
  private front = 0

  constructor(
    readonly canvas: HTMLCanvasElement,
    options: PlayerOptions,
  ) {
    this.library = new Library(options.read)
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })
    // Asking for shader errors makes the page wait for the graphics card.
    this.renderer.debug.checkShaderErrors = false
    this.renderer.setPixelRatio(Math.min(3, devicePixelRatio))
    this.setColors(options.accent, options.background)
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0xb9c3cf, 1.5))
    for (const [strength, ...at] of [[2.1, -2.5, 5, 3.5], [0.9, 2, 2, -3], [0.5, 1, 0, 2]]) {
      const light = new THREE.DirectionalLight(0xffffff, strength)
      light.position.set(at[0], at[1], at[2])
      // The target must turn with its light.
      this.lights.add(light, light.target)
    }
    this.scene.add(this.lights)
    this.prepare()
    this.controls = new OrbitControls(this.camera, canvas)
    this.controls.enablePan = false
    this.controls.enableZoom = false
    // Dragging sideways turns the body; dragging up or down scrolls the page around it.
    canvas.style.touchAction = 'pan-y'
    this.controls.addEventListener('change', () => this.wake())
    const turned = () => {
      // The controls also report a change on the first touch, before anything turns.
      if (Math.abs(Math.sin(this.turned() / 2)) < 0.005) return
      this.controls.removeEventListener('change', turned)
      options.onTurn()
    }
    this.controls.addEventListener('change', turned)
    this.size = new ResizeObserver(() => this.resize())
    this.size.observe(canvas)
    // A paused animation draws no frame by itself.
    canvas.addEventListener('webglcontextrestored', () => this.wake())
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

  /**
   * Shows the frame an exercise opens at; `play` goes on from there. `strengths` says how strongly each of its muscles
   * is coloured, from 0 to 1.
   */
  async load(exercise: Exercise, strengths: readonly number[]) {
    const request = ++this.request
    const bodyFile = this.library.get<BodyHeader>('body')
    const picture = this.texture()
    const clip = await this.library.get<ClipHeader>(`clip-${exercise.clip}`)
    const { rig, prop, stationary, pieces = [], rigid = [] } = clip.header
    const mesh = (name: string) => this.library.get<MeshHeader>(name)
    const [triangles, bones, texture, moving, fixed, ...machine] = await Promise.all([
      bodyFile,
      this.library.get<RigHeader>(rig),
      picture,
      prop ? mesh(prop) : null,
      stationary ? mesh(stationary) : null,
      ...[...pieces.map(([name]) => name), ...rigid].map(mesh),
    ])
    if (request !== this.request) return false
    const skin = new Skin(clip, new Body(triangles), bones)
    this.clear()

    const group = new THREE.Group()
    const body = new THREE.BufferGeometry()
    const { weld, uv } = skin.body
    const count = weld.length
    for (const [name, size] of [['position', 3], ['normal', 3], ['paint', 1]] as const) {
      body.setAttribute(name, new THREE.BufferAttribute(new Float32Array(count * size), size))
    }
    body.setAttribute('uv', new THREE.BufferAttribute(Float32Array.from(uv, (value) => value / 4096), 2))
    body.setIndex(new THREE.BufferAttribute(skin.body.triangles, 1))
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

    this.clock = exercise.view.at
    this.last = 0
    this.exercise = exercise
    this.strengths = strengths
    this.look()
    this.draw()
    this.repaint()
    this.renderer.render(this.scene, this.camera)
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
    this.skin ??= this.library.read('skin.webp').then(async (bytes) => {
      const texture = new THREE.Texture(await createImageBitmap(new Blob([bytes], { type: 'image/webp' })))
      texture.colorSpace = THREE.SRGBColorSpace
      // The body counts v from the top of the picture.
      texture.flipY = false
      texture.needsUpdate = true
      texture.anisotropy = 4
      return texture
    })
    // A failed read may be tried again.
    this.skin.catch(() => (this.skin = null))
    return this.skin
  }

  /**
   * Hands the shaders to the graphics card while the files are still on their way. The materials stay, so that the
   * programs do too.
   */
  private prepare() {
    const map = new THREE.Texture()
    map.colorSpace = THREE.SRGBColorSpace
    // The shader depends on which attributes a shape has.
    const shape = new THREE.PlaneGeometry()
    const scene = new THREE.Group()
    for (const material of [this.skinMaterial(map), equipmentMaterial(0xffffff, { side: THREE.DoubleSide }), shade(new THREE.Texture())]) {
      scene.add(new THREE.Mesh(shape, material))
    }
    this.renderer.compile(scene, this.camera, this.scene)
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
    if (!this.loaded || !this.exercise) return
    const { skin, body } = this.loaded
    const weights = paintMuscles(skin, this.exercise.muscles, this.strengths)
    const { tint, bias, gain, most } = this.paint
    tint.value.copy(this.accent)
    most.value = 0.8
    bias.value = 0
    gain.value = 1
    const paint = body.getAttribute('paint') as THREE.BufferAttribute
    skin.body.weld.forEach((id, i) => paint.setX(i, weights[id]))
    paint.needsUpdate = true
  }

  private draw() {
    if (!this.loaded) return
    const { skin, body, props, parts, rigid } = this.loaded
    skin.pose(this.frame)
    const position = body.getAttribute('position').array as Float32Array
    const normal = body.getAttribute('normal').array as Float32Array
    const { weld } = skin.body
    for (let i = 0; i < weld.length; i++) {
      const k = 3 * weld[i]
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

  /** Draws the scene anew on the next frame of the screen. */
  private wake() {
    this.stale = true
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
      if (before !== this.frame) {
        this.draw()
        this.stale = true
      }
    }
    // The screen shows two or four frames for each one of a clip, so the ones in between cost nothing.
    if (this.stale) {
      this.stale = false
      this.step()
      this.renderer.render(this.scene, this.camera)
    }
    if (this.loaded && this.running) this.raf ||= requestAnimationFrame((next) => this.tick(next))
    else this.last = 0
  }

  /** Puts the camera where the exercise opens. */
  private look() {
    if (!this.exercise) return
    const { center, angle, height } = this.exercise.view
    this.front = THREE.MathUtils.degToRad(angle)
    this.lights.rotation.y = this.front
    // A turntable: the camera keeps its height, so an up or down drag never tilts the body.
    const polar = THREE.MathUtils.degToRad(90 - height)
    this.controls.minPolarAngle = this.controls.maxPolarAngle = polar
    this.controls.target.set(...center)
    this.camera.position.setFromSphericalCoords(1, polar, this.front).add(this.controls.target)
    this.camera.lookAt(this.controls.target)
    this.step()
  }

  /** Radians around the body from where the exercise opened. */
  private turned() {
    const { position } = this.camera
    const { target } = this.controls
    return Math.atan2(position.x - target.x, position.z - target.z) - this.front
  }

  /** Steps back as far as the whole body needs at the angle it is turned to. */
  private step() {
    if (!this.exercise) return
    const { target } = this.controls
    const tall = tallAt(this.exercise.view, this.turned())
    const distance = ((tall * ASPECT) / Math.min(this.exercise.view.aspect, this.camera.aspect)) / (2 * Math.tan(THREE.MathUtils.degToRad(FOV / 2)))
    this.camera.position.sub(target).setLength(distance).add(target)
  }

  private resize() {
    const { clientWidth, clientHeight } = this.canvas
    if (!clientWidth || !clientHeight) return
    this.renderer.setSize(clientWidth, clientHeight, false)
    this.camera.aspect = clientWidth / clientHeight
    this.camera.updateProjectionMatrix()
    this.step()
    // A new size empties the canvas, and this frame must not show it empty.
    if (this.loaded) this.renderer.render(this.scene, this.camera)
    this.wake()
  }
}

function equipment(asset: Asset<MeshHeader>) {
  const { positions, normals, indices } = readSurface(asset)
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3))
  geometry.setIndex(new THREE.BufferAttribute(indices, 1))
  let start = 0
  const materials = asset.header.colors.map((color, i) => {
    geometry.addGroup(start, 3 * asset.header.counts[i], i)
    start += 3 * asset.header.counts[i]
    return equipmentMaterial(color, { roughness: 0.6, side: THREE.DoubleSide })
  })
  return new THREE.Mesh(geometry, materials)
}

/** Benches, bands and machines are made of cylinders, boxes and balls. Two-sided, only to share a shader with the rest. */
function primitive([shape, width, depth, color]: number[]) {
  const geometry =
    shape === 0 ? new THREE.CylinderGeometry(0.5, 0.5, 1, 24) : shape === 1 ? new THREE.BoxGeometry() : new THREE.SphereGeometry(0.5, 24, 16)
  const roughness = STEEL.includes(color) ? 0.35 : 0.72
  const mesh = new THREE.Mesh(geometry, equipmentMaterial(color, { roughness, side: THREE.DoubleSide }))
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

function shade(map: THREE.Texture) {
  return new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false })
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

/** Soft spots of shadow, 16 cm wide, on a floor of 2.5 m. */
function floor(spots: number[]) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 512
  const ctx = canvas.getContext('2d')!
  for (let i = 0; i < spots.length; i += 2) {
    const [cx, cy, r] = [(0.12 * spots[i] + 1.25) * 204.8, (0.12 * spots[i + 1] + 1.25) * 204.8, 0.16 * 204.8]
    const fade = ctx.createRadialGradient(cx, cy, 0, cx, cy, r)
    fade.addColorStop(0, 'rgba(0, 0, 0, 0.05)')
    fade.addColorStop(1, 'rgba(0, 0, 0, 0)')
    ctx.fillStyle = fade
    ctx.fillRect(0, 0, 512, 512)
  }
  const map = new THREE.CanvasTexture(canvas)
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(2.5, 2.5),
    shade(map),
  )
  mesh.rotation.x = -Math.PI / 2
  return mesh
}
