// From talktofit-3d-exercises (MIT, see LICENSE here), commit 61230a8; the marks of the "common mistake" forms are left out.
import type { Skin } from './skin'

/**
 * How strongly each vertex of the seamless skin takes the muscle colour, from 0 to 1.
 * `opacity` has one number per muscle of the clip. `selected` is 0 for all muscles.
 */
export function paintMuscles(skin: Skin, opacity: number[], selected = 0) {
  const { triangles } = skin
  const count = skin.points.length / 3
  const weights = new Float32Array(count)
  const share = new Float32Array(count)
  let start = 0
  skin.clip.header.counts.forEach((size, group) => {
    const visible = group > 0 && (selected === 0 || selected === group)
    const t = Math.min(1, Math.max(0, (visible ? (opacity[group - 1] ?? 0) : 0) / 0.8))
    // The shader fades with smoothstep. This is its inverse.
    const level = t === 0 ? 0 : 0.5 - Math.sin(Math.asin(1 - 2 * t) / 3)
    for (let i = start; i < start + size; i++) {
      weights[triangles[i]] += level
      share[triangles[i]]++
    }
    start += size
  })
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
