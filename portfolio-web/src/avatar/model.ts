// ── Raj, sculpted ────────────────────────────────────────────────────────────
// Every body part is an SDF sculpt (see sdf.ts). Likeness notes from the
// reference photo: tall wavy dark-brown hair swept across to his left with a
// chunky fringe over the right brow and shorter sides; rectangular dark
// shades (built in three.js, not here); thin mustache + light stubble; warm
// brown skin; light-blue crew-neck sweatshirt.
//
// Spaces:
//   head space — origin at the centre of the skull, +z forward, +y up
//   body space — origin at the base of the neck
//   arm parts  — origin at the joint, bone runs down −y

import { Sculpt, meshSculpt, surfaceZ, type MeshData, type V3 } from './sdf'

export const HEAD_OFFSET: V3 = [0, 0.6, 0.04] // head centre in body space
export const MOUTH_Y = -0.262
export const UPPER_LEN = 0.34
export const FORE_LEN = 0.3

const hex = (h: string): V3 => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255]
const mix = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
const clamp01 = (x: number) => Math.max(0, Math.min(1, x))
const sstep = (a: number, b: number, x: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t) }
const fall = (d: number, R: number) => (d >= R ? 0 : (1 - (d / R) ** 2) ** 2)

export const COLORS = {
  skin: hex('#9b6542'),
  skinShade: hex('#7d4f33'),
  blush: hex('#a35a40'),
  lip: hex('#7d4239'),
  mouth: hex('#3a1512'),
  hair: hex('#2a190e'),
  hairHi: hex('#4a2f1b'),
  sweater: hex('#6789d6'),
  sweaterRib: hex('#5374c2'),
}

// ── head ────────────────────────────────────────────────────────────────────
export function headSculpt(): Sculpt {
  const s = new Sculpt()
  s.add({ t: 'ell', c: [0, 0.07, -0.03], r: [0.4, 0.44, 0.43] }, 0)                // cranium
  s.add({ t: 'ell', c: [0, -0.12, 0.05], r: [0.32, 0.34, 0.32] }, 0.15)            // face mass
  for (const x of [-1, 1]) {
    s.add({ t: 'ell', c: [0.19 * x, -0.28, 0.02], r: [0.13, 0.1, 0.17] }, 0.06)    // square jaw
    s.add({ t: 'sph', c: [0.245 * x, -0.25, -0.05], r: 0.09 }, 0.08)               // jaw corners
    s.add({ t: 'ell', c: [0.2 * x, -0.02, 0.23], r: [0.1, 0.055, 0.08] }, 0.1)     // cheekbones
  }
  s.add({ t: 'ell', c: [0, -0.4, 0.16], r: [0.105, 0.075, 0.085] }, 0.07)          // chin
  s.add({ t: 'ell', c: [0, 0.115, 0.3], r: [0.31, 0.06, 0.1] }, 0.07)              // brow ridge
  s.add({ t: 'ell', c: [0, -0.22, 0.28], r: [0.14, 0.09, 0.1] }, 0.08)             // muzzle
  // nose — straight bridge from the brow, refined tip
  s.add({ t: 'cone', a: [0, 0.07, 0.36], b: [0, -0.1, 0.45], ra: 0.024, rb: 0.034 }, 0.035)
  s.add({ t: 'sph', c: [0, -0.11, 0.455], r: 0.04 }, 0.03)
  for (const x of [-1, 1]) s.add({ t: 'sph', c: [0.04 * x, -0.135, 0.412], r: 0.028 }, 0.03)
  for (const x of [-1, 1]) s.sub({ t: 'sph', c: [0.024 * x, -0.152, 0.427], r: 0.011 }, 0.01)
  // lips + crease (coloured dark, so opening the jaw reads as an open mouth)
  s.add({ t: 'ell', c: [0, -0.243, 0.368], r: [0.08, 0.016, 0.022] }, 0.02)
  s.add({ t: 'ell', c: [0, -0.28, 0.36], r: [0.07, 0.022, 0.026] }, 0.02)
  s.sub({ t: 'cone', a: [-0.076, MOUTH_Y, 0.4], b: [0.076, MOUTH_Y, 0.4], ra: 0.008, rb: 0.008 }, 0.006)
  // almond eye sockets (eyeballs + eyelids are separate meshes)
  for (const x of [-1, 1]) s.sub({ t: 'ell', c: [0.145 * x, 0.03, 0.39], r: [0.08, 0.048, 0.06] }, 0.04)
  // ears
  for (const x of [-1, 1]) {
    s.add({ t: 'ell', c: [0.412 * x, -0.02, -0.02], r: [0.065, 0.12, 0.085] }, 0.04)
    s.sub({ t: 'ell', c: [0.448 * x, -0.02, 0.0], r: [0.03, 0.075, 0.05] }, 0.02)
  }
  return s
}

