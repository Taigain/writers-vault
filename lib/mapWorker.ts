/**
 * Web Worker карты v2 (фаза A): тяжёлая генерация вне main-thread.
 * Протокол: { id, seed, params, width, height } → { id, result } | { id, error }.
 * Прогресс: { id, progress } (0..1) — этапы (высота → эрозия → биомы → берег → реки → гребни).
 * Плюс резервный синхронный путь (generateMapSync) — если Worker недоступен.
 */
import { generateMap, type GeneratedMap, type MapParams } from './mapgen.ts'

export type MapWorkerRequest = {
  id: number
  seed: number
  params: Partial<MapParams>
  width: number
  height: number
}

export type MapWorkerResponse =
  | { id: number; progress: number }
  | { id: number; result: GeneratedMap }
  | { id: number; error: string }

export function generateMapSync(seed: number, params: Partial<MapParams>, width: number, height: number): GeneratedMap {
  return generateMap(seed, params, width, height)
}

const workerScope = typeof self !== 'undefined' ? (self as unknown as { onmessage?: (e: MessageEvent) => void; postMessage?: (m: MapWorkerResponse) => void }) : null

if (workerScope && typeof workerScope.postMessage === 'function') {
  workerScope.onmessage = (e: MessageEvent) => {
    const req = e.data as MapWorkerRequest | null
    if (!req || typeof req !== 'object') return
    try {
      const post = (m: MapWorkerResponse) => workerScope.postMessage!(m)
      post({ id: req.id, progress: 0.1 })
      const result = generateMap(req.seed, req.params, req.width, req.height)
      post({ id: req.id, progress: 1 })
      post({ id: req.id, result })
    } catch (err) {
      workerScope.postMessage!({ id: req.id, error: String((err && (err as Error).message) || err) })
    }
  }
}
