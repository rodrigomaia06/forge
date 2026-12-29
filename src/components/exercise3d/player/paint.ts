// From talktofit-3d-exercises (MIT, see LICENSE here), commit 61230a8; the marks of the "common mistake" forms are left
// out, and the muscles come from the app.
import type { Skin } from './skin'

/**
 * How strongly each vertex of the seamless skin takes the muscle colour, from 0 to 1.
 * `strengths` has one number per muscle. Where two muscles meet, the first one has the skin.
 */
export function paintMuscles(skin: Skin, muscles: readonly string[], strengths: readonly number[]) {
  const { triangles } = skin
  const count = skin.points.length / 3
  const weights = new Float32Array(count)
  const share = new Float32Array(count)
  const levels = new Float32Array(triangles.length / 3)
  for (let m = muscles.length - 1; m >= 0; m--) {
    const t = Math.min(1, Math.max(0, strengths[m] ?? 0))
    // The shader fades with smoothstep. This is its inverse.
    const level = 0.5 - Math.sin(Math.asin(1 - 2 * t) / 3)
    for (const face of skin.body.zone(muscles[m])) levels[face] = level
  }
  for (let i = 0; i < triangles.length; i++) {
    weights[triangles[i]] += levels[Math.floor(i / 3)]
    share[triangles[i]]++
  }
  for (let i = 0; i < count; i++) {
    share[i] = 1 / Math.max(1, share[i])
    weights[i] *= share[i]
  }
  // Spread along the skin only, so that a hand on the chest does not pick up its colour.
  const next = new Float32Array(count)
  for (let pass = 0; pass < 6; pass++) {
    for (let i = 0; i < triangles.length; i += 3) {
      const sum = (weights[triangles[i]] + weights[triangles[i + 1]] + weights[triangles[i + 2]]) / 3
      for (let j = 0; j < 3; j++) next[triangles[i + j]] += sum
    }
    for (let i = 0; i < count; i++) weights[i] = next[i] * share[i]
    next.fill(0)
  }
  return weights
}
