'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Box,
  Building2,
  Flag,
  Globe2,
  Home,
  Landmark,
  Map as MapIcon,
  MapPin,
  Maximize2,
  Minus,
  Plus,
  Search,
} from 'lucide-react'
import LocationModal, { type LocationModalItem } from './LocationModal'
import {
  GRAPH_NODE_H,
  GRAPH_NODE_W,
  elbowPath,
  tidyTreeLayout,
} from '@/lib/locationGraph'
import { LOCATION_TYPE_I18N_KEY, parseLocationType } from '@/lib/locationTypes'
import { useLang } from '@/lib/useLang'
import type { StrKey } from '@/lib/i18n'

export type LocationGraphItem = LocationModalItem

const TYPE_ICON: Record<string, typeof MapPin> = {
  world: Globe2,
  continent: Globe2,
  country: Flag,
  state: Flag,
  region: MapIcon,
  city: MapPin,
  town: MapPin,
  village: MapPin,
  district: MapIcon,
  landmark: Landmark,
  building: Building2,
  room: Home,
  other: Box,
}

/** Схема локаций tech-tree: вертикальное ветвление, соединители elbow, pan/zoom, сворачивание и модалка узла. */
export default function LocationGraph({
  bookId,
  locations,
}: {
  bookId: string
  locations: LocationGraphItem[]
}) {
  const { t } = useLang()
  const [collapsed, setCollapsed] = useState<string[]>([])
  const [hoverId, setHoverId] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [modalId, setModalId] = useState<string | null>(null)
  const [pan, setPan] = useState({ x: 24, y: 24 })
  const [zoom, setZoom] = useState(1)

  const containerRef = useRef<HTMLDivElement | null>(null)
  const dragRef = useRef<{ startX: number; startY: number; panX: number; panY: number } | null>(null)

  // Сворачивание поддеревьев per-node: persist localStorage per-book (чтение асинхронно, без eslint set-state-in-effect).
  useEffect(() => {
    queueMicrotask(() => {
      try {
        const raw = localStorage.getItem(`wv-loc-graph-collapsed:${bookId}`)
        if (raw) {
          const parsed = JSON.parse(raw)
          if (Array.isArray(parsed)) setCollapsed(parsed.filter((x): x is string => typeof x === 'string'))
        }
      } catch {
        /* ignore */
      }
    })
  }, [bookId])

  // Зум колёсиком мыши (нативный listener с passive:false, чтобы страница не прокручивалась под курсором).
  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const factor = e.deltaY < 0 ? 1.08 : 1 / 1.08
      setZoom((z) => Math.min(2.5, Math.max(0.3, Number((z * factor).toFixed(3)))))
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [locations.length])

  const layout = useMemo(() => tidyTreeLayout(locations, collapsed), [locations, collapsed])
  const nodeById = useMemo(() => new Map(layout.nodes.map((n) => [n.id, n])), [layout])

  // Путь к корню (все предки + сам узел) и рёбра этого пути для подсветки на hover.
  const activePath = useMemo(() => {
    const nodesSet = new Set<string>()
    const edgesSet = new Set<string>()
    if (!hoverId || !nodeById.has(hoverId)) return { nodes: nodesSet, edges: edgesSet }
    const parentByChild = new Map<string, string>()
    for (const e of layout.edges) parentByChild.set(e.to, e.from)
    let cur: string | undefined = hoverId
    while (cur && !nodesSet.has(cur)) {
      nodesSet.add(cur)
      const parent: string | undefined = parentByChild.get(cur)
      if (parent) {
        edgesSet.add(`${parent}->${cur}`)
        cur = parent
      } else {
        cur = undefined
      }
    }
    return { nodes: nodesSet, edges: edgesSet }
  }, [hoverId, layout.edges, nodeById])

  const toggleCollapse = (id: string) => {
    const next = collapsed.includes(id) ? collapsed.filter((x) => x !== id) : [...collapsed, id]
    setCollapsed(next)
    try {
      localStorage.setItem(`wv-loc-graph-collapsed:${bookId}`, JSON.stringify(next))
    } catch {
      /* ignore */
    }
  }

  const fitView = () => {
    const el = containerRef.current
    if (!el) return
    const w = el.clientWidth || 800
    const h = el.clientHeight || 520
    const scale = Math.min(1.2, Math.max(0.3, Math.min(w / (layout.width + 60), h / (layout.height + 60))))
    setZoom(Number(scale.toFixed(3)))
    setPan({ x: Math.max(12, Math.round((w - layout.width * scale) / 2)), y: 20 })
  }

  const modalLocation = modalId ? locations.find((l) => l.id === modalId) ?? null : null
  const q = query.trim().toLowerCase()

  return (
    <div className="card p-3 space-y-2" data-location-graph="1">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="flex items-center gap-2 text-xs" style={{ color: 'var(--soft)' }}>
          <Search size={14} />
          <input
            type="text"
            className="input"
            style={{ width: 200, height: 32, fontSize: 13, padding: '0 8px' }}
            placeholder={t('locationGraphSearch')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            data-location-graph-search="1"
          />
        </label>
        <div className="flex items-center gap-2">
          <span className="text-xs" style={{ color: 'var(--soft)' }} data-location-graph-counts={`${layout.nodes.length}:${layout.edges.length}`}>
            {layout.nodes.length} / {layout.edges.length}
          </span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={fitView} title={t('locationFit')} data-location-fit="1">
            <Maximize2 size={14} /> {t('locationFit')}
          </button>
        </div>
      </div>
      {locations.length === 0 ? (
        <div className="card p-10 text-center text-sm" style={{ color: 'var(--soft)' }} data-location-graph-empty="1">
          {t('pgLocsEmpty')}
        </div>
      ) : (
        <div
          ref={containerRef}
          className="relative overflow-hidden rounded-lg"
          style={{ height: 540, background: 'var(--paper)', border: '1px solid var(--line)', touchAction: 'none', cursor: 'grab' }}
          onPointerDown={(e) => {
            const target = e.target as HTMLElement
            if (target.closest('[data-location-graph-node]') || target.closest('button') || target.closest('input')) return
            dragRef.current = { startX: e.clientX, startY: e.clientY, panX: pan.x, panY: pan.y }
            e.currentTarget.setPointerCapture(e.pointerId)
          }}
          onPointerMove={(e) => {
            const d = dragRef.current
            if (!d) return
            setPan({ x: d.panX + (e.clientX - d.startX), y: d.panY + (e.clientY - d.startY) })
          }}
          onPointerUp={() => {
            dragRef.current = null
          }}
          onPointerCancel={() => {
            dragRef.current = null
          }}
          data-location-pan-zoom={`${pan.x},${pan.y}:${zoom}`}
        >
          <div
            style={{
              position: 'relative',
              width: layout.width,
              height: layout.height,
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
              transformOrigin: '0 0',
            }}
          >
            {/* SVG-слой ортогональных elbow-соединителей (ink цвета темы; активный путь — accent). */}
            <svg
              width={layout.width}
              height={layout.height}
              style={{ position: 'absolute', left: 0, top: 0, zIndex: 0, overflow: 'visible', pointerEvents: 'none' }}
            >
              {layout.edges.map((edge) => {
                const from = nodeById.get(edge.from)
                const to = nodeById.get(edge.to)
                if (!from || !to) return null
                const active = activePath.edges.has(`${edge.from}->${edge.to}`)
                return (
                  <path
                    key={`${edge.from}->${edge.to}`}
                    d={elbowPath(from.x, from.y + GRAPH_NODE_H / 2, to.x, to.y - GRAPH_NODE_H / 2)}
                    fill="none"
                    stroke={active ? 'var(--accent)' : 'var(--ink)'}
                    strokeOpacity={active ? 1 : hoverId ? 0.3 : 0.65}
                    strokeWidth={active ? 2.6 : 1.8}
                    strokeLinecap="round"
                    data-location-edge={`${edge.from}->${edge.to}`}
                    data-edge-active={active ? '1' : '0'}
                  />
                )
              })}
            </svg>
            {layout.nodes.map((n) => {
              const typeKey = parseLocationType(n.type)
              const Icon = TYPE_ICON[typeKey] ?? MapPin
              const isCollapsed = collapsed.includes(n.id)
              const onPath = activePath.nodes.has(n.id)
              const match = q ? n.name.toLowerCase().includes(q) : false
              const isFaded = (hoverId !== null && !onPath) || (q !== '' && !match)
              return (
                <div
                  key={n.id}
                  data-location-graph-node={n.id}
                  data-node-depth={n.depth}
                  data-location-type={typeKey}
                  onMouseEnter={() => setHoverId(n.id)}
                  onMouseLeave={() => setHoverId((cur) => (cur === n.id ? null : cur))}
                  onClick={() => setModalId(n.id)}
                  className="card"
                  style={{
                    position: 'absolute',
                    left: n.x - GRAPH_NODE_W / 2,
                    top: n.y - GRAPH_NODE_H / 2,
                    width: GRAPH_NODE_W,
                    height: GRAPH_NODE_H,
                    zIndex: isCollapsed ? 2 : 1,
                    padding: '8px 10px',
                    cursor: 'pointer',
                    opacity: isFaded ? 0.55 : 1,
                    borderColor: match || onPath ? 'var(--accent)' : undefined,
                    borderWidth: match || onPath ? 2 : 1,
                    boxShadow: onPath ? '0 6px 18px rgba(0,0,0,.14)' : undefined,
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                  }}
                >
                  <div className="flex items-start gap-2 min-w-0">
                    <span className="w-6 h-6 rounded flex items-center justify-center shrink-0" style={{ background: 'var(--soft-bg)', color: 'var(--accent)' }}>
                      <Icon size={14} />
                    </span>
                    <span className="font-semibold text-xs leading-snug line-clamp-2" title={n.name} style={{ wordBreak: 'break-word' }}>
                      {n.name}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[10px] truncate" style={{ color: 'var(--soft)' }}>
                      {t(LOCATION_TYPE_I18N_KEY[typeKey] as StrKey)}
                    </span>
                    <span className="flex items-center gap-1">
                      {n.childrenCount > 0 && (
                        <span className="chip text-[10px]" data-children-count={n.childrenCount}>{n.childrenCount}</span>
                      )}
                      {n.childrenCount > 0 && (
                        <button
                          type="button"
                          className="mini-btn"
                          style={{ width: 22, height: 22, padding: 0 }}
                          title={t('locationCollapseSubtree')}
                          onClick={(e) => {
                            e.stopPropagation()
                            toggleCollapse(n.id)
                          }}
                          data-location-collapse-node={n.id}
                        >
                          {isCollapsed ? <Plus size={12} /> : <Minus size={12} />}
                        </button>
                      )}
                    </span>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {modalLocation && (
        <LocationModal location={modalLocation} locations={locations} onClose={() => setModalId(null)} />
      )}
    </div>
  )
}

