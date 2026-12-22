// ── Pixel mascot engine ──────────────────────────────────────────────────────
// Framework-free core of Raj's pixel-art mascot: palette, rasteriser, scene,
// animation and click reactions. Hosts: PixelMascot.tsx (2D canvas in the
// hero) and the 3D room (renders the same pixels as a voxel diorama).
// mode 'full' = whole scene (window, shelf, plant…); 'room' = just the
// mascot, laptop, mug and cat.

export const W = 200, H = 150
export type RGB = readonly [number, number, number]
const hex = (h: string): RGB => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]

export const P = {
  outline: hex('#071114'),
  hood: hex('#1d3a44'), hoodHi: hex('#2a5260'), hoodLo: hex('#152c34'),
  void: hex('#03070a'), voidRim: hex('#0b161b'),
  eye: hex('#7af4ff'), eyeGlow: hex('#22d3ee'),
  emerald: hex('#10b981'), emeraldLo: hex('#0b6e55'), mint: hex('#6ee7b7'),
  cyan: hex('#22d3ee'), cyanHi: hex('#a5f3fc'),
  phone: hex('#0f1a1f'), phoneHi: hex('#1e2e36'),
  laptop: hex('#27323a'), laptopHi: hex('#3b4a54'), laptopBase: hex('#323f48'), laptopEdge: hex('#1b242a'),
  string: hex('#c7d4da'),
  pants: hex('#16272e'), pantsHi: hex('#21383f'),
  floor: hex('#0b1d1f'), floorHi: hex('#10292b'), floorRim: hex('#17403f'),
  frame: hex('#16242c'), frameHi: hex('#24363f'), sill: hex('#1c2c35'),
  skyTop: hex('#081127'), skyBot: hex('#16285a'),
  moon: hex('#e6f7ff'), star: hex('#dbeafe'),
  city: hex('#0a1124'), lit: hex('#f2c14e'), litC: hex('#5ee7f0'),
  wood: hex('#3a2a20'), woodHi: hex('#4f3b2d'), woodLo: hex('#24180f'),
  pot: hex('#24343b'), potHi: hex('#30474f'),
  leaf1: hex('#2f9e5b'), leaf2: hex('#43c172'), leaf3: hex('#1f7344'), vine: hex('#1d5c37'),
  book1: hex('#0f766e'), book2: hex('#1d8aa0'), book3: hex('#155e75'), book4: hex('#334155'),
  duck: hex('#facc15'), duckHi: hex('#fde68a'), beak: hex('#f97316'), duckLine: hex('#8a6400'),
  mug: hex('#1f2b32'), mugHi: hex('#2f3e46'), coffee: hex('#3b2416'),
  py1: hex('#3776ab'), py2: hex('#ffd43b'), steam: hex('#c9d6dd'),
  cat: hex('#f08a2c'), catHi: hex('#f7b366'), catLo: hex('#c4621a'), catLine: hex('#5a2a0a'),
  cream: hex('#fde6c8'), pink: hex('#f4a5a5'),
  heart: hex('#34d399'), heart2: hex('#22d3ee'),
}

