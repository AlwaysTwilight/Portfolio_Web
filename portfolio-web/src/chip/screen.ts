// Draws Chip's display: the canvas mapped onto the curved glass visor of the 3D model.

export type Mood = 'idle' | 'typing' | 'thinking' | 'talking' | 'happy' | 'asleep'

export type FaceState = {
  mood: Mood
  text: string // what the visitor has typed so far
  lookX: number // -1..1
  lookY: number // -1..1
  time: number
  alert: number // 0..1, decays after a click
  small: boolean // docked: draw bolder, with no fine detail
}

export const SCREEN_W = 960
export const SCREEN_H = 512

const LIGHT = '#eaf4ff'
const ACCENT = '#5b9dff'
const DIM = 'rgba(150,185,240,.55)'
const FONT = "500 58px 'JetBrains Mono', monospace"
const LINE = 82
const LEFT = 150
type Ctx = CanvasRenderingContext2D

function bar(ctx: Ctx, cx: number, cy: number, w: number, h: number) {
  ctx.beginPath()
  ctx.roundRect(cx - w / 2, cy - h / 2, w, h, Math.min(w, h) / 2)
  ctx.fill()
}

function wrap(ctx: Ctx, text: string, width: number): string[] {
  const lines: string[] = []
  let line = ''
  for (const ch of text) {
    if (ctx.measureText(line + ch).width > width) {
      const cut = ch === ' ' ? -1 : line.lastIndexOf(' ')
      if (cut > 0) { lines.push(line.slice(0, cut)); line = line.slice(cut + 1) + ch } else { lines.push(line); line = ch.trimStart() }
    } else line += ch
  }
  lines.push(line)
  return lines
}

/** Values that ease between moods, so the face never snaps from one pose to another. */
const pose = { w: 50, h: 132, gap: 128, y: 0, bend: 0, voice: 0, dots: 0 }
let lastTime = 0

export function drawFace(ctx: Ctx, s: FaceState) {
  const W = SCREEN_W, H = SCREEN_H, t = s.time, { mood } = s
  ctx.fillStyle = '#05070d'
  ctx.fillRect(0, 0, W, H)

  if (mood === 'typing') {
    ctx.font = FONT
    ctx.textBaseline = 'middle'
    const lines = wrap(ctx, s.text, W - LEFT * 2).slice(-3)
    const top = H / 2 - ((lines.length - 1) * LINE) / 2
    ctx.fillStyle = LIGHT
    lines.forEach((l, i) => ctx.fillText(l, LEFT, top + i * LINE))
    if (t % 1 < 0.55) {
      ctx.fillStyle = ACCENT
      ctx.fillRect(LEFT + ctx.measureText(lines[lines.length - 1]).width + 8, top + (lines.length - 1) * LINE - 33, 6, 62)
    }
    lastTime = t
    return
  }

  const goal = {
    idle: { w: 50, h: 132, y: 0, bend: 0, voice: 0, dots: 0 },
    talking: { w: 48, h: 108, y: -44, bend: 0, voice: 1, dots: 0 },
    thinking: { w: 56, h: 56, y: -34, bend: 0, voice: 0, dots: 1 },
    happy: { w: 96, h: 26, y: 0, bend: 1, voice: 0, dots: 0 },
    asleep: { w: 82, h: 12, y: 24, bend: 0, voice: 0, dots: 0 },
  }[mood]
  const k = 1 - Math.exp(-Math.min(0.1, Math.max(0, t - lastTime)) * 13)
  lastTime = t
  for (const key of Object.keys(goal) as (keyof typeof goal)[]) pose[key] += (goal[key] - pose[key]) * k

  // Blink: a quick vertical close every few seconds.
  const phase = t % 5.1
  const shut = mood === 'asleep' || mood === 'happy' ? 0 : Math.max(0, 1 - Math.abs(phase - 0.09) / 0.09)
  const scale = s.small ? 1.35 : 1
  const h = Math.max(10, pose.h * (1 - shut) * (1 + s.alert * 0.22)) * scale
  const w = pose.w * scale
  const cx = W / 2 + s.lookX * 88
  const cy = H / 2 + pose.y + s.lookY * 62

  ctx.fillStyle = LIGHT
  ctx.shadowColor = 'rgba(91,157,255,.95)'
  ctx.shadowBlur = 46
  ctx.globalAlpha = mood === 'asleep' ? 0.4 + Math.sin(t * 1.5) * 0.12 : 1
  for (const d of [-1, 1]) {
    const x = cx + d * pose.gap * scale
    if (pose.bend > 0.5) {
      ctx.strokeStyle = LIGHT
      ctx.lineWidth = 24 * scale
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.moveTo(x - 46, cy + 18)
      ctx.quadraticCurveTo(x, cy + 18 - 74 * pose.bend, x + 46, cy + 18)
      ctx.stroke()
    } else bar(ctx, x, cy, w, h)
  }
  ctx.globalAlpha = 1
  ctx.shadowBlur = 0

  // Voice: a small level meter while answering.
  if (pose.voice > 0.05 && !s.small) {
    ctx.fillStyle = ACCENT
    for (let i = -7; i <= 7; i++) {
      const level = Math.abs(Math.sin(t * 9 + i * 1.3) * Math.sin(t * 5.2 + i * 0.6))
      bar(ctx, W / 2 + s.lookX * 60 + i * 21, H / 2 + 118, 9, (9 + level * 62 * (1 - Math.abs(i) / 9)) * pose.voice)
    }
  }
  if (pose.dots > 0.05 && !s.small) {
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = Math.floor(t * 3.2) % 3 === i ? ACCENT : DIM
      ctx.globalAlpha = pose.dots
      bar(ctx, W / 2 + (i - 1) * 46, H / 2 + 104, 17, 17)
    }
    ctx.globalAlpha = 1
  }
}