function headColor(x: number, y: number, z: number): V3 {
  let c = COLORS.skin
  // gentle warmth on cheeks + nose tip
  const cheek = Math.max(fall(Math.hypot(Math.abs(x) - 0.19, y + 0.1, z - 0.3), 0.12), fall(Math.hypot(x, y + 0.12, z - 0.5), 0.07))
  c = mix(c, COLORS.blush, cheek * 0.35)
  // darker under the jaw / inside the ears
  c = mix(c, COLORS.skinShade, sstep(-0.32, -0.45, y) * 0.5 + sstep(0.395, 0.44, Math.abs(x)) * 0.3)
  // lips
  const lipU = Math.hypot(x / 0.09, (y + 0.243) / 0.026)
  const lipL = Math.hypot(x / 0.08, (y + 0.285) / 0.032)
  const lip = z > 0.33 ? Math.max(1 - sstep(0.8, 1.1, lipU), 1 - sstep(0.8, 1.1, lipL)) : 0
  c = mix(c, COLORS.lip, lip * 0.7)
  // mouth crease
  if (z > 0.34 && Math.abs(x) < 0.072) c = mix(c, COLORS.mouth, (1 - sstep(0.006, 0.013, Math.abs(y - MOUTH_Y))) * (1 - sstep(0.055, 0.072, Math.abs(x))))
  return c
}

// expression morphs (deltas), applied on the GPU as morph targets
const corner = (x: number, y: number, z: number, s: number) => Math.hypot(x - 0.075 * s, y - MOUTH_Y, (z - 0.37) * 0.8)
const headMorphs = {
  smile: (x: number, y: number, z: number): V3 => {
    let dx = 0, dy = 0, dz = 0
    for (const s of [-1, 1]) {
      const w = fall(corner(x, y, z, s), 0.09)
      dx += 0.014 * s * w; dy += 0.036 * w; dz -= 0.012 * w
      const wc = fall(Math.hypot(x - 0.17 * s, y + 0.13, z - 0.27), 0.1)
      dy += 0.012 * wc; dz += 0.008 * wc
    }
    return [dx, dy, dz]
  },
  frown: (x: number, y: number, z: number): V3 => {
    let dy = 0
    for (const s of [-1, 1]) dy -= 0.022 * fall(corner(x, y, z, s), 0.085)
    return [0, dy, 0]
  },
  open: (x: number, y: number, z: number): V3 => {
    const w = sstep(MOUTH_Y + 0.007, MOUTH_Y - 0.008, y) * sstep(-0.05, 0.14, z) * (1 - sstep(0.2, 0.33, Math.abs(x)))
    if (w <= 0) return [0, 0, 0]
    const a = 0.24, hy = -0.08, hz = -0.05
    const ly = y - hy, lz = z - hz
    const ny = ly * Math.cos(a) - lz * Math.sin(a), nz = ly * Math.sin(a) + lz * Math.cos(a)
    return [0, (ny - ly) * w, (nz - lz) * w]
  },
}