// ── tiny rasteriser (pixel-centre sampling → crisp edges) ─────────────────────
class Px {
  constructor(public d: Uint8ClampedArray) {}
  clear() { this.d.fill(0) }
  set(x: number, y: number, c: RGB, a = 1) {
    x = Math.floor(x); y = Math.floor(y)
    if (x < 0 || y < 0 || x >= W || y >= H) return
    const i = (y * W + x) * 4, d = this.d
    if (a >= 1 || d[i + 3] === 0) { d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = a >= 1 ? 255 : Math.round(a * 255); return }
    d[i] = d[i] + (c[0] - d[i]) * a; d[i + 1] = d[i + 1] + (c[1] - d[i + 1]) * a; d[i + 2] = d[i + 2] + (c[2] - d[i + 2]) * a
    d[i + 3] = Math.max(d[i + 3], Math.round(a * 255))
  }
  rect(x: number, y: number, w: number, h: number, c: RGB, a = 1) {
    for (let j = Math.floor(y); j < y + h; j++) for (let i = Math.floor(x); i < x + w; i++) this.set(i, j, c, a)
  }
  ellipse(cx: number, cy: number, rx: number, ry: number, c: RGB, a = 1) {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++)
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
        const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry
        if (dx * dx + dy * dy <= 1) this.set(x, y, c, a)
      }
  }
  ring(cx: number, cy: number, r0: number, r1: number, c: RGB, a = 1, keep?: (dx: number, dy: number) => boolean) {
    for (let y = Math.floor(cy - r1); y <= Math.ceil(cy + r1); y++)
      for (let x = Math.floor(cx - r1); x <= Math.ceil(cx + r1); x++) {
        const dx = x + 0.5 - cx, dy = y + 0.5 - cy, r = Math.hypot(dx, dy)
        if (r >= r0 && r <= r1 && (!keep || keep(dx, dy))) this.set(x, y, c, a)
      }
  }
  poly(pts: number[], c: RGB, a = 1) {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity
    for (let i = 0; i < pts.length; i += 2) { x0 = Math.min(x0, pts[i]); x1 = Math.max(x1, pts[i]); y0 = Math.min(y0, pts[i + 1]); y1 = Math.max(y1, pts[i + 1]) }
    for (let y = Math.floor(y0); y <= Math.ceil(y1); y++)
      for (let x = Math.floor(x0); x <= Math.ceil(x1); x++) if (inPoly(pts, x + 0.5, y + 0.5)) this.set(x, y, c, a)
  }
  line(x0: number, y0: number, x1: number, y1: number, c: RGB, a = 1) {
    x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1)
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1
    let err = dx + dy
    for (;;) {
      this.set(x0, y0, c, a)
      if (x0 === x1 && y0 === y1) break
      const e2 = 2 * err
      if (e2 >= dy) { err += dy; x0 += sx }
      if (e2 <= dx) { err += dx; y0 += sy }
    }
  }
  /** Draw a shape with a 1px outline: outline at 4 offsets, then the fill. */
  outlined(draw: (ox: number, oy: number, c: RGB) => void, fill: RGB, line = P.outline) {
    for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) draw(ox, oy, line)
    draw(0, 0, fill)
  }
  glyph(rows: string[], x: number, y: number, c: RGB, a = 1) {
    rows.forEach((r, j) => { for (let i = 0; i < r.length; i++) if (r[i] === '1') this.set(x + i, y + j, c, a) })
  }
}

function inPoly(p: number[], x: number, y: number) {
  let inside = false
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    const xi = p[i], yi = p[i + 1], xj = p[j], yj = p[j + 1]
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}
const shift = (pts: number[], ox: number, oy: number) => pts.map((v, i) => v + (i % 2 ? oy : ox))

function rng(seed: number) {
  return () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
}

// static random layouts
const R0 = rng(7)
const STARS = Array.from({ length: 16 }, () => [139 + Math.floor(R0() * 54), 9 + Math.floor(R0() * 34), R0() * 6] as const)
const BUILDINGS: [number, number, number][] = [[139, 7, 18], [146, 6, 25], [152, 8, 14], [160, 5, 21], [167, 7, 28], [174, 6, 16], [180, 8, 23], [188, 6, 13]]
const LIT: [number, number, boolean, number][] = []
for (const [bx, bw, bh] of BUILDINGS) {
  for (let y = 84 - bh + 3; y < 82; y += 3) for (let x = bx + 1; x < bx + bw - 1; x += 2) if (R0() < 0.38) LIT.push([x, y, R0() < 0.25, R0() * 10])
}
const VINE: [number, number][] = []
for (let y = 42; y <= 104; y += 1) VINE.push([40 - (y - 42) * 0.1 + Math.sin(y * 0.18) * 1.6, y])

const Z = ['1111', '0010', '0100', '1111']
const HEART = ['0101', '1111', '1111', '0110']
const CODE = ['10000101', '01001010', '10010101'] // "</>"-ish emblem

