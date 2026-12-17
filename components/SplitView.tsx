'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Maximize2, Minimize2, X, Search } from 'lucide-react'
import { useLang } from '@/lib/useLang'
import {
  clampRatio,
  modeForWidth,
  splitKey,
  restoreSplit,
  serializeSplit,
  type PaneKind,
  type PaneRef,
  type SplitState,
} from '@/lib/splitView'

type Props = {
  bookId: string
  /** Текущий контент активной вкладки (левая колонка; сжимается при активном сплите). */
  children: React.ReactNode
  /** Заголовок левой колонки (имя вкладки) — для компактных табов. */
  leftLabel?: string
  renderPane: (ref: PaneRef) => React.ReactNode
  picker: {
    chapters: { id: string; name: string }[]
    scenes: { id: string; name: string }[]
    notes: { id: string; name: string }[]
    characters: { id: string; name: string }[]
  }
  /** Управляемый флаг пикера (кнопка «+» / кнопка сплита в тулбаре). */
  pickerOpen?: boolean
  onPickerOpenChange?: (v: boolean) => void
  /** Поднятое в провайдер состояние сплита (lift): если задано, используется вместо локального. */
  activeProp?: boolean
  onActiveChange?: (a: boolean) => void
  right?: PaneRef | null
  onRightChange?: (r: PaneRef | null) => void
}

/**
 * Инлайн-сплит рабочей зоны: при !active рендерит children на всю ширину;
 * при active — flex-row [children (ratio), divider, правая панель].
 * Закрытие (× / повторная кнопка / Esc) возвращает children на всю ширину.
 */
