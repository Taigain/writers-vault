'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Check, Pencil, Pin, Plus, Trash2 } from 'lucide-react'
import { useLang } from '@/lib/useLang'
import { createBoardNote, deleteNote, saveNoteOrder, setNoteDone, setNotePinned } from '@/lib/actions'
import type { NoteRow } from '@/lib/actions'
import { noteColor, noteRotation, pinColor, reorderIds, sortNotes, type NoteSortMode } from '@/lib/notesBoard'

const PAPER_BG: Record<string, string> = {
  pink: '#f8ccd3',
  yellow: '#f8e69b',
  blue: '#c8e1f4',
  green: '#cfeabf',
}

const PIN_HEX: Record<string, string> = {
  red: '#c9302c',
  teal: '#1f7a80',
  gray: '#7a746c',
}

const KIND_KEYS = {
  char: 'ntKindChar',
  loc: 'ntKindLoc',
  event: 'ntKindEvent',
  plot: 'ntKindPlot',
  other: 'ntKindOther',
} as const

type FilterMode = 'all' | 'pinned' | 'done'

type PendingDelete = { note: NoteRow; timer: number }

/** Процедурный пробковый тайл: canvas 96×96 с зерном корки → data URL (без сети/ассетов). */
function makeCorkTileUrl(): string | null {
  try {
    const c = document.createElement('canvas')
    c.width = 96
    c.height = 96
    const ctx = c.getContext('2d')
    if (!ctx) return null
    ctx.fillStyle = '#bd9466'
    ctx.fillRect(0, 0, 96, 96)
    let s = 0x9e3779b9
    const rnd = () => {
      s ^= s << 13
      s ^= s >>> 17
      s ^= s << 5
      return ((s >>> 0) % 10000) / 10000
    }
    const tones = ['#a97d4f', '#cda477', '#986d42', '#d6b186', '#b08558']
    for (let i = 0; i < 1500; i++) {
      ctx.fillStyle = tones[Math.floor(rnd() * tones.length)]
      ctx.globalAlpha = 0.35 + rnd() * 0.5
      const r = 0.6 + rnd() * 2.1
      ctx.beginPath()
      ctx.arc(rnd() * 96, rnd() * 96, r, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalAlpha = 1
    return c.toDataURL()
  } catch {
    return null
  }
}

export default function NotesBoard({
  bookId,
  notes,
  onOpenNote,
  onCreated,
}: {
  bookId: string
  notes: NoteRow[]
  onOpenNote: (note: NoteRow) => void
  onCreated?: (note: NoteRow) => void
}) {
  const { t, lang } = useLang()
  const router = useRouter()
  const [sortMode, setSortMode] = useState<NoteSortMode>('upnext')
  const [filter, setFilter] = useState<FilterMode>('all')
  const [query, setQuery] = useState('')
  const [orderMap, setOrderMap] = useState<Record<string, number>>({})
  const [pinMap, setPinMap] = useState<Record<string, boolean>>({})
  const [doneMap, setDoneMap] = useState<Record<string, boolean>>({})
  const [hiddenIds, setHiddenIds] = useState<Record<string, boolean>>({})
  const [undoNote, setUndoNote] = useState<NoteRow | null>(null)
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const [busyNew, setBusyNew] = useState(false)

  const corkBgRef = useRef<HTMLDivElement | null>(null)
  const dragRef = useRef<{ id: string; startX: number; startY: number; active: boolean } | null>(null)
  const pendingDelRef = useRef<PendingDelete | null>(null)
  const saveTimerRef = useRef<number | null>(null)

  // Пробковый тайл — императивно на фоне контейнера (без лишнего state/рендера).
  useEffect(() => {
    const el = corkBgRef.current
    if (!el) return
    const url = makeCorkTileUrl()
    if (url) {
      el.style.backgroundImage = `url("${url}")`
      el.style.backgroundRepeat = 'repeat'
    }
  }, [])

  const withOverrides = useMemo(() => {
    return notes
      .filter((n) => !hiddenIds[n.id])
      .map((n) => ({
        ...n,
        order: orderMap[n.id] !== undefined ? orderMap[n.id] : n.order,
        pinned: pinMap[n.id] !== undefined ? pinMap[n.id] : n.pinned,
        done: doneMap[n.id] !== undefined ? doneMap[n.id] : n.done,
      }))
  }, [notes, orderMap, pinMap, doneMap, hiddenIds])

  const sorted = useMemo(() => sortNotes(withOverrides, sortMode), [withOverrides, sortMode])
  const visible = useMemo(() => {
    return sorted.filter((n) => {
      if (filter === 'pinned' && !n.pinned) return false
      if (filter === 'done' && !n.done) return false
      if (query.trim() && !n.title.toLowerCase().includes(query.trim().toLowerCase())) return false
      return true
    })
  }, [sorted, filter, query])

  const visibleIds = useMemo(() => visible.map((n) => n.id), [visible])

  const persistOrderSoon = useCallback(
    (ids: string[]) => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current)
      saveTimerRef.current = window.setTimeout(() => {
        saveTimerRef.current = null
        void saveNoteOrder(ids).then(() => router.refresh())
      }, 350)
    },
    [router],
  )

  const visibleIdsRef = useRef<string[]>(visibleIds)
  const lastOrderIdsRef = useRef<string[]>(visibleIds)

  useEffect(() => {
    visibleIdsRef.current = visibleIds
  }, [visibleIds])

  // Pointer Events drag-to-reorder (мышь + touch): live preview порядка, persist с debounce.
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const d = dragRef.current
      if (!d) return
      if (!d.active) {
        if (Math.hypot(e.clientX - d.startX, e.clientY - d.startY) < 7) return
        d.active = true
        setDraggingId(d.id)
      }
      const el = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null
      const card = el?.closest ? (el.closest('[data-note-sticker]') as HTMLElement | null) : null
      const targetId = card?.getAttribute('data-note-sticker') ?? ''
      if (!targetId || targetId === d.id) return
      const cur = visibleIdsRef.current
      const next = reorderIds(cur, d.id, targetId)
      const key = next.join(',')
      if (key === lastOrderIdsRef.current.join(',')) return
      lastOrderIdsRef.current = next
      visibleIdsRef.current = next
      const map: Record<string, number> = {}
      next.forEach((id, idx) => {
        map[id] = idx
      })
      setOrderMap((prev) => ({ ...prev, ...map }))
      setSortMode('manual')
    }
    const onUp = () => {
      const d = dragRef.current
      if (!d) return
      dragRef.current = null
      setDraggingId(null)
      if (d.active) persistOrderSoon(lastOrderIdsRef.current)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
    }
  }, [persistOrderSoon])

  // Таймер Undo (5 с): по истечении окна удаление уходит в БД; размонтирование добивает отложенное.
  useEffect(() => {
    return () => {
      const p = pendingDelRef.current
      if (p) {
        window.clearTimeout(p.timer)
        pendingDelRef.current = null
        void deleteNote(p.note.id)
      }
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current)
    }
  }, [])

  const startDrag = (e: React.PointerEvent, id: string) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    const target = e.target as HTMLElement | null
    if (target && target.closest('button, input, label, a, select, textarea')) return
    dragRef.current = { id, startX: e.clientX, startY: e.clientY, active: false }
    lastOrderIdsRef.current = visibleIdsRef.current
  }

  const togglePin = async (n: NoteRow) => {
    const next = !n.pinned
    setPinMap((prev) => ({ ...prev, [n.id]: next }))
    await setNotePinned(n.id, next)
    router.refresh()
  }

  const toggleDone = async (n: NoteRow) => {
    const next = !n.done
    setDoneMap((prev) => ({ ...prev, [n.id]: next }))
    await setNoteDone(n.id, next)
    router.refresh()
  }

  const removeWithUndo = (n: NoteRow) => {
    const prevPending = pendingDelRef.current
    if (prevPending) {
      window.clearTimeout(prevPending.timer)
      void deleteNote(prevPending.note.id)
      pendingDelRef.current = null
    }
    setHiddenIds((prev) => ({ ...prev, [n.id]: true }))
    setUndoNote(n)
    const timer = window.setTimeout(() => {
      pendingDelRef.current = null
      setUndoNote((cur) => (cur?.id === n.id ? null : cur))
      void deleteNote(n.id)
    }, 5000)
    pendingDelRef.current = { note: n, timer }
  }

  const undoDelete = () => {
    const p = pendingDelRef.current
    if (!p) return
    window.clearTimeout(p.timer)
    pendingDelRef.current = null
    setHiddenIds((prev) => {
      const next = { ...prev }
      delete next[p.note.id]
      return next
    })
    setUndoNote(null)
  }

  const createSticker = async () => {
    setBusyNew(true)
    try {
      const row = await createBoardNote(bookId, '')
      router.refresh()
      if (onCreated) onCreated(row)
      else onOpenNote(row)
    } finally {
      setBusyNew(false)
    }
  }

  const kindLabel = (kind: string): string => {
    const key = (KIND_KEYS as Record<string, string>)[kind] ?? KIND_KEYS.other
    return t(key as Parameters<typeof t>[0])
  }

  const fmtDate = (iso: string): string => {
    try {
      return new Intl.DateTimeFormat(lang === 'ru' ? 'ru-RU' : 'en-GB', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(iso))
    } catch {
      return ''
    }
  }

  const pinnedCount = withOverrides.filter((n) => n.pinned).length
  const doneCount = withOverrides.filter((n) => n.done).length

  return (
    <div className="flex flex-col gap-3" data-notes-board="1">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-1.5" data-notes-filter-bar="1">
          <button type="button" className={`chip-btn ${filter === 'all' ? 'chip-btn-active' : ''}`} onClick={() => setFilter('all')} data-notes-filter="all">
            {t('notesBoardFilterAll')} ({withOverrides.length})
          </button>
          <button type="button" className={`chip-btn ${filter === 'pinned' ? 'chip-btn-active' : ''}`} onClick={() => setFilter('pinned')} data-notes-filter="pinned">
            <Pin size={12} /> {t('notesBoardFilterPinned')} ({pinnedCount})
          </button>
          <button type="button" className={`chip-btn ${filter === 'done' ? 'chip-btn-active' : ''}`} onClick={() => setFilter('done')} data-notes-filter="done">
            <Check size={12} /> {t('notesBoardFilterDone')} ({doneCount})
          </button>
        </div>
        <span className="flex-1" />
        <select
          className="input text-xs"
          style={{ width: 'auto', height: 30 }}
          value={sortMode}
          onChange={(e) => setSortMode(e.target.value as NoteSortMode)}
          data-notes-sort={sortMode}
          aria-label={t('notesBoardSortLabel')}
        >
          <option value="upnext">{t('notesBoardSortUpnext')}</option>
          <option value="title">{t('notesBoardSortTitle')}</option>
          <option value="manual">{t('notesBoardSortManual')}</option>
        </select>
        <input
          className="input text-xs"
          style={{ width: '11rem', height: 30 }}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('notesBoardSearchPh')}
          data-notes-search="1"
        />
        <button type="button" className="btn btn-primary btn-sm" disabled={busyNew} onClick={createSticker} data-notes-new="1">
          <Plus size={13} /> {t('notesBoardNew')}
        </button>
      </div>

      <div ref={corkBgRef} className="cork-board notes-cork-scroll" data-notes-cork="1">
        {visible.length === 0 ? (
          <div className="cork-empty-wrap">
            <div className="notes-paper notes-color-yellow notes-empty-card" data-notes-empty="1">
              <span className="notes-tape" aria-hidden="true" />
              <div className="notes-hand-title">{t('notesBoardEmptyTitle')}</div>
              <p className="text-xs mt-2 mb-4" style={{ color: '#3d3326' }}>
                {query || filter !== 'all' ? t('notesBoardEmptyFiltered') : t('notesBoardEmptyHint')}
              </p>
              <button type="button" className="btn btn-primary btn-sm" disabled={busyNew} onClick={createSticker}>
                <Plus size={13} /> {t('notesBoardNew')}
              </button>
            </div>
          </div>
        ) : (
          <div className="cork-grid" data-notes-grid="1">
            {visible.map((n) => {
              const c = noteColor(n.id, n.color)
              const rot = noteRotation(n.id)
              const pc = PIN_HEX[pinColor(n.id)]
              const isDragging = draggingId === n.id
              return (
                <article
                  key={n.id}
                  className={`notes-paper notes-color-${c} ${isDragging ? 'notes-sticker-dragging' : ''}`}
                  style={{
                    backgroundColor: PAPER_BG[c],
                    transform: isDragging ? `rotate(${rot}deg) scale(1.04)` : `rotate(${rot}deg)`,
                  }}
                  data-note-sticker={n.id}
                  data-note-pinned={n.pinned ? '1' : '0'}
                  data-note-done={n.done ? '1' : '0'}
                  onPointerDown={(e) => startDrag(e, n.id)}
                  onDoubleClick={() => onOpenNote(n)}
                >
                  <button
                    type="button"
                    className={`notes-pin-btn ${n.pinned ? 'notes-pin-active' : ''}`}
                    title={n.pinned ? t('notesBoardUnpin') : t('notesBoardPin')}
                    aria-label={n.pinned ? t('notesBoardUnpin') : t('notesBoardPin')}
                    onClick={(e) => {
                      e.stopPropagation()
                      void togglePin(n)
                    }}
                    data-note-pin-toggle={n.id}
                  >
                    <svg width={n.pinned ? 24 : 20} height={n.pinned ? 24 : 20} viewBox="0 0 24 24" aria-hidden="true">
                      <circle cx="12" cy="11" r="8.5" fill={pc} stroke="rgba(0,0,0,.3)" strokeWidth="1" />
                      <circle cx="9.5" cy="8.5" r="2.6" fill="rgba(255,255,255,.55)" />
                      <circle cx="12" cy="12" r="3.2" fill="rgba(0,0,0,.18)" />
                    </svg>
                  </button>
                  <div
                    className="notes-hand-title"
                    style={{ textDecoration: n.done ? 'line-through' : undefined, opacity: n.done ? 0.7 : 1 }}
                  >
                    {n.title || t('ntUntitled')}
                  </div>
                  {n.text && <div className="notes-body-text">{n.text}</div>}
                  <div className="flex items-center justify-between gap-2 mt-2 text-[10px]" style={{ color: '#5d5040' }}>
                    <span>{fmtDate(n.createdAt)}</span>
                    <span className="notes-kind-chip">{kindLabel(n.kind)}</span>
                  </div>
                  <div className="flex items-center justify-between gap-1 mt-2 pt-2 border-t" style={{ borderColor: 'rgba(60,45,25,.14)' }}>
                    <label className="flex items-center gap-1.5 text-[11px] cursor-pointer select-none" style={{ color: '#3d3326' }}>
                      <input type="checkbox" checked={n.done} onChange={() => void toggleDone(n)} data-note-done-checkbox={n.id} />
                      {t('ntDone')}
                    </label>
                    <div className="flex items-center gap-1">
                      <button type="button" className="mini-btn" title={t('notesBoardEdit')} onClick={() => onOpenNote(n)} data-note-edit={n.id}>
                        <Pencil size={11} />
                      </button>
                      <button type="button" className="mini-btn" title={t('ntDelete')} onClick={() => removeWithUndo(n)} data-note-remove={n.id}>
                        <Trash2 size={11} />
                      </button>
                    </div>
                  </div>
                </article>
              )
            })}
          </div>
        )}
        {undoNote && (
          <div className="notes-undo-toast" role="status" data-notes-undo-toast="1">
            <span className="text-xs flex-1 truncate">{t('notesBoardDeleted', { title: undoNote.title || t('ntUntitled') })}</span>
            <button type="button" className="btn btn-ghost btn-sm" onClick={undoDelete} data-notes-undo="1">
              {t('notesBoardUndo')}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}