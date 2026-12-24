/**
 * Реестр SVG-штампов карты v2 (фаза B).
 * Якорь низ-центр (32,60) во viewBox 0 0 64 64. Заливка currentColor тонируется палитрой.
 * Если ассет не загрузился — процедурный fallback в mapRender.
 */

export const STAMP_VIEW = 64
export const STAMP_ANCHOR = { x: 32, y: 60 }

export type StampId =
  | 'mountain_1'
  | 'mountain_2'
  | 'mountain_3'
  | 'hill_1'
  | 'volcano_1'
  | 'rock_1'
  | 'tree_conifer_1'
  | 'tree_conifer_2'
  | 'tree_broad_1'
  | 'tree_broad_2'
  | 'bush_1'
  | 'grass_1'
  | 'dune_1'

export type StampDef = {
  id: StampId
  url: string
  anchor: { x: number; y: number }
  scaleRange: [number, number]
  biomeAffinity: 'ridge' | 'forest' | 'grass' | 'desert' | 'rock'
  jitter: number
}

export const STAMP_IDS: StampId[] = [
  'mountain_1',
  'mountain_2',
  'mountain_3',
  'hill_1',
  'volcano_1',
  'rock_1',
  'tree_conifer_1',
  'tree_conifer_2',
  'tree_broad_1',
  'tree_broad_2',
  'bush_1',
  'grass_1',
  'dune_1',
]

const AFFINITY: Record<StampId, StampDef['biomeAffinity']> = {
  mountain_1: 'ridge',
  mountain_2: 'ridge',
  mountain_3: 'ridge',
  hill_1: 'ridge',
  volcano_1: 'ridge',
  rock_1: 'rock',
  tree_conifer_1: 'forest',
  tree_conifer_2: 'forest',
  tree_broad_1: 'forest',
  tree_broad_2: 'forest',
  bush_1: 'grass',
  grass_1: 'grass',
  dune_1: 'desert',
}

export function stampUrl(id: StampId): string {
  return '/mapv2/stamps/' + id + '.svg'
}

export function stampRegistry(): StampDef[] {
  return STAMP_IDS.map((id) => ({
    id,
    url: stampUrl(id),
    anchor: { ...STAMP_ANCHOR },
    scaleRange: id.startsWith('mountain') || id === 'volcano_1' ? [0.7, 1.4] : [0.45, 1.05],
    biomeAffinity: AFFINITY[id],
    jitter: 0.18,
  }))
}

/** Детерминированный jitter 0..1 из seed и координат. */
export function stampJitter(seed: number, x: number, y: number, salt: number): number {
  const n = Math.imul(seed ^ salt, 0x9e3779b1) ^ Math.imul(x + 1, 73856093) ^ Math.imul(y + 1, 19349663)
  return ((n >>> 0) % 10000) / 10000
}

export function pickStamp(affinity: StampDef['biomeAffinity'], jitter: number): StampId {
  const pool = STAMP_IDS.filter((id) => AFFINITY[id] === affinity)
  if (pool.length === 0) return 'hill_1'
  return pool[Math.floor(jitter * pool.length) % pool.length]
}

export type StampImage = { id: StampId; image: CanvasImageSource; ok: boolean }

const cache = new Map<string, Promise<StampImage | null>>()

/**
 * Загрузка штампа как Image. В node/SSR — null (процедурный fallback).
 * tint — палитровый цвет wash: подставляется вместо `currentColor` в SVG-тексте
 * (ink `#3a3226` не тонируется). Кэш — по ключу id|tint.
 */
export function loadStamp(id: StampId, tint?: string): Promise<StampImage | null> {
  if (typeof Image === 'undefined') return Promise.resolve(null)
  const key = id + '|' + (tint ?? '')
  const hit = cache.get(key)
  if (hit) return hit
  const p = new Promise<StampImage | null>((resolve) => {
    const img = new Image()
    let done = false
    const finish = (v: StampImage | null) => {
      if (done) return
      done = true
      resolve(v)
    }
    img.onload = () => finish({ id, image: img, ok: true })
    img.onerror = () => finish(null)
    if (tint && typeof fetch === 'function') {
      // Тонировка wash: fetch SVG-текста → замена currentColor → data-URL Image.
      const url = stampUrl(id)
      fetch(url)
        .then((r) => (r.ok ? r.text() : Promise.reject(new Error('stamp ' + r.status))))
        .then((svg) => {
          const tinted = svg.replace(/currentColor/g, tint)
          img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(tinted)
        })
        .catch(() => {
          img.src = url
        })
    } else {
      img.src = stampUrl(id)
    }
  })
  cache.set(key, p)
  return p
}

export async function loadStampSet(tint?: string): Promise<Map<StampId, StampImage>> {
  const out = new Map<StampId, StampImage>()
  const all = await Promise.all(STAMP_IDS.map((id) => loadStamp(id, tint)))
  for (const s of all) {
    if (s && s.ok) out.set(s.id, s)
  }
  return out
}