export default function SplitView({
  bookId,
  children,
  leftLabel,
  renderPane,
  picker,
  pickerOpen: pickerOpenProp,
  onPickerOpenChange,
  activeProp,
  onActiveChange,
  right: rightProp,
  onRightChange,
}: Props) {
  const { t } = useLang()
  const [state, setState] = useState<SplitState>(() => {
    try {
      return restoreSplit(localStorage.getItem(splitKey(bookId)))
    } catch {
      return restoreSplit(null)
    }
  })
  // Поднятое состояние (если провайдер его передал) — иначе локальное.
  const right: PaneRef | null = rightProp !== undefined ? rightProp : state.right
  const active: boolean = activeProp !== undefined ? activeProp : state.active
  const setRight = useCallback(
    (r: PaneRef | null) => {
      if (onRightChange) onRightChange(r)
      setState((s) => ({ ...s, right: r }))
    },
    [onRightChange],
  )
  const setActive = useCallback(
    (a: boolean) => {
      if (onActiveChange) onActiveChange(a)
      setState((s) => ({ ...s, active: a }))
    },
    [onActiveChange],
  )
  const syncedState: SplitState =
    rightProp !== undefined || activeProp !== undefined
      ? { ...state, right, active }
      : state
  const [maximized, setMaximized] = useState<'left' | 'right' | null>(null)
  const [pickerTab, setPickerTab] = useState<PaneKind>('scene')
  const [query, setQuery] = useState('')
  const containerRef = useRef<HTMLDivElement | null>(null)
  // Оптимистично — ряд; корректировка после замера реальной ширины контейнера (modeForWidth).
  const [mode, setMode] = useState<'row' | 'tabs'>('row')
  const compact = mode === 'tabs'
  const [activeTab, setActiveTab] = useState<'left' | 'right'>('left')

  useEffect(() => {
    try {
      localStorage.setItem(splitKey(bookId), serializeSplit(syncedState))
    } catch {
      /* ignore */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, rightProp, activeProp, bookId])

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const apply = (w: number) => {
      if (w <= 0) return
      setMode(modeForWidth(w))
    }
    apply(el.clientWidth)
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect?.width ?? el.clientWidth
      apply(w)
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const setRatio = useCallback((r: number) => {
    setState((s) => ({ ...s, ratio: clampRatio(r) }))
  }, [])

  /** Закрытие сплита целиком: контент вкладки возвращается на всю ширину. */
  const closeSplit = useCallback(() => {
    setRight(null)
    setActive(false)
    setMaximized(null)
    setActiveTab('left')
  }, [setRight, setActive])

  const setPickerOpen = useCallback(
    (v: boolean) => {
      if (onPickerOpenChange) onPickerOpenChange(v)
    },
    [onPickerOpenChange],
  )

  // Esc: пикер закрывается первым; при активном сплите без модалок — закрывает сплит.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (pickerOpenProp) {
        setPickerOpen(false)
        return
      }
      if (active && !document.querySelector('[role="dialog"]')) {
        closeSplit()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [pickerOpenProp, active, closeSplit, setPickerOpen])

  const pick = (ref: PaneRef) => {
    setRight(ref)
    setActive(true)
    setPickerOpen(false)
  }

  const startDrag = useCallback(
    (e: React.PointerEvent) => {
      const el = containerRef.current
      if (!el || compact) return
      e.preventDefault()
      ;(e.target as HTMLElement).setPointerCapture(e.pointerId)
      let raf = 0
      const onMove = (ev: PointerEvent) => {
        const rect = el.getBoundingClientRect()
        const ratio = clampRatio((ev.clientX - rect.left) / rect.width)
        if (raf) cancelAnimationFrame(raf)
        raf = requestAnimationFrame(() => {
          el.style.setProperty('--split-ratio', String(ratio))
        })
      }
      const onUp = (ev: PointerEvent) => {
        const rect = el.getBoundingClientRect()
        setRatio((ev.clientX - rect.left) / rect.width)
        ;(e.target as HTMLElement).releasePointerCapture(e.pointerId)
        window.removeEventListener('pointermove', onMove)
        window.removeEventListener('pointerup', onUp)
      }
      window.addEventListener('pointermove', onMove)
      window.addEventListener('pointerup', onUp)
    },
    [compact, setRatio],
  )

  const onSeparatorKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowLeft') setRatio(state.ratio - 0.02)
    else if (e.key === 'ArrowRight') setRatio(state.ratio + 0.02)
    else if (e.key === 'Home') setRatio(0.2)
    else if (e.key === 'End') setRatio(0.8)
  }

  const leftRatio = maximized === 'right' ? 0 : maximized === 'left' ? 1 : state.ratio
  const rightRatio = 1 - leftRatio
  const listOf = (ref: PaneRef) => {
    if (ref.kind === 'chapter') return picker.chapters
    if (ref.kind === 'scene') return picker.scenes
    if (ref.kind === 'note') return picker.notes
    return picker.characters
  }
  const nameOf = (ref: PaneRef) => listOf(ref).find((x) => x.id === ref.id)?.name ?? ref.id
  const kindLabel = (ref: PaneRef) =>
    t(
      ref.kind === 'chapter'
        ? 'splitChapters'
        : ref.kind === 'scene'
          ? 'splitScenes'
          : ref.kind === 'note'
            ? 'splitNotes'
            : 'splitCharacters',
    )
  const tabLabel = (k: PaneKind) =>
    t(k === 'chapter' ? 'splitChapters' : k === 'scene' ? 'splitScenes' : k === 'note' ? 'splitNotes' : 'splitCharacters')

  const header = (ref: PaneRef, side: 'left' | 'right') => (
    <div className="flex items-center justify-between gap-2 px-3 py-2" style={{ borderBottom: '1px solid var(--line)' }}>
      <div className="flex items-center gap-2 min-w-0">
        <span className="chip">{kindLabel(ref)}</span>
        <span className="text-sm font-bold truncate">{nameOf(ref)}</span>
      </div>
      <div className="flex items-center gap-1">
        <button
          type="button"
          className="mini-btn"
          title={maximized === side ? t('splitRestore') : t('splitMax')}
          onClick={() => setMaximized((m) => (m === side ? null : side))}
        >
          {maximized === side ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
        </button>
        <button
          type="button"
          className="mini-btn"
          title={t('splitClose')}
          aria-label={t('splitClose')}
          onClick={closeSplit}
          data-split-close="1"
        >
          <X size={14} />
        </button>
      </div>
    </div>
  )

  if (!active) {
    return <div ref={containerRef} data-split-inline="1" data-split-row="1">{children}</div>
  }

  return (
    <div
      ref={containerRef}
      style={{ display: 'flex', flexDirection: compact ? 'column' : 'row', alignItems: 'stretch', position: 'relative', minWidth: 0 }}
      data-split-inline="1"
      data-split-view="1"
      data-split-row={compact ? undefined : '1'}
    >
      {compact && (
        <div className="flex gap-1.5 px-3 py-2" style={{ borderBottom: '1px solid var(--line)' }} role="tablist" data-split-tabs="1">
          <button type="button" role="tab" aria-selected={activeTab === 'left'} className={`chip ${activeTab === 'left' ? 'chip-btn-active' : ''}`} onClick={() => setActiveTab('left')}>
            {leftLabel ?? t('splitTabLeft')}
          </button>
          <button type="button" role="tab" aria-selected={activeTab === 'right'} className={`chip ${activeTab === 'right' ? 'chip-btn-active' : ''}`} onClick={() => setActiveTab('right')}>
            {right ? kindLabel(right) : t('splitTabRight')}
          </button>
        </div>
      )}
      <div
        style={{
          flex: compact ? undefined : `0 0 ${(leftRatio * 100).toFixed(1)}%`,
          minWidth: 0,
          display: compact ? (activeTab === 'left' ? 'flex' : 'none') : maximized === 'right' ? 'none' : 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
        data-split-pane="left"
      >
        <div style={{ flex: 1, overflow: 'auto', minHeight: 0, minWidth: 0 }}>{children}</div>
      </div>
      {!compact && (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-valuenow={Math.round(leftRatio * 100)}
          tabIndex={0}
          onPointerDown={startDrag}
          onDoubleClick={() => setRatio(0.5)}
          onKeyDown={onSeparatorKey}
          style={{ flex: '0 0 6px', cursor: 'col-resize', background: 'var(--line)' }}
          data-split-separator="1"
        />
      )}
      <div
        style={{
          flex: compact ? undefined : `0 0 ${(rightRatio * 100).toFixed(1)}%`,
          minWidth: 0,
          display: compact ? (activeTab === 'right' ? 'flex' : 'none') : maximized === 'left' ? 'none' : 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          borderLeft: compact ? undefined : '1px solid var(--line)',
        }}
        data-split-pane="right"
      >
        {right ? header(right, 'right') : (
          <div className="flex items-center justify-between gap-2 px-3 py-2" style={{ borderBottom: '1px solid var(--line)' }}>
            <span className="text-sm font-bold truncate">{t('splitOpen')}</span>
            <button type="button" className="mini-btn" title={t('splitClose')} aria-label={t('splitClose')} onClick={closeSplit} data-split-close="1">
              <X size={14} />
            </button>
          </div>
        )}
        {right ? (
          <div style={{ flex: 1, overflow: 'auto', minHeight: 0, minWidth: 0 }}>{renderPane(right)}</div>
        ) : (
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 0, padding: 12 }}>
            <button
              type="button"
              className="btn btn-ghost"
              style={{ fontSize: 28, width: 56, height: 56, borderRadius: 12 }}
              title={t('splitPick')}
              aria-label={t('splitPick')}
              onClick={() => setPickerOpen(true)}
              data-split-add="1"
            >
              +
            </button>
            <div className="text-xs text-center" style={{ color: 'var(--soft)' }} data-split-empty="1">
              {t('splitEmpty')}
            </div>
          </div>
        )}
      </div>

      {pickerOpenProp &&
        createPortal(
          <div className="fixed inset-0 flex items-center justify-center p-6" style={{ background: 'rgba(20,17,14,.45)', zIndex: 370 }} onClick={() => setPickerOpen(false)}>
            <div className="card p-5 w-full max-w-md flex flex-col gap-3" onClick={(e) => e.stopPropagation()} data-split-picker="1">
              <div className="font-bold">{t('splitPick')}</div>
              <div className="flex gap-1.5 flex-wrap">
                {(['chapter', 'scene', 'note', 'character'] as PaneKind[]).map((k) => (
                  <button key={k} type="button" className={`chip ${pickerTab === k ? 'chip-btn-active' : ''}`} onClick={() => setPickerTab(k)} data-split-tab={k}>
                    {tabLabel(k)}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <Search size={13} style={{ color: 'var(--soft)' }} />
                <input className="input w-full" placeholder={t('splitSearch')} value={query} onChange={(e) => setQuery(e.target.value)} />
              </div>
              <div className="flex flex-col gap-1 max-h-72 overflow-auto">
                {picker[pickerTab === 'chapter' ? 'chapters' : pickerTab === 'scene' ? 'scenes' : pickerTab === 'note' ? 'notes' : 'characters']
                  .filter((x) => x.name.toLowerCase().includes(query.toLowerCase()))
                  .map((x) => (
                    <button key={x.id} type="button" className="text-left text-sm py-1.5 px-2 hover:opacity-80" style={{ borderBottom: '1px solid var(--line)' }} onClick={() => pick({ kind: pickerTab, id: x.id })}>
                      {x.name}
                    </button>
                  ))}
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  )
}
