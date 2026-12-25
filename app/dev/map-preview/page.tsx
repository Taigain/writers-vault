'use client'

import { useEffect, useRef, useState } from 'react'
import { generateMap, MAP_PRESETS, presetParams, type GeneratedMap, type MapPreset } from '@/lib/mapgen'
import { EMPTY_ASSETS, renderWorldMap, WORLD_MAP_LAYERS, type RenderAssets, type RenderStats } from '@/lib/mapRender'
import { loadStampSet, SETTLEMENT_IDS, stampPngUrl, type StampId, type StampImage } from '@/lib/mapStamps'
import { MAP_PALETTE_IDS, paletteById, type MapPalette } from '@/lib/mapPalettes'

/**
 * Dev-превью карты v2 (№134): реальный пайплайн mapgen → mapRender через тот же
 * renderWorldMap, что и WorldMapV2 (апп-карта == превью-карта). Не заглушка:
 * все слои + штампы (SVG, с палитровой тонировкой wash) + seed/пресеты.
 * Гейт (№135): доступно в dev без env — NODE_ENV === 'development' (npm run dev);
 * опционально NEXT_PUBLIC_DEV_LABEL === '1'. В prod — безопасный notice. За флагом/PRO не влияет.
 */

const PREVIEW_W = 600
const PREVIEW_H = 400

type SampleDef = { preset: MapPreset; seed: number }

const SAMPLES: SampleDef[] = [
  { preset: 'continent', seed: 131 },
  { preset: 'archipelago', seed: 271 },
  { preset: 'pangaea', seed: 613 },
]

const STAMP_GRID: StampId[] = [
  'mountain_1', 'mountain_2', 'mountain_3', 'hill_1', 'volcano_1', 'rock_1',
  'tree_conifer_1', 'tree_conifer_2', 'tree_broad_1', 'tree_broad_2', 'bush_1', 'grass_1', 'dune_1',
]

type PixelAudit = {
  nonBg: number
  total: number
  sea: number
  land: number
  ink: number
  pass: boolean
}

type Audit = PixelAudit & {
  ridgeStamps: number
  treeStamps: number
  riverWidth: number
  coastInk: string | null
  settlementIcons: number
  roadStrokePresent: boolean
  treeAvgSize: number
  treeMaxSize: number
  ridgeAvgSize: number
  ridgeRotationMax: number
  ridgeMaxSize: number
  settlementSize: number
  settlementHalo: boolean
  roadMaxWidth: number
  coastLineWidth: number
  coastAlpha: number
  pass: boolean
}

type SampleResult = { preset: MapPreset; seed: number; audit: Audit | null; error: string | null }

const isDevLabel = (): boolean =>
  process.env.NODE_ENV === 'development' || process.env.NEXT_PUBLIC_DEV_LABEL === '1'

function hexToRgb(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim())
  if (!m) return [0, 0, 0]
  const n = parseInt(m[1], 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

function dist(r: number, g: number, b: number, c: [number, number, number]): number {
  const dr = r - c[0]
  const dg = g - c[1]
  const db = b - c[2]
  return Math.sqrt(dr * dr + dg * dg + db * db)
}

/** Pixel-audit: гистограмма non-background и три кластера (sea-teal / land-parchment / ink-dark). */
function auditCanvas(ctx: CanvasRenderingContext2D, w: number, h: number): PixelAudit {
  const data = ctx.getImageData(0, 0, w, h).data
  const total = w * h
  const sea = hexToRgb('1f6f7d')
  const land = hexToRgb('e8d9b0')
  const ink = hexToRgb('3a3226')
  let nonBg = 0
  let seaN = 0
  let landN = 0
  let inkN = 0
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i]
    const g = data[i + 1]
    const b = data[i + 2]
    const a = data[i + 3]
    if (a === 0) continue
    // Фон — прозрачный/белый; всё остальное считаем закрашенным.
    if (!(r > 250 && g > 250 && b > 250)) nonBg++
    if (dist(r, g, b, sea) < 70) seaN++
    else if (dist(r, g, b, land) < 70) landN++
    if (dist(r, g, b, ink) < 60) inkN++
  }
  const pass = nonBg / total > 0.25 && seaN > 0 && landN > 0 && inkN > 0
  return { nonBg, total, sea: seaN, land: landN, ink: inkN, pass }
}

