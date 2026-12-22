import { useEffect, useRef, useState } from 'react'
import { prefersReducedMotion, useTabHidden } from './motion'
import { StreamBubble } from './StreamBubble'
import { createMascotEngine, W, H } from './pixelMascot/engine'

// ── PixelMascot ──────────────────────────────────────────────────────────────
// Hero host for Raj's pixel-art mascot (engine: pixelMascot/engine.ts): a
// hooded, cat-eared night coder with glowing eyes and headphones, typing on a
// laptop beside a coffee mug and a sleeping cat, under a plant shelf and a
// night-city window. 200×150 logical pixels scaled up with
// `image-rendering: pixelated`, animated at a deliberate ~15 fps.

interface Props {
  width?: number
  onChat?: () => void
}

export default function PixelMascot({ width = 400, onChat }: Props) {
  const scale = Math.max(1, Math.round((width / W) * 2) / 2)
  const cw = W * scale, ch = H * scale
  const wrapRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [bubble, setBubble] = useState<{ id: number; text: string } | null>(null)
  const [visible, setVisible] = useState(true)
  const tabHidden = useTabHidden()
  const reduced = prefersReducedMotion()
  const chatRef = useRef(onChat)
  const activeRef = useRef(true)
  const resumeRef = useRef<() => void>(() => {})
  useEffect(() => { chatRef.current = onChat }, [onChat])

  useEffect(() => {
    const el = wrapRef.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.05 })
    io.observe(el)
    return () => io.disconnect()
  }, [])
  useEffect(() => {
    activeRef.current = visible && !tabHidden
    if (activeRef.current) resumeRef.current()
  }, [visible, tabHidden])

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    let disposed = false
    let bubbleTimer = 0, bubbleId = 0
    const engine = createMascotEngine({
      mode: 'full',
      say: (text, ms) => {
        window.clearTimeout(bubbleTimer)
        setBubble({ id: ++bubbleId, text })
        bubbleTimer = window.setTimeout(() => setBubble(null), ms + text.length * 30)
      },
      onChat: () => chatRef.current?.(),
    })
    const img = new ImageData(engine.data, W, H)
    const render = () => { engine.draw(); ctx.putImageData(img, 0, 0) }

    const toLogical = (cx: number, cy: number) => {
      const r = canvas.getBoundingClientRect()
      return { x: ((cx - r.left) / r.width) * W, y: ((cy - r.top) / r.height) * H, inside: cx >= r.left && cx <= r.right && cy >= r.top && cy <= r.bottom }
    }
    let hover: string | null = null
    const onMove = (e: PointerEvent) => {
      const p = toLogical(e.clientX, e.clientY)
      engine.setPointer(p.x, p.y)
      const r = p.inside ? engine.hoverAt(p.x, p.y) : null
      if (r !== hover) { hover = r; canvas.style.cursor = r ? 'pointer' : 'default' }
    }
    const onDown = (e: PointerEvent) => {
      const p = toLogical(e.clientX, e.clientY)
      if (p.inside) engine.click(p.x, p.y)
    }
    window.addEventListener('pointermove', onMove, { passive: true })
    canvas.addEventListener('pointerdown', onDown)

    let raf = 0, last = performance.now(), acc = 0
    const loop = () => {
      if (!activeRef.current || disposed) { raf = 0; return }
      raf = requestAnimationFrame(loop)
      const now = performance.now()
      acc += Math.min(0.1, (now - last) / 1000); last = now
      if (acc >= 1 / 15) { engine.tick(acc); acc = 0; render() }
    }
    resumeRef.current = () => {
      if (reduced || raf || disposed) return
      last = performance.now()
      raf = requestAnimationFrame(loop)
    }
    render()
    let greetTimer = 0
    if (!reduced) {
      resumeRef.current()
      greetTimer = window.setTimeout(() => { if (!disposed) engine.greet() }, 900)
    }

    return () => {
      disposed = true
      cancelAnimationFrame(raf)
      resumeRef.current = () => {}
      window.clearTimeout(bubbleTimer)
      window.clearTimeout(greetTimer)
      window.removeEventListener('pointermove', onMove)
      canvas.removeEventListener('pointerdown', onDown)
      engine.dispose()
    }
  }, [reduced])

  return (
    <div ref={wrapRef} className="avatar-me pixel-mascot" style={{ width: cw, height: ch + 20, position: 'relative' }}>
      <canvas
        ref={canvasRef}
        width={W}
        height={H}
        style={{ width: cw, height: ch, imageRendering: 'pixelated', display: 'block' }}
        role="img"
        aria-label="Pixel-art mascot of Raj: a hooded, cat-eared coder with glowing eyes and headphones, typing on a laptop beside a coffee mug and a sleeping cat. Click the laptop to open the AI assistant."
      />
      {bubble && <StreamBubble key={bubble.id} text={bubble.text} />}
      <div className="avatar-hint" aria-hidden>click me · the cat · the mug · laptop → AI chat</div>
    </div>
  )
}
