// How the equipment looks. The app shows it on a light card and on a dark one, and one still picture serves both, so its
// colours do not follow the theme: nothing is as dark as the dark card or as pale as the light one, and the edges go
// towards a middle grey that stands out from either.
import * as THREE from 'three'

/** How light black and white equipment are drawn, from 0 to 1. The colours in between keep their order and hue. */
const BLACK = 0.17
const WHITE = 0.86
/** The middle grey of the edges, and how much of it they take. */
const EDGE = new THREE.Color(0x8b939a)
const RIM = 0.7

const edge = `#include <opaque_fragment>
  float rim = 1.0 - abs(dot(normalize(normal), normalize(vViewPosition)));
  gl_FragColor.rgb = mix(gl_FragColor.rgb, equipment_edge, ${RIM} * rim * rim * rim);`

function readable(color: THREE.ColorRepresentation) {
  const [r, g, b] = new THREE.Color(color).convertLinearToSRGB().toArray()
  const light = Math.max(0.01, 0.2126 * r + 0.7152 * g + 0.0722 * b)
  const scale = (BLACK + (WHITE - BLACK) * light) / light
  return new THREE.Color(...[r, g, b].map((value) => Math.min(1, scale * value))).convertSRGBToLinear()
}

export function equipmentMaterial(color: THREE.ColorRepresentation, options: THREE.MeshStandardMaterialParameters) {
  const material = new THREE.MeshStandardMaterial({ ...options, color: readable(color) })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.equipment_edge = { value: EDGE }
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 equipment_edge;')
      .replace('#include <opaque_fragment>', edge)
  }
  return material
}