// ── hair ────────────────────────────────────────────────────────────────────
export function hairSculpt(): Sculpt {
  const s = new Sculpt()
  // scalp shell, clipped along a hairline that's high at the front, low at the back
  const n = Math.hypot(0.62, 1)
  s.add({ t: 'ell', c: [0, 0.08, -0.03], r: [0.448, 0.485, 0.47] }, 0, { n: [0, -1 / n, 0.62 / n], d: -0.04 / n, k: 0.05 })
  // volume on top, short faded sides
  s.add({ t: 'ell', c: [0.02, 0.4, -0.02], r: [0.38, 0.22, 0.42] }, 0.12)
  s.add({ t: 'ell', c: [0.04, 0.47, 0.1], r: [0.28, 0.15, 0.26] }, 0.1)
  for (const x of [-1, 1]) s.add({ t: 'ell', c: [0.37 * x, 0.17, -0.03], r: [0.085, 0.17, 0.31] }, 0.08)
  s.add({ t: 'ell', c: [0, 0.12, -0.3], r: [0.42, 0.38, 0.22] }, 0.1)              // back
  // textured quiff: locks rise off the hairline, crest high, and sweep back
  const lifts = [-0.04, 0.035, 0.055, 0.04, 0.02, -0.015]
  const fwd = [0.0, 0.02, 0.0, 0.025, 0.01, 0.0]
  for (let i = 0; i < 6; i++) {
    const x0 = -0.24 + i * 0.095, l = lifts[i], f = fwd[i]
    s.tube([[x0, 0.3, 0.34], [x0 + 0.02, 0.46, 0.43 + f], [x0 + 0.08, 0.59 + l, 0.33 + f], [x0 + 0.13, 0.62 + l, 0.1], [x0 + 0.14, 0.55, -0.15]],
      [0.05, 0.075, 0.082, 0.072, 0.045], 0.045)
  }
  // side part on his right
  s.tube([[-0.2, 0.36, 0.36], [-0.21, 0.5, 0.25], [-0.2, 0.58, 0.0], [-0.18, 0.55, -0.2]], [0.006, 0.012, 0.012, 0.006], 0.02, 'sub')
  // crown texture
  for (let i = 0; i < 3; i++) s.add({ t: 'sph', c: [-0.14 + i * 0.13, 0.56, -0.22], r: 0.11 }, 0.08)
  // one loose strand falling onto the forehead
  s.tube([[0.08, 0.58, 0.45], [0.17, 0.46, 0.48], [0.22, 0.33, 0.46]], [0.035, 0.028, 0.008], 0.03)
  return s
}

function hairColor(x: number, y: number, _z: number, _nx: number, ny: number): V3 {
  const hi = clamp01(ny) * sstep(0.3, 0.62, y)
  return mix(COLORS.hair, COLORS.hairHi, hi * 0.7 + Math.max(0, Math.sin(x * 40 + y * 25)) * 0.08)
}

// ── facial hair + brows (snapped onto the face surface) ─────────────────────
function snap(head: Sculpt, x: number, y: number, lift: number): V3 {
  return [x, y, surfaceZ(head, x, y) + lift]
}

function mustacheSculpt(head: Sculpt): Sculpt {
  const s = new Sculpt()
  const pts: V3[] = [
    snap(head, -0.082, -0.214, 0.003), snap(head, -0.045, -0.203, 0.005), snap(head, 0, -0.199, 0.006),
    snap(head, 0.045, -0.203, 0.005), snap(head, 0.082, -0.214, 0.003),
  ]
  s.tube(pts, [0.003, 0.0075, 0.008, 0.0075, 0.003], 0.006, 'add', 8)
  return s
}

function browSculpt(head: Sculpt, side: 1 | -1): Sculpt {
  const s = new Sculpt()
  const pts: V3[] = [snap(head, 0.06 * side, 0.112, 0.01), snap(head, 0.15 * side, 0.128, 0.012), snap(head, 0.235 * side, 0.112, 0.006)]
  s.tube(pts, [0.022, 0.026, 0.012], 0.015, 'add', 8)
  return s
}

// ── body ────────────────────────────────────────────────────────────────────
export function bodySculpt(): Sculpt {
  const s = new Sculpt()
  s.add({ t: 'cone', a: [0, -0.05, 0], b: [0, 0.34, 0.03], ra: 0.15, rb: 0.135 }, 0)  // neck
  s.add({ t: 'ell', c: [0, -0.46, -0.02], r: [0.5, 0.42, 0.3] }, 0.15)               // chest
  for (const x of [-1, 1]) s.add({ t: 'ell', c: [0.38 * x, -0.19, -0.02], r: [0.26, 0.15, 0.22] }, 0.15)
  s.add({ t: 'ell', c: [0, -0.88, -0.02], r: [0.48, 0.45, 0.29] }, 0.2)
  s.add({ t: 'torus', c: [0, -0.04, 0.005], R: 0.15, r: 0.034, tilt: -0.12 }, 0.025)   // crew-neck rib
  // soft folds
  for (const x of [-1, 1]) s.sub({ t: 'cone', a: [0.3 * x, -0.42, 0.3], b: [0.12 * x, -0.62, 0.34], ra: 0.012, rb: 0.008 }, 0.03)
  return s
}

