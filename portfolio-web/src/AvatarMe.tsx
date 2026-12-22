import { useEffect, useRef, useState } from 'react'
import { StreamBubble } from './StreamBubble'
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { prefersReducedMotion, useTabHidden } from './motion'
import { createAvatarRig, webglSupported, type ActName, type Activity } from './avatar/AvatarRig'

// ── AvatarMe ─────────────────────────────────────────────────────────────────
// Hero-section host for the sculpted avatar (see avatar/AvatarRig.ts): owns the
// renderer, studio lighting, render loop, pointer wiring and the streaming
// speech bubble. The 3D room hosts the same rig in its own scene.

interface Props {
  width?: number
  height?: number
  /** Bump to trigger a nod (e.g. on nav clicks). */
  pulse?: number
  /** Called when the visitor clicks the holo panel — open the AI chat. */
  onChat?: () => void
}

export default function AvatarMe({ width = 400, height = 450, pulse = 0, onChat }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const mountRef = useRef<HTMLDivElement>(null)
  const [bubble, setBubble] = useState<{ id: number; text: string } | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [visible, setVisible] = useState(true)
  const tabHidden = useTabHidden()
  const reduced = prefersReducedMotion()
  const chatRef = useRef(onChat)
  const nodRef = useRef<() => void>(() => {})
  const activeRef = useRef(true)
  const resumeRef = useRef<() => void>(() => {})
  const firstPulse = useRef(true)

  useEffect(() => { chatRef.current = onChat }, [onChat])
  useEffect(() => {
    if (firstPulse.current) { firstPulse.current = false; return }
    nodRef.current()
  }, [pulse])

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
    const mount = mountRef.current
    if (!mount || !webglSupported()) return
    let disposed = false

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.setSize(width, height)
    renderer.setClearColor(0x000000, 0)
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 0.95
    mount.appendChild(renderer.domElement)
    const canvas = renderer.domElement

    const scene = new THREE.Scene()
    const pmrem = new THREE.PMREMGenerator(renderer)
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
    scene.environment = envTex
    scene.environmentIntensity = 0.55

    const camera = new THREE.PerspectiveCamera(30, width / height, 0.1, 30)
    camera.position.set(0.14, 0.42, 4.4)
    camera.lookAt(0.14, 0.31, 0)

    const key = new THREE.DirectionalLight(0xfff1e0, 1.9)
    key.position.set(1.6, 2.6, 3.4)
    scene.add(key)
    const rimC = new THREE.DirectionalLight(0x22d3ee, 2.6)
    rimC.position.set(-2.6, 1.4, -2.4)
    scene.add(rimC)
    const rimE = new THREE.DirectionalLight(0x34d399, 1.6)
    rimE.position.set(2.6, 1.0, -2.6)
    scene.add(rimE)
    scene.add(new THREE.HemisphereLight(0xcfe8ff, 0x1a1410, 0.35))

    let bubbleTimer = 0
    let bubbleId = 0
    const rig = createAvatarRig({
      camera, canvas, reduced,
      say: (text, ms) => {
        window.clearTimeout(bubbleTimer)
        setBubble({ id: ++bubbleId, text })
        bubbleTimer = window.setTimeout(() => setBubble(null), ms + text.length * 30)
      },
      onChat: () => chatRef.current?.(),
      onLoaded: () => {
        if (disposed) return
        setLoaded(true)
        if (reduced) { rig.update(0.016); renderer.render(scene, camera) }
      },
    })
    scene.add(rig.root)
    rig.setPixelScale((renderer.getPixelRatio() * height) / (2 * Math.tan((camera.fov * Math.PI) / 360)) * 0.0025)
    nodRef.current = rig.nod

    const onMove = (e: PointerEvent) => rig.pointerMove(e.clientX, e.clientY)
    const onDown = (e: PointerEvent) => { rig.pointerDown(e.clientX, e.clientY) }
    const onLeave = () => rig.pointerLeave()
    window.addEventListener('pointermove', onMove, { passive: true })
    canvas.addEventListener('pointerdown', onDown)
    document.documentElement.addEventListener('mouseleave', onLeave)

    const clock = new THREE.Clock()
    let raf = 0
    const frame = () => {
      if (!activeRef.current || disposed) { raf = 0; return }
      raf = requestAnimationFrame(frame)
      rig.update(Math.min(clock.getDelta(), 0.05))
      renderer.render(scene, camera)
    }
    resumeRef.current = () => {
      if (reduced || raf || disposed) return
      clock.getDelta()
      raf = requestAnimationFrame(frame)
    }

    if (import.meta.env.DEV) {
      (window as unknown as Record<string, unknown>).__avatar = {
        act: (n: ActName) => rig.act(n),
        activity: (a: Activity) => rig.setActivity(a),
        step: (sec: number) => { for (let i = 0; i < sec * 60; i++) rig.update(1 / 60); renderer.render(scene, camera) },
        pointer: (x: number, y: number) => rig.setPointer(x, y),
      }
    }

    if (reduced) { rig.update(0.016); renderer.render(scene, camera) }
    else resumeRef.current()

    return () => {
      disposed = true
      cancelAnimationFrame(raf)
      raf = 0
      resumeRef.current = () => {}
      nodRef.current = () => {}
      window.clearTimeout(bubbleTimer)
      window.removeEventListener('pointermove', onMove)
      canvas.removeEventListener('pointerdown', onDown)
      document.documentElement.removeEventListener('mouseleave', onLeave)
      rig.dispose()
      envTex.dispose(); pmrem.dispose()
      renderer.dispose()
      if (mount.contains(canvas)) mount.removeChild(canvas)
    }
  }, [width, height, reduced])

  return (
    <div ref={wrapRef} className="avatar-me" style={{ width, height, position: 'relative' }}>
      <div
        ref={mountRef}
        style={{
          width, height,
          WebkitMaskImage: 'linear-gradient(to bottom, #000 84%, transparent 100%)',
          maskImage: 'linear-gradient(to bottom, #000 84%, transparent 100%)',
        }}
        role="img"
        aria-label="Interactive 3D avatar of Raj playing with a neural-network orb — click the orb, his glasses, hair or hand; click the panel to chat with his AI assistant"
      />
      {!loaded && <div className="avatar-loading" aria-hidden><span />assembling avatar…</div>}
      {bubble && <StreamBubble key={bubble.id} text={bubble.text} />}
      {loaded && <div className="avatar-hint" aria-hidden>click the orb · poke me · panel → chat</div>}
    </div>
  )
}
