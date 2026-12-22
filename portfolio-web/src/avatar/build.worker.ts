// Builds the sculpted avatar meshes off the main thread and transfers the
// typed arrays back (zero-copy).
import { buildAvatar } from './model'

const ctx = self as unknown as {
  onmessage: ((e: MessageEvent) => void) | null
  postMessage(msg: unknown, transfer: Transferable[]): void
}

ctx.onmessage = () => {
  const t0 = performance.now()
  const meshes = buildAvatar()
  const transfer: Transferable[] = []
  for (const m of Object.values(meshes)) {
    transfer.push(m.pos.buffer, m.nrm.buffer, m.col.buffer, m.idx.buffer)
    if (m.morph) for (const a of Object.values(m.morph) as Float32Array[]) transfer.push(a.buffer)
  }
  ctx.postMessage({ meshes, ms: performance.now() - t0 }, transfer)
}