async function loadImg(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => resolve(null)
    img.src = src
  })
}

/** Детерминированные sample-поселения: 5–8 иконок разных типов на суше. */
function sampleSettlements(map: GeneratedMap, w: number, h: number, seed: number): { id: StampId; x: number; y: number; scale?: number }[] {
  const land: { x: number; y: number }[] = []
  for (let y = 2; y < map.height - 2; y += 3) {
    for (let x = 2; x < map.width - 2; x += 3) {
      if (map.biome[y * map.width + x] === 0) continue
      // Только внутренняя суша (не край карты).
      land.push({ x: (x / map.width) * w, y: (y / map.height) * h })
    }
  }
  if (land.length === 0) return []
  const kinds: StampId[] = ['city_1', 'town_1', 'village_1', 'castle_1', 'tower_1', 'port_1', 'temple_1', 'mine_1']
  const count = Math.min(kinds.length, Math.max(5, Math.min(8, Math.floor(land.length / 40) + 5)))
  const out: { id: StampId; x: number; y: number; scale?: number }[] = []
  const used: { x: number; y: number }[] = []
  for (let i = 0; i < count; i++) {
    const idx = Math.floor(((seed * (i + 7) * 2654435761) >>> 0) % land.length)
    let p = land[idx]
    // Разносим точки, чтобы иконки не слипались.
    let tries = 0
    while (used.some((u) => Math.hypot(u.x - p.x, u.y - p.y) < 26) && tries++ < 50) {
      p = land[(idx + tries * 37) % land.length]
    }
    used.push(p)
    // Иконка 14–18px (28*scale): scale 0.5/0.54/0.58 → 14/15.1/16.2px (≤18 после clamp).
    out.push({ id: kinds[i % kinds.length], x: p.x, y: p.y, scale: 0.5 + ((i % 3) * 0.04) })
  }
  return out
}

