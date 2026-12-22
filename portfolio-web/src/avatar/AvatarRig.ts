import * as THREE from 'three'
import type { MeshData } from './sdf'
import type { AvatarMeshes } from './model'
import { NeuralOrb, NeuralNet, HoloPanel, makeDotTexture } from './props'

// ── AvatarRig ─────────────────────────────────────────────────────────────────
// A sculpted, studio-lit 3D Raj (SDF sculpt → marching cubes → baked AO, built
// in a Web Worker) who lives in an AI lab:
//  • a neural-core orb he holds, juggles and runs "inference" on (its light
//    actually lights his face and hands)
//  • a neural-network constellation behind him with signals propagating;
//    nodes near the cursor light up ("attention")
//  • a holographic panel streaming a RAG pipeline / training run / LangGraph
//    agent — click it to open the real AI chat
//  • LLM-style streaming speech bubbles
// Behaviour: eyes → head → torso track the cursor; arms are driven by 2-bone
// IK; click reactions per body zone; bored / lost / dizzy / rate-limited moods.

const HEAD_OFFSET = new THREE.Vector3(0, 0.6, 0.04)
const NECK_PIVOT = new THREE.Vector3(0, 0.19, 0.02)
const UPPER_LEN = 0.34
const FORE_LEN = 0.3
const DOWN = new THREE.Vector3(0, -1, 0)
const S_R = new THREE.Vector3(-0.42, -0.2, -0.02) // character's right shoulder (viewer's left)
const S_L = new THREE.Vector3(0.42, -0.2, -0.02)

export type Zone = 'hair' | 'face' | 'glasses' | 'nose' | 'body' | 'hand' | 'orb' | 'panel'
export type ActName = 'wave' | 'peek' | 'boop' | 'hairShake' | 'laugh' | 'highfive' | 'annoyed' | 'startle' | 'dizzy' | 'nod' | 'inference'
export type Activity = 'hold' | 'swipe' | 'juggle' | 'think'
interface Act { name: ActName; t: number; dur: number; next?: ActName }
interface ArmGoal { t: THREE.Vector3; p: THREE.Vector3; tw: number }

const DUR: Record<ActName, number> = {
  wave: 2.6, peek: 2.4, boop: 1.1, hairShake: 1.5, laugh: 1.8, highfive: 1.7,
  annoyed: 3.4, startle: 0.9, dizzy: 2.6, nod: 0.8, inference: 3.2,
}
const ACT_SEQ: Activity[] = ['hold', 'swipe', 'juggle', 'hold', 'think']
const ACT_LEN: Record<Activity, number> = { hold: 6, swipe: 2.8, juggle: 4.5, think: 3.6 }

const LINES: Record<Exclude<Zone, 'panel'>, string[]> = {
  orb: [
    'RAG pipeline online: embed → retrieve → rerank → generate ✅',
    'Inference complete. Conclusion: hire the guy with the hair 😎',
    'Agents orchestrated. LangGraph says: ship it 🚀',
    'Loss converged at 0.03 — I’m basically a well-tuned model.',
    'Retrieved 6 projects with cosine ≥ 0.9 — scroll down 👇',
  ],
  glasses: ['👀 Peeking over the frames.', 'These are for reading research papers 🤓'],
  face: ['👀 Oh — hi there.', 'Face detected. Confidence: 0.99 😄'],
  nose: ['Boop! Token received 😄', 'Hey — that’s a 1-token nose 😆'],
  hair: ['Not the hair! It took 40 epochs to converge 😤', 'Careful — high-dimensional hairstyle 😤'],
  body: ['Haha — that tickles my gradients 😂', 'Stop it, I’m overfitting 😂'],
  hand: ['High five! ✋ batch_size = 1', 'Up top! ✋'],
}

const damp = (a: number, b: number, l: number, dt: number) => a + (b - a) * (1 - Math.exp(-l * dt))
const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const smooth = (e0: number, e1: number, x: number) => { const t = THREE.MathUtils.clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t) }
const envelope = (t: number, dur: number, ain = 0.25, aout = 0.35) => smooth(0, ain, t) * (1 - smooth(dur - aout, dur, t))
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)]
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

export function webglSupported(): boolean {
  try {
    const c = document.createElement('canvas')
    return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')))
  } catch { return false }
}

function toGeometry(m: MeshData): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(m.pos, 3))
  g.setAttribute('normal', new THREE.BufferAttribute(m.nrm, 3))
  g.setAttribute('color', new THREE.BufferAttribute(m.col, 3))
  g.setIndex(new THREE.BufferAttribute(m.idx, 1))
  if (m.morph) {
    g.morphAttributes.position = Object.entries(m.morph).map(([name, a]) => {
      const attr = new THREE.BufferAttribute(a, 3)
      attr.name = name
      return attr
    })
    g.morphTargetsRelative = true
  }
  g.computeBoundingSphere()
  return g
}

function eyeTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 512; c.height = 256
  const g = c.getContext('2d')!
  g.fillStyle = '#f3eee8'; g.fillRect(0, 0, 512, 256)
  const cx = 128, cy = 128
  const ir = g.createRadialGradient(cx, cy, 6, cx, cy, 46)
  ir.addColorStop(0, '#2b170b'); ir.addColorStop(0.55, '#5b3720'); ir.addColorStop(1, '#2a170c')
  g.fillStyle = ir; g.beginPath(); g.arc(cx, cy, 46, 0, Math.PI * 2); g.fill()
  g.strokeStyle = 'rgba(20,10,5,0.8)'; g.lineWidth = 4; g.stroke()
  g.fillStyle = '#0b0603'; g.beginPath(); g.arc(cx, cy, 16, 0, Math.PI * 2); g.fill()
  g.fillStyle = 'rgba(255,255,255,0.95)'; g.beginPath(); g.arc(cx + 12, cy - 13, 7, 0, Math.PI * 2); g.fill()
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

