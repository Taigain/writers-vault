'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useLang } from '@/lib/useLang'
import {
  DEFAULT_MAP_PARAMS,
  MAP_PRESETS,
  presetParams,
  type GeneratedMap,
  type MapParams,
  type MapPreset,
} from '@/lib/mapgen'
import { generateMapSync, type MapWorkerRequest, type MapWorkerResponse } from '@/lib/mapWorker'
import { EMPTY_ASSETS, renderWorldMap, WORLD_MAP_LAYERS, type RenderAssets } from '@/lib/mapRender'
import { loadStampSet } from '@/lib/mapStamps'
import { MAP_PALETTE_IDS, paletteById, type MapPaletteId } from '@/lib/mapPalettes'
import type { StrKey } from '@/lib/i18n'

/**
 * Карта мира v2, фаза A: слоистый рендер процедурной карты на canvas 2D.
 * Слои: море (акварельный градиент+шум+волны), суша (пергамент+зерно), берег (тёмный контур+
 * внутреннее свечение), озёра, реки (тейпер по стоку), гребни (векторные штампы), деревья
 * (кластеры в лесных биомах), снег на кромках. Пан/зум (колесо+drag). Кэш слоёв: пересчёт
 * только при смене seed/params. Тяжёлая генерация — в Web Worker (fallback — синхронно).
 * Экспорт PNG через toBlob. Параметры/seed — localStorage per-book ('wv-mapv2:<bookId>').
 */

const MAP_W = 1200
const MAP_H = 800

type StoredParams = { seed: number; params: MapParams }

function storageKey(bookId: string): string {
  return 'wv-mapv2:' + bookId
}

function loadStored(bookId: string): StoredParams {
  try {
    const raw = localStorage.getItem(storageKey(bookId))
    if (raw) {
      const p = JSON.parse(raw) as Partial<StoredParams>
      if (p && typeof p.seed === 'number' && p.params && typeof p.params === 'object') {
        const preset = p.params.preset && MAP_PRESETS.includes(p.params.preset as MapPreset) ? (p.params.preset as MapPreset) : 'continent'
        const base = presetParams(preset)
        return {
          seed: p.seed >>> 0,
          params: {
            seaLevel: typeof p.params.seaLevel === 'number' ? p.params.seaLevel : base.seaLevel,
            mountains: typeof p.params.mountains === 'number' ? p.params.mountains : base.mountains,
            forests: typeof p.params.forests === 'number' ? p.params.forests : base.forests,
            rivers: typeof p.params.rivers === 'number' ? p.params.rivers : base.rivers,
            erosion: typeof p.params.erosion === 'number' ? p.params.erosion : base.erosion,
            preset,
          },
        }
      }
    }
  } catch {
    /* ignore */
  }
  return { seed: 42, params: { ...DEFAULT_MAP_PARAMS } }
}

function clampNum(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v
}

