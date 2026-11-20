'use client'

import { useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useRouter } from 'next/navigation'
import { ArrowDown, ArrowUp, Clapperboard, Pin, X } from 'lucide-react'
import { useLang } from '@/lib/useLang'
import {
  createIdeaNote,
  deleteIdeaNote,
  getChapterOptions,
  mergeIdeasToScene,
  updateIdeaNote,
} from '@/lib/actions'

export type IdeaNoteRow = { id: string; text: string; x: number; y: number; color: string }

const COLORS = [
  '#F9E79F',
  '#F5C6B8',
  '#C8E6C9',
  '#D7C4EC',
  '#AEDCF0',
  '#F0B7CE',
  '#E5D4B4',
  '#C4CEDB',
]

const autoGrow = (el: HTMLTextAreaElement | null) => {
  if (!el) return
  el.style.height = 'auto'
  el.style.height = el.scrollHeight + 'px'
}

export default function IdeaBoard({
  notes: initial,
  books = [],
}: {
  notes: IdeaNoteRow[]
  books?: { id: string; title: string }[]
}) {
  const { t } = useLang()
  const router = useRouter()
  const [notes, setNotes] = useState<IdeaNoteRow[]>(initial)
  const [modal, setModal] = useState<{ x: number; y: number } | null>(null)
  const [modalText, setModalText] = useState('')
  const [modalColor, setModalColor] = useState(COLORS[0])
  const [picked, setPicked] = useState<string[]>([])
  const [mergeOpen, setMergeOpen] = useState(false)
  const [mergeBook, setMergeBook] = useState(books[0]?.id ?? '')
  const [mergeChapters, setMergeChapters] = useState<{ id: string; title: string }[]>([])
  const [mergeChapter, setMergeChapter] = useState('')
  const [mergeTitle, setMergeTitle] = useState('')
  const [mergeOrder, setMergeOrder] = useState<string[]>([])
  const [deleteAfter, setDeleteAfter] = useState(true)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const boardRef = useRef<HTMLDivElement | null>(null)
  const dragRef = useRef<{ id: string; dx: number; dy: number } | null>(null)

  const openMerge = async () => {
    setMsg(null)
    setMergeOrder(picked)
    setMergeOpen(true)
    if (mergeBook) {
      const list = await getChapterOptions(mergeBook)
      setMergeChapters(list.map((c) => ({ id: c.id, title: c.title })))
      setMergeChapter(list[0]?.id ?? '')
    }
  }

  const changeBook = async (bookId: string) => {
    setMergeBook(bookId)
    const list = await getChapterOptions(bookId)
    setMergeChapters(list.map((c) => ({ id: c.id, title: c.title })))
    setMergeChapter(list[0]?.id ?? '')
  }

  const moveInOrder = (i: number, dir: -1 | 1) => {
    const to = i + dir
    if (to < 0 || to >= mergeOrder.length) return
    setMergeOrder((prev) => {
      const next = [...prev]
      const [cur] = next.splice(i, 1)
      next.splice(to, 0, cur)
      return next
    })
  }

  const confirmMerge = async () => {
    if (!mergeChapter || !mergeTitle.trim() || mergeOrder.length === 0) return
    setBusy(true)
    const res = await mergeIdeasToScene(mergeBook, mergeChapter, mergeTitle.trim(), mergeOrder, deleteAfter)
    setBusy(false)
    if (res.ok) {
      if (deleteAfter) setNotes((cur) => cur.filter((n) => !mergeOrder.includes(n.id)))
      setPicked([])
      setMergeOpen(false)
      setMsg(t('msDone'))
      router.refresh()
    } else {
      setMsg(t('ibPh'))
    }
  }

  const openModal = (e: React.MouseEvent) => {
    const board = boardRef.current
    if (!board) return
    const r = board.getBoundingClientRect()
    const x = Math.max(0, Math.round(e.clientX - r.left - 95))
    const y = Math.max(0, Math.round(e.clientY - r.top - 16))
    setModalText('')
    setModalColor(COLORS[0])
    setModal({ x, y })
  }

  const pinNote = async () => {
    if (!modal) return
    const text = modalText.trim()
    if (!text) return
    const created = await createIdeaNote(modal.x, modal.y, text, modalColor)
    setNotes((cur) => [
      ...cur,
      { id: created.id, text: created.text, x: created.x, y: created.y, color: created.color },
    ])
    setModal(null)
  }

  const onDown = (id: string) => (e: React.PointerEvent) => {
    const board = boardRef.current
    const note = notes.find((n) => n.id === id)
    if (!board || !note) return
    const r = board.getBoundingClientRect()
    dragRef.current = { id, dx: e.clientX - r.left - note.x, dy: e.clientY - r.top - note.y }
    ;(e.currentTarget as Element).setPointerCapture?.(e.pointerId)
  }

  const onMove = (e: React.PointerEvent) => {
    const d = dragRef.current
    const board = boardRef.current
    if (!d || !board) return
    const r = board.getBoundingClientRect()
    const nx = Math.max(0, Math.min(r.width - 190, e.clientX - r.left - d.dx))
    const ny = Math.max(0, Math.min(r.height - 60, e.clientY - r.top - d.dy))
    setNotes((cur) => cur.map((n) => (n.id === d.id ? { ...n, x: Math.round(nx), y: Math.round(ny) } : n)))
  }

  const onUp = (id: string) => () => {
    const d = dragRef.current
    dragRef.current = null
    if (!d) return
    const n = notes.find((x) => x.id === id)
    if (n) void updateIdeaNote(id, { x: n.x, y: n.y })
  }

  return (
    <>
      <div ref={boardRef} className="idea-board" onDoubleClick={openModal} onPointerMove={onMove}>
        {notes.map((n, i) => (
          <div
            key={n.id}
            className="idea-note"
            style={{ left: n.x, top: n.y, background: n.color || COLORS[i % COLORS.length] }}
            onPointerDown={onDown(n.id)}
            onPointerUp={onUp(n.id)}
          >
            <Pin className="idea-pin" size={20} fill="#8c3a2b" stroke="#5a2519" strokeWidth={1} />
            <input
              type="checkbox"
              className="idea-pick"
              checked={picked.includes(n.id)}
              onPointerDown={(e) => e.stopPropagation()}
              onChange={(e) =>
                setPicked((cur) => (e.target.checked ? [...cur, n.id] : cur.filter((x) => x !== n.id)))
              }
            />
            <button
              type="button"
              className="mini-btn idea-del"
              title={t('chDelete')}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={async () => {
                await deleteIdeaNote(n.id)
                setNotes((cur) => cur.filter((x) => x.id !== n.id))
              }}
            >
              <X size={11} />
            </button>
            <textarea
              ref={autoGrow}
              defaultValue={n.text}
              placeholder={t('ibPh')}
              onInput={(e) => autoGrow(e.currentTarget)}
              onPointerDown={(e) => e.stopPropagation()}
              onBlur={(e) => {
                if (e.target.value !== n.text) void updateIdeaNote(n.id, { text: e.target.value })
              }}
            />
          </div>
        ))}
      </div>
      {picked.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 mt-2" data-ideas-panel="1">
          <span className="chip text-xs">{t('msSelected', { n: String(picked.length) })}</span>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => void openMerge()} data-ms-to-scene="1">
            <Clapperboard size={13} /> {t('msToScene')}
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPicked([])}>
            {t('msClearSel')}
          </button>
          {msg && <span className="text-xs" style={{ color: 'var(--soft)' }}>{msg}</span>}
        </div>
      )}
      {mergeOpen &&
        createPortal(
          <div
            className="fixed inset-0 flex items-center justify-center p-6"
            style={{ background: 'rgba(20, 17, 14, 0.45)', zIndex: 360 }}
            onClick={() => setMergeOpen(false)}
          >
            <div
              className="card p-5 w-full max-w-lg space-y-3"
              style={{ maxHeight: '86vh', overflowY: 'auto' }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="font-bold">{t('msToScene')}</div>
              <label className="text-xs" style={{ color: 'var(--soft)' }}>{t('msChapter')}</label>
              <select
                className="input"
                value={mergeBook}
                onChange={(e) => void changeBook(e.target.value)}
              >
                {books.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.title}
                  </option>
                ))}
              </select>
              <select className="input" value={mergeChapter} onChange={(e) => setMergeChapter(e.target.value)}>
                {mergeChapters.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>
              <label className="text-xs" style={{ color: 'var(--soft)' }}>{t('msTitle')}</label>
              <input className="input" value={mergeTitle} onChange={(e) => setMergeTitle(e.target.value)} />
              <div className="text-xs" style={{ color: 'var(--soft)' }}>{t('msOrder')}</div>
              <div className="space-y-1">
                {mergeOrder.map((id, i) => (
                  <div key={id} className="flex items-center gap-1.5 text-xs">
                    <span className="flex-1 truncate">{notes.find((n) => n.id === id)?.text?.slice(0, 60) ?? id}</span>
                    <button type="button" className="mini-btn" onClick={() => moveInOrder(i, -1)}>
                      <ArrowUp size={13} />
                    </button>
                    <button type="button" className="mini-btn" onClick={() => moveInOrder(i, 1)}>
                      <ArrowDown size={13} />
                    </button>
                  </div>
                ))}
              </div>
              <label className="text-xs flex items-center gap-1.5">
                <input type="checkbox" checked={deleteAfter} onChange={(e) => setDeleteAfter(e.target.checked)} />
                {t('msDeleteAfter')}
              </label>
              <div className="flex justify-end gap-2">
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setMergeOpen(false)}>
                  {t('msCancel')}
                </button>
                <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => void confirmMerge()}>
                  {t('msConfirm')}
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}

      {modal &&
        createPortal(
          <div
            className="fixed inset-0 flex items-center justify-center p-6"
            style={{ background: 'rgba(20, 17, 14, 0.35)', zIndex: 210 }}
            onClick={() => setModal(null)}
          >
            <div className="card p-5 w-full max-w-sm space-y-3" onClick={(e) => e.stopPropagation()}>
              <div className="font-bold">{t('ibNew')}</div>
              <textarea
                autoFocus
                className="idea-modal-ta"
                style={{ background: modalColor, border: 'none', resize: 'none', color: '#201c17' }}
                rows={3}
                placeholder={t('ibPh')}
                value={modalText}
                onChange={(e) => setModalText(e.target.value)}
                onInput={(e) => autoGrow(e.currentTarget)}
              />
              <div>
                <div className="field-label">{t('cbColor')}</div>
                <div className="flex flex-wrap gap-2">
                  {COLORS.map((cHex) => (
                    <button
                      key={cHex}
                      type="button"
                      className={`note-swatch ${modalColor === cHex ? 'note-swatch-active' : ''}`}
                      style={{ background: cHex }}
                      onClick={() => setModalColor(cHex)}
                    />
                  ))}
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setModal(null)}>
                  {t('ibCancel')}
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={!modalText.trim()}
                  onClick={() => void pinNote()}
                >
                  <Pin size={13} /> {t('ibPin')}
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  )
}