const LINES = {
  mascot: [
    'Hey! I build production AI — agents, RAG, LLM systems. 👋',
    'Shipping a LangGraph agent… almost. Just one more prompt. 🎧',
    'Night mode is the only mode. 🌙',
    'Ask me anything — click the laptop to open my AI assistant 💬',
  ],
  laptop: ['Booting my AI assistant — ask it anything 💬'],
  mug: ['Coffee → code. Running on caffeine-as-a-service ☕', 'Refilled. Throughput +40% ☕'],
  cat: ['mrrp? This is Byte. Byte does code review. 🐈', 'Byte approved your PR (by sitting on the keyboard) 🐾'],
  window: ['Make a wish… mine is a bigger GPU cluster ✨', 'Shooting star spotted. Logging it to the vector DB 🌠'],
  duck: ['Squeak! Rubber-duck debugging: explain the bug to the duck 🦆'],
  plant: ['Watered weekly. Fine-tuned daily 🌱'],
  books: ['Currently reading: “Attention Is All You Need” (again) 📚'],
}
export type Region = keyof typeof LINES
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)]

const ROOM_REGIONS: Region[] = ['mascot', 'laptop', 'mug', 'cat']

export function regionAt(x: number, y: number, full = true): Region | null {
  const r = regionAtFull(x, y)
  return r && (full || ROOM_REGIONS.includes(r)) ? r : null
}

function regionAtFull(x: number, y: number): Region | null {
  if (inPoly([64, 98, 100, 92, 106, 119, 126, 123, 92, 128, 70, 124], x, y)) return 'laptop'
  if (x >= 39 && x <= 60 && y >= 100 && y <= 126) return 'mug'
  if (x >= 124 && x <= 164 && y >= 104 && y <= 129) return 'cat'
  if (x >= 55 && x <= 74 && y >= 31 && y <= 48) return 'duck'
  if (x >= 74 && x <= 102 && y >= 27 && y <= 47) return 'books'
  if (x >= 132 && x <= 198 && y >= 3 && y <= 93) return 'window'
  if (x >= 66 && x <= 132 && y >= 30 && y <= 130) return 'mascot'
  if (x >= 28 && x <= 60 && y >= 16 && y <= 106) return 'plant'
  return null
}


export interface EngineOptions {
  mode: 'full' | 'room'
  say: (text: string, ms: number) => void
  onChat: () => void
}

