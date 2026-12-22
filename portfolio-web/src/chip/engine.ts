// Real-time host for Chip (public/models/chip/chip.glb, built by blender/build_chip.py).
// One renderer for the whole page: `attach` moves its canvas between the hero and
// the corner dock, so there is only ever a single WebGL context.
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { drawFace, SCREEN_H, SCREEN_W, type Mood } from './screen'

export type Framing = 'full' | 'head'

export type ChipEngine = {
  attach: (host: HTMLElement, framing: Framing) => void
  setMood: (mood: Mood) => void
  setText: (text: string) => void
  setNight: (night: boolean) => void
  press: (char: string) => void
  /** A short nod: the greeting, and the reaction to being clicked. */
  nod: () => void
  /** Returns the keyboard key under the pointer ('A'…'Z', 'SPACE', 'ENTER'), 'BODY', or null. */
  pick: (clientX: number, clientY: number) => string | null
  dispose: () => void
}

/** Damped spring for smooth, weighty motion. */
class Spring {
  v = 0
  constructor(public x = 0, private k = 90, private c = 16) {}
  step(target: number, dt: number) {
    this.v += ((target - this.x) * this.k - this.v * this.c) * dt
    this.x += this.v * dt
    return this.x
  }
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
// The loader splits two-material keys into children named Key_A001; only the parent counts.
const KEY_NODE = /^Key_([A-Z]+)$/
const MODEL_URL = '/models/chip/chip.glb'

export async function createChip(opts: { reducedMotion: boolean; night: boolean }): Promise<ChipEngine> {
  const [gltf] = await Promise.all([
    new GLTFLoader().loadAsync(MODEL_URL),
    document.fonts?.load("500 58px 'JetBrains Mono'").catch(() => undefined),
  ])

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.toneMapping = THREE.NeutralToneMapping
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  const canvas = renderer.domElement
  canvas.setAttribute('aria-hidden', 'true')
  canvas.className = 'chip-canvas'

  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(22, 1, 0.1, 60)
  const pmrem = new THREE.PMREMGenerator(renderer)
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04)
  scene.environment = env.texture
  pmrem.dispose()

  const key = new THREE.DirectionalLight('#fffaf2', 2.3)
  key.position.set(-3.2, 9, 5.5)
  key.target.position.set(0, 1.8, 0)
  key.castShadow = true
  key.shadow.mapSize.set(1024, 1024)
  key.shadow.radius = 4
  key.shadow.bias = -0.0006
  key.shadow.normalBias = 0.02
  Object.assign(key.shadow.camera, { left: -4.5, right: 4.5, top: 5, bottom: -4.5, near: 1, far: 22 })
  const rim = new THREE.DirectionalLight('#dce7ff', 0.8)
  rim.position.set(5, 5, -5)
  const face = new THREE.PointLight('#8fbaff', 0, 7, 1.6) // light spilling off the screen
  scene.add(key, key.target, rim)