export default function WorldMapV2({ bookId, bookName }: { bookId: string; bookName: string }) {
  const { t } = useLang()
  const init = typeof window !== 'undefined' ? loadStored(bookId) : { seed: 42, params: { ...DEFAULT_MAP_PARAMS } }
  const [seed, setSeed] = useState<number>(init.seed)
  const [params, setParams] = useState<MapParams>(init.params)
  const [seedText, setSeedText] = useState<string>(String(init.seed))
  const [map, setMap] = useState<GeneratedMap | null>(null)
  const [generating, setGenerating] = useState(false)
  const [progress, setProgress] = useState(0)
  const [paletteId, setPaletteId] = useState<MapPaletteId>('default')
  const [assets, setAssets] = useState<RenderAssets>(EMPTY_ASSETS)
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const workerRef = useRef<Worker | null>(null)
  const reqIdRef = useRef(1)
  const pendingRef = useRef<Map<number, (r: GeneratedMap) => void>>(new Map())
  const dragRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null)
  const latestRef = useRef<{ seed: number; params: MapParams }>({ seed: init.seed, params: init.params })

  // Сохранение seed/params в localStorage per-book.
  useEffect(() => {
    try {
      localStorage.setItem(storageKey(bookId), JSON.stringify({ seed, params }))
    } catch {
      /* ignore */
    }
  }, [bookId, seed, params])

  const runGenerate = useCallback((s: number, p: MapParams) => {
    setGenerating(true)
    setProgress(0.05)
    const w = workerRef.current
    if (w) {
      const id = reqIdRef.current++
      pendingRef.current.set(id, (result: GeneratedMap) => {
        setMap(result)
        setGenerating(false)
        setProgress(1)
      })
      const req: MapWorkerRequest = { id, seed: s, params: p, width: MAP_W, height: MAP_H }
      try {
        w.postMessage(req)
        return
      } catch {
        pendingRef.current.delete(id)
      }
    }
    // fallback: синхронно (в микрозадаче, чтобы UI успел показать «Генерация…»)
    queueMicrotask(() => {
      try {
        const result = generateMapSync(s, p, MAP_W, MAP_H)
        setMap(result)
        setGenerating(false)
        setProgress(1)
      } catch {
        setGenerating(false)
      }
    })
  }, [])

  useEffect(() => {
    let worker: Worker | null = null
    try {
      if (typeof window !== 'undefined' && typeof Worker !== 'undefined') {
        worker = new Worker(new URL('../lib/mapWorker.ts', import.meta.url), { type: 'module' })
        worker.onmessage = (e: MessageEvent) => {
          const msg = e.data as MapWorkerResponse
          if (!msg || typeof msg !== 'object') return
          if ('progress' in msg) {
            setProgress((prev) => Math.max(prev, clampNum(msg.progress, 0, 1)))
            return
          }
          if ('result' in msg) {
            const cb = pendingRef.current.get(msg.id)
            pendingRef.current.delete(msg.id)
            if (cb) cb(msg.result)
            return
          }
          if ('error' in msg) {
            pendingRef.current.delete(msg.id)
            setGenerating(false)
          }
        }
        worker.onerror = () => {
          setGenerating(false)
        }
        workerRef.current = worker
      }
    } catch {
      workerRef.current = null
    }
    runGenerate(latestRef.current.seed, latestRef.current.params)
    return () => {
      try {
        worker?.terminate()
      } catch {
        /* ignore */
      }
      workerRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Перегенерация при смене seed/params (после первого монтирования).
  const firstRef = useRef(true)
  useEffect(() => {
    latestRef.current = { seed, params }
    if (firstRef.current) {
      firstRef.current = false
      return
    }
    runGenerate(seed, params)
  }, [seed, params, runGenerate])

  useEffect(() => {
    let cancelled = false
    const loadImg = (src: string) =>
      new Promise<HTMLImageElement | null>((resolve) => {
        const img = new Image()
        img.onload = () => resolve(img)
        img.onerror = () => resolve(null)
        img.src = src
      })
    void (async () => {
      const pal = paletteById(paletteId)
      const [stamps, parchment, sea, grain] = await Promise.all([
        loadStampSet(pal.stamp),
        loadImg('/mapv2/tex/parchment_tile.svg'),
        loadImg('/mapv2/tex/sea_tile.svg'),
        loadImg('/mapv2/tex/grain_overlay.svg'),
      ])
      if (cancelled) return
      setAssets({ palette: pal, stamps, parchment, sea, grain, seed })
    })()
    return () => {
      cancelled = true
    }
  }, [bookId, paletteId, seed])

  // Отрисовка слоёв в canvas (devicePixelRatio) — пересчёт только при смене карты/seaLevel.
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !map) return
    const dpr = Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1)
    canvas.width = MAP_W * dpr
    canvas.height = MAP_H * dpr
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    renderWorldMap(ctx, map, paletteById(paletteId), {
      w: MAP_W,
      h: MAP_H,
      seaLevel: params.seaLevel,
      assets: { ...assets, seed },
      layers: WORLD_MAP_LAYERS,
    })
  }, [map, params.seaLevel, assets, seed, paletteId])

  const exportPng = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    canvas.toBlob((blob) => {
      if (!blob) return
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = (bookName || 'map').replace(/[\\/:*?"<>|]+/g, '').slice(0, 60) + '-v2.png'
      document.body.appendChild(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    }, 'image/png')
  }, [bookName])

  const applySeed = () => {
    const n = Math.max(0, Math.floor(Number(seedText) || 0))
    setSeed(n)
  }

  const setPreset = (preset: MapPreset) => {
    const base = presetParams(preset)
    setParams(base)
  }

  const updateParam = (key: keyof MapParams, v: number) => {
    if (key === 'preset') return
    setParams((p) => ({ ...p, [key]: clampNum(v, 0, 1) }))
  }

  const zoomBy = (factor: number) => setZoom((z) => clampNum(z * factor, 0.5, 8))
  const fit = () => {
    setZoom(1)
    setPan({ x: 0, y: 0 })
  }

  const onWheel = (e: React.WheelEvent) => {
    e.preventDefault()
    zoomBy(e.deltaY < 0 ? 1.15 : 0.87)
  }
  const [dragging, setDragging] = useState(false)
  const onPointerDown = (e: React.PointerEvent) => {
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    dragRef.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y }
    setDragging(true)
  }
  const onPointerMove = (e: React.PointerEvent) => {
    const d = dragRef.current
    if (!d) return
    setPan({ x: d.panX + (e.clientX - d.x), y: d.panY + (e.clientY - d.y) })
  }
  const onPointerUp = () => {
    dragRef.current = null
    setDragging(false)
  }

  const PRESET_LABELS: Record<MapPreset, 'mapV2PresetContinent' | 'mapV2PresetArchipelago' | 'mapV2PresetPangaea'> = {
    continent: 'mapV2PresetContinent',
    archipelago: 'mapV2PresetArchipelago',
    pangaea: 'mapV2PresetPangaea',
  }

  const slider = (key: 'seaLevel' | 'mountains' | 'forests' | 'rivers' | 'erosion', labelKey: 'mapV2SeaLevel' | 'mapV2Mountains' | 'mapV2Forests' | 'mapV2Rivers' | 'mapV2Erosion') => (
    <label className="flex items-center gap-2 text-xs" data-mapv2-param={key}>
      <span className="w-24 shrink-0">{t(labelKey)}</span>
      <input
        type="range"
        min={0}
        max={1}
        step={0.01}
        value={params[key]}
        onChange={(e) => updateParam(key, Number(e.target.value))}
        className="flex-1"
      />
      <span className="w-8 text-right tabular-nums" style={{ color: 'var(--soft)' }}>{params[key].toFixed(2)}</span>
    </label>
  )

  return (
    <div className="card p-4 flex flex-col gap-3" data-worldmap-v2="1">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="font-bold text-sm">{t('mapV2Title')}</div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="text-xs flex items-center gap-1">
            {t('mapV2Seed')}
            <input
              className="input text-xs"
              style={{ width: 90 }}
              value={seedText}
              onChange={(e) => setSeedText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') applySeed()
              }}
              data-mapv2-seed-input="1"
            />
          </label>
          <button type="button" className="btn btn-primary btn-sm" onClick={applySeed} data-mapv2-regenerate="1">
            {t('mapV2Regenerate')}
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={exportPng} data-mapv2-export="1">
            {t('mapV2Export')}
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 text-xs" data-mapv2-palettes="1">
        {MAP_PALETTE_IDS.map((id) => (
          <button
            key={id}
            type="button"
            className={`chip ${paletteId === id ? 'chip-btn-active' : ''}`}
            onClick={() => setPaletteId(id)}
            data-mapv2-palette={id}
          >
            {t(('mapV2Palette' + id.charAt(0).toUpperCase() + id.slice(1)) as StrKey)}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs" data-mapv2-presets="1">
        <span style={{ color: 'var(--soft)' }}>{t('mapV2Preset')}:</span>
        {MAP_PRESETS.map((pr) => (
          <button
            key={pr}
            type="button"
            className={`chip ${params.preset === pr ? 'chip-btn-active' : ''}`}
            onClick={() => setPreset(pr)}
            data-mapv2-preset={pr}
          >
            {t(PRESET_LABELS[pr])}
          </button>
        ))}
      </div>

      <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))' }} data-mapv2-params="1">
        {slider('seaLevel', 'mapV2SeaLevel')}
        {slider('mountains', 'mapV2Mountains')}
        {slider('forests', 'mapV2Forests')}
        {slider('rivers', 'mapV2Rivers')}
        {slider('erosion', 'mapV2Erosion')}
      </div>

      <div className="flex items-center gap-2 text-xs">
        <button type="button" className="mini-btn" title={t('mapV2ZoomIn')} aria-label={t('mapV2ZoomIn')} onClick={() => zoomBy(1.2)} data-mapv2-zoom-in="1">+</button>
        <button type="button" className="mini-btn" title={t('mapV2ZoomOut')} aria-label={t('mapV2ZoomOut')} onClick={() => zoomBy(0.83)} data-mapv2-zoom-out="1">−</button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={fit} data-mapv2-fit="1">{t('mapV2Fit')}</button>
        <span style={{ color: 'var(--soft)' }}>×{zoom.toFixed(2)}</span>
        {generating && (
          <span style={{ color: 'var(--gold)' }} data-mapv2-generating="1">
            {t('mapV2Generating')} {Math.round(progress * 100)}%
          </span>
        )}
      </div>

      <div
        className="relative overflow-hidden rounded-lg"
        style={{ background: '#2c4a66', cursor: dragging ? 'grabbing' : 'grab', touchAction: 'none' }}
        onWheel={onWheel}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        data-mapv2-stage="1"
      >
        <canvas
          ref={canvasRef}
          style={{
            display: 'block',
            width: '100%',
            height: 'auto',
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transformOrigin: 'center center',
          }}
          data-mapv2-canvas="1"
        />
      </div>
      <div className="text-[11px]" style={{ color: 'var(--soft)' }}>
        {t('mapV2LayerSea')} · {t('mapV2LayerLand')} · {t('mapV2LayerRivers')} · {t('mapV2LayerRidges')} · {t('mapV2LayerTrees')} · {t('mapV2LayerLakes')}
      </div>
    </div>
  )
}