export default function MapPreviewPage() {
  const enabled = isDevLabel()
  const [paletteId, setPaletteId] = useState<string>('default')
  const [results, setResults] = useState<SampleResult[]>([])
  const [assetsReady, setAssetsReady] = useState(false)
  const [stampCount, setStampCount] = useState(0)
  const canvases = useRef<Record<string, HTMLCanvasElement | null>>({})
  const stampsRef = useRef<Map<StampId, StampImage>>(new Map())

  // Загрузка ассетов (штампы с палитровой тонировкой wash + текстуры) и рендер sample-карт.
  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    void (async () => {
      const pal: MapPalette = paletteById(paletteId)
      const [stamps, parchment, sea, grain, roadTrack, roadPaved] = await Promise.all([
        loadStampSet(pal.stamp),
        loadImg('/mapv2/tex/parchment.png'),
        loadImg('/mapv2/tex/sea.png'),
        loadImg('/mapv2/tex/grain.png'),
        loadImg('/mapv2/tex/road_track.png'),
        loadImg('/mapv2/tex/road_paved.png'),
      ])
      if (cancelled) return
      stampsRef.current = stamps
      setStampCount(stamps.size)
      setAssetsReady(true)
      const assets: RenderAssets = { ...EMPTY_ASSETS, palette: pal, stamps, parchment, sea, grain, roadTrack, roadPaved, seed: 1 }

      const next: SampleResult[] = []
      for (const s of SAMPLES) {
        const canvas = canvases.current[s.preset]
        try {
          if (!canvas) throw new Error('canvas missing: ' + s.preset)
          const ctx = canvas.getContext('2d')
          if (!ctx) throw new Error('no 2d context: ' + s.preset)
          const params = presetParams(s.preset)
          const map: GeneratedMap = generateMap(s.seed, params, PREVIEW_W, PREVIEW_H)
          const stats: RenderStats = {
            ridgeStamps: 0, treeStamps: 0, riverMaxWidth: 0, coastInk: null, settlementIcons: 0, roadStrokePresent: false, ridgeRotationMax: 0,
          }
          const settlements = sampleSettlements(map, PREVIEW_W, PREVIEW_H, s.seed)
          const roads: { from: { x: number; y: number }; to: { x: number; y: number }; type: 'track' | 'paved' }[] = []
          for (let i = 1; i < Math.min(settlements.length, 4); i++) {
            roads.push({
              from: { x: settlements[i - 1].x, y: settlements[i - 1].y },
              to: { x: settlements[i].x, y: settlements[i].y },
              type: i % 2 === 0 ? 'paved' : 'track',
            })
          }
          renderWorldMap(ctx, map, pal, {
            w: PREVIEW_W,
            h: PREVIEW_H,
            seaLevel: params.seaLevel,
            assets: { ...assets, seed: s.seed, stats },
            layers: WORLD_MAP_LAYERS,
            settlements,
            roads,
          })
          const pixels = auditCanvas(ctx, PREVIEW_W, PREVIEW_H)
          const treeAvgSize = (stats.treeSizeSum ?? 0) / Math.max(1, stats.treeStamps)
          const ridgeAvgSize = (stats.ridgeSizeSum ?? 0) / Math.max(1, stats.ridgeStamps)
          const audit: Audit = {
            ...pixels,
            ridgeStamps: stats.ridgeStamps,
            treeStamps: stats.treeStamps,
            riverWidth: stats.riverMaxWidth,
            coastInk: stats.coastInk,
            settlementIcons: stats.settlementIcons ?? 0,
            roadStrokePresent: Boolean(stats.roadStrokePresent),
            treeAvgSize,
            treeMaxSize: stats.treeMaxSize ?? 0,
            ridgeAvgSize,
            ridgeRotationMax: stats.ridgeRotationMax ?? 0,
            ridgeMaxSize: stats.ridgeMaxSize ?? 0,
            settlementSize: stats.settlementSize ?? 0,
            settlementHalo: Boolean(stats.settlementHalo),
            roadMaxWidth: stats.roadMaxWidth ?? 0,
            coastLineWidth: stats.coastLineWidth ?? 0,
            coastAlpha: stats.coastAlpha ?? 0,
            pass:
              pixels.pass &&
              stats.ridgeStamps >= 80 &&
              stats.ridgeStamps <= 140 &&
              (stats.ridgeRotationMax ?? 0) <= 10 &&
              (stats.ridgeMaxSize ?? 0) <= 26 &&
              stats.treeStamps >= 500 &&
              stats.treeStamps <= 1100 &&
              (stats.treeMaxSize ?? 0) <= 14 &&
              stats.riverMaxWidth >= 2.5 &&
              stats.coastInk === '#3a3226' &&
              (stats.settlementIcons ?? 0) > 0 &&
              (stats.settlementSize ?? 0) >= 14 &&
              (stats.settlementSize ?? 0) <= 18 &&
              stats.settlementHalo === false &&
              (stats.roadMaxWidth ?? 0) <= 2.5 &&
              (stats.roadMaxWidth ?? 0) > 0 &&
              (stats.coastLineWidth ?? 0) <= 1.5 &&
              (stats.coastLineWidth ?? 0) > 0 &&
              (stats.coastAlpha ?? 1) <= 0.7 &&
              Boolean(stats.roadStrokePresent),
          }
          next.push({ preset: s.preset, seed: s.seed, audit, error: null })
          console.log('[map-preview] audit', s.preset, s.seed, audit)
        } catch (err) {
          const msg: string = err instanceof Error ? err.message : String(err)
          next.push({ preset: s.preset, seed: s.seed, audit: null, error: msg })
          console.warn('[map-preview] error', s.preset, msg)
        }
      }
      if (!cancelled) setResults(next)
    })()
    return () => {
      cancelled = true
    }
  }, [enabled, paletteId])

  if (!enabled) {
    return (
      <div className="p-6 max-w-3xl mx-auto space-y-2" data-map-preview-page="1" data-map-preview-disabled="1">
        <h1 className="text-xl font-bold">Карта v2 — dev-превью</h1>
        <p className="text-sm" style={{ color: 'var(--soft)' }}>
          Доступно только в dev: запустите <code>npm run dev</code> (или соберите с <code>NEXT_PUBLIC_DEV_LABEL=1</code>).
        </p>
      </div>
    )
  }

  return (
    <div className="p-4 space-y-4" data-map-preview-page="1" data-map-preview-enabled="1">
      <h1 className="text-xl font-bold">Карта v2 — реальный пайплайн (dev-превью, №134)</h1>
      <p className="text-xs" style={{ color: 'var(--soft)' }}>
        renderWorldMap (тот же, что WorldMapV2): море → суша → берег → озёра → реки → штампы → снег.
        MAP_V2_ENABLED=false; Pro-гейт worldMap сохранён. Штампов загружено: {stampCount}
        {assetsReady ? '' : ' (загрузка…)'}
      </p>
      <div className="flex flex-wrap gap-1.5 text-xs" data-map-preview-palettes="1">
        {MAP_PALETTE_IDS.map((id) => (
          <button
            key={id}
            type="button"
            className={`chip ${paletteId === id ? 'chip-btn-active' : ''}`}
            onClick={() => setPaletteId(id)}
            data-map-preview-palette={id}
          >
            {id}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap gap-4" data-map-preview-samples="1">
        {SAMPLES.map((s) => (
          <div key={s.preset} className="card p-2" data-map-preview-sample={s.preset}>
            <b className="text-sm">{s.preset} · seed {s.seed}</b>
            <canvas
              ref={(el) => {
                canvases.current[s.preset] = el
              }}
              width={PREVIEW_W}
              height={PREVIEW_H}
              style={{ display: 'block', width: PREVIEW_W, height: PREVIEW_H, maxWidth: '90vw' }}
              data-map-preview-canvas={s.preset}
            />
          </div>
        ))}
      </div>

      <div className="text-xs" data-map-audit="1">
        {results.length === 0 && <span>аудит…</span>}
        {results.map((r) => (
          <div key={r.preset} data-map-audit-row={r.preset}>
            {r.error
              ? `${r.preset}: error ${r.error}`
              : `${r.preset} seed ${r.seed}: non-bg ${r.audit ? ((r.audit.nonBg / r.audit.total) * 100).toFixed(1) : 0}% · sea ${r.audit?.sea ?? 0} · land ${r.audit?.land ?? 0} · ink ${r.audit?.ink ?? 0} · ridge ${r.audit?.ridgeStamps ?? 0} (max ${r.audit?.ridgeMaxSize.toFixed(1) ?? '0.0'}px, rot ${r.audit?.ridgeRotationMax.toFixed(1) ?? '0.0'}deg) · trees ${r.audit?.treeStamps ?? 0} (avg ${r.audit?.treeAvgSize.toFixed(1) ?? '0.0'}px, max ${r.audit?.treeMaxSize.toFixed(1) ?? '0.0'}px) · river ${r.audit?.riverWidth.toFixed(2) ?? '0.00'} · coast ${r.audit?.coastInk ?? 'none'} · settlements ${r.audit?.settlementIcons ?? 0} (${r.audit?.settlementSize.toFixed(1) ?? '0.0'}px) · roads ${r.audit?.roadStrokePresent ? 'yes' : 'no'} (max ${r.audit?.roadMaxWidth.toFixed(2) ?? '0.00'}px) · halo ${r.audit?.settlementHalo ? '1' : '0'} · coastW ${r.audit?.coastLineWidth.toFixed(2) ?? '0.00'} · coastA ${r.audit?.coastAlpha.toFixed(2) ?? '0.00'} · ${r.audit?.pass ? 'PASS' : 'FAIL'}`}
          </div>
        ))}
      </div>

      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill, 80px)', gap: 8 }} data-map-preview-stamps="1">
        {stampCount > 0 && STAMP_GRID.map((id) => (
          <figure key={id} className="card p-1 text-center" data-map-preview-stamp={id}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={stampPngUrl(id)} alt={id} width={64} height={64} style={{ width: 64, height: 64 }} />
            <figcaption className="text-[10px]">{id}</figcaption>
          </figure>
        ))}
      </div>
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill, 80px)', gap: 8 }} data-map-preview-settlements="1">
        {stampCount > 0 && SETTLEMENT_IDS.map((id) => (
          <figure key={id} className="card p-1 text-center" data-map-preview-settlement={id}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={stampPngUrl(id)} alt={id} width={64} height={64} style={{ width: 64, height: 64 }} />
            <figcaption className="text-[10px]">{id}</figcaption>
          </figure>
        ))}
      </div>
      <p className="text-[11px]" style={{ color: 'var(--soft)' }}>
        Пресеты: {MAP_PRESETS.join(' · ')}.
      </p>
    </div>
  )
}