/** Rectangular sunglasses: bevelled metal frame + glossy dark lenses. */
function makeGlasses(frameMat: THREE.Material, lensMat: THREE.Material) {
  const g = new THREE.Group()
  const raw: [number, number][] = [
    [-0.118, 0.066], [-0.072, 0.077], [0, 0.079], [0.072, 0.077], [0.12, 0.066], [0.128, 0.024], [0.12, -0.03],
    [0.096, -0.066], [0.048, -0.079], [-0.024, -0.077], [-0.084, -0.066], [-0.114, -0.036], [-0.122, 0.024],
  ]
  const curve = new THREE.CatmullRomCurve3(raw.map(([x, y]) => V(x * 0.9, y * 0.88, 0)), true, 'centripetal')
  const inner = curve.getPoints(96).slice(0, -1).map(p => new THREE.Vector2(p.x, p.y))
  let area = 0
  inner.forEach((p, i) => { const q = inner[(i + 1) % inner.length]; area += p.x * q.y - q.x * p.y })
  const outward = area > 0 ? 1 : -1
  const outer = inner.map((p, i) => {
    const a = inner[(i - 1 + inner.length) % inner.length], b = inner[(i + 1) % inner.length]
    const tx = b.x - a.x, ty = b.y - a.y, l = Math.hypot(tx, ty) || 1
    return new THREE.Vector2(p.x + (ty / l) * 0.009 * outward, p.y + (-tx / l) * 0.009 * outward)
  })
  const shape = new THREE.Shape(outer)
  shape.holes.push(new THREE.Path(inner))
  const frameGeo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.006, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.002, bevelSegments: 2, curveSegments: 4,
  })
  frameGeo.translate(0, 0, -0.003)
  const lensGeo = new THREE.ShapeGeometry(new THREE.Shape(inner), 1)
  const lp = lensGeo.attributes.position
  for (let i = 0; i < lp.count; i++) {
    const x = lp.getX(i), y = lp.getY(i)
    lp.setZ(i, 0.008 * (1 - Math.min(1, (x / 0.12) ** 2 + (y / 0.075) ** 2)))
  }
  lensGeo.computeVertexNormals()
  for (const s of [-1, 1]) {
    const lens = new THREE.Group()
    lens.position.set(0.155 * s, 0, 0)
    lens.rotation.y = 0.13 * s
    lens.scale.x = s
    const f = new THREE.Mesh(frameGeo, frameMat)
    const l = new THREE.Mesh(lensGeo, lensMat)
    f.userData.zone = l.userData.zone = 'glasses'
    lens.add(f, l)
    g.add(lens)
  }
  const tube = (pts: THREE.Vector3[], r: number) => {
    const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, r, 8, false), frameMat)
    m.userData.zone = 'glasses'
    g.add(m)
  }
  tube([V(-0.05, 0.03, 0.012), V(0, 0.042, 0.024), V(0.05, 0.03, 0.012)], 0.0045)
  for (const s of [-1, 1]) tube([V(0.27 * s, 0.035, -0.01), V(0.37 * s, 0.03, -0.16), V(0.41 * s, 0.02, -0.47)], 0.0045)
  return g
}

export interface RigOptions {
  camera: THREE.PerspectiveCamera
  /** The canvas the rig is rendered into (used for cursor + hit testing). */
  canvas: HTMLCanvasElement
  reduced: boolean
  say: (text: string, ms: number) => void
  onChat?: () => void
  onLoaded?: () => void
  /** Greeting line on load; null = no greeting wave. */
  greeting?: string | null
  /** Show the small neural-net halo / holo panel that ship with the hero version. */
  net?: boolean
  panel?: boolean
  /** Clicking the orb also opens the chat (3D room). */
  orbOpensChat?: boolean
  /** Rig-local y below which the body dissolves into a hologram. */
  fadeBelow?: number
  /** Let the rig set canvas.style.cursor on hover (default true). */
  manageCursor?: boolean
}

export type AvatarRig = ReturnType<typeof createAvatarRig>

/** Builds the sculpted, interactive avatar. Add `rig.root` to a scene, call
 *  `rig.update(dt)` every frame and forward pointer events to it. */
