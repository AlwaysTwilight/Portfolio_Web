// ── Tiny SDF sculpting kernel ────────────────────────────────────────────────
// Signed-distance primitives combined with smooth unions/subtractions (the
// same idea as sculpting with metaballs in Blender), rasterised into a voxel
// field per primitive bounding box and meshed with marching cubes. Normals
// come from the SDF gradient and ambient occlusion is baked per vertex by
// sampling the distance field along the normal. Pure TS — runs in a worker.

import { edgeTable as ET, triTable as TT } from 'three/examples/jsm/objects/MarchingCubes.js'

const edgeTable = ET as unknown as Int32Array
const triTable = TT as unknown as Int32Array

export type V3 = [number, number, number]

export type Prim =
  | { t: 'ell'; c: V3; r: V3 }
  | { t: 'sph'; c: V3; r: number }
  | { t: 'cone'; a: V3; b: V3; ra: number; rb: number }
  | { t: 'torus'; c: V3; R: number; r: number; tilt?: number }

/** Plane clip: keeps the side where dot(n, p) - d < 0. */
export interface Clip { n: V3; d: number; k: number }

export interface Op { op: 'add' | 'sub'; k: number; prim: Prim; clip?: Clip }

interface Compiled {
  sub: boolean
  k: number
  fn: (x: number, y: number, z: number) => number
  box: [number, number, number, number, number, number]
  clip?: Clip
}

const smin = (a: number, b: number, k: number) => {
  if (k <= 0) return Math.min(a, b)
  const h = Math.max(k - Math.abs(a - b), 0) / k
  return Math.min(a, b) - h * h * k * 0.25
}
const smax = (a: number, b: number, k: number) => -smin(-a, -b, k)