  const shadowMat = new THREE.ShadowMaterial({ color: '#123a78', opacity: 0.3 })
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), shadowMat)
  floor.rotation.x = -Math.PI / 2
  floor.receiveShadow = true
  scene.add(floor)

  const chip = gltf.scene
  scene.add(chip)
  chip.traverse(o => {
    const m = o as THREE.Mesh
    if (m.isMesh) { m.castShadow = true; m.receiveShadow = true }
  })
  const node = (name: string) => {
    const o = chip.getObjectByName(name)
    if (!o) throw new Error(`chip.glb is missing node ${name}`)
    return o
  }
  const head = node('Head')
  const headY = head.position.y
  head.add(face)
  face.position.set(0, 0.7, 1.9)

  const keys = new Map<string, { o: THREE.Object3D; y: number; down: number }>()
  chip.traverse(o => {
    const id = KEY_NODE.exec(o.name)?.[1]
    if (id) keys.set(id, { o, y: o.position.y, down: 0 })
  })

  const faceCanvas = document.createElement('canvas')
  faceCanvas.width = SCREEN_W
  faceCanvas.height = SCREEN_H
  const ctx = faceCanvas.getContext('2d')!
  const tex = new THREE.CanvasTexture(faceCanvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.flipY = false
  // Redrawn constantly, so skip rebuilding mipmaps on every upload.
  tex.generateMipmaps = false
  tex.minFilter = THREE.LinearFilter
  const screen = node('Screen') as THREE.Mesh
  screen.castShadow = false
  screen.receiveShadow = false
  const glass = new THREE.MeshStandardMaterial({
    color: '#05070d', roughness: 0.26, envMapIntensity: 0.4,
    emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 1.3,
  })
  screen.material = glass
  // Status lights at the ears and chest all share one material.
  const glow = new THREE.MeshStandardMaterial({ color: '#0b1a3a', emissive: '#3f82ff', emissiveIntensity: 1.6 })
  chip.traverse(o => { if (o.name.startsWith('Glow')) (o as THREE.Mesh).material = glow })

  const state = {
    mood: 'idle' as Mood, text: '', alert: 0, night: opts.night ? 1 : 0, nightTo: opts.night ? 1 : 0,
    pointer: null as null | { x: number; y: number }, lastActive: 0, framing: 'full' as Framing,
  }
  const yaw = new Spring(), pitch = new Spring(), roll = new Spring(0, 50, 13)
  const lean = new Spring(0, 40, 11), bob = new Spring(0, 220, 20)

  let host: HTMLElement | null = null
  let time = 0
  let faceDrawn = -1

  function frameCamera() {
    if (!host) return
    const w = host.clientWidth, h = host.clientHeight
    if (!w || !h) return
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    // Fit a box of the scene into the host, whatever its shape.
    const box = state.framing === 'full' ? { y: 2.14, h: 4.65, w: 3.1 } : { y: 3.2, h: 2.45, w: 2.3 }
    const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
    const d = Math.max(box.h / 2 / tan, box.w / 2 / (tan * camera.aspect))
    const lift = state.framing === 'full' ? 0.12 : 0.03
    camera.position.set(0, box.y + d * lift, d)
    camera.lookAt(0, box.y, 0)
    camera.updateProjectionMatrix()
    // Docked, Chip is just a head.
    floor.visible = state.framing === 'full'
    for (const part of head.parent!.children) part.visible = floor.visible || part === head
  }
  const ro = new ResizeObserver(frameCamera)

  const wake = () => { state.lastActive = time }
  const onPointer = (e: PointerEvent) => { state.pointer = { x: e.clientX, y: e.clientY }; wake() }
  const onLeave = () => { state.pointer = null }
  window.addEventListener('pointermove', onPointer, { passive: true })
  window.addEventListener('pointerdown', onPointer, { passive: true })
  document.documentElement.addEventListener('pointerleave', onLeave)

  function update(dt: number) {
    time += dt
    const calm = opts.reducedMotion
    const mood: Mood = state.mood === 'idle' && time - state.lastActive > 60 ? 'asleep' : state.mood

    // Where to look: the cursor, or the keyboard while the visitor types.
    let tx = 0, ty = 0
    const r = canvas.getBoundingClientRect()
    if (state.pointer && r.width) {
      const cy = r.top + r.height * (state.framing === 'full' ? 0.3 : 0.5)
      tx = clamp((state.pointer.x - (r.left + r.width / 2)) / (window.innerWidth * 0.45), -1, 1)
      ty = clamp((state.pointer.y - cy) / (window.innerHeight * 0.55), -1, 1)
    } else if (!calm) {
      tx = Math.sin(time * 0.5) * 0.45
      ty = Math.sin(time * 0.33) * 0.2
    }
    if (mood === 'typing') { tx *= 0.25; ty = 0.12 }
    if (mood === 'thinking') { tx = 0.28; ty = -0.35 }
    if (mood === 'asleep') { tx = 0; ty = 0.6 }

    yaw.step(tx * 0.62, dt)
    pitch.step(ty * 0.3, dt)
    roll.step((mood === 'thinking' ? 0.07 : 0) - tx * 0.03, dt)
    lean.step(tx * 0.13, dt)
    bob.step(0, dt)
    const breathe = calm ? 0 : Math.sin(time * 1.3) * 0.007
    const nod = mood === 'talking' && !calm ? Math.sin(time * 3.4) * 0.016 : 0
    head.rotation.set(pitch.x + nod + bob.x, yaw.x, roll.x, 'YXZ')
    head.position.y = headY + breathe
    chip.rotation.y = lean.x

    keys.forEach(k => {
      k.down = Math.max(0, k.down - dt * 6.5)
      k.o.position.y = k.y - Math.min(1, k.down * 1.6) * 0.034
    })

    state.alert = Math.max(0, state.alert - dt * 1.8)
    if (time - faceDrawn > 1 / 24) {
      faceDrawn = time
      drawFace(ctx, {
        mood, text: state.text, time, alert: state.alert, small: state.framing === 'head',
        lookX: clamp(tx * 1.1, -1, 1), lookY: clamp(ty, -1, 1),
      })
      tex.needsUpdate = true
    }

    // Studio lights fade out for the dark theme and the screen takes over.
    state.night += (state.nightTo - state.night) * Math.min(1, dt * 5)
    const n = state.night
    key.intensity = 2.3 - n * 1.6
    key.color.set('#fffaf2').lerp(NIGHT_KEY, n)
    rim.intensity = 0.8 + n * 1.6
    scene.environmentIntensity = 0.62 - n * 0.45
    face.intensity = n * 5
    const pulse = mood === 'thinking' ? 0.55 + Math.sin(time * 7) * 0.45 : mood === 'asleep' ? 0.25 : 0.85 + Math.sin(time * 1.3) * 0.15
    glow.emissiveIntensity = (calm ? 1 : pulse) * (1.7 + n * 0.8)
    glass.roughness = 0.26 + n * 0.74 // no hot spot from the light in front of the glass
    shadowMat.color.set('#123a78').lerp(NIGHT_SHADOW, n)
    shadowMat.opacity = 0.3 + n * 0.24
  }

  // Trade resolution for smoothness on slower GPUs: sample 40 frames at a time
  // and step the pixel ratio down while they average under ~45 fps.
  const FLOOR_RATIO = 0.8
  let ratio = renderer.getPixelRatio()
  let frames = 0
  let spent = 0
  function adapt(ms: number) {
    if (state.framing === 'head' || ms > 250 || ratio <= FLOOR_RATIO) return
    spent += ms
    if (++frames < 40) return
    if (spent / frames > 22) {
      ratio = Math.max(FLOOR_RATIO, ratio * 0.8)
      renderer.setPixelRatio(ratio)
      frameCamera()
    }
    frames = 0
    spent = 0
  }

  let raf = 0
  let last = performance.now()
  function loop(now: number) {
    raf = requestAnimationFrame(loop)
    adapt(now - last)
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    if (!host) return
    update(dt)
    renderer.render(scene, camera)
  }
  const onVisibility = () => {
    cancelAnimationFrame(raf)
    if (!document.hidden) { last = performance.now(); raf = requestAnimationFrame(loop) }
  }
  document.addEventListener('visibilitychange', onVisibility)
  raf = requestAnimationFrame(loop)

  const ray = new THREE.Raycaster()
  const ndc = new THREE.Vector2()

  return {
    attach(next, framing) {
      state.framing = framing
      if (host) ro.unobserve(host)
      host = next
      // The dock is tiny, so it can always afford full resolution.
      renderer.setPixelRatio(framing === 'head' ? Math.min(window.devicePixelRatio || 1, 2) : ratio)
      next.appendChild(canvas)
      ro.observe(next)
      frameCamera()
    },
    setMood(mood) { state.mood = mood; wake() },
    setText(text) { state.text = text },
    setNight(night) { state.nightTo = night ? 1 : 0 },
    press(char) {
      wake()
      const id = char === ' ' ? 'SPACE' : char === 'Enter' ? 'ENTER' : char.toUpperCase()
      const k = keys.get(id)
      if (k) k.down = 1
      if (!opts.reducedMotion) bob.v += 0.05
    },
    nod() {
      state.alert = 1
      if (!opts.reducedMotion) bob.v += 1.5
      wake()
    },
    pick(x, y) {
      const r = canvas.getBoundingClientRect()
      const at = (px: number, py: number) => {
        ndc.set(((px - r.left) / r.width) * 2 - 1, -((py - r.top) / r.height) * 2 + 1)
        ray.setFromCamera(ndc, camera)
        const hit = ray.intersectObject(chip, true)[0]
        if (!hit) return null
        for (let o: THREE.Object3D | null = hit.object; o; o = o.parent) {
          const id = KEY_NODE.exec(o.name)?.[1]
          if (id) return id
        }
        return 'BODY'
      }
      const hit = at(x, y)
      if (hit !== 'BODY') return hit
      // A click in the gap between two keys still counts for the closest one.
      for (const d of [3, 6]) {
        for (const [dx, dy] of [[-d, 0], [d, 0], [0, -d], [0, d]]) {
          const near = at(x + dx, y + dy)
          if (near && near !== 'BODY') return near
        }
      }
      return hit
    },
    dispose() {
      cancelAnimationFrame(raf)
      ro.disconnect()
      window.removeEventListener('pointermove', onPointer)
      window.removeEventListener('pointerdown', onPointer)
      document.documentElement.removeEventListener('pointerleave', onLeave)
      document.removeEventListener('visibilitychange', onVisibility)
      scene.traverse(o => {
        const m = o as THREE.Mesh
        if (!m.isMesh) return
        m.geometry.dispose()
        for (const mat of Array.isArray(m.material) ? m.material : [m.material]) mat.dispose()
      })
      tex.dispose()
      env.dispose()
      renderer.dispose()
      canvas.remove()
    },
  }
}

const NIGHT_KEY = new THREE.Color('#7f95ff')
const NIGHT_SHADOW = new THREE.Color('#02040f')