function bodyColor(x: number, y: number, z: number): V3 {
  const neckR = Math.hypot(x, z - 0.01)
  if (y > -0.01 && neckR < 0.16) return COLORS.skin
  const rib = fall(Math.abs(Math.hypot(Math.hypot(x, z) - 0.15, y + 0.04) - 0.034), 0.03)
  return mix(COLORS.sweater, COLORS.sweaterRib, Math.max(rib, sstep(-0.02, 0.0, y) * 0.6))
}

// ── arms ────────────────────────────────────────────────────────────────────
function upperArmSculpt(): Sculpt {
  return new Sculpt().add({ t: 'cone', a: [0, 0.02, 0], b: [0, -UPPER_LEN, 0], ra: 0.108, rb: 0.096 }, 0)
}
function foreArmSculpt(): Sculpt {
  const s = new Sculpt()
  s.add({ t: 'cone', a: [0, 0, 0], b: [0, -FORE_LEN + 0.02, 0], ra: 0.096, rb: 0.084 }, 0)
  s.add({ t: 'torus', c: [0, -FORE_LEN + 0.03, 0], R: 0.07, r: 0.026 }, 0.02)       // cuff
  return s
}
function foreColor(_x: number, y: number): V3 {
  return mix(COLORS.sweater, COLORS.sweaterRib, sstep(-FORE_LEN + 0.07, -FORE_LEN + 0.05, y))
}
function handSculpt(): Sculpt {
  const s = new Sculpt()
  s.add({ t: 'cone', a: [0, 0.02, 0], b: [0, -0.04, 0], ra: 0.045, rb: 0.05 }, 0)    // wrist
  s.add({ t: 'ell', c: [0, -0.085, 0.005], r: [0.042, 0.075, 0.068] }, 0.04)          // palm
  s.add({ t: 'ell', c: [0, -0.165, 0.0], r: [0.036, 0.06, 0.064] }, 0.035)            // fingers
  s.sub({ t: 'cone', a: [0.03, -0.14, 0.022], b: [0.03, -0.215, 0.02], ra: 0.006, rb: 0.004 }, 0.008)
  s.sub({ t: 'cone', a: [0.03, -0.14, -0.022], b: [0.03, -0.215, -0.02], ra: 0.006, rb: 0.004 }, 0.008)
  s.tube([[0, -0.05, 0.05], [0.01, -0.09, 0.085], [0.012, -0.125, 0.095]], [0.026, 0.023, 0.019], 0.02) // thumb
  return s
}

// ── build everything ────────────────────────────────────────────────────────
export interface AvatarMeshes {
  head: MeshData
  hair: MeshData
  mustache: MeshData
  browL: MeshData
  browR: MeshData
  body: MeshData
  upper: MeshData
  fore: MeshData
  hand: MeshData
}

export function buildAvatar(): AvatarMeshes {
  const head = headSculpt()
  const hair = hairSculpt()
  const body = bodySculpt()
  // occluders in each other's space
  const hairInHead = hair
  const headAsOccluder = headSculpt()
  const headInBody = headSculpt(); headInBody.offset = HEAD_OFFSET

  const hairColorFn = (x: number, y: number, z: number, nx: number, ny: number) => hairColor(x, y, z, nx, ny)
  return {
    head: meshSculpt(head, 0.0105, headColor, { occluders: [hairInHead], morphs: headMorphs }),
    hair: meshSculpt(hair, 0.011, hairColorFn, { occluders: [headAsOccluder], aoStrength: 1.4 }),
    mustache: meshSculpt(mustacheSculpt(head), 0.004, () => COLORS.hair, { aoStrength: 0.3 }),
    browL: meshSculpt(browSculpt(head, 1), 0.004, () => COLORS.hair, { aoStrength: 0.3 }),
    browR: meshSculpt(browSculpt(head, -1), 0.004, () => COLORS.hair, { aoStrength: 0.3 }),
    body: meshSculpt(body, 0.016, bodyColor, { occluders: [headInBody] }),
    upper: meshSculpt(upperArmSculpt(), 0.012, () => COLORS.sweater, { aoStrength: 0.4 }),
    fore: meshSculpt(foreArmSculpt(), 0.011, foreColor, { aoStrength: 0.6 }),
    hand: meshSculpt(handSculpt(), 0.006, () => COLORS.skin, { aoStrength: 0.8 }),
  }
}