function primFn(p: Prim): Compiled['fn'] {
  switch (p.t) {
    case 'sph': {
      const [cx, cy, cz] = p.c, r = p.r
      return (x, y, z) => Math.hypot(x - cx, y - cy, z - cz) - r
    }
    case 'ell': {
      const [cx, cy, cz] = p.c, [rx, ry, rz] = p.r
      const mr = Math.min(rx, ry, rz)
      return (x, y, z) => {
        const px = (x - cx) / rx, py = (y - cy) / ry, pz = (z - cz) / rz
        const k0 = Math.sqrt(px * px + py * py + pz * pz)
        const k1 = Math.sqrt((px / rx) ** 2 + (py / ry) ** 2 + (pz / rz) ** 2)
        return k1 < 1e-9 ? -mr : (k0 * (k0 - 1)) / k1
      }
    }
    case 'cone': {
      // Inigo Quilez's exact round cone
      const [ax, ay, az] = p.a, r1 = p.ra, r2 = p.rb
      const bax = p.b[0] - ax, bay = p.b[1] - ay, baz = p.b[2] - az
      const l2 = bax * bax + bay * bay + baz * baz
      const rr = r1 - r2, a2 = l2 - rr * rr, il2 = 1 / l2
      return (x, y, z) => {
        const pax = x - ax, pay = y - ay, paz = z - az
        const yy = pax * bax + pay * bay + paz * baz
        const zz = yy - l2
        const xvx = pax * l2 - bax * yy, xvy = pay * l2 - bay * yy, xvz = paz * l2 - baz * yy
        const x2 = xvx * xvx + xvy * xvy + xvz * xvz
        const y2 = yy * yy * l2, z2 = zz * zz * l2
        const k = Math.sign(rr) * rr * rr * x2
        if (Math.sign(zz) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - r2
        if (Math.sign(yy) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - r1
        return (Math.sqrt(x2 * a2 * il2) + yy * rr) * il2 - r1
      }
    }
    case 'torus': {
      const [cx, cy, cz] = p.c, R = p.R, r = p.r
      const ct = Math.cos(p.tilt ?? 0), st = Math.sin(p.tilt ?? 0)
      return (x, y, z) => {
        const lx = x - cx, ly0 = y - cy, lz0 = z - cz
        const ly = ly0 * ct - lz0 * st, lz = ly0 * st + lz0 * ct
        const q = Math.hypot(lx, lz) - R
        return Math.hypot(q, ly) - r
      }
    }
  }
}

function primBox(p: Prim): Compiled['box'] {
  switch (p.t) {
    case 'sph': return [p.c[0] - p.r, p.c[1] - p.r, p.c[2] - p.r, p.c[0] + p.r, p.c[1] + p.r, p.c[2] + p.r]
    case 'ell': return [p.c[0] - p.r[0], p.c[1] - p.r[1], p.c[2] - p.r[2], p.c[0] + p.r[0], p.c[1] + p.r[1], p.c[2] + p.r[2]]
    case 'cone': {
      const m = Math.max(p.ra, p.rb)
      return [
        Math.min(p.a[0], p.b[0]) - m, Math.min(p.a[1], p.b[1]) - m, Math.min(p.a[2], p.b[2]) - m,
        Math.max(p.a[0], p.b[0]) + m, Math.max(p.a[1], p.b[1]) + m, Math.max(p.a[2], p.b[2]) + m,
      ]
    }
    case 'torus': {
      const m = p.R + p.r
      return [p.c[0] - m, p.c[1] - m, p.c[2] - m, p.c[0] + m, p.c[1] + m, p.c[2] + m]
    }
  }
}

export class Sculpt {
  ops: Compiled[] = []
  /** Optional rigid offset applied when this sculpt is used as an occluder for another. */
  offset: V3 = [0, 0, 0]

  add(prim: Prim, k = 0.04, clip?: Clip) { this.push('add', prim, k, clip); return this }
  sub(prim: Prim, k = 0.02) { this.push('sub', prim, k); return this }

  /** Smooth tube through control points (Catmull-Rom), radius interpolated along it. */
  tube(pts: V3[], radii: number[], k = 0.03, mode: 'add' | 'sub' = 'add', samples = 8) {
    const P = catmull(pts, samples)
    for (let i = 0; i < P.length - 1; i++) {
      const t0 = i / (P.length - 1), t1 = (i + 1) / (P.length - 1)
      this.push(mode, { t: 'cone', a: P[i], b: P[i + 1], ra: sampleRadius(radii, t0), rb: sampleRadius(radii, t1) }, k)
    }
    return this
  }

  private push(op: Op['op'], prim: Prim, k: number, clip?: Clip) {
    this.ops.push({ sub: op === 'sub', k, fn: primFn(prim), box: primBox(prim), clip })
    this.grid = null
  }

  // coarse spatial hash: cell → indices of ops whose padded box touches it
  private grid: Map<number, number[]> | null = null
  private static CELL = 0.1
  private static PAD = 0.15
  private cellsOf(b: Compiled['box'], m: number, fn: (key: number) => void) {
    const C = Sculpt.CELL
    for (let i = Math.floor((b[0] - m) / C); i <= Math.floor((b[3] + m) / C); i++)
      for (let j = Math.floor((b[1] - m) / C); j <= Math.floor((b[4] + m) / C); j++)
        for (let k = Math.floor((b[2] - m) / C); k <= Math.floor((b[5] + m) / C); k++)
          fn(((i + 512) * 1024 + (j + 512)) * 1024 + (k + 512))
  }
  private index() {
    const g = new Map<number, number[]>()
    this.ops.forEach((o, n) => this.cellsOf(o.box, Sculpt.PAD + o.k, key => {
      const l = g.get(key)
      if (l) l.push(n); else g.set(key, [n])
    }))
    this.grid = g
  }

  /** Distance at a point. Only ops near the point are evaluated (exact near the
   *  surface, which is all normals/AO need); far away it returns a positive bound. */
  eval(x: number, y: number, z: number, pad = 0.05): number {
    x -= this.offset[0]; y -= this.offset[1]; z -= this.offset[2]
    if (pad <= Sculpt.PAD) {
      if (!this.grid) this.index()
      const C = Sculpt.CELL
      const list = this.grid!.get(((Math.floor(x / C) + 512) * 1024 + (Math.floor(y / C) + 512)) * 1024 + (Math.floor(z / C) + 512))
      if (!list) return 1
      let d = 1
      for (const n of list) {
        const o = this.ops[n], b = o.box, m = pad + o.k
        if (x < b[0] - m || y < b[1] - m || z < b[2] - m || x > b[3] + m || y > b[4] + m || z > b[5] + m) continue
        let v = o.fn(x, y, z)
        if (o.clip) v = smax(v, o.clip.n[0] * x + o.clip.n[1] * y + o.clip.n[2] * z - o.clip.d, o.clip.k)
        d = o.sub ? smax(d, -v, o.k) : smin(d, v, o.k)
      }
      return d
    }
    let d = 1
    for (const o of this.ops) {
      const b = o.box, m = pad + o.k
      if (x < b[0] - m || y < b[1] - m || z < b[2] - m || x > b[3] + m || y > b[4] + m || z > b[5] + m) continue
      let v = o.fn(x, y, z)
      if (o.clip) v = smax(v, o.clip.n[0] * x + o.clip.n[1] * y + o.clip.n[2] * z - o.clip.d, o.clip.k)
      d = o.sub ? smax(d, -v, o.k) : smin(d, v, o.k)
    }
    return d
  }
}

function catmull(pts: V3[], samples: number): V3[] {
  if (pts.length < 3) return pts
  const out: V3[] = []
  const P = [pts[0], ...pts, pts[pts.length - 1]]
  for (let i = 1; i < P.length - 2; i++) {
    const p0 = P[i - 1], p1 = P[i], p2 = P[i + 1], p3 = P[i + 2]
    for (let s = 0; s < samples; s++) {
      const t = s / samples, t2 = t * t, t3 = t2 * t
      out.push([0, 1, 2].map(j =>
        0.5 * (2 * p1[j] + (-p0[j] + p2[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * t3),
      ) as V3)
    }
  }
  out.push(pts[pts.length - 1])
  return out
}

function sampleRadius(r: number[], t: number) {
  if (r.length === 1) return r[0]
  const f = t * (r.length - 1), i = Math.min(Math.floor(f), r.length - 2)
  return r[i] + (r[i + 1] - r[i]) * (f - i)
}

export interface MeshData {
  pos: Float32Array
  nrm: Float32Array
  col: Float32Array
  idx: Uint32Array
  morph?: Record<string, Float32Array>
}

export type ColorFn = (x: number, y: number, z: number, nx: number, ny: number, nz: number) => V3
export type MorphFn = (x: number, y: number, z: number) => V3

const toLin = (c: number) => Math.pow(c, 2.2)

/** Voxelise + marching cubes + gradient normals + baked AO + vertex colours. */
export function meshSculpt(
  s: Sculpt, h: number, color: ColorFn,
  opts: { occluders?: Sculpt[]; aoStrength?: number; morphs?: Record<string, MorphFn> } = {},
): MeshData {
  // bounds from additive ops
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity
  for (const o of s.ops) if (!o.sub) {
    x0 = Math.min(x0, o.box[0]); y0 = Math.min(y0, o.box[1]); z0 = Math.min(z0, o.box[2])
    x1 = Math.max(x1, o.box[3]); y1 = Math.max(y1, o.box[4]); z1 = Math.max(z1, o.box[5])
  }
  const pad = 4 * h
  x0 -= pad; y0 -= pad; z0 -= pad; x1 += pad; y1 += pad; z1 += pad
  const nx = Math.ceil((x1 - x0) / h) + 1, ny = Math.ceil((y1 - y0) / h) + 1, nz = Math.ceil((z1 - z0) / h) + 1
  const nxy = nx * ny
  const field = new Float32Array(nx * ny * nz).fill(1)

  for (const o of s.ops) {
    const m = o.k + 3 * h
    const ix0 = Math.max(0, Math.floor((o.box[0] - m - x0) / h)), ix1 = Math.min(nx - 1, Math.ceil((o.box[3] + m - x0) / h))
    const iy0 = Math.max(0, Math.floor((o.box[1] - m - y0) / h)), iy1 = Math.min(ny - 1, Math.ceil((o.box[4] + m - y0) / h))
    const iz0 = Math.max(0, Math.floor((o.box[2] - m - z0) / h)), iz1 = Math.min(nz - 1, Math.ceil((o.box[5] + m - z0) / h))
    for (let iz = iz0; iz <= iz1; iz++) {
      const z = z0 + iz * h
      for (let iy = iy0; iy <= iy1; iy++) {
        const y = y0 + iy * h
        let q = ix0 + iy * nx + iz * nxy
        for (let ix = ix0; ix <= ix1; ix++, q++) {
          const x = x0 + ix * h
          let v = o.fn(x, y, z)
          if (o.clip) v = smax(v, o.clip.n[0] * x + o.clip.n[1] * y + o.clip.n[2] * z - o.clip.d, o.clip.k)
          field[q] = o.sub ? smax(field[q], -v, o.k) : smin(field[q], v, o.k)
        }
      }
    }
  }

  // marching cubes with shared edge vertices
  const cache = new Int32Array(nx * ny * nz * 3).fill(-1)
  const pos: number[] = []
  const idx: number[] = []
  const step = [1, nx, nxy]
  const vert = (base: number, axis: number) => {
    const key = base * 3 + axis
    const c = cache[key]
    if (c >= 0) return c
    const fa = field[base], fb = field[base + step[axis]]
    const t = fa / (fa - fb)
    const ix = base % nx, iy = Math.floor(base / nx) % ny, iz = Math.floor(base / nxy)
    pos.push(x0 + (ix + (axis === 0 ? t : 0)) * h, y0 + (iy + (axis === 1 ? t : 0)) * h, z0 + (iz + (axis === 2 ? t : 0)) * h)
    const id = pos.length / 3 - 1
    cache[key] = id
    return id
  }
  const eb = new Int32Array(12)
  const EA = [0, 1, 0, 1, 0, 1, 0, 1, 2, 2, 2, 2]
  for (let iz = 0; iz < nz - 1; iz++) for (let iy = 0; iy < ny - 1; iy++) for (let ix = 0; ix < nx - 1; ix++) {
    const q = ix + iy * nx + iz * nxy
    const q1 = q + 1, qy = q + nx, q1y = q1 + nx, qz = q + nxy, q1z = q1 + nxy, qyz = qy + nxy, q1yz = q1y + nxy
    let ci = 0
    if (field[q] < 0) ci |= 1
    if (field[q1] < 0) ci |= 2
    if (field[qy] < 0) ci |= 8
    if (field[q1y] < 0) ci |= 4
    if (field[qz] < 0) ci |= 16
    if (field[q1z] < 0) ci |= 32
    if (field[qyz] < 0) ci |= 128
    if (field[q1yz] < 0) ci |= 64
    if (edgeTable[ci] === 0) continue
    eb[0] = q; eb[1] = q1; eb[2] = qy; eb[3] = q; eb[4] = qz; eb[5] = q1z; eb[6] = qyz; eb[7] = qz
    eb[8] = q; eb[9] = q1; eb[10] = q1y; eb[11] = qy
    const o = ci << 4
    for (let i = 0; triTable[o + i] !== -1; i += 3) {
      const e0 = triTable[o + i], e1 = triTable[o + i + 1], e2 = triTable[o + i + 2]
      idx.push(vert(eb[e0], EA[e0]), vert(eb[e1], EA[e1]), vert(eb[e2], EA[e2]))
    }
  }

  const n = pos.length / 3
  const P = new Float32Array(pos)
  const N = new Float32Array(n * 3)
  const C = new Float32Array(n * 3)
  const occl = [s, ...(opts.occluders ?? [])]
  const sceneD = (x: number, y: number, z: number) => {
    let d = Infinity
    for (const o of occl) d = Math.min(d, o.eval(x, y, z))
    return d
  }
  const e = h * 0.5
  const aoK = opts.aoStrength ?? 1
  const AOH = [0.018, 0.04, 0.075, 0.12], AOW = [1, 0.7, 0.45, 0.25]
  for (let i = 0; i < n; i++) {
    const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2]
    let gx = s.eval(x + e, y, z) - s.eval(x - e, y, z)
    let gy = s.eval(x, y + e, z) - s.eval(x, y - e, z)
    let gz = s.eval(x, y, z + e) - s.eval(x, y, z - e)
    const gl = Math.hypot(gx, gy, gz) || 1
    gx /= gl; gy /= gl; gz /= gl
    N[i * 3] = gx; N[i * 3 + 1] = gy; N[i * 3 + 2] = gz
    let occ = 0
    for (let j = 0; j < 4; j++) {
      const hh = AOH[j]
      occ += AOW[j] * Math.max(0, hh - sceneD(x + gx * hh, y + gy * hh, z + gz * hh))
    }
    const ao = Math.max(0.28, Math.min(1, 1 - 4.2 * occ * aoK))
    const c = color(x, y, z, gx, gy, gz)
    C[i * 3] = toLin(c[0]) * ao; C[i * 3 + 1] = toLin(c[1]) * ao; C[i * 3 + 2] = toLin(c[2]) * ao
  }

  // fix triangle winding so faces point along the gradient normal
  const I = new Uint32Array(idx)
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2]
    const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2]
    const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx
    if (fx * (N[a] + N[b] + N[c]) + fy * (N[a + 1] + N[b + 1] + N[c + 1]) + fz * (N[a + 2] + N[b + 2] + N[c + 2]) < 0) {
      const tmp = I[t + 1]; I[t + 1] = I[t + 2]; I[t + 2] = tmp
    }
  }

  let morph: MeshData['morph']
  if (opts.morphs) {
    morph = {}
    for (const [name, fn] of Object.entries(opts.morphs)) {
      const M = new Float32Array(n * 3)
      for (let i = 0; i < n; i++) {
        const d = fn(P[i * 3], P[i * 3 + 1], P[i * 3 + 2])
        M[i * 3] = d[0]; M[i * 3 + 1] = d[1]; M[i * 3 + 2] = d[2]
      }
      morph[name] = M
    }
  }
  return { pos: P, nrm: N, col: C, idx: I, morph }
}

/** March a ray from +z toward −z and return the surface z at (x, y). */
export function surfaceZ(s: Sculpt, x: number, y: number, from = 1.2): number {
  let z = from
  for (let i = 0; i < 200; i++) {
    const d = s.eval(x, y, z, 2)
    if (d < 0.0005) return z
    z -= Math.max(d * 0.9, 0.001)
  }
  return z
}
