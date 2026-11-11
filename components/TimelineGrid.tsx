'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowDown } from 'lucide-react'
import { useLang } from '@/lib/useLang'
import type { StorylineRow } from '@/lib/actions'
import { reorderBeats } from '@/lib/actions'

const CELL_W = 220

export default function TimelineGrid({
  line,
  color,
  onOpenBeat,
}: {
  line: StorylineRow
  color: string
  onOpenBeat: (beatId: string) => void
}) {
  const wrapRef = useRef<HTMLDivElement | null>(null)
  const { t } = useLang()
  const [width, setWidth] = useState(0)
  const [order, setOrder] = useState<string[]>(() => line.beats.map((b) => b.id))
  const [dragId, setDragId] = useState<string | null>(null)
  const [overId, setOverId] = useState<string | null>(null)

  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const measure = () => setWidth(el.clientWidth || 0)
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const byId = useMemo(() => new Map(line.beats.map((b) => [b.id, b])), [line.beats])
  const ids = order.filter((id) => byId.has(id))
  const cols = Math.max(2, Math.floor((width || CELL_W * 3) / CELL_W))
  const rows: string[][] = []
  for (let i = 0; i < ids.length; i += cols) rows.push(ids.slice(i, i + cols))

  const drop = async (targetId: string) => {
    const src = dragId
    setDragId(null)
    setOverId(null)
    if (!src || src === targetId) return
    const next = ids.filter((id) => id !== src)
    const at = next.indexOf(targetId)
    if (at < 0) return
    next.splice(at, 0, src)
    setOrder(next)
    await reorderBeats(line.id, next)
  }

  const dropEnd = async () => {
    const src = dragId
    setDragId(null)
    setOverId(null)
    if (!src) return
    const next = [...ids.filter((id) => id !== src), src]
    setOrder(next)
    await reorderBeats(line.id, next)
  }

  if (ids.length === 0) return null

  return (
    <div ref={wrapRef} className="space-y-2" data-timeline-grid="1">
      {rows.map((row, ri) => (
        <div key={ri} className="space-y-1">
          <div className="flex flex-wrap items-stretch gap-1.5">
            {row.map((bid, ci) => {
              const b = byId.get(bid)!
              const index = ids.indexOf(bid) + 1
              return (
                <div key={bid} className="flex items-center gap-1.5" style={{ minWidth: 0 }}>
                  {ci > 0 && (
                    <span
                      aria-hidden
                      style={{ width: 14, height: 2, background: color, borderRadius: 2, opacity: 0.55 }}
                    />
                  )}
                  <div
                    draggable
                    onDragStart={() => setDragId(bid)}
                    onDragEnd={() => {
                      setDragId(null)
                      setOverId(null)
                    }}
                    onDragOver={(e) => {
                      e.preventDefault()
                      if (overId !== bid) setOverId(bid)
                    }}
                    onDragLeave={() => setOverId((v) => (v === bid ? null : v))}
                    onDrop={(e) => {
                      e.preventDefault()
                      void drop(bid)
                    }}
                    onClick={() => onOpenBeat(bid)}
                    className="chip flex items-center gap-1.5"
                    style={{
                      cursor: 'grab',
                      maxWidth: CELL_W - 30,
                      outline: overId === bid && dragId && dragId !== bid ? `2px dashed ${color}` : 'none',
                      opacity: dragId === bid ? 0.5 : 1,
                    }}
                    title={b.title || b.summary || ''}
                  >
                    <span
                      style={{
                        width: 8,
                        height: 8,
                        borderRadius: 999,
                        background: color,
                        flex: '0 0 auto',
                      }}
                    />
                    <span style={{ color: 'var(--soft)', fontSize: 11 }}>{index}</span>
                    <span className="truncate">{b.title || '—'}</span>
                  </div>
                </div>
              )
            })}
          </div>
          {ri < rows.length - 1 && (
            <div className="flex items-center gap-1" style={{ paddingLeft: 6, color }}>
              <ArrowDown size={13} />
              <span style={{ width: 1, height: 10, background: color, opacity: 0.5 }} />
            </div>
          )}
        </div>
      ))}
      <div
        data-end-slot="1"
        title={t('ptDragHint')}
        onDragOver={(e) => {
          e.preventDefault()
          if (overId !== '__end__') setOverId('__end__')
        }}
        onDragLeave={() => setOverId((v) => (v === '__end__' ? null : v))}
        onDrop={(e) => {
          e.preventDefault()
          void dropEnd()
        }}
        className="chip flex items-center justify-center"
        style={{
          width: 28,
          height: 26,
          borderStyle: 'dashed',
          color: 'var(--soft)',
          outline: overId === '__end__' && dragId ? `2px dashed ${color}` : 'none',
          opacity: dragId ? 1 : 0.55,
        }}
      >
        +
      </div>
      <div className="text-xs" style={{ color: 'var(--soft)' }} data-timeline-hint="1">
        {t('ptDragHint')}
      </div>
    </div>
  )
}