export function createMascotEngine(opts: EngineOptions) {
    const full = opts.mode === 'full'
    const data = new Uint8ClampedArray(W * H * 4)
    const px = new Px(data)
    let alive = true

    // ── state ──
    let t = 0
    let pointer: { x: number; y: number } | null = null
    let lastMove = performance.now()
    let ex = 0, ey = 0
    let blinkAt = 2.5, blinking = 0
    let mood: { kind: 'happy' | 'annoyed' | 'wow'; until: number } | null = null
    let hopUntil = 0
    let catAwakeUntil = 0
    let steamBoostUntil = 0
    let star: { t0: number } | null = null
    let duckUntil = 0
    let plantUntil = 0
    let laptopFlashUntil = 0
    let hover: Region | null = null
    let clicks: number[] = []
    const hearts: { x: number; y: number; life: number; c: RGB }[] = []
    const say = (text: string, ms = 3200) => opts.say(text, ms)

    // ── scene ──
    const sky = (y: number): RGB => {
      const k = Math.min(1, Math.max(0, (y - 8) / 76))
      return [P.skyTop[0] + (P.skyBot[0] - P.skyTop[0]) * k, P.skyTop[1] + (P.skyBot[1] - P.skyTop[1]) * k, P.skyTop[2] + (P.skyBot[2] - P.skyTop[2]) * k]
    }

    const draw = () => {
      px.clear()
      const now = t
      const typing = !mood && Math.floor(now * 8) % 2 === 0
      const hop = now < hopUntil ? Math.round(Math.sin(((hopUntil - now) / 0.5) * Math.PI) * 2) : 0
      const catAwake = now < catAwakeUntil

      if (full) {
      // floor
      px.ellipse(100, 131, 95, 10, P.floorRim)
      px.ellipse(100, 131.5, 94, 9, P.floor)
      px.ellipse(100, 130.5, 89, 7, P.floorHi)
      // screen glow on the floor
      px.ellipse(96, 128, 26, 4, P.cyan, 0.08)

      // ── window ──
      px.rect(133, 3, 66, 89, P.outline)
      px.rect(134, 4, 64, 87, P.frame)
      for (let y = 8; y < 85; y++) px.rect(138, y, 56, 1, sky(y))
      for (const [sx, sy, ph] of STARS) {
        const tw = 0.4 + 0.6 * Math.max(0, Math.sin(now * 1.7 + ph))
        px.set(sx, sy, P.star, tw)
      }
      // moon (crescent)
      px.ellipse(181, 21, 7, 7, P.moon)
      px.ellipse(184.5, 18.5, 6, 6, sky(18))
      px.ellipse(181, 21, 11, 11, P.cyanHi, 0.06)
      // shooting star
      if (star) {
        const k = (now - star.t0) / 0.9
        if (k > 1) star = null
        else {
          const sx = 192 - k * 50, sy = 10 + k * 22
          for (let i = 0; i < 9; i++) px.set(sx + i, sy - i * 0.44, P.cyanHi, 1 - i / 9)
        }
      }
      // city
      for (const [bx, bw, bh] of BUILDINGS) px.rect(bx, 84 - bh, bw, bh, P.city)
      for (const [lx, ly, cyanLit, ph] of LIT) {
        const on = Math.sin(now * 0.6 + ph * 3) > -0.85
        if (on) px.set(lx, ly, cyanLit ? P.litC : P.lit, 0.9)
      }
      // mullions + frame bevel + neon edge
      px.rect(165, 8, 2, 77, P.frame); px.rect(138, 44, 56, 2, P.frame)
      px.rect(137, 7, 58, 1, P.frameHi); px.rect(137, 7, 1, 78, P.frameHi)
      px.rect(138, 8, 56, 1, P.cyan, 0.25); px.rect(138, 8, 1, 77, P.cyan, 0.25)
      px.rect(131, 90, 68, 4, P.outline); px.rect(132, 90, 67, 3, P.sill); px.rect(132, 90, 67, 1, P.frameHi)

      // ── shelf ──
      px.rect(37, 45, 79, 5, P.outline)
      px.rect(38, 46, 77, 3, P.wood); px.rect(38, 46, 77, 1, P.woodHi); px.rect(38, 48, 77, 1, P.woodLo)
      for (const bx of [44, 104]) px.outlined((ox, oy, c) => px.poly(shift([bx, 49, bx + 5, 49, bx, 55], ox, oy), c), P.woodLo)
      // books
      const books: [number, number, number, number, RGB][] = [[76, 30, 5, 16, P.book1], [81, 32, 4, 14, P.book2], [85, 29, 5, 17, P.book3], [90, 33, 4, 13, P.book4]]
      for (const [bx, by, bw, bh, c] of books) {
        px.rect(bx - 1, by - 1, bw + 2, bh + 2, P.outline)
        px.rect(bx, by, bw, bh, c)
        px.rect(bx, by + 3, bw, 1, P.mint, 0.5)
        px.rect(bx, by, 1, bh, [255, 255, 255], 0.12)
      }
      px.outlined((ox, oy, c) => px.poly(shift([94, 46, 97, 33, 101, 34, 98, 46], ox, oy), c), P.emeraldLo)
      // rubber duck
      const dHop = now < duckUntil ? -Math.round(Math.abs(Math.sin((duckUntil - now) * 12)) * 2) : 0
      px.outlined((ox, oy, c) => { px.ellipse(67 + ox, 42 + oy + dHop, 6, 4, c); px.ellipse(63 + ox, 37 + oy + dHop, 3.4, 3.4, c) }, P.duck, P.duckLine)
      px.ellipse(68, 41 + dHop, 2.8, 1.5, P.duckHi)
      px.rect(58, 37 + dHop, 2, 2, P.beak)
      px.set(62, 36 + dHop, P.outline)
      // plant pot + leaves + vine
      const sway = now < plantUntil ? Math.sin(now * 14) * 1.5 : 0
      px.outlined((ox, oy, c) => px.poly(shift([39, 36, 54, 36, 52, 46, 41, 46], ox, oy), c), P.pot)
      px.rect(38, 34, 18, 3, P.potHi); px.rect(41, 40, 11, 1, P.emerald)
      const leaves: [number, number, number, number, RGB][] = [
        [47, 27, 7, 5, P.leaf1], [40, 30, 5, 4, P.leaf2], [54, 29, 5, 4, P.leaf3], [47, 22, 4, 4, P.leaf2],
        [36, 33, 4, 3, P.leaf1], [56, 33, 3, 3, P.leaf2], [43, 24, 3, 3, P.leaf3], [52, 23, 3, 3, P.leaf1],
      ]
      for (const [lx, ly, rx, ry, c] of leaves) px.outlined((ox, oy, cc) => px.ellipse(lx + ox + sway * 0.5, ly + oy, rx, ry, cc), c, P.vine)
      VINE.forEach(([vx, vy], i) => {
        const s = (Math.sin(now * 1.2 + vy * 0.08) * 0.8 + sway) * ((vy - 42) / 62)
        px.set(vx + s, vy, P.vine)
        if (i % 5 === 0) {
          const side = (i / 5) % 2 ? 1 : -1
          px.outlined((ox, oy, c) => px.ellipse(vx + s + side * 2.5 + ox, vy + oy, 2.6, 1.8, c), i % 10 ? P.leaf1 : P.leaf2, P.vine)
        }
      })

      }

      // ── mascot ──
      const by = hop ? -hop : 0
      const lean = pointer ? Math.max(-1, Math.min(1, Math.round((pointer.x - 98) / 60))) : 0
      // back headphone cup
      px.outlined((ox, oy, c) => px.ellipse(75 + ox + lean, 73 + oy + by, 6, 6.5, c), P.phone)
      // legs
      px.outlined((ox, oy, c) => { px.ellipse(81 + ox, 124 + oy, 20, 6, c); px.ellipse(115 + ox, 124 + oy, 20, 6, c) }, P.pants)
      px.ellipse(78, 122, 12, 2.5, P.pantsHi); px.ellipse(118, 122, 12, 2.5, P.pantsHi)
      px.outlined((ox, oy, c) => { px.ellipse(62 + ox, 125 + oy, 4, 3, c); px.ellipse(134 + ox, 125 + oy, 4, 3, c) }, P.phone)
      // torso
      const torso = [78, 90 + by, 118, 90 + by, 127, 121, 69, 121]
      px.outlined((ox, oy, c) => px.poly(shift(torso, ox, oy), c), P.hood)
      px.poly([106, 92 + by, 118, 90 + by, 127, 121, 112, 121], P.hoodLo)
      px.poly([80, 92 + by, 86, 92 + by, 78, 121, 71, 121], P.hoodHi)
      // strings + emblem
      px.line(93, 91 + by, 92, 101 + by, P.string); px.line(103, 91 + by, 104, 101 + by, P.string)
      px.set(92, 102 + by, P.cyanHi); px.set(104, 102 + by, P.cyanHi)
      px.glyph(CODE, 108, 98 + by, P.cyan)
      // arms
      const tL = typing ? 1 : 0, tR = typing ? 0 : 1
      px.outlined((ox, oy, c) => px.poly(shift([79, 93 + by, 88, 91 + by, 97, 111 + tL, 89, 115 + tL], ox, oy), c), P.hood)
      px.outlined((ox, oy, c) => px.poly(shift([111, 91 + by, 121, 95 + by, 116, 113 + tR, 106, 111 + tR], ox, oy), c), P.hoodLo)
      // hood + ears
      const hx = 98 + lean, hy = 70 + by
      const earL = [hx - 20, hy - 14, hx - 16, hy - 36, hx - 3, hy - 20]
      const earR = [hx + 3, hy - 21, hx + 16, hy - 37, hx + 21, hy - 14]
      px.outlined((ox, oy, c) => { px.poly(shift(earL, ox, oy), c); px.poly(shift(earR, ox, oy), c); px.ellipse(hx + ox, hy + oy, 25, 23, c) }, P.hood)
      px.poly([hx - 17, hy - 17, hx - 15.5, hy - 31, hx - 7, hy - 20], P.emeraldLo)
      px.poly([hx + 7, hy - 21, hx + 15.5, hy - 32, hx + 18, hy - 17], P.emeraldLo)
      px.ring(hx, hy, 18, 24.5, P.hoodHi, 1, (dx, dy) => dx < -4 && dy < -2)
      px.ring(hx, hy, 18, 24.5, P.hoodLo, 1, (dx, dy) => dx > 8 && dy > 4)
      // face opening
      px.ellipse(hx, hy + 4, 18, 15, P.voidRim)
      px.ellipse(hx, hy + 4, 16.5, 13.5, P.void)
      // eyes
      if (pointer) {
        ex += (Math.max(-2.5, Math.min(2.5, (pointer.x - hx) / 22)) - ex) * 0.35
        ey += (Math.max(-1.5, Math.min(1.5, (pointer.y - (hy + 6)) / 30)) - ey) * 0.35
      }
      const e1x = hx - 7 + ex, e2x = hx + 7 + ex, eyY = hy + 6 + ey
      const glowA = 0.22 + 0.06 * Math.sin(now * 3)
      px.ellipse(e1x, eyY - 1, 6.5, 5, P.eyeGlow, glowA * 0.5)
      px.ellipse(e2x, eyY - 1, 6.5, 5, P.eyeGlow, glowA * 0.5)
      if (blinking > 0) {
        px.rect(e1x - 3.5, eyY - 1, 7, 1, P.eye); px.rect(e2x - 3.5, eyY - 1, 7, 1, P.eye)
      } else if (mood?.kind === 'happy') {
        for (const cx of [e1x, e2x]) { px.line(cx - 3, eyY, cx, eyY - 3, P.eye); px.line(cx, eyY - 3, cx + 3, eyY, P.eye) }
      } else if (mood?.kind === 'annoyed') {
        px.line(e1x - 3, eyY - 3, e1x + 2, eyY, P.eye); px.line(e1x - 3, eyY + 2, e1x + 2, eyY, P.eye)
        px.line(e2x + 3, eyY - 3, e2x - 2, eyY, P.eye); px.line(e2x + 3, eyY + 2, e2x - 2, eyY, P.eye)
      } else if (mood?.kind === 'wow' || hover === 'mascot') {
        px.ring(e1x, eyY - 1, 2.2, 3.8, P.eye); px.ring(e2x, eyY - 1, 2.2, 3.8, P.eye)
        px.set(e1x - 1, eyY - 3, [255, 255, 255]); px.set(e2x - 1, eyY - 3, [255, 255, 255])
      } else {
        px.ring(e1x, eyY + 0.5, 2.6, 4.4, P.eye, 1, (_dx, dy) => dy < 0.6)
        px.ring(e2x, eyY + 0.5, 2.6, 4.4, P.eye, 1, (_dx, dy) => dy < 0.6)
      }
      // headphone band + front cup
      px.ring(hx, hy - 1, 23.5, 26, P.phone, 1, (dx, dy) => dy < -10 && dx > 2)
      px.ring(hx, hy - 1, 24.2, 25, P.emerald, 1, (dx, dy) => dy < -12 && dx > 6)
      const pulse = 0.65 + 0.35 * Math.sin(now * 2.6)
      const cx2 = hx + 23, cy2 = hy + 3
      px.ellipse(cx2, cy2, 12, 12, P.cyan, 0.06 * pulse)
      px.outlined((ox, oy, c) => px.ellipse(cx2 + ox, cy2 + oy, 8.5, 9, c), P.phone)
      px.ring(cx2, cy2, 5.8, 7.6, P.cyan, 0.75 + 0.25 * pulse)
      px.ellipse(cx2, cy2, 4.2, 4.2, P.phoneHi)
      px.ring(cx2, cy2, 1.6, 2.8, P.cyanHi, pulse)

      // ── laptop ──
      const flash = now < laptopFlashUntil
      px.outlined((ox, oy, c) => px.poly(shift([70, 124, 106, 119, 126, 123, 92, 128], ox, oy), c), P.laptopBase)
      px.line(72, 124, 106, 119, P.laptopHi)
      // hands on the keys (behind the lid's right edge)
      px.outlined((ox, oy, c) => px.ellipse(97 + ox, 116 + oy + tL, 4, 3, c), P.hoodHi)
      px.outlined((ox, oy, c) => px.ellipse(110 + ox, 115 + oy + tR, 4, 3, c), P.hoodHi)
      const lid = [64, 98, 100, 92, 106, 119, 70, 124]
      px.outlined((ox, oy, c) => px.poly(shift(lid, ox, oy), c), P.laptop)
      px.line(65, 98, 100, 92, P.laptopHi); px.line(100, 92, 106, 119, P.laptopEdge)
      // glowing cat logo
      const lg = flash ? 1 : 0.55 + 0.45 * Math.sin(now * 2)
      const lx = 84, ly = 108
      px.ellipse(lx, ly + 1, 9, 7, P.emerald, 0.12 * lg)
      px.ring(lx, ly + 1, 2.8, 4.2, P.mint, lg)
      px.set(lx - 3, ly - 3, P.mint, lg); px.set(lx - 2, ly - 4, P.mint, lg); px.set(lx + 2, ly - 4, P.mint, lg); px.set(lx + 3, ly - 3, P.mint, lg)
      px.set(lx - 1, ly + 1, P.mint, lg); px.set(lx + 1, ly + 1, P.mint, lg)
      // screen light spilling onto the hoodie
      px.ellipse(102, 108, 16, 8, P.cyan, flash ? 0.22 : 0.07)

      // ── mug + steam ──
      px.outlined((ox, oy, c) => px.ring(43 + ox, 117 + oy, 2.2, 4.5, c), P.mug)
      px.outlined((ox, oy, c) => px.rect(45 + ox, 109 + oy, 14, 16, c), P.mug)
      px.rect(45, 109, 3, 16, P.mugHi)
      px.ellipse(52, 110, 6.5, 2, P.mugHi); px.ellipse(52, 110.5, 5, 1.3, P.coffee)
      px.rect(50, 114, 3, 3, P.py1); px.rect(52, 116, 3, 3, P.py2); px.set(50, 114, P.mug); px.set(54, 118, P.mug)
      const boost = now < steamBoostUntil ? 1.8 : 1
      for (const [sx, ph] of [[49, 0], [54, 2.1]] as const) {
        const len = Math.round(12 * boost)
        for (let i = 0; i < len; i++) {
          const yy = 106 - i - ((now * 6 * boost) % 3)
          const xx = sx + Math.round(Math.sin(i * 0.55 + now * 3 + ph) * 1.4)
          px.set(xx, yy, P.steam, (1 - i / len) * 0.55)
        }
      }

      // ── cat ──
      const breath = Math.sin(now * 1.6) * 0.6
      const tailSw = catAwake ? Math.sin(now * 10) * 2 : Math.sin(now * 0.8) * 0.6
      // tail (curls around the front)
      for (let i = 0; i <= 14; i++) {
        const a = Math.PI * (0.95 - i * 0.055)
        const tx = 140 + Math.cos(a) * 15 + (i > 10 ? tailSw * ((i - 10) / 4) : 0), ty = 124 + Math.sin(a) * 4
        px.outlined((ox, oy, c) => px.ellipse(tx + ox, ty + oy, 2, 2, c), i > 11 ? P.catHi : P.cat, P.catLine)
      }
      px.outlined((ox, oy, c) => px.ellipse(140 + ox, 121 + oy - breath * 0.5, 13, 6 + breath, c), P.cat, P.catLine)
      px.ellipse(141, 124, 10, 2.5, P.catHi)
      for (const sx of [134, 138, 142]) px.rect(sx, 116 - Math.round(breath * 0.5), 1, 3, P.catLo)
      // head
      const hy2 = catAwake ? 114 : 117
      const earUp = catAwake ? 2 : 0
      px.outlined((ox, oy, c) => {
        px.poly(shift([147, hy2 - 4, 148, hy2 - 9 - earUp, 152, hy2 - 5], ox, oy), c)
        px.poly(shift([155, hy2 - 5, 158, hy2 - 9 - earUp, 159, hy2 - 3], ox, oy), c)
        px.ellipse(153 + ox, hy2 + oy, 6.5, 5.5, c)
      }, P.cat, P.catLine)
      px.set(149, hy2 - 6 - earUp, P.pink); px.set(157, hy2 - 6 - earUp, P.pink)
      px.ellipse(154, hy2 + 3, 3, 2, P.cream)
      px.set(154, hy2 + 2, P.pink)
      if (catAwake) {
        px.rect(150, hy2 - 1, 2, 2, P.outline); px.rect(156, hy2 - 1, 2, 2, P.outline)
        px.set(150, hy2 - 1, P.cyanHi); px.set(156, hy2 - 1, P.cyanHi)
      } else {
        px.line(149, hy2, 151, hy2 + 1, P.catLine); px.line(151, hy2 + 1, 152, hy2, P.catLine)
        px.line(155, hy2, 157, hy2 + 1, P.catLine); px.line(157, hy2 + 1, 158, hy2, P.catLine)
        // snoring z's
        for (let k = 0; k < 2; k++) {
          const ph = ((now * 0.5 + k * 0.5) % 1)
          px.glyph(Z, 160 + ph * 6 + k * 2, 108 - ph * 14, P.cyanHi, 1 - ph)
        }
      }

      // hearts
      for (let i = hearts.length - 1; i >= 0; i--) {
        const h = hearts[i]
        px.glyph(HEART, h.x, h.y, h.c, Math.min(1, h.life * 2))
      }

    }

    // ── simulation ──
    const tick = (dt: number) => {
      t += dt
      blinkAt -= dt
      if (blinking > 0) blinking -= dt
      else if (blinkAt <= 0) { blinking = 0.15; blinkAt = 2.5 + Math.random() * 3 }
      if (mood && t > mood.until) mood = null
      for (let i = hearts.length - 1; i >= 0; i--) {
        const h = hearts[i]
        h.y -= dt * 14; h.x += Math.sin(t * 6 + i) * dt * 6; h.life -= dt * 0.8
        if (h.life <= 0) hearts.splice(i, 1)
      }
      if (performance.now() - lastMove > 4000) { pointer = null; ex *= 0.9; ey *= 0.9 }
    }


    const click = (x: number, y: number): Region | null => {
      const r = regionAt(x, y, full)
      if (!r) return null
      const now = performance.now()
      clicks = clicks.filter(c => now - c < 6000); clicks.push(now)
      if (clicks.length >= 7) {
        clicks = []
        mood = { kind: 'annoyed', until: t + 2.5 }
        say('429: Rate limit exceeded 😅 — give me a sec.')
        return r
      }
      switch (r) {
        case 'mascot':
          mood = { kind: 'happy', until: t + 1.6 }; hopUntil = t + 0.5
          for (let i = 0; i < 4; i++) hearts.push({ x: 92 + i * 4, y: 44 - i * 2, life: 1 + i * 0.15, c: i % 2 ? P.heart2 : P.heart })
          break
        case 'laptop':
          laptopFlashUntil = t + 0.8; mood = { kind: 'wow', until: t + 0.8 }
          window.setTimeout(() => { if (alive) opts.onChat() }, 500)
          break
        case 'mug': steamBoostUntil = t + 2.5; break
        case 'cat': catAwakeUntil = t + 3.2; mood = { kind: 'wow', until: t + 1 }; break
        case 'window': star = { t0: t }; mood = { kind: 'wow', until: t + 1 }; break
        case 'duck': duckUntil = t + 0.7; break
        case 'plant': plantUntil = t + 1.5; break
        case 'books': mood = { kind: 'happy', until: t + 1.2 }; break
      }
      say(pick(LINES[r]))
      return r
    }

    return {
      data,
      draw,
      tick,
      click,
      /** Logical (0..W, 0..H) pointer position, or null when idle/away. */
      setPointer: (x: number | null, y = 0) => { pointer = x == null ? null : { x, y }; if (x != null) lastMove = performance.now() },
      hoverAt: (x: number, y: number) => { hover = regionAt(x, y, full); return hover },
      greet: () => { mood = { kind: 'happy', until: t + 1.6 }; hopUntil = t + 0.5; say(LINES.mascot[0], 3800) },
      cheer: () => { mood = { kind: 'happy', until: t + 1.2 }; hopUntil = t + 0.5 },
      dispose: () => { alive = false },
    }
}

export type MascotEngine = ReturnType<typeof createMascotEngine>
