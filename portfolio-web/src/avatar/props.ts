import * as THREE from 'three'

// ── AI props: neural-core orb, neural-network constellation, holo panel ─────

const CYAN = new THREE.Color('#22d3ee')
const EMERALD = new THREE.Color('#10b981')

function dotTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d')!
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32)
  grd.addColorStop(0, 'rgba(255,255,255,1)')
  grd.addColorStop(0.35, 'rgba(255,255,255,0.55)')
  grd.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = grd
  g.fillRect(0, 0, 64, 64)
  return new THREE.CanvasTexture(c)
}

// ── orb ──────────────────────────────────────────────────────────────────────
export class NeuralOrb {
  group = new THREE.Group()
  light: THREE.PointLight
  power = 1 // 1 = idle, >1 = inference flare
  private core: THREE.Mesh<THREE.IcosahedronGeometry, THREE.ShaderMaterial>
  private shell: THREE.LineSegments
  private rings: THREE.Mesh[] = []
  private pts: THREE.Points
  private seeds: Float32Array
  private halo: THREE.Sprite

  constructor(dot: THREE.Texture) {
    this.core = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.1, 5),
      new THREE.ShaderMaterial({
        uniforms: { uTime: { value: 0 }, uPower: { value: 1 }, uA: { value: EMERALD.clone() }, uB: { value: CYAN.clone() } },
        vertexShader: `
          varying vec3 vN; varying vec3 vV; varying vec3 vP;
          void main(){
            vP = position;
            vec4 mv = modelViewMatrix * vec4(position,1.0);
            vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz);
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: `
          uniform float uTime; uniform float uPower; uniform vec3 uA; uniform vec3 uB;
          varying vec3 vN; varying vec3 vV; varying vec3 vP;
          void main(){
            float fres = pow(1.0 - max(dot(normalize(vN), normalize(vV)), 0.0), 2.2);
            float bands = 0.5 + 0.5 * sin(vP.y * 70.0 + uTime * 3.0 + sin(vP.x * 45.0 + uTime * 1.7) * 2.5);
            float cells = smoothstep(0.75, 1.0, sin(vP.x*90.0+uTime*2.0)*sin(vP.y*90.0)*sin(vP.z*90.0-uTime));
            vec3 col = mix(uA, uB, fres) * (0.35 + 0.5 * bands) + uB * fres * 1.6 + vec3(0.8,1.0,1.0) * cells * 0.6;
            gl_FragColor = vec4(col * uPower, 1.0);
          }`,
        toneMapped: false,
      }),
    )
    this.group.add(this.core)

    this.shell = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(0.15, 1)),
      new THREE.LineBasicMaterial({ color: CYAN, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
    )
    this.group.add(this.shell)

    for (let i = 0; i < 2; i++) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.21 + i * 0.03, 0.0025, 6, 80),
        new THREE.MeshBasicMaterial({ color: i ? EMERALD : CYAN, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
      )
      ring.rotation.set(1.2 + i * 0.5, i * 0.8, 0)
      this.rings.push(ring)
      this.group.add(ring)
    }

    const N = 90
    this.seeds = new Float32Array(N * 4)
    for (let i = 0; i < N; i++) {
      this.seeds[i * 4] = Math.random() * Math.PI * 2
      this.seeds[i * 4 + 1] = Math.acos(2 * Math.random() - 1)
      this.seeds[i * 4 + 2] = 0.17 + Math.random() * 0.14
      this.seeds[i * 4 + 3] = 0.3 + Math.random() * 0.9
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3))
    this.pts = new THREE.Points(geo, new THREE.PointsMaterial({
      size: 0.022, map: dot, color: CYAN, transparent: true, opacity: 0.9,
      blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
    }))
    this.group.add(this.pts)

    this.halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: dot, color: CYAN, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
    }))
    this.halo.scale.setScalar(0.75)
    this.group.add(this.halo)

    this.light = new THREE.PointLight(CYAN, 0.5, 1.1, 2)
    this.group.add(this.light)
  }

  /** attract: world-space point the particles lean toward (cursor "attention"), or null */
  update(t: number, dt: number, attract: THREE.Vector3 | null) {
    const p = this.power
    this.core.material.uniforms.uTime.value = t
    this.core.material.uniforms.uPower.value = 0.9 + (p - 1) * 0.8
    this.core.rotation.y += dt * 0.4 * p
    this.shell.rotation.x += dt * 0.25 * p
    this.shell.rotation.y -= dt * 0.35 * p
    this.rings[0].rotation.z += dt * 0.9 * p
    this.rings[1].rotation.z -= dt * 0.7 * p
    const s = 1 + (p - 1) * 0.15 + Math.sin(t * 2.2) * 0.02
    this.core.scale.setScalar(s)
    ;(this.halo.material as THREE.SpriteMaterial).opacity = 0.28 + (p - 1) * 0.25 + Math.sin(t * 2.2) * 0.04
    this.light.intensity = 0.45 + (p - 1) * 1.1
    const arr = (this.pts.geometry.attributes.position as THREE.BufferAttribute).array as Float32Array
    let ax = 0, ay = 0, az = 0, aw = 0
    if (attract) {
      const local = this.group.worldToLocal(attract.clone())
      const l = local.length()
      if (l > 0.001 && l < 2.2) { aw = Math.min(1, (2.2 - l) / 1.4) * 0.12; ax = local.x / l; ay = local.y / l; az = local.z / l }
    }
    for (let i = 0; i < arr.length / 3; i++) {
      const th = this.seeds[i * 4] + t * this.seeds[i * 4 + 3] * p
      const ph = this.seeds[i * 4 + 1] + Math.sin(t * 0.5 + i) * 0.2
      const r = this.seeds[i * 4 + 2] * (1 + (p - 1) * 0.35)
      const x = r * Math.sin(ph) * Math.cos(th), y = r * Math.cos(ph), z = r * Math.sin(ph) * Math.sin(th)
      const dot = (x * ax + y * ay + z * az) / r
      const lean = aw * Math.max(0, dot + 0.3)
      arr[i * 3] = x + ax * lean; arr[i * 3 + 1] = y + ay * lean; arr[i * 3 + 2] = z + az * lean
    }
    this.pts.geometry.attributes.position.needsUpdate = true
  }
}

// ── neural network constellation ─────────────────────────────────────────────
export class NeuralNet {
  group = new THREE.Group()
  energy = 0 // 0 idle → 1 thinking
  private nodes: THREE.Vector3[] = []
  private adj: number[][] = []
  private nodeGlow: Float32Array
  private nodePts: THREE.Points
  private lines: THREE.LineSegments
  private pulses: { a: number; b: number; t: number; speed: number }[] = []
  private pulsePts: THREE.Points
  private static MAXP = 60

  constructor(dot: THREE.Texture) {
    // nodes on an arc-shell around/behind the head, in three loose "layers"
    let seed = 11
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
    const layers = [[0.95, 9], [1.22, 11], [1.5, 9]] as const
    layers.forEach(([R, n], li) => {
      for (let i = 0; i < n; i++) {
        const a = -Math.PI * 0.82 + (i / (n - 1)) * Math.PI * 0.82 * 2 + (rnd() - 0.5) * 0.18
        const elev = (rnd() - 0.4) * 0.9
        this.nodes.push(new THREE.Vector3(Math.sin(a) * R, Math.cos(a) * R * 0.78 + elev * 0.3, -0.55 - li * 0.18 + Math.cos(a) * 0.1))
      }
    })
    // connect each node to its nearest neighbours in the next layer (feed-forward look)
    const starts = [0, layers[0][1], layers[0][1] + layers[1][1]]
    const counts = layers.map(l => l[1])
    this.adj = this.nodes.map(() => [])
    const seg: number[] = []
    for (let li = 0; li < 2; li++) {
      for (let i = starts[li]; i < starts[li] + counts[li]; i++) {
        const cand: [number, number][] = []
        for (let j = starts[li + 1]; j < starts[li + 1] + counts[li + 1]; j++) cand.push([this.nodes[i].distanceTo(this.nodes[j]), j])
        cand.sort((a, b) => a[0] - b[0])
        for (const [, j] of cand.slice(0, 3)) {
          this.adj[i].push(j); this.adj[j].push(i)
          seg.push(...this.nodes[i].toArray(), ...this.nodes[j].toArray())
        }
      }
    }
    const lg = new THREE.BufferGeometry()
    lg.setAttribute('position', new THREE.Float32BufferAttribute(seg, 3))
    this.lines = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({
      color: CYAN, transparent: true, opacity: 0.13, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
    }))
    this.group.add(this.lines)

    this.nodeGlow = new Float32Array(this.nodes.length)
    const ng = new THREE.BufferGeometry()
    ng.setAttribute('position', new THREE.Float32BufferAttribute(this.nodes.flatMap(v => v.toArray()), 3))
    ng.setAttribute('aGlow', new THREE.BufferAttribute(this.nodeGlow, 1))
    this.nodePts = new THREE.Points(ng, new THREE.ShaderMaterial({
      uniforms: { uMap: { value: dot }, uScale: { value: 1 } },
      vertexShader: `
        attribute float aGlow; varying float vG; uniform float uScale;
        void main(){ vG = aGlow; vec4 mv = modelViewMatrix*vec4(position,1.0);
          gl_PointSize = (14.0 + aGlow*16.0) * uScale / -mv.z; gl_Position = projectionMatrix*mv; }`,
      fragmentShader: `
        uniform sampler2D uMap; varying float vG;
        void main(){ vec4 t = texture2D(uMap, gl_PointCoord);
          vec3 c = mix(vec3(0.06,0.72,0.5), vec3(0.6,1.0,1.0), vG);
          gl_FragColor = vec4(c * t.a * (0.45 + vG*1.3), t.a); }`,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    }))
    this.group.add(this.nodePts)

    const pg = new THREE.BufferGeometry()
    pg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NeuralNet.MAXP * 3), 3))
    pg.setDrawRange(0, 0)
    this.pulsePts = new THREE.Points(pg, new THREE.PointsMaterial({
      size: 0.05, map: dot, color: new THREE.Color('#a5f3fc'), transparent: true,
      blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
    }))
    this.group.add(this.pulsePts)
  }

  setPixelScale(s: number) { (this.nodePts.material as THREE.ShaderMaterial).uniforms.uScale.value = s }

  burst(n = 18) {
    for (let i = 0; i < n; i++) this.spawn(Math.floor(Math.random() * 9))
  }

  private spawn(from?: number) {
    if (this.pulses.length >= NeuralNet.MAXP) return
    const a = from ?? Math.floor(Math.random() * this.nodes.length)
    const nb = this.adj[a]
    if (!nb.length) return
    this.pulses.push({ a, b: nb[Math.floor(Math.random() * nb.length)], t: 0, speed: 0.9 + Math.random() * 0.8 })
  }

  /** cursorRay: attention — nodes near the cursor ray light up */
  update(dt: number, cursorRay: THREE.Ray | null) {
    const rate = 1.2 + this.energy * 14
    if (Math.random() < rate * dt) this.spawn()
    const arr = (this.pulsePts.geometry.attributes.position as THREE.BufferAttribute).array as Float32Array
    for (let i = 0; i < this.nodeGlow.length; i++) this.nodeGlow[i] = Math.max(0, this.nodeGlow[i] - dt * 1.6)
    let n = 0
    for (let i = this.pulses.length - 1; i >= 0; i--) {
      const p = this.pulses[i]
      p.t += dt * p.speed * (1 + this.energy)
      if (p.t >= 1) {
        this.nodeGlow[p.b] = 1
        this.pulses.splice(i, 1)
        if (Math.random() < 0.55 + this.energy * 0.3) {
          const nb = this.adj[p.b].filter(x => x !== p.a)
          if (nb.length) this.pulses.push({ a: p.b, b: nb[Math.floor(Math.random() * nb.length)], t: 0, speed: p.speed })
        }
      }
    }
    for (const p of this.pulses) {
      const A = this.nodes[p.a], B = this.nodes[p.b]
      arr[n * 3] = A.x + (B.x - A.x) * p.t; arr[n * 3 + 1] = A.y + (B.y - A.y) * p.t; arr[n * 3 + 2] = A.z + (B.z - A.z) * p.t
      n++
    }
    if (cursorRay) {
      const local = cursorRay.clone().applyMatrix4(this.group.matrixWorld.clone().invert())
      this.nodes.forEach((v, i) => {
        const d = local.distanceToPoint(v)
        if (d < 0.35) this.nodeGlow[i] = Math.max(this.nodeGlow[i], 1 - d / 0.35)
      })
    }
    this.pulsePts.geometry.setDrawRange(0, n)
    this.pulsePts.geometry.attributes.position.needsUpdate = true
    this.nodePts.geometry.attributes.aGlow.needsUpdate = true
    ;(this.lines.material as THREE.LineBasicMaterial).opacity = 0.11 + this.energy * 0.2
  }
}

// ── holographic panel ────────────────────────────────────────────────────────
export type PanelScene = 'rag' | 'train' | 'agent'

export class HoloPanel {
  mesh: THREE.Mesh
  scene: PanelScene = 'rag'
  private t = 0
  private canvas: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D
  private tex: THREE.CanvasTexture
  private acc = 0
  private answer = 'Production RAG, multi-agent systems on LangGraph, and MLOps that actually ship.'

  constructor() {
    this.canvas = document.createElement('canvas')
    this.canvas.width = 640; this.canvas.height = 440
    this.ctx = this.canvas.getContext('2d')!
    this.tex = new THREE.CanvasTexture(this.canvas)
    this.tex.colorSpace = THREE.SRGBColorSpace
    this.tex.anisotropy = 4
    this.mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.64, 0.44),
      new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }),
    )
    this.mesh.userData.zone = 'panel'
    this.draw()
  }

  play(scene: PanelScene, answer?: string) {
    this.scene = scene
    this.t = 0
    if (answer) this.answer = answer
    this.draw()
  }

  next() {
    const order: PanelScene[] = ['rag', 'train', 'agent']
    this.play(order[(order.indexOf(this.scene) + 1) % order.length])
  }

  update(dt: number) {
    this.t += dt
    this.acc += dt
    if (this.acc > 1 / 20) { this.acc = 0; this.draw() }
  }

  private draw() {
    const g = this.ctx, W = 640, H = 440, t = this.t
    g.clearRect(0, 0, W, H)
    // glass card
    const bg = g.createLinearGradient(0, 0, W, H)
    bg.addColorStop(0, 'rgba(8,30,38,0.78)')
    bg.addColorStop(1, 'rgba(4,16,22,0.62)')
    g.fillStyle = bg
    roundRect(g, 6, 6, W - 12, H - 12, 22); g.fill()
    g.strokeStyle = 'rgba(34,211,238,0.75)'; g.lineWidth = 3
    roundRect(g, 6, 6, W - 12, H - 12, 22); g.stroke()
    // scanlines
    g.fillStyle = 'rgba(34,211,238,0.035)'
    for (let y = 10; y < H; y += 6) g.fillRect(8, y, W - 16, 2)
    // header
    g.fillStyle = '#10b981'; g.beginPath(); g.arc(34, 38, 7, 0, Math.PI * 2); g.fill()
    g.font = '600 22px ui-monospace, "JetBrains Mono", Menlo, monospace'
    g.fillStyle = '#a5f3fc'
    const title = this.scene === 'rag' ? 'raj.ai › rag_pipeline' : this.scene === 'train' ? 'raj.ai › train.log' : 'raj.ai › langgraph'
    g.fillText(title, 52, 46)
    g.fillStyle = 'rgba(165,243,252,0.35)'; g.fillRect(24, 66, W - 48, 2)
    g.font = '500 21px ui-monospace, "JetBrains Mono", Menlo, monospace'

    if (this.scene === 'rag') {
      const steps = [
        ['$ ask "what does raj build?"', '#e2e8f0'],
        ['› embed query ........ ✓ 1536-d', '#67e8f9'],
        ['› vector search k=5 .. ✓ 0.92', '#67e8f9'],
        ['› rerank ............. ✓', '#67e8f9'],
        ['› generate', '#6ee7b7'],
      ] as const
      const shown = Math.min(steps.length, Math.floor(t / 0.55) + 1)
      steps.slice(0, shown).forEach(([s, c], i) => { g.fillStyle = c; g.fillText(s, 28, 108 + i * 38) })
      if (shown === steps.length) {
        const words = this.answer.split(' ')
        const n = Math.min(words.length, Math.floor((t - 0.55 * steps.length) / 0.09))
        g.fillStyle = '#d1fae5'
        wrap(g, words.slice(0, Math.max(0, n)).join(' ') + (Math.floor(t * 3) % 2 ? '▍' : ' '), 28, 306, W - 60, 30)
      }
    } else if (this.scene === 'train') {
      const ep = Math.min(30, Math.floor(t * 4))
      const loss = 2.3 * Math.exp(-ep / 7) + 0.03
      g.fillStyle = '#e2e8f0'
      g.fillText(`epoch ${String(ep).padStart(2, '0')}/30   loss ${loss.toFixed(3)}`, 28, 108)
      const x0 = 40, y0 = 380, w = W - 90, h = 230
      g.strokeStyle = 'rgba(165,243,252,0.35)'; g.lineWidth = 2
      g.beginPath(); g.moveTo(x0, y0 - h); g.lineTo(x0, y0); g.lineTo(x0 + w, y0); g.stroke()
      g.strokeStyle = '#22d3ee'; g.lineWidth = 3.5; g.beginPath()
      for (let e = 0; e <= ep; e++) {
        const l = 2.3 * Math.exp(-e / 7) + 0.03 + Math.sin(e * 2.7) * 0.04 * Math.exp(-e / 12)
        const px = x0 + (e / 30) * w, py = y0 - (l / 2.4) * h
        if (e === 0) g.moveTo(px, py); else g.lineTo(px, py)
      }
      g.stroke()
      g.strokeStyle = 'rgba(16,185,129,0.8)'; g.lineWidth = 2; g.setLineDash([8, 8]); g.beginPath()
      for (let e = 0; e <= ep; e++) {
        const l = 2.3 * Math.exp(-e / 6) + 0.11
        const px = x0 + (e / 30) * w, py = y0 - (l / 2.4) * h
        if (e === 0) g.moveTo(px, py); else g.lineTo(px, py)
      }
      g.stroke(); g.setLineDash([])
      g.fillStyle = '#67e8f9'; g.fillText('train', W - 170, 150)
      g.fillStyle = '#6ee7b7'; g.fillText('val', W - 90, 150)
    } else {
      const nodes = ['planner', 'retriever', 'tools', 'writer', 'END']
      const active = Math.floor(t / 0.7) % (nodes.length + 1)
      nodes.forEach((n, i) => {
        const x = 40 + (i % 3) * 190, y = 110 + Math.floor(i / 3) * 140
        const on = i === active, done = i < active
        g.fillStyle = on ? 'rgba(34,211,238,0.28)' : done ? 'rgba(16,185,129,0.18)' : 'rgba(148,163,184,0.08)'
        roundRect(g, x, y, 160, 70, 14); g.fill()
        g.strokeStyle = on ? '#22d3ee' : done ? '#10b981' : 'rgba(148,163,184,0.35)'; g.lineWidth = on ? 3 : 2
        roundRect(g, x, y, 160, 70, 14); g.stroke()
        g.fillStyle = on ? '#ecfeff' : '#a7f3d0'
        g.fillText((done ? '✓ ' : '') + n, x + 18, y + 44)
        if (i < nodes.length - 1) {
          g.strokeStyle = 'rgba(165,243,252,0.4)'; g.lineWidth = 2; g.beginPath()
          if (i % 3 < 2) { g.moveTo(x + 160, y + 35); g.lineTo(x + 190, y + 35) }
          else { g.moveTo(x + 80, y + 70); g.lineTo(40 + 80, y + 140) }
          g.stroke()
        }
      })
      g.fillStyle = '#94a3b8'
      g.fillText('state: { query, docs, tool_calls }', 28, 400)
    }
    this.tex.needsUpdate = true
  }
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath()
  g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r)
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath()
}

function wrap(g: CanvasRenderingContext2D, text: string, x: number, y: number, maxW: number, lh: number) {
  let line = ''
  for (const w of text.split(' ')) {
    const test = line ? line + ' ' + w : w
    if (g.measureText(test).width > maxW && line) { g.fillText(line, x, y); line = w; y += lh }
    else line = test
  }
  g.fillText(line, x, y)
}

export function makeDotTexture() { return dotTexture() }
