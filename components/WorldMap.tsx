'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  Eraser,
  Expand,
  Hexagon,
  MapPin,
  Maximize2,
  Minimize2,
  MousePointer2,
  Minus,
  Mountain,
  Plus,
  Route,
  Save,
} from 'lucide-react'
import { useLang } from '@/lib/useLang'
import { saveWorldMap } from '@/lib/actions'
import {
  TERRAIN_COLS,
  TERRAIN_DEFS,
  TERRAIN_ROWS,
  WM_H,
  WM_PALETTE,
  WM_W,
  emptyWorldMap,
  generateTerrain,
  hexAtPoint,
  hexCenter,
  hexDistance,
  hexPoints,
  type LocationOpt,
  type WmLabel,
  type WmPoint,
  type WmRegion,
  type WorldMapData,
} from '@/lib/worldmap'

type Tool = 'select' | 'region' | 'label' | 'road' | 'erase' | 'terrain'

const uid = (p: string) => `${p}${Math.random().toString(36).slice(2, 9)}`

const safeName = (raw: string): string =>
  (raw || 'book')
    .replace(/[\\/:*?"<>|]+/g, '')
    .replace(/\s+/g, '-')
    .slice(0, 60)
    .replace(/^-+|-+$/g, '') || 'book'

export default function WorldMap({
  bookId,
  bookName,
  initial,
  locations,
  onOpenLocation,
}: {
  bookId: string
  bookName: string
  initial: WorldMapData
  locations: LocationOpt[]
  onOpenLocation?: (locationId: string) => void
}) {
  const { t } = useLang()
  const [data, setData] = useState<WorldMapData>(initial ?? emptyWorldMap())
  const [tool, setTool] = useState<Tool>('select')
  const [color, setColor] = useState(WM_PALETTE[0])
  const [draft, setDraft] = useState<WmPoint[]>([])
  const [sel, setSel] = useState<string | null>(null)
  const [roadFrom, setRoadFrom] = useState<string | null>(null)
  const [dashed, setDashed] = useState(false)
  const [editing, setEditing] = useState<{ kind: 'region' | 'label'; id: string } | null>(null)
  const [dirty, setDirty] = useState(false)
  const [savedAt, setSavedAt] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [biome, setBiome] = useState(1)
  const [brush, setBrush] = useState(1)
  const [seed, setSeed] = useState(42)
  const [sea, setSea] = useState(0.42)
  const [mount, setMount] = useState(0.78)
  const [genArm, setGenArm] = useState(false)
  const [clearArm, setClearArm] = useState(false)
  const [fullscreen, setFullscreen] = useState(false)
  const paintingRef = useRef(false)
  const wrapRef = useRef<HTMLDivElement | null>(null)
  const canvasNodeRef = useRef<HTMLDivElement | null>(null)
  const wheelHandlerRef = useRef<((e: WheelEvent) => void) | null>(null)
  const panRef = useRef<{ sx: number; sy: number; ox: number; oy: number } | null>(null)
  const dragRef = useRef<{ kind: 'label' | 'region'; id: string; sx: number; sy: number; orig: WmPoint[] } | null>(null)
  const draftRef = useRef<WmPoint[]>([])
  const dataRef = useRef<WorldMapData>(data)

  useEffect(() => {
    draftRef.current = draft
  }, [draft])

  useEffect(() => {
    dataRef.current = data
  }, [data])

  const touch = () => {
    setDirty(true)
    setSavedAt(false)
  }

  useEffect(() => {
    if (!dirty) return
    const id = window.setTimeout(async () => {
      const res = await saveWorldMap(bookId, dataRef.current)
      if (res.ok) {
        setDirty(false)
        setSavedAt(true)
      }
    }, 1500)
    return () => window.clearTimeout(id)
  }, [data, dirty, bookId])

  const toWorld = (e: { clientX: number; clientY: number }): WmPoint => {
    const el = wrapRef.current
    if (!el) return { x: 0, y: 0 }
    const r = el.getBoundingClientRect()
    return {
      x: (e.clientX - r.left - data.view.panX) / data.view.zoom,
      y: (e.clientY - r.top - data.view.panY) / data.view.zoom,
    }
  }

  const clampView = (z: number) => Math.min(3, Math.max(0.4, z))

  const zoomAt = (cx: number, cy: number, factor: number) => {
    setData((d) => {
      const z2 = clampView(d.view.zoom * factor)
      const k = z2 / d.view.zoom
      return { ...d, view: { zoom: z2, panX: cx - (cx - d.view.panX) * k, panY: cy - (cy - d.view.panY) * k } }
    })
  }

  const fit = () => {
    const el = canvasNodeRef.current
    // Актуальный rect холста: в fullscreen узел другой, а после зума/панорамы размер тот же,
    // но view сбрасывается от фактической геометрии, а не от констант мира
    const rect = el ? el.getBoundingClientRect() : null
    const w = rect?.width || WM_W
    const h = rect?.height || WM_H
    const zoom = Math.max(0.4, Math.min(1, Math.min(w / WM_W, h / WM_H)))
    const panX = (w - WM_W * zoom) / 2
    const panY = (h - WM_H * zoom) / 2
    setData((d) => ({ ...d, view: { zoom, panX, panY } }))
  }

  const closeRegion = () => {
    const pts = draftRef.current
    if (pts.length < 3) {
      setMsg(t('wmMinPoints'))
      return
    }
    const id = uid('r')
    setData((d) => ({ ...d, regions: [...d.regions, { id, name: '', color, points: pts }] }))
    setDraft([])
    setEditing({ kind: 'region', id })
    touch()
  }

  const attachWheel = (el: HTMLDivElement) => {
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const r = el.getBoundingClientRect()
      setData((d) => {
        const z2 = Math.min(3, Math.max(0.4, d.view.zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1)))
        const k = z2 / d.view.zoom
        const cx = e.clientX - r.left
        const cy = e.clientY - r.top
        return { ...d, view: { zoom: z2, panX: cx - (cx - d.view.panX) * k, panY: cy - (cy - d.view.panY) * k } }
      })
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return onWheel
  }

  const canvasRef = useCallback((el: HTMLDivElement | null) => {
    const prev = canvasNodeRef.current
    if (prev) {
      const h = wheelHandlerRef.current
      if (h) prev.removeEventListener('wheel', h)
      wheelHandlerRef.current = null
    }
    canvasNodeRef.current = el
    wrapRef.current = el
    if (!el) return
    wheelHandlerRef.current = attachWheel(el)
    // attachWheel замыкает только setData — слушатель не зависит от пропсов состояния
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDraft([])
        setRoadFrom(null)
        setEditing(null)
      }
      if (e.key === 'Enter' && draftRef.current.length >= 3) {
        e.preventDefault()
        const pts = draftRef.current
        const id = uid('r')
        setData((d) => ({ ...d, regions: [...d.regions, { id, name: '', color, points: pts }] }))
        setDraft([])
        setEditing({ kind: 'region', id })
        setDirty(true)
        setSavedAt(false)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [color])
  const paintAt = (px: number, py: number) => {
    const hit = hexAtPoint(px, py)
    const r = brush
    setData((d) => {
      const chars = (d.terrain && d.terrain.length === TERRAIN_COLS * TERRAIN_ROWS
        ? d.terrain
        : '0'.repeat(TERRAIN_COLS * TERRAIN_ROWS)
      ).split('')
      const span = Math.max(1, r - 1)
      for (let dy = -span - 1; dy <= span + 1; dy += 1) {
        for (let dx = -span - 1; dx <= span + 1; dx += 1) {
          const col = hit.col + dx
          const row = hit.row + dy
          if (col < 0 || row < 0 || col >= TERRAIN_COLS || row >= TERRAIN_ROWS) continue
          if (hexDistance(hit, { col, row }) > r - 1) continue
          chars[row * TERRAIN_COLS + col] = String(biome)
        }
      }
      return { ...d, terrain: chars.join('') }
    })
    setDirty(true)
    setSavedAt(false)
  }



  useEffect(() => {
    if (!fullscreen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFullscreen(false)
    }
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = prevOverflow
      window.removeEventListener('keydown', onKey)
    }
  }, [fullscreen])

  const onSurfaceClick = (e: React.MouseEvent) => {
    if (panRef.current || dragRef.current || paintingRef.current) return
    const p = toWorld(e)
    if (tool === 'terrain') {
      paintAt(p.x, p.y)
      return
    }
    if (tool === 'region') {
      setDraft((d) => [...d, p])
      return
    }
    if (tool === 'label') {
      const id = uid('l')
      setData((d) => ({ ...d, labels: [...d.labels, { id, x: p.x, y: p.y, name: '', locationId: null }] }))
      setEditing({ kind: 'label', id })
      touch()
      return
    }
    if (tool === 'select') setSel(null)
  }

  const onSurfaceDown = (e: React.MouseEvent) => {
    if (tool === 'terrain') {
      paintingRef.current = true
      const p = toWorld(e)
      paintAt(p.x, p.y)
      return
    }
    if (tool !== 'select') return
    const el = wrapRef.current
    if (!el) return
    panRef.current = { sx: e.clientX, sy: e.clientY, ox: data.view.panX, oy: data.view.panY }
  }

  useEffect(() => {
    const move = (e: MouseEvent) => {
      if (paintingRef.current) {
        const el = wrapRef.current
        if (!el) return
        const p = toWorld(e)
        paintAt(p.x, p.y)
        return
      }
      const dr = dragRef.current
      if (dr) {
        const dx = (e.clientX - dr.sx) / dataRef.current.view.zoom
        const dy = (e.clientY - dr.sy) / dataRef.current.view.zoom
        setData((d) => {
          if (dr.kind === 'label') {
            return {
              ...d,
              labels: d.labels.map((l) =>
                l.id === dr.id ? { ...l, x: Math.max(0, Math.min(WM_W, dr.orig[0].x + dx)), y: Math.max(0, Math.min(WM_H, dr.orig[0].y + dy)) } : l,
              ),
            }
          }
          return {
            ...d,
            regions: d.regions.map((r) =>
              r.id === dr.id ? { ...r, points: dr.orig.map((p) => ({ x: p.x + dx, y: p.y + dy })) } : r,
            ),
          }
        })
        return
      }
      const pr = panRef.current
      if (!pr) return
      setData((d) => ({ ...d, view: { ...d.view, panX: pr.ox + (e.clientX - pr.sx), panY: pr.oy + (e.clientY - pr.sy) } }))
    }
    const up = () => {
      if (dragRef.current || panRef.current) touch()
      dragRef.current = null
      panRef.current = null
      paintingRef.current = false
    }
    window.addEventListener('mousemove', move)
    window.addEventListener('mouseup', up)
    return () => {
      window.removeEventListener('mousemove', move)
      window.removeEventListener('mouseup', up)
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps -- кисть читает актуальные brush/biome через состояние setData

  const labelById = useMemo(() => new Map(data.labels.map((l) => [l.id, l])), [data.labels])

  const onLabelClick = (e: React.MouseEvent, l: WmLabel) => {
    e.stopPropagation()
    if (tool === 'erase') {
      setData((d) => ({
        ...d,
        labels: d.labels.filter((x) => x.id !== l.id),
        roads: d.roads.filter((r) => r.from !== l.id && r.to !== l.id),
      }))
      touch()
      return
    }
    if (tool === 'road') {
      if (!roadFrom) {
        setRoadFrom(l.id)
        return
      }
      if (roadFrom === l.id) {
        setRoadFrom(null)
        return
      }
      const id = uid('d')
      setData((d) => ({ ...d, roads: [...d.roads, { id, from: roadFrom, to: l.id, dashed }] }))
      setRoadFrom(null)
      touch()
      return
    }
    if (tool === 'select') {
      setSel(l.id)
      dragRef.current = { kind: 'label', id: l.id, sx: e.clientX, sy: e.clientY, orig: [{ x: l.x, y: l.y }] }
    }
  }

  const onRegionDown = (e: React.MouseEvent, r: WmRegion) => {
    e.stopPropagation()
    if (tool === 'erase') {
      setData((d) => ({ ...d, regions: d.regions.filter((x) => x.id !== r.id) }))
      touch()
      return
    }
    if (tool === 'select') {
      setSel(r.id)
      dragRef.current = { kind: 'region', id: r.id, sx: e.clientX, sy: e.clientY, orig: r.points }
    }
  }

  const onRoadClick = (e: React.MouseEvent, id: string) => {
    e.stopPropagation()
    if (tool === 'erase') {
      setData((d) => ({ ...d, roads: d.roads.filter((r) => r.id !== id) }))
      touch()
    }
  }

  const zoomBy = (f: number) => {
    const el = wrapRef.current
    if (!el) return
    const r = el.getBoundingClientRect()
    zoomAt(r.width / 2, r.height / 2, f)
  }

  const toggleLayer = (key: keyof WorldMapData['layers']) =>
    setData((d) => ({ ...d, layers: { ...d.layers, [key]: !d.layers[key] } }))

  const exportPng = () => {
    const el = wrapRef.current?.querySelector('svg')
    if (!el) return
    const clone = el.cloneNode(true) as SVGSVGElement
    clone.querySelectorAll('[data-noexport="1"]').forEach((n) => n.remove())
    clone.setAttribute('width', String(WM_W))
    clone.setAttribute('height', String(WM_H))
    const src = '<?xml version="1.0" encoding="UTF-8"?>' + new XMLSerializer().serializeToString(clone)
    const svgBlob = new Blob([src], { type: 'image/svg+xml;charset=utf-8' })
    const url = URL.createObjectURL(svgBlob)
    const img = new Image()
    img.onload = () => {
      const canvas = document.createElement('canvas')
      canvas.width = WM_W * 2
      canvas.height = WM_H * 2
      const ctx = canvas.getContext('2d')
      if (ctx) {
        ctx.fillStyle = '#f8f4ea'
        ctx.fillRect(0, 0, canvas.width, canvas.height)
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
        const a = document.createElement('a')
        a.href = canvas.toDataURL('image/png')
        a.download = `${safeName(bookName)}-map.png`
        a.click()
      }
      URL.revokeObjectURL(url)
    }
    img.src = url
  }

  const saveNow = async () => {
    const res = await saveWorldMap(bookId, dataRef.current)
    if (res.ok) {
      setDirty(false)
      setSavedAt(true)
      setMsg(t('wmSaved'))
    } else {
      setMsg(t('wmMinPoints'))
    }
  }

  const terr = useMemo(() => {
    const raw = data.terrain && data.terrain.length === TERRAIN_COLS * TERRAIN_ROWS
      ? data.terrain
      : '0'.repeat(TERRAIN_COLS * TERRAIN_ROWS)
    return raw
  }, [data.terrain])


  const runs = useMemo(() => {
    const out: { col: number; row: number; cx: number; cy: number; points: string; code: number }[] = []
    for (let row = 0; row < TERRAIN_ROWS; row += 1) {
      for (let col = 0; col < TERRAIN_COLS; col += 1) {
        const code = Number(terr[row * TERRAIN_COLS + col])
        if (code <= 0) continue
        const c = hexCenter(col, row)
        out.push({ col, row, cx: c.x, cy: c.y, points: hexPoints(c.x, c.y), code })
      }
    }
    return out
  }, [terr])

  const doGen = () => {
    if (!genArm) {
      setGenArm(true)
      return
    }
    setGenArm(false)
    const next = generateTerrain(seed, sea, mount)
    setData((d) => ({ ...d, terrain: next }))
    touch()
  }

  const doClearTerrain = () => {
    if (!clearArm) {
      setClearArm(true)
      return
    }
    setClearArm(false)
    setData((d) => ({ ...d, terrain: '' }))
    touch()
  }


  const tools: { id: Tool; icon: React.ReactNode; label: string }[] = [
    { id: 'select', icon: <MousePointer2 size={15} />, label: 'wmToolSelect' },
    { id: 'terrain', icon: <Mountain size={15} />, label: 'wmToolTerrain' },
    { id: 'region', icon: <Hexagon size={15} />, label: 'wmToolRegion' },
    { id: 'label', icon: <MapPin size={15} />, label: 'wmToolLabel' },
    { id: 'road', icon: <Route size={15} />, label: 'wmToolRoad' },
    { id: 'erase', icon: <Eraser size={15} />, label: 'wmToolErase' },
  ]

  const layerKeys: { key: keyof WorldMapData['layers']; label: string }[] = [
    { key: 'regions', label: 'wmLayerRegions' },
    { key: 'roads', label: 'wmLayerRoads' },
    { key: 'labels', label: 'wmLayerLabels' },
    { key: 'grid', label: 'wmLayerGrid' },
    { key: 'names', label: 'wmLayerNames' },
    { key: 'terrain', label: 'wmLayerTerrain' },
  ]
  const editingRegion = editing?.kind === 'region' ? data.regions.find((r) => r.id === editing.id) ?? null : null
  const editingLabel = editing?.kind === 'label' ? data.labels.find((l) => l.id === editing.id) ?? null : null
  const empty = data.regions.length === 0 && data.labels.length === 0


  const body = (
    <div className={fullscreen ? 'flex flex-col h-full w-full p-3 space-y-2 overflow-auto' : 'space-y-2'} data-world-map="1">
      <div className="card p-2 flex flex-wrap items-center gap-1.5">
        {tools.map((tl) => (
          <button
            key={tl.id}
            type="button"
            className="mini-btn"
            title={t(tl.label as never)}
            onClick={() => {
              setTool(tl.id)
              if (tl.id !== 'road') setRoadFrom(null)
            }}
            style={tool === tl.id ? { background: 'var(--gold)', color: '#fff' } : undefined}
          >
            {tl.icon}
          </button>
        ))}
        <span className="tb-sep" />
        {WM_PALETTE.map((c) => (
          <button
            key={c}
            type="button"
            title={c}
            onClick={() => setColor(c)}
            style={{
              width: 16,
              height: 16,
              borderRadius: 4,
              background: c,
              border: color === c ? '2px solid var(--ink)' : '1px solid var(--line)',
            }}
          />
        ))}
        <span className="tb-sep" />
        <button
          type="button"
          className="chip-btn"
          title={t('wmDashed')}
          onClick={() => setDashed(!dashed)}
          style={dashed ? { background: 'var(--gold)', color: '#fff' } : undefined}
        >
          <Route size={13} />
        </button>
        <span className="tb-sep" />
        {layerKeys.map((lk) => (
          <label key={lk.key} className="text-xs flex items-center gap-1 cursor-pointer">
            <input type="checkbox" checked={data.layers[lk.key]} onChange={() => toggleLayer(lk.key)} />
            {t(lk.label as never)}
          </label>
        ))}
        <span className="flex-1" />
        {fullscreen && (
          <button type="button" className="mini-btn" title={t('wmFit')} onClick={fit}>
            <Expand size={14} />
          </button>
        )}
        <button type="button" className="mini-btn" onClick={() => zoomBy(1 / 1.2)}>
          <Minus size={14} />
        </button>
        <button type="button" className="mini-btn" onClick={() => zoomBy(1.2)}>
          <Plus size={14} />
        </button>
        <button type="button" className="mini-btn" title={t('wmExport')} onClick={exportPng}>
          PNG
        </button>
        <button
          type="button"
          className="mini-btn"
          title={t('wmFullscreen')}
          onClick={() => setFullscreen(true)}
          data-wm-fullscreen="1"
          style={fullscreen ? { display: 'none' } : undefined}
        >
          <Maximize2 size={14} />
        </button>
        <button
          type="button"
          className="mini-btn"
          title={t('wmExitFullscreen')}
          onClick={() => setFullscreen(false)}
          data-wm-exit-fullscreen="1"
          style={fullscreen ? undefined : { display: 'none' }}
        >
          <Minimize2 size={14} />
        </button>
        <button type="button" className="btn btn-primary btn-sm" onClick={saveNow} disabled={!dirty}>
          <Save size={13} /> {t('wmSave')}
        </button>
        {dirty && <span className="text-xs" style={{ color: 'var(--soft)' }}>●</span>}
        {savedAt && !dirty && <span className="text-xs" style={{ color: 'var(--soft)' }}>{t('wmSaved')}</span>}
      </div>
      <div className="card p-2 flex flex-wrap items-center gap-1.5" data-terrain-panel="1">
        {TERRAIN_DEFS.slice(1).map((def, i) => (
          <button
            key={def.nameKey}
            type="button"
            className="chip text-xs flex items-center gap-1"
            title={t(def.nameKey as never)}
            onClick={() => {
              setBiome(i + 1)
              setTool('terrain')
            }}
            style={biome === i + 1 ? { outline: '2px solid var(--ink)' } : undefined}
          >
            <i style={{ width: 12, height: 12, borderRadius: 3, background: def.color, display: 'inline-block' }} />
            {t(def.nameKey as never)}
          </button>
        ))}
        <button
          type="button"
          className="chip text-xs"
          onClick={() => {
            setBiome(0)
            setTool('terrain')
          }}
          style={biome === 0 ? { outline: '2px solid var(--ink)' } : undefined}
        >
          <Eraser size={12} />
        </button>
        <span className="tb-sep" />
        <span className="text-xs" style={{ color: 'var(--soft)' }}>{t('wmBrush')}</span>
        <button type="button" className="mini-btn" onClick={() => setBrush((b) => Math.max(1, b - 1))}>
          <Minus size={13} />
        </button>
        <span className="text-xs">{brush}</span>
        <button type="button" className="mini-btn" onClick={() => setBrush((b) => Math.min(3, b + 1))}>
          <Plus size={13} />
        </button>
        <span className="tb-sep" />
        <span className="text-xs" style={{ color: 'var(--soft)' }}>{t('wmSeed')}</span>
        <input
          type="number"
          className="input"
          style={{ width: 90 }}
          value={seed}
          onChange={(e) => setSeed(Number(e.target.value) || 0)}
        />
        <span className="text-xs" style={{ color: 'var(--soft)' }}>{t('wmSea')}</span>
        <input type="range" min={0} max={1} step={0.01} value={sea} onChange={(e) => setSea(Number(e.target.value))} />
        <span className="text-xs" style={{ color: 'var(--soft)' }}>{t('wmMount')}</span>
        <input type="range" min={0} max={1} step={0.01} value={mount} onChange={(e) => setMount(Number(e.target.value))} />
        <span className="tb-sep" />
        <button type="button" className="btn btn-ghost btn-sm" onClick={doGen}>
          {genArm ? t('wmGenArm') : t('wmGen')}
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={doClearTerrain}>
          {clearArm ? t('wmClearArm') : t('wmClearTerrain')}
        </button>
      </div>
      <div className="text-xs" style={{ color: 'var(--soft)' }}>{t('wmGenHint')}</div>
      {tool === 'region' && draft.length >= 3 && (
        <button type="button" className="btn btn-ghost btn-sm" onClick={closeRegion}>
          {t('wmCloseRegion')}
        </button>
      )}
      {msg && <div className="text-xs" style={{ color: '#8c3a2b' }}>{msg}</div>}

      <div
        ref={canvasRef}
        className="relative overflow-hidden card"
        style={{
          height: 520,
          cursor: tool === 'select' ? 'grab' : 'crosshair',
          backgroundColor: '#efe6d4',
          backgroundImage: data.layers.grid
            ? 'radial-gradient(circle, rgba(32,28,23,0.18) 1.2px, transparent 1.3px)'
            : 'none',
          backgroundSize: `${26 * data.view.zoom}px ${26 * data.view.zoom}px`,
          backgroundPosition: `${data.view.panX}px ${data.view.panY}px`,
        }}
        onMouseDown={onSurfaceDown}
        onClick={onSurfaceClick}
        onDoubleClick={closeRegion}
      >
        {empty && (
          <div
            className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm pointer-events-none"
            style={{ color: 'var(--soft)' }}
          >
            {t('wmEmpty')}
          </div>
        )}
        <svg width="100%" height="100%">
          <defs>
            <pattern id="wm-pat-waves" width="10" height="10" patternUnits="userSpaceOnUse">
              <path d="M0 6 Q2.5 3 5 6 T10 6" fill="none" stroke="#3f6a8c" strokeWidth="1.1" />
            </pattern>
            <pattern id="wm-pat-trees" width="10" height="10" patternUnits="userSpaceOnUse">
              <path d="M5 1 L8 8 L2 8 Z" fill="#3f6a45" opacity="0.85" />
            </pattern>
            <pattern id="wm-pat-peaks" width="10" height="10" patternUnits="userSpaceOnUse">
              <path d="M1 8 L5 2 L9 8" fill="none" stroke="#5c534b" strokeWidth="1.2" />
            </pattern>
            <pattern id="wm-pat-dots" width="10" height="10" patternUnits="userSpaceOnUse">
              <circle cx="3" cy="3" r="1" fill="#9a7f45" />
              <circle cx="8" cy="7" r="1" fill="#9a7f45" />
            </pattern>
            <pattern id="wm-pat-dashes" width="10" height="10" patternUnits="userSpaceOnUse">
              <path d="M1 5 H4 M6 8 H9" stroke="#8f7a2e" strokeWidth="1.2" />
            </pattern>
            <pattern id="wm-pat-snow" width="10" height="10" patternUnits="userSpaceOnUse">
              <path d="M5 2 V8 M2 5 H8" stroke="#8f979c" strokeWidth="1" />
            </pattern>
            <pattern id="wm-pat-reeds" width="10" height="10" patternUnits="userSpaceOnUse">
              <path d="M3 9 V4 M6 9 V5 M8 9 V6" stroke="#4f6247" strokeWidth="1.1" />
            </pattern>
          </defs>
          <g transform={`translate(${data.view.panX} ${data.view.panY}) scale(${data.view.zoom})`}>
            {data.layers.terrain &&
              runs.map((cell) => {
                const def = TERRAIN_DEFS[cell.code]
                return (
                  <g key={`t${cell.col}-${cell.row}`} data-noexport="0">
                    <polygon points={cell.points} fill={def.color} opacity={0.5} />
                    {def.pattern && (
                      <polygon points={cell.points} fill={`url(#wm-pat-${def.pattern})`} opacity={0.8} />
                    )}
                  </g>
                )
              })}
            {data.layers.regions &&
              data.regions.map((r) => (
                <polygon
                  key={r.id}
                  points={r.points.map((p) => `${p.x},${p.y}`).join(' ')}
                  fill={r.color}
                  fillOpacity={0.32}
                  stroke={r.color}
                  strokeWidth={sel === r.id ? 4 : 2}
                  onMouseDown={(e) => onRegionDown(e, r)}
                  onDoubleClick={(e) => {
                    e.stopPropagation()
                    setEditing({ kind: 'region', id: r.id })
                  }}
                  style={{ cursor: tool === 'select' ? 'move' : 'inherit' }}
                />
              ))}
            {data.layers.roads &&
              data.roads.map((rd) => {
                const a = labelById.get(rd.from)
                const b = labelById.get(rd.to)
                if (!a || !b) return null
                return (
                  <line
                    key={rd.id}
                    x1={a.x}
                    y1={a.y}
                    x2={b.x}
                    y2={b.y}
                    stroke="#6b5a3e"
                    strokeWidth={2}
                    strokeDasharray={rd.dashed ? '8 6' : undefined}
                    onClick={(e) => onRoadClick(e, rd.id)}
                    style={{ cursor: tool === 'erase' ? 'pointer' : 'inherit' }}
                  />
                )
              })}
            {data.layers.labels &&
              data.labels.map((l) => (
                <g
                  key={l.id}
                  onMouseDown={(e) => onLabelClick(e, l)}
                  onDoubleClick={(e) => {
                    e.stopPropagation()
                    if (l.locationId && onOpenLocation) onOpenLocation(l.locationId)
                    else setEditing({ kind: 'label', id: l.id })
                  }}
                  style={{ cursor: tool === 'select' ? 'move' : 'pointer' }}
                >
                  <circle
                    cx={l.x}
                    cy={l.y}
                    r={sel === l.id || roadFrom === l.id ? 11 : 8}
                    fill={sel === l.id || roadFrom === l.id ? '#a9812f' : '#4c3d8f'}
                    stroke="#fff"
                    strokeWidth={2}
                  />
                  {data.layers.names && l.name && (
                    <text x={l.x + 13} y={l.y + 4} fontSize={13} fill="#241f19" style={{ userSelect: 'none' }}>
                      {l.name}
                    </text>
                  )}
                </g>
              ))}
            {tool === 'region' && draft.length > 0 && (
              <g data-noexport="1">
                <polyline
                  points={draft.map((p) => `${p.x},${p.y}`).join(' ')}
                  fill="none"
                  stroke={color}
                  strokeWidth={2}
                  strokeDasharray="6 5"
                />
                {draft.map((p, i) => (
                  <circle key={i} cx={p.x} cy={p.y} r={5} fill={color} stroke="#fff" strokeWidth={1.5} />
                ))}
              </g>
            )}
          </g>
        </svg>
      </div>

      {editingRegion && (
        <div className="card p-3 space-y-2">
          <div className="text-xs font-semibold">{t('wmRegionName')}</div>
          <input
            className="input"
            value={editingRegion.name}
            onChange={(e) => {
              const v = e.target.value
              const rid = editingRegion.id
              setData((d) => ({ ...d, regions: d.regions.map((r) => (r.id === rid ? { ...r, name: v } : r)) }))
              touch()
            }}
          />
          <div className="flex gap-1.5">
            {WM_PALETTE.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => {
                  const rid = editingRegion.id
                  setData((d) => ({ ...d, regions: d.regions.map((r) => (r.id === rid ? { ...r, color: c } : r)) }))
                  touch()
                }}
                style={{
                  width: 18,
                  height: 18,
                  borderRadius: 4,
                  background: c,
                  border: editingRegion.color === c ? '2px solid var(--ink)' : '1px solid var(--line)',
                }}
              />
            ))}
          </div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(null)}>
            OK
          </button>
        </div>
      )}

      {editingLabel && (
        <div className="card p-3 space-y-2">
          <div className="text-xs font-semibold">{t('wmLabelName')}</div>
          <input
            className="input"
            value={editingLabel.name}
            onChange={(e) => {
              const v = e.target.value
              const lid = editingLabel.id
              setData((d) => ({ ...d, labels: d.labels.map((l) => (l.id === lid ? { ...l, name: v } : l)) }))
              touch()
            }}
          />
          <div className="text-xs font-semibold">{t('wmLinkLocation')}</div>
          <select
            className="input"
            value={editingLabel.locationId ?? ''}
            onChange={(e) => {
              const v = e.target.value || null
              const lid = editingLabel.id
              setData((d) => ({ ...d, labels: d.labels.map((l) => (l.id === lid ? { ...l, locationId: v } : l)) }))
              touch()
            }}
          >
            <option value="">{t('wmNoLocation')}</option>
            {locations.map((loc) => (
              <option key={loc.id} value={loc.id}>
                {loc.name}
              </option>
            ))}
          </select>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(null)}>
            OK
          </button>
        </div>
      )}
    </div>
  )

  if (!fullscreen) return body
  return createPortal(
    <div
      className="fixed inset-0 flex flex-col"
      style={{ zIndex: 40, background: 'var(--paper)' }}
      data-wm-fullscreen-wrap="1"
    >
      <div className="flex-1 min-h-0 flex flex-col">{body}</div>
    </div>,
    document.body,
  )
}
