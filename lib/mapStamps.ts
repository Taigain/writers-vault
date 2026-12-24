/**
 * Реестр штампов карты v2 (фаза B + №137 PNG-интеграция).
 * Якорь низ-центр (32,60) во viewBox 0 0 64 64. SVG-заливка currentColor тонируется палитрой.
 * PNG-ассеты (цвета запечены) tint не применяют — используются как есть; SVG — fallback.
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
  | 'city_1'
  | 'town_1'
  | 'village_1'
  | 'castle_1'
  | 'fortress_1'
  | 'tower_1'
  | 'port_1'
  | 'camp_1'
  | 'ruins_1'
  | 'temple_1'
  | 'mine_1'

export type StampAffinity = 'ridge' | 'forest' | 'grass' | 'desert' | 'rock' | 'settlement'

export type StampDef = {
  id: StampId
  url: string
  fallbackUrl: string
  isPng: boolean
  anchor: { x: number; y: number }
  scaleRange: [number, number]
  biomeAffinity: StampAffinity
  jitter: number
}

export const SETTLEMENT_IDS: StampId[] = [
  'city_1',
  'town_1',
  'village_1',
  'castle_1',
  'fortress_1',
  'tower_1',
  'port_1',
  'camp_1',
  'ruins_1',
  'temple_1',
  'mine_1',
]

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
  ...SETTLEMENT_IDS,
]

const AFFINITY: Record<StampId, StampAffinity> = {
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
  city_1: 'settlement',
  town_1: 'settlement',
  village_1: 'settlement',
  castle_1: 'settlement',
  fortress_1: 'settlement',
  tower_1: 'settlement',
  port_1: 'settlement',
  camp_1: 'settlement',
  ruins_1: 'settlement',
  temple_1: 'settlement',
  mine_1: 'settlement',
}

/** PNG-ассеты: фактическое имя файла совпадает с id (алиасы не требуются). */
const PNG_FILE: Partial<Record<StampId, string>> = {}

export function isSettlement(id: StampId): boolean {
  return AFFINITY[id] === 'settlement'
}

/** URL PNG-версии штампа (если файл существует; иначе загрузчик пробует SVG). */
export function stampPngUrl(id: StampId): string {
  return '/mapv2/stamps/' + (PNG_FILE[id] ?? id) + '.png'
}

/** URL SVG-версии штампа (fallback). */
export function stampSvgUrl(id: StampId): string {
  return '/mapv2/stamps/' + id + '.svg'
}

/** Совместимый URL: PNG предпочтительно, SVG — fallback. */
export function stampUrl(id: StampId): string {
  return stampPngUrl(id)
}

export function stampRegistry(): StampDef[] {
  return STAMP_IDS.map((id) => ({
    id,
    url: stampPngUrl(id),
    fallbackUrl: stampSvgUrl(id),
    isPng: true,
    anchor: { ...STAMP_ANCHOR },
    scaleRange:
      id.startsWith('mountain') || id === 'volcano_1'
        ? [0.7, 1.4]
        : isSettlement(id)
          ? [0.55, 1.1]
          : [0.45, 1.05],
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

export type StampImage = { id: StampId; image: CanvasImageSource; ok: boolean; format: 'png' | 'svg' }

const cache = new Map<string, Promise<StampImage | null>>()

function loadImageUrl(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image()
    let done = false
    const finish = (v: HTMLImageElement | null) => {
      if (done) return
      done = true
      resolve(v)
    }
    img.onload = () => finish(img)
    img.onerror = () => finish(null)
    img.src = url
  })
}

/** SVG-версия с палитровой тонировкой wash: currentColor → tint, ink #3a3226 не трогается. */
async function loadTintedSvg(id: StampId, tint?: string): Promise<HTMLImageElement | null> {
  try {
    if (tint && typeof fetch === 'function') {
      const r = await fetch(stampSvgUrl(id))
      if (r.ok) {
        const svg = await r.text()
        const tinted = svg.replace(/currentColor/g, tint)
        return await loadImageUrl('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(tinted))
      }
    }
  } catch {
    /* fallback ниже */
  }
  return loadImageUrl(stampSvgUrl(id))
}

/**
 * Загрузка штампа как Image. В node/SSR — null (процедурный fallback).
 * Приоритет PNG (цвета запечены → tint игнорируется), затем SVG-fallback с палитровой
 * тонировкой wash (`currentColor` → tint; ink `#3a3226` не тонируется).
 * Кэш — по ключу id|tint.
 */
export function loadStamp(id: StampId, tint?: string): Promise<StampImage | null> {
  if (typeof Image === 'undefined') return Promise.resolve(null)
  const key = id + '|' + (tint ?? '')
  const hit = cache.get(key)
  if (hit) return hit
  const p = (async (): Promise<StampImage | null> => {
    const png = await loadImageUrl(stampPngUrl(id))
    if (png) return { id, image: png, ok: true, format: 'png' }
    const svg = await loadTintedSvg(id, tint)
    if (svg) return { id, image: svg, ok: true, format: 'svg' }
    return null
  })()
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