export function createAvatarRig(opts: RigOptions) {
  const { camera, canvas, reduced } = opts
  const useNet = opts.net !== false
  const usePanel = opts.panel !== false
  let disposed = false

    // ── materials (reveal = AI "materialise" scan on load) ─────────────────
    const reveal = { value: reduced ? 10 : -1.3 }
    const revealGlow = { value: reduced ? 0 : 1 }
    const fadeY = { value: -1e4 }
    const patch = (m: THREE.Material, key: string, stubble = false) => {
      m.onBeforeCompile = s => {
        s.uniforms.uReveal = reveal
        s.uniforms.uRevealGlow = revealGlow
        s.uniforms.uFade = fadeY
        s.vertexShader = 'varying float vRevealY;\nvarying vec3 vObjPos;\n' + s.vertexShader.replace(
          '#include <project_vertex>',
          '#include <project_vertex>\nvRevealY = (modelMatrix * vec4(transformed, 1.0)).y;\nvObjPos = position;',
        )
        let f = 'uniform float uReveal;\nuniform float uRevealGlow;\nuniform float uFade;\nvarying float vRevealY;\nvarying vec3 vObjPos;\n' + s.fragmentShader
        f = f.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (vRevealY > uReveal) discard;\nfloat hf = vRevealY - uFade;\nif (hf < 0.0) { float hn = fract(sin(dot(floor(gl_FragCoord.xy * 0.5), vec2(12.9898, 78.233))) * 43758.5453); if (hn > smoothstep(-0.45, 0.0, hf)) discard; }')
        if (stubble) {
          f = f.replace('#include <color_fragment>', `#include <color_fragment>
            {
              vec3 p = vObjPos;
              float ax = abs(p.x);
              float yb = mix(-0.205, 0.0, smoothstep(0.09, 0.37, ax));
              float beard = (1.0 - smoothstep(yb - 0.04, yb + 0.012, p.y)) * smoothstep(-0.14, 0.02, p.z);
              float lips = 1.0 - smoothstep(0.9, 1.25, length(vec2(p.x / 0.095, (p.y + 0.262) / 0.046)));
              beard *= 1.0 - lips;
              float n = fract(sin(dot(floor(p * 700.0), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
              diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.075, 0.048, 0.032), beard * (0.5 + 0.28 * step(0.45, n)));
            }`)
        }
        f = f.replace('#include <dithering_fragment>', `#include <dithering_fragment>
          gl_FragColor.rgb += vec3(0.13, 0.83, 0.93) * (1.0 - smoothstep(0.0, 0.1, uReveal - vRevealY)) * uRevealGlow * 2.5;
          gl_FragColor.rgb += vec3(0.13, 0.83, 0.93) * (1.0 - smoothstep(0.0, 0.45, vRevealY - uFade)) * (0.35 + 0.65 * step(0.6, fract(vRevealY * 30.0))) * 0.7;`)
        s.fragmentShader = f
      }
      m.customProgramCacheKey = () => 'avatar2-' + key
      return m
    }
    const skinBase = { vertexColors: true, roughness: 0.48, sheen: 0.18, sheenRoughness: 0.6, sheenColor: new THREE.Color('#e0906a'), clearcoat: 0.06, clearcoatRoughness: 0.5 }
    const headMat = patch(new THREE.MeshPhysicalMaterial(skinBase), 'head', true)
    const skinMat = patch(new THREE.MeshPhysicalMaterial(skinBase), 'skin')
    const hairMat = patch(new THREE.MeshPhysicalMaterial({
      vertexColors: true, roughness: 0.42, sheen: 0.6, sheenRoughness: 0.45, sheenColor: new THREE.Color('#8a5c3a'), clearcoat: 0.22, clearcoatRoughness: 0.4,
    }), 'hair')
    const clothMat = patch(new THREE.MeshPhysicalMaterial({
      vertexColors: true, roughness: 0.85, sheen: 0.35, sheenRoughness: 0.75, sheenColor: new THREE.Color('#9db6ee'),
    }), 'cloth')
    const eyeMat = patch(new THREE.MeshPhysicalMaterial({ map: eyeTexture(), roughness: 0.12, clearcoat: 1 }), 'eye')
    const frameMat = patch(new THREE.MeshPhysicalMaterial({ color: '#3b3c44', metalness: 1, roughness: 0.26 }), 'frame')
    const lidMat = patch(new THREE.MeshPhysicalMaterial({ color: '#9b6542', roughness: 0.5, sheen: 0.18, sheenColor: new THREE.Color('#e0906a') }), 'lid')
    const lashMat = new THREE.MeshBasicMaterial({ color: '#1a0f0a' })
    const lensMat = patch(new THREE.MeshPhysicalMaterial({
      color: '#e6efff', metalness: 0, roughness: 0.02, clearcoat: 1, clearcoatRoughness: 0.02,
      transparent: true, opacity: 0.16, envMapIntensity: 1.6, side: THREE.DoubleSide, depthWrite: false,
    }), 'lens')

    // ── rig ────────────────────────────────────────────────────────────────
    const root = new THREE.Group()
    const body = new THREE.Group()
    root.add(body)
    const headPivot = new THREE.Group()
    headPivot.rotation.order = 'YXZ'
    headPivot.position.copy(NECK_PIVOT)
    headPivot.scale.setScalar(0.98)
    body.add(headPivot)
    const headCenter = new THREE.Group()
    headCenter.position.copy(HEAD_OFFSET).sub(NECK_PIVOT)
    headPivot.add(headCenter)
    const hairGroup = new THREE.Group()
    headCenter.add(hairGroup)

    const glasses = makeGlasses(frameMat, lensMat)
    const GLASSES_Y = 0.03, GLASSES_Z = 0.455
    glasses.position.set(0, GLASSES_Y, GLASSES_Z)
    headCenter.add(glasses)

    // eyes with real lids: the upper lid shell rotates down to blink, dark lash line on its edge
    const EYE_R = 0.058, LID_THETA = 1.25
    const eyes: THREE.Mesh[] = []
    const lids: THREE.Group[] = []
    const lashPts: THREE.Vector3[] = []
    for (let a = -1.25; a <= 1.2501; a += 0.125) {
      const r = EYE_R * 1.1
      lashPts.push(V(r * Math.sin(LID_THETA) * Math.sin(a), r * Math.cos(LID_THETA), r * Math.sin(LID_THETA) * Math.cos(a)))
    }
    const lashGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(lashPts), 32, 0.0042, 6, false)
    for (const s of [-1, 1]) {
      const pos = V(0.145 * s, 0.03, 0.335)
      const e = new THREE.Mesh(new THREE.SphereGeometry(EYE_R, 32, 20), eyeMat)
      e.position.copy(pos)
      e.userData.zone = 'glasses'
      headCenter.add(e)
      eyes.push(e)
      const lid = new THREE.Group()
      lid.position.copy(pos)
      const upper = new THREE.Mesh(new THREE.SphereGeometry(EYE_R * 1.1, 36, 12, 0, Math.PI * 2, 0, LID_THETA), lidMat)
      upper.userData.zone = 'face'
      lid.add(upper, new THREE.Mesh(lashGeo, lashMat))
      headCenter.add(lid)
      lids.push(lid)
      const lower = new THREE.Mesh(new THREE.SphereGeometry(EYE_R * 1.08, 36, 8, 0, Math.PI * 2, Math.PI - 0.8, 0.8), lidMat)
      lower.position.copy(pos)
      lower.rotation.x = -0.38
      headCenter.add(lower)
    }

    const makeArm = (S: THREE.Vector3) => {
      const shoulder = new THREE.Group(); shoulder.position.copy(S)
      const elbow = new THREE.Group(); elbow.position.y = -UPPER_LEN
      const wrist = new THREE.Group(); wrist.position.y = -FORE_LEN
      shoulder.add(elbow); elbow.add(wrist); body.add(shoulder)
      return {
        S, shoulder, elbow, wrist, hand: null as THREE.Mesh | null,
        cur: { t: S.clone().add(V(0, -0.62, 0.06)), p: V(0, 0, -1), tw: 0 } as ArmGoal,
      }
    }
    const armR = makeArm(S_R)
    const armL = makeArm(S_L)

    let headMesh: THREE.Mesh | null = null
    const brows: { g: THREE.Group; side: number }[] = []

    // ── AI props ───────────────────────────────────────────────────────────
    const dot = makeDotTexture()
    const orb = new NeuralOrb(dot)
    orb.group.userData.zone = 'orb'
    orb.group.traverse(o => { o.userData.zone = 'orb' })
    root.add(orb.group)
    const net = new NeuralNet(dot)
    net.group.position.set(0.0, 0.62, 0)
    if (useNet) root.add(net.group)
    const panel = new HoloPanel()
    panel.mesh.position.set(0.8, 0.52, -0.32)
    panel.mesh.rotation.y = -0.42
    if (usePanel) root.add(panel.mesh)
    const orbPos = V(-0.5, 0.15, 0.32)
    orb.group.position.copy(orbPos)

    // ── assemble sculpted meshes from the worker ───────────────────────────
    const onMeshes = (m: AvatarMeshes) => {
      if (disposed) return
      const mk = (d: MeshData, mat: THREE.Material, zone: Zone, parent: THREE.Object3D) => {
        const mesh = new THREE.Mesh(toGeometry(d), mat)
        mesh.userData.zone = zone
        parent.add(mesh)
        return mesh
      }
      headMesh = mk(m.head, headMat, 'face', headCenter)
      mk(m.hair, hairMat, 'hair', hairGroup)
      mk(m.mustache, hairMat, 'face', headCenter)
      for (const [d, side] of [[m.browL, 1], [m.browR, -1]] as const) {
        const g = new THREE.Group()
        const c = V(0.15 * side, 0.155, 0.42)
        g.position.copy(c)
        const b = mk(d, hairMat, 'face', g)
        b.position.copy(c).negate()
        headCenter.add(g)
        brows.push({ g, side })
      }
      const bodyMesh = mk(m.body, clothMat, 'body', body)
      bodyMesh.renderOrder = 0
      for (const arm of [armR, armL]) {
        mk(m.upper, clothMat, 'body', arm.shoulder)
        mk(m.fore, clothMat, 'body', arm.elbow)
        arm.hand = mk(m.hand, skinMat, 'hand', arm.wrist)
      }
      opts.onLoaded?.()
      revealT = 0
      activity = 'hold'; activityIdx = 0; activityT = 0
      if (!reduced && opts.greeting !== null) {
        start('wave')
        say(opts.greeting ?? 'Hi, I’m Raj — I build production AI. Poke the orb ✨', 4200)
      }
    }

    let worker: Worker | null = null
    try {
      worker = new Worker(new URL('./build.worker.ts', import.meta.url), { type: 'module' })
      worker.onmessage = e => onMeshes(e.data.meshes as AvatarMeshes)
      worker.onerror = () => { import('./model').then(mod => onMeshes(mod.buildAvatar())) }
      worker.postMessage(0)
    } catch {
      import('./model').then(mod => onMeshes(mod.buildAvatar()))
    }

    // ── state ──────────────────────────────────────────────────────────────
    let act: Act | null = null
    let activity: Activity = 'hold'
    let activityIdx = 0
    let activityT = 0
    let revealT = -1
    let hovering = false
    let bored = false
    let boredSince = 0
    let lost = false
    let lastMove = -1e9
    let lastLostLine = 0
    let dizzyCooldown = 0
    let clicks: number[] = []
    const trail: { t: number; x: number; y: number }[] = []
    let pointer: { x: number; y: number } | null = null
    let pointerDirty = false
    const cur = { yaw: 0, pitch: 0.05, roll: 0, bodyY: 0, brow: 0, tilt: 0, smile: 0.45, open: 0, squint: 0, glasses: 0, eyeYaw: 0, eyePitch: 0 }
    let blink = 0, blinkT = 1.5 + Math.random() * 2, blinkPhase = -1, doubleBlink = false
    let sacc = { x: 0, y: 0 }, saccT = 1
    const hairSpring = { y: 0, vy: 0, x: 0, vx: 0 }
    let prevYaw = 0, prevPitch = 0, prevBodyY = 0
    let hoverZone: Zone | null = null
    const say = (text: string, ms = 3600) => opts.say(text, ms)
    const start = (name: ActName, next?: ActName) => {
      act = { name, t: 0, dur: DUR[name], next }
      if (name === 'hairShake') hairSpring.vy += 3.5
      if (name === 'startle') hairSpring.vx -= 3
      if (name === 'inference') { net.burst(24); panel.play('rag') }
    }

    // ── input ──────────────────────────────────────────────────────────────
    const ndc = new THREE.Vector2()
    const ray = new THREE.Raycaster()
    const tmpV = new THREE.Vector3()
    const zoneAt = (cx: number, cy: number): Zone | null => {
      const r = canvas.getBoundingClientRect()
      if (cx < r.left || cx > r.right || cy < r.top || cy > r.bottom) return null
      ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1)
      ray.setFromCamera(ndc, camera)
      // the orb is mostly glow — test against a generous sphere first
      orb.group.getWorldPosition(tmpV)
      if (ray.ray.distanceToPoint(tmpV) < 0.2) return 'orb'
      for (const hit of ray.intersectObjects([body, panel.mesh], true)) {
        let o: THREE.Object3D | null = hit.object
        while (o && !o.userData.zone) o = o.parent
        if (!o) continue
        let zone = o.userData.zone as Zone
        if (zone === 'face' && headMesh) {
          const lp = headCenter.worldToLocal(hit.point.clone())
          if (lp.distanceTo(V(0, -0.12, 0.45)) < 0.075) zone = 'nose'
        }
        return zone
      }
      return null
    }

    const onMove = (e: { clientX: number; clientY: number }) => {
      const now = performance.now()
      pointer = { x: e.clientX, y: e.clientY }
      pointerDirty = true
      lost = false
      if (bored) {
        bored = false
        if (now - boredSince > 1500 && !act) { start('startle', 'wave'); say('Oh! You’re back 👋 resuming inference…') }
      }
      lastMove = now
      trail.push({ t: now, x: e.clientX, y: e.clientY })
      while (trail.length && now - trail[0].t > 700) trail.shift()
      if (!act && now > dizzyCooldown && trail.length > 8) {
        let path = 0
        for (let i = 1; i < trail.length; i++) path += Math.hypot(trail[i].x - trail[i - 1].x, trail[i].y - trail[i - 1].y)
        const net2 = Math.hypot(trail[trail.length - 1].x - trail[0].x, trail[trail.length - 1].y - trail[0].y)
        if (path > 2600 && net2 < path * 0.35) {
          start('dizzy'); say('Whoa… vanishing gradients 😵‍💫')
          dizzyCooldown = now + 10000
          trail.length = 0
        }
      }
    }
    const onDown = (cx: number, cy: number): Zone | null => {
      const zone = zoneAt(cx, cy)
      if (!zone) return null
      const now = performance.now()
      lastMove = now
      bored = false
      if (zone === 'panel') {
        say('Opening my AI twin — ask it anything 💬', 2500)
        net.burst(12)
        opts.onChat?.()
        return zone
      }
      clicks = clicks.filter(t => now - t < 6000)
      clicks.push(now)
      if (clicks.length >= 6) {
        clicks = []
        start('annoyed'); say('429: Rate limit exceeded 😅 — give me a sec.', 3000)
        return zone
      }
      if (act?.name === 'annoyed') return zone
      const map: Record<Exclude<Zone, 'panel'>, ActName> = {
        orb: 'inference', glasses: 'peek', face: 'peek', nose: 'boop', hair: 'hairShake', body: 'laugh', hand: 'highfive',
      }
      start(map[zone])
      say(pick(LINES[zone]))
      if (zone === 'orb' && opts.orbOpensChat) window.setTimeout(() => { if (!disposed) opts.onChat?.() }, 1500)
      return zone
    }
    const onLeave = () => {
      lost = true
      const now = performance.now()
      if (now - lastLostLine > 15000 && !act) { say('Connection lost… where’d you go? 👀'); lastLostLine = now }
    }

    // ── IK ─────────────────────────────────────────────────────────────────
    const qTmp = new THREE.Quaternion()
    const solveArm = (arm: ReturnType<typeof makeArm>) => {
      const { S, cur: g } = arm
      const d = g.t.clone().sub(S)
      const dist = THREE.MathUtils.clamp(d.length(), 0.08, UPPER_LEN + FORE_LEN - 0.002)
      const u = d.normalize()
      const a = (UPPER_LEN ** 2 - FORE_LEN ** 2 + dist ** 2) / (2 * dist)
      const h = Math.sqrt(Math.max(0, UPPER_LEN ** 2 - a * a))
      const pole = g.p.clone().sub(u.clone().multiplyScalar(g.p.dot(u))).normalize()
      const E = u.clone().multiplyScalar(a).add(pole.multiplyScalar(h))
      const T = u.clone().multiplyScalar(dist)
      arm.shoulder.quaternion.setFromUnitVectors(DOWN, E.clone().normalize())
      const fore = T.sub(E).normalize().applyQuaternion(qTmp.copy(arm.shoulder.quaternion).invert())
      arm.elbow.quaternion.setFromUnitVectors(DOWN, fore)
      arm.wrist.rotation.set(0, g.tw, 0)
    }
    const goalR = (): ArmGoal => ({ t: V(-0.47, -0.8, 0.08), p: V(-0.3, 0, -1), tw: 0 })
    const goalL = (): ArmGoal => ({ t: V(0.47, -0.8, 0.08), p: V(0.3, 0, -1), tw: 0 })
    const blendGoal = (a: ArmGoal, b: ArmGoal, w: number): ArmGoal => ({ t: a.t.clone().lerp(b.t, w), p: a.p.clone().lerp(b.p, w), tw: lerp(a.tw, b.tw, w) })
    const dampGoal = (c: ArmGoal, g: ArmGoal, l: number, dt: number) => {
      const k = 1 - Math.exp(-l * dt)
      c.t.lerp(g.t, k); c.p.lerp(g.p, k); c.tw += (g.tw - c.tw) * k
    }

    // ── per-frame ──────────────────────────────────────────────────────────
    const headWorld = new THREE.Vector3()
    const lookAtPoint = (p: THREE.Vector3) => {
      headCenter.getWorldPosition(headWorld)
      const dx = p.x - headWorld.x, dy = p.y - headWorld.y, dz = p.z - headWorld.z
      return { yaw: Math.atan2(dx, dz), pitch: Math.atan2(-dy, Math.hypot(dx, dz)) }
    }
    const palmWorld = (arm: ReturnType<typeof makeArm>, out: THREE.Vector3) =>
      arm.hand ? arm.hand.localToWorld(out.set(0, -0.1, 0)) : arm.wrist.getWorldPosition(out)
    const palmR = new THREE.Vector3(), palmL = new THREE.Vector3()
    const orbTarget = new THREE.Vector3()
    const orbWorld = new THREE.Vector3()
    const cursorWorld = new THREE.Vector3()
    let T = 0

    const update = (dt: number) => {
      T += dt
      const now = performance.now()
      root.updateMatrixWorld()
      const rootY = root.matrixWorld.elements[13], rootS = Math.hypot(root.matrixWorld.elements[4], root.matrixWorld.elements[5], root.matrixWorld.elements[6])
      fadeY.value = opts.fadeBelow != null ? rootY + opts.fadeBelow * rootS : -1e4
      orb.group.getWorldPosition(orbWorld)

      if (revealT >= 0 && revealT < 3) {
        revealT += dt
        reveal.value = rootY + (-1.3 + smooth(0, 1.9, revealT) * 3.2) * rootS
        revealGlow.value = 1 - smooth(1.7, 2.6, revealT)
      }

      if (pointerDirty && pointer) {
        pointerDirty = false
        const z = zoneAt(pointer.x, pointer.y)
        hovering = !!z && z !== 'panel' && z !== 'orb'
        hoverZone = z
        if (opts.manageCursor !== false) canvas.style.cursor = z ? 'pointer' : 'default'
      }
      if (!act && !bored && !lost && lastMove > 0 && now - lastMove > 9000) {
        bored = true; boredSince = now
        say('…fine-tuning while I wait 🎵', 2400)
      }

      // cursor → head angles (relative to the head's actual screen position)
      let lookYaw = 0, lookPitch = 0.05
      const r = canvas.getBoundingClientRect()
      let cursorRay: THREE.Ray | null = null
      if (pointer) {
        headCenter.getWorldPosition(headWorld)
        const hp = headWorld.clone().project(camera)
        const hx = r.left + ((hp.x + 1) / 2) * r.width
        const hy = r.top + ((1 - hp.y) / 2) * r.height
        lookYaw = THREE.MathUtils.clamp(Math.atan2(pointer.x - hx, 520), -0.7, 0.7)
        lookPitch = THREE.MathUtils.clamp(Math.atan2(pointer.y - hy, 520), -0.35, 0.45)
        ndc.set(((pointer.x - r.left) / r.width) * 2 - 1, -((pointer.y - r.top) / r.height) * 2 + 1)
        ray.setFromCamera(ndc, camera)
        cursorRay = ray.ray.clone()
        cursorRay.at(4.0, cursorWorld)
      }
      const cursorFresh = now - lastMove < 1600

      // ── activity (ambient AI play) ──
      if (!act && !bored && !lost && revealT >= 0) {
        activityT += dt
        if (activityT > ACT_LEN[activity]) {
          activityIdx = (activityIdx + 1) % ACT_SEQ.length
          activity = ACT_SEQ[activityIdx]
          activityT = 0
          if (activity === 'swipe') panel.next()
          if (activity === 'think') net.burst(10)
        }
      }

      type Eyes = 'cursor' | 'cam' | 'head' | 'spin' | 'target'
      let eyeMode = 'cursor' as Eyes
      const tg = { yaw: lookYaw, pitch: lookPitch, roll: 0, bodyY: 0, brow: 0, tilt: 0, smile: 0.45, open: 0, squint: 0, glasses: 0 }
      let gR = goalR(), gL = goalL()
      let orbMode: 'float' | 'hold' | 'juggle' | 'think' | 'cast' = 'float'
      net.energy = damp(net.energy, 0, 1.5, dt)
      orb.power = damp(orb.power, 1, 2.5, dt)

      const lookAtWeighted = (p: THREE.Vector3, w: number) => {
        const la = lookAtPoint(p)
        const k = cursorFresh ? w * 0.35 : w
        tg.yaw = lerp(tg.yaw, THREE.MathUtils.clamp(la.yaw, -0.75, 0.75), k)
        tg.pitch = lerp(tg.pitch, THREE.MathUtils.clamp(la.pitch, -0.3, 0.28), k)
        if (k > 0.5) eyeMode = 'target'
      }
      let eyeTarget: THREE.Vector3 | null = null

      if (!bored && !lost) {
        const at = activityT
        if (activity === 'hold') {
          orbMode = 'hold'
          gR = { t: V(-0.33, -0.47 + Math.sin(T * 2) * 0.02, 0.36), p: V(-1, -0.7, -0.3), tw: Math.PI / 2 }
          if (at % 4 > 2.6) { lookAtWeighted(orbWorld, 0.8); eyeTarget = orbWorld }
        } else if (activity === 'juggle') {
          orbMode = 'juggle'
          const ph = (at / 0.75) % 2
          const liftR = ph > 1.8 || ph < 0.1 ? 0.06 : 0, liftL = ph > 0.8 && ph < 1.1 ? 0.06 : 0
          gR = { t: V(-0.26, -0.46 + liftR, 0.4), p: V(-1, -0.8, 0), tw: Math.PI / 2 }
          gL = { t: V(0.26, -0.46 + liftL, 0.4), p: V(1, -0.8, 0), tw: -Math.PI / 2 }
          lookAtWeighted(orbWorld, 0.7); eyeTarget = orbWorld
          tg.smile = 0.5
        } else if (activity === 'swipe') {
          const sw = Math.sin(at * 3.2) * 0.09
          gL = { t: V(0.6 + sw, -0.02, 0.22), p: V(1, -1, -0.4), tw: 0 }
          const pc = panel.mesh.getWorldPosition(new THREE.Vector3())
          lookAtWeighted(pc, 0.85); eyeTarget = pc
        } else if (activity === 'think') {
          orbMode = 'think'
          net.energy = Math.max(net.energy, 0.7)
          gR = { t: V(-0.07, -0.06, 0.3), p: V(-0.5, -1, 0.1), tw: 0 }
          tg.yaw = lerp(tg.yaw, -0.28, cursorFresh ? 0.3 : 0.8)
          tg.pitch = lerp(tg.pitch, -0.2, cursorFresh ? 0.3 : 0.8)
          tg.tilt = 0.15; tg.brow = 0.35; tg.smile = 0
          eyeMode = cursorFresh ? 'cursor' : 'head'
        }
      }
      if (hovering) { tg.smile = Math.max(tg.smile, 0.6); tg.brow = Math.max(tg.brow, 0.2) }
      if (bored) {
        const cyc = T % 7
        tg.yaw = Math.sin(T * 0.45) * 0.45; tg.pitch = 0.12; tg.smile = 0; tg.brow = -0.15
        eyeMode = 'head'
        if (cyc > 4.3 && cyc < 6.4) {
          const w = smooth(4.3, 4.7, cyc) * (1 - smooth(6.0, 6.4, cyc))
          gL = blendGoal(gL, { t: V(0.05, -0.34, 0.4), p: V(1, -1, 0), tw: -Math.PI / 2 }, w)
          tg.yaw = lerp(tg.yaw, 0.25, w); tg.pitch = lerp(tg.pitch, 0.42, w)
        }
      }
      if (lost) { tg.yaw = Math.sin(T * 1.4) * 0.6; tg.pitch = -0.04; tg.brow = 0.5; eyeMode = 'head' }

      if (act) {
        act.t += dt
        const t = act.t
        const w = envelope(t, act.dur)
        const mix = (k: keyof typeof tg, v: number) => { tg[k] = lerp(tg[k], v, w) }
        const armTo = (side: 'R' | 'L', g: ArmGoal) => { if (side === 'R') gR = blendGoal(gR, g, w); else gL = blendGoal(gL, g, w) }
        if (w > 0.05 && act.name !== 'nod') orbMode = act.name === 'inference' ? 'cast' : 'float'
        switch (act.name) {
          case 'wave':
            armTo('R', { t: V(-0.72 + Math.sin(t * 10) * 0.06, 0.28, 0.14), p: V(-1, -0.6, -0.4), tw: 0 })
            mix('smile', 1); mix('brow', 0.45); mix('roll', -0.08); mix('yaw', lookYaw * 0.5)
            if (w > 0.5) eyeMode = 'cam'
            break
          case 'peek':
            mix('glasses', 1); mix('brow', 1); mix('pitch', 0.17); mix('smile', 0.4); mix('yaw', lookYaw * 0.4)
            if (w > 0.3) eyeMode = 'cam'
            break
          case 'boop':
            mix('pitch', -0.14); mix('squint', 1); mix('smile', 1); mix('brow', 0.3)
            break
          case 'hairShake':
            tg.yaw += Math.sin(t * 16) * 0.22 * w
            mix('tilt', 0.8); mix('smile', -0.6); mix('open', 0.15)
            break
          case 'laugh':
            armTo('R', { t: V(-0.16, -0.6, 0.34), p: V(-1, 0, -0.5), tw: 0 })
            armTo('L', { t: V(0.16, -0.6, 0.34), p: V(1, 0, -0.5), tw: 0 })
            mix('open', 0.6 + Math.sin(t * 22) * 0.35); mix('squint', 1); mix('smile', 1); mix('pitch', -0.18)
            tg.bodyY += Math.abs(Math.sin(t * 11)) * 0.03 * w
            break
          case 'highfive':
            armTo('R', { t: V(-0.42, 0.2, 0.5), p: V(-1, -1, 0), tw: 0 })
            mix('smile', 1); mix('brow', 0.6); mix('open', 0.3)
            if (w > 0.3) eyeMode = 'cam'
            break
          case 'annoyed':
            armTo('R', { t: V(0.2, -0.5, 0.36), p: V(-1, -0.2, 0), tw: 0 })
            armTo('L', { t: V(-0.2, -0.44, 0.4), p: V(1, -0.2, 0), tw: 0 })
            mix('yaw', 0.45); mix('pitch', -0.06); mix('tilt', 0.9); mix('smile', -0.7)
            eyeMode = 'head'
            break
          case 'startle':
            tg.bodyY += Math.sin(Math.PI * THREE.MathUtils.clamp(t / act.dur, 0, 1)) * 0.1
            armTo('R', { t: V(-0.78, -0.55, 0.15), p: V(-1, 0, -1), tw: 0 })
            armTo('L', { t: V(0.78, -0.55, 0.15), p: V(1, 0, -1), tw: 0 })
            mix('brow', 1); mix('open', 0.7); mix('smile', 0)
            eyeMode = 'cam'
            break
          case 'dizzy':
            mix('yaw', Math.cos(t * 7) * 0.28); mix('roll', Math.sin(t * 7) * 0.14); mix('pitch', Math.sin(t * 7) * 0.06)
            mix('tilt', -0.8); mix('open', 0.3); mix('smile', 0)
            eyeMode = 'spin'
            break
          case 'nod':
            tg.pitch += Math.sin((t / act.dur) * Math.PI * 2) * 0.18 * w
            mix('smile', 0.6)
            break
          case 'inference': {
            armTo('R', { t: V(-0.6, 0.12, 0.34), p: V(-1, -1, 0), tw: Math.PI / 2 })
            armTo('L', { t: V(-0.2, 0.02, 0.46), p: V(1, -1, 0), tw: -Math.PI / 2 })
            orb.power = Math.max(orb.power, 1 + 2.2 * w)
            net.energy = Math.max(net.energy, w)
            lookAtWeighted(orbWorld, 0.9 * w); eyeTarget = orbWorld
            mix('brow', 0.5); mix('smile', t > 1.6 ? 1 : 0.3); mix('open', t < 1.6 ? 0.15 : 0)
            break
          }
        }
        if (act.t >= act.dur) {
          const next = act.next
          act = null
          if (next) start(next)
        }
      }

      // ── smoothing ──
      cur.yaw = damp(cur.yaw, tg.yaw, 6.5, dt)
      cur.pitch = damp(cur.pitch, tg.pitch, 6.5, dt)
      cur.roll = damp(cur.roll, tg.roll, 6.5, dt)
      cur.bodyY = damp(cur.bodyY, tg.bodyY, 18, dt)
      for (const k of ['brow', 'tilt', 'smile', 'open', 'squint'] as const) cur[k] = damp(cur[k], tg[k], 12, dt)
      cur.glasses = damp(cur.glasses, tg.glasses, 9, dt)
      dampGoal(armR.cur, gR, 9, dt)
      dampGoal(armL.cur, gL, 9, dt)

      // ── apply body / head ──
      const breath = Math.sin(T * 1.8)
      body.position.y = cur.bodyY
      body.rotation.y = cur.yaw * 0.18
      body.rotation.z = Math.sin(T * 0.6) * 0.01
      body.scale.set(1 + breath * 0.004, 1 + breath * 0.006, 1 + breath * 0.004)
      headPivot.rotation.set(cur.pitch * 0.85, cur.yaw * 0.82, cur.roll)
      solveArm(armR)
      solveArm(armL)

      // eyes lead the head
      saccT -= dt
      if (saccT <= 0) { sacc = { x: (Math.random() - 0.5) * 0.12, y: (Math.random() - 0.5) * 0.08 }; saccT = 0.6 + Math.random() * 1.6 }
      let ey = 0, ep = 0
      if (eyeMode === 'cursor') { ey = lookYaw - cur.yaw + sacc.x; ep = lookPitch - cur.pitch + sacc.y }
      else if (eyeMode === 'target' && eyeTarget) { const la = lookAtPoint(eyeTarget); ey = la.yaw - cur.yaw; ep = la.pitch - cur.pitch }
      else if (eyeMode === 'cam') { ey = -cur.yaw; ep = -cur.pitch }
      else if (eyeMode === 'head') { ey = sacc.x; ep = sacc.y }
      else { ey = Math.cos(T * 14) * 0.4; ep = Math.sin(T * 14) * 0.25 }
      cur.eyeYaw = damp(cur.eyeYaw, THREE.MathUtils.clamp(ey, -0.5, 0.5), 25, dt)
      cur.eyePitch = damp(cur.eyePitch, THREE.MathUtils.clamp(ep, -0.35, 0.35), 25, dt)
      blinkT -= dt
      if (blinkT <= 0 && blinkPhase < 0) { blinkPhase = 0; doubleBlink = Math.random() < 0.2 }
      if (blinkPhase >= 0) {
        blinkPhase += dt / 0.14
        blink = Math.sin(Math.min(blinkPhase, 1) * Math.PI)
        if (blinkPhase >= 1) { blinkPhase = -1; blink = 0; if (doubleBlink) { doubleBlink = false; blinkT = 0.12 } else blinkT = 2 + Math.random() * 3.5 }
      }
      const lidOpen = Math.min(0.04, -0.13 + cur.eyePitch * 0.16 - cur.brow * 0.08) + cur.squint * 0.38
      for (const l of lids) l.rotation.x = lerp(lidOpen, 0.95, blink)
      for (const e of eyes) {
        e.rotation.set(cur.eyePitch, cur.eyeYaw, 0)
      }
      for (const b of brows) {
        b.g.position.y = 0.155 + cur.brow * 0.03 - Math.abs(cur.tilt) * 0.006
        b.g.rotation.z = (0.03 + cur.tilt * 0.3) * b.side
      }
      if (headMesh?.morphTargetInfluences && headMesh.morphTargetDictionary) {
        const d = headMesh.morphTargetDictionary, inf = headMesh.morphTargetInfluences
        inf[d.smile] = Math.max(0, cur.smile)
        inf[d.frown] = Math.max(0, -cur.smile)
        inf[d.open] = cur.open
      }
      glasses.position.set(0, GLASSES_Y - cur.glasses * 0.085, GLASSES_Z + cur.glasses * 0.03)
      glasses.rotation.x = cur.glasses * 0.16

      // hair lags behind head motion on a spring
      const dYaw = (cur.yaw - prevYaw) / Math.max(dt, 1e-3)
      const dPitch = (cur.pitch - prevPitch) / Math.max(dt, 1e-3)
      const dBody = (cur.bodyY - prevBodyY) / Math.max(dt, 1e-3)
      prevYaw = cur.yaw; prevPitch = cur.pitch; prevBodyY = cur.bodyY
      hairSpring.vy += (-140 * hairSpring.y - 9 * hairSpring.vy - dYaw * 0.9) * dt
      hairSpring.vx += (-140 * hairSpring.x - 9 * hairSpring.vx - dPitch * 0.9 + dBody * 1.5) * dt
      hairSpring.y = THREE.MathUtils.clamp(hairSpring.y + hairSpring.vy * dt, -0.05, 0.05)
      hairSpring.x = THREE.MathUtils.clamp(hairSpring.x + hairSpring.vx * dt, -0.04, 0.04)
      hairGroup.rotation.set(hairSpring.x, hairSpring.y, 0)

      // ── orb ──
      root.updateMatrixWorld()
      palmWorld(armR, palmR); palmWorld(armL, palmL)
      root.worldToLocal(palmR); root.worldToLocal(palmL)
      let orbLambda = 6
      if (orbMode === 'hold') orbTarget.copy(palmR).add(V(0, 0.15 + Math.sin(T * 2.4) * 0.02, 0))
      else if (orbMode === 'juggle') {
        const ph = (activityT / 0.75) % 2
        const f = ph % 1, fromR = ph < 1
        const A = fromR ? palmR : palmL, B = fromR ? palmL : palmR
        orbTarget.lerpVectors(A, B, f).add(V(0, 0.13 + Math.sin(f * Math.PI) * 0.3, 0))
        orbLambda = activityT < 0.4 ? 8 : 30
      } else if (orbMode === 'think') orbTarget.set(-0.42, 1.12 + Math.sin(T * 1.5) * 0.03, 0.12)
      else if (orbMode === 'cast') orbTarget.set(-0.62, 0.42 + Math.sin(T * 3) * 0.02, 0.42)
      else orbTarget.set(-0.55 + Math.sin(T * 0.7) * 0.04, 0.2 + Math.sin(T * 1.1) * 0.05, 0.32)
      orbPos.lerp(orbTarget, 1 - Math.exp(-orbLambda * dt))
      orb.group.position.copy(orbPos)
      orb.update(T, dt, pointer && cursorFresh ? cursorWorld : null)

      net.group.rotation.y = Math.sin(T * 0.12) * 0.08 + cur.yaw * 0.05
      if (useNet) net.update(dt, cursorRay)
      panel.mesh.position.y = 0.52 + Math.sin(T * 0.9) * 0.015
      if (usePanel) panel.update(dt)
    }


    return {
      root,
      update,
      pointerMove: (cx: number, cy: number) => onMove({ clientX: cx, clientY: cy }),
      pointerDown: onDown,
      pointerLeave: onLeave,
      zoneAt,
      get hoverZone() { return hoverZone },
      nod: () => { if (!act) start('nod') },
      act: (n: ActName) => start(n),
      setActivity: (a: Activity) => { activity = a; activityT = 0; activityIdx = ACT_SEQ.indexOf(a) },
      setPointer: (x: number, y: number) => { pointer = { x, y }; lastMove = performance.now() },
      setPixelScale: (s: number) => net.setPixelScale(s),
      dispose: () => {
        disposed = true
        worker?.terminate()
        root.traverse(o => {
          const m = o as THREE.Mesh
          if (m.geometry) m.geometry.dispose()
          const mats = m.material ? (Array.isArray(m.material) ? m.material : [m.material]) : []
          mats.forEach(mat => { (mat as THREE.MeshBasicMaterial).map?.dispose(); mat.dispose() })
        })
        net.group.traverse(o => { const m = o as THREE.Mesh; m.geometry?.dispose() })
        panel.mesh.geometry.dispose()
        dot.dispose()
      },
    }
}
