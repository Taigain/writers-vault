'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import EntityHighlightLayer from './EntityHighlightLayer'
import { ANALYSIS_MENTIONS_ENABLED } from '@/lib/flags'
import {
  Save,
  PanelRight,
  Trash2,
  Bold,
  Italic,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Eye,
  EyeOff,
  ChevronRight,
  Eraser,
  Repeat,
  ArrowUp,
  ArrowDown,
  Check,
  Plus,
  AtSign,
  Hash,
  Expand,
  Minimize,
  Languages,
  SpellCheck,
  Quote,
  X,
  Clapperboard,
  Earth,
  ChevronDown,
  Image as ImageIcon,
  Superscript,
  UserPlus,
  MapPin,
} from 'lucide-react'
import RichPreview from './RichPreview'
import ExportButton from './ExportButton'
import SprintTriggerButton from './SprintTriggerButton'
import { useLang } from '@/lib/useLang'
import { checkPunctuation, type PunctIssue } from '@/lib/punct'
import RepeatsPanel from './RepeatsPanel'
import { checkGrammar } from '@/lib/grammar'
import { getQuoteStyle, normalizeQuotes } from '@/lib/quotes'
import type { StrKey } from '@/lib/i18n'
import {
  saveChapter,
  deleteChapter,
  moveChapter,
  moveBlock,
  setChapterAct,
  checkChapterExists,
  createEventFromMark,
  getDictGroups,
  type DictGroupRow,
  getDict,
  type DictRow,
  getSceneImages,
  type SceneImageRow,
  createFootnote,
  updateFootnote,
  deleteFootnote,
  getBookFootnotes,
  createCharacter,
  createLocation,
} from '@/lib/actions'
import { registerEditor, setEditorDirty, unregisterEditor } from '@/lib/autosave'
import type { DictMap } from '@/lib/dict'
import { applyDictFull } from '@/lib/dictzones'
import { HL_COLORS, scenesWouldNest } from '@/lib/scenes'
import WarnDialog from './WarnDialog'
import RefDock, { type RefKey } from './RefDock'
import ZoneMenu from './ZoneMenu'
import { usePremium } from './LicenseProvider'
import { useRouter } from 'next/navigation'
import { findZoneAt, zoneSpan, rezoneText, zoneOpenMarker, zoneCloseMarker, type ZoneKind } from '@/lib/zones'
import InsertImageDialog from './InsertImageDialog'

const wordsOf = (s: string) => (s.trim() ? s.trim().split(/\s+/).length : 0)
const SIZES = [14, 16, 18, 20, 24, 32]

export default function ChapterEditor({
  id,
  title,
  content,
  autoOpen,
  actNames,
  actName,
  bookId,
  blockIndex,
  blockTotal,
  actIndex,
  actTotal,
  highlight,
  focusPos,
  dict,
  analysisEntities,
  paneMode,
}: {
  id: string
  title: string
  content: string
  autoOpen?: boolean
  actNames: string[]
  actName: string | null
  bookId: string
  blockIndex?: number
  blockTotal?: number
  actIndex?: number
  actTotal?: number
  highlight?: string
  focusPos?: number
  dict?: DictMap
  analysisEntities?: { id: string; type: 'character' | 'location'; name: string; aliases: string[] }[]
  /** Режим панели split view: без zen и без перестановки глав. */
  paneMode?: boolean
}) {
  const { t, lang } = useLang()
  const [newActOpen, setNewActOpen] = useState(false)
  const inBlock = actName === null
  const upDisabled = inBlock ? (blockIndex ?? 0) <= 0 : (actIndex ?? 0) <= 0
  const downDisabled = inBlock
    ? (blockIndex ?? 0) >= (blockTotal ?? 1) - 1
    : (actIndex ?? 0) >= (actTotal ?? 1) - 1

  const [chTitle, setChTitle] = useState(title)
  const [c, setC] = useState(content)
  const [open, setOpen] = useState(Boolean(autoOpen) || (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('ch') === id))
  const [showPreview, setShowPreview] = useState(false)
  const [entitiesOn, setEntitiesOn] = useState(false)
  const taRef = useRef<HTMLTextAreaElement | null>(null)
  // Тумблер подсветки живёт в панели анализа (body[data-entities-highlight]). Слушаем его,
  // чтобы оверлей в редакторе включался/выключался синхронно с панелью.
  useEffect(() => {
    const read = () => setEntitiesOn(document.body.dataset.entitiesHighlight === '1')
    read()
    const obs = new MutationObserver(read)
    obs.observe(document.body, { attributes: true, attributeFilter: ['data-entities-highlight'] })
    return () => obs.disconnect()
  }, [])
  const rootRef = useRef<HTMLDivElement | null>(null)
  const zenRef = useRef<HTMLDivElement | null>(null)

  const [isDirty, setIsDirty] = useState(false)
  const [savedAt, setSavedAt] = useState<string | null>(null)
  const baseRef = useRef({ title, content })
  const liveRef = useRef({ dirty: false })
  const lastAutoRef = useRef(0)
  const saveRef = useRef<() => Promise<void>>(async () => {})
  const savingRef = useRef(false)
  const findRef = useRef<HTMLInputElement | null>(null)

  const [fnMap, setFnMap] = useState<Record<string, string>>({})
  const [fnEditId, setFnEditId] = useState<string | null>(null)
  const [fnDraft, setFnDraft] = useState('')
  const reloadFn = async () => setFnMap(await getBookFootnotes(bookId))
  useEffect(() => {
    void reloadFn()
  }, [bookId])
  const openFn = (fid: string) => {
    setFnDraft(fnMap[fid] ?? '')
    setFnEditId(fid)
  }
  const insertFootnote = async () => {
    const ta = taRef.current
    const nid = await createFootnote(id)
    if (!nid) return
    const token = '[fn:' + nid + ']'
    const rawEnd = ta?.selectionEnd ?? c.length
    const sel = ta ? ta.value.slice(ta.selectionStart ?? 0, rawEnd) : ''
    const s = rawEnd - (sel.length - sel.trimEnd().length)
    setC(c.slice(0, s) + token + c.slice(s))
    setFnMap((m) => ({ ...m, [nid]: '' }))
    setFnDraft('')
    setFnEditId(nid)
    requestAnimationFrame(() => {
      if (ta) {
        ta.focus()
        ta.setSelectionRange(s + token.length, s + token.length)
      }
    })
  }

  const { unlocked: zonesUnlocked } = usePremium('dictGroups')
  const [zoneGroups, setZoneGroups] = useState<DictGroupRow[]>([])
  const [zoneMenu, setZoneMenu] = useState(false)
  useEffect(() => {
    void getDictGroups(bookId).then(setZoneGroups)
  }, [bookId])

  const { unlocked: imgsUnlocked } = usePremium('inlineImages')
  const { unlocked: goalsUnlocked } = usePremium('goals')
  const [goalToasts, setGoalToasts] = useState<{ id: string; kind: string }[]>([])
  const toastSeen = useRef<Set<'day' | 'week' | 'month'>>(new Set())
  const pushToast = (kind: 'day' | 'week' | 'month') => {
    const id = kind + '-' + Date.now() + '-' + Math.random().toString(16).slice(2, 8)
    setGoalToasts((cur) => [...cur, { id, kind }])
    window.setTimeout(() => setGoalToasts((cur) => cur.filter((x) => x.id !== id)), 6000)
  }
  const [imgMap, setImgMap] = useState<Record<string, SceneImageRow>>({})
  const [imgOpen, setImgOpen] = useState(false)
  useEffect(() => {
    if (!imgsUnlocked) return
    void getSceneImages(bookId).then((rows) => {
      const m: Record<string, SceneImageRow> = {}
      for (const r of rows) m[r.id] = r
      setImgMap(m)
    })
  }, [bookId, imgsUnlocked])

  const [dictRows, setDictRows] = useState<DictRow[]>([])
  useEffect(() => {
    void getDict(bookId).then(setDictRows)
  }, [bookId])

  const router = useRouter()
  const applyZonePick = (p: ZoneKind) => {
    setZoneMenu(false)
    const ta = taRef.current
    if (!ta) return
    const from = ta.selectionStart ?? c.length
    const to = ta.selectionEnd ?? c.length
    const span = zoneSpan(c, from) ?? (to > from ? zoneSpan(c, to) : null)
    let next: string
    let selFrom: number
    let selTo: number
    if (span) {
      next = rezoneText(c, span, p)
      const d = zoneOpenMarker(p).length - span.openLen
      selFrom = from + d
      selTo = to + d
    } else if (to > from) {
      next = c.slice(0, from) + zoneOpenMarker(p) + c.slice(from, to) + zoneCloseMarker(p) + c.slice(to)
      selFrom = from + zoneOpenMarker(p).length
      selTo = to + zoneOpenMarker(p).length
    } else {
      next = c.slice(0, from) + zoneOpenMarker(p) + zoneCloseMarker(p) + c.slice(from)
      selFrom = from + zoneOpenMarker(p).length
      selTo = selFrom
    }
    setC(next)
    requestAnimationFrame(() => {
      ta.focus()
      ta.setSelectionRange(selFrom, selTo)
    })
  }

  const commonZoneToggle = () => {
    const ta = taRef.current
    if (!ta) return
    const s = ta.selectionStart ?? c.length
    const e = ta.selectionEnd ?? c.length
    const span = zoneSpan(c, s) ?? (e > s ? zoneSpan(c, e) : null)
    if (span && span.kind.type === 'common') {
      const next =
        c.slice(0, span.openAt) + c.slice(span.openAt + span.openLen, span.closeAt) + c.slice(span.closeAt + span.closeLen)
      setC(next)
      const d = span.openLen
      requestAnimationFrame(() => {
        ta.focus()
        ta.setSelectionRange(Math.max(0, s - d), Math.max(0, e - d))
      })
      return
    }
    if (span && span.kind.type === 'named') {
      applyZonePick({ type: 'common' })
      return
    }
    wrapPair('[lng]', '[/lng]')
  }

  const [selInfo, setSelInfo] = useState<{ w: number; c: number } | null>(null)

  /** Ручной выбор: выделенный текст → персонаж/место (trim, без кавычек/тире, штатные actions). */
  const selToEntity = async (kind: 'character' | 'location') => {
    const ta = taRef.current
    if (!ta) return
    const raw = ta.value.slice(ta.selectionStart ?? 0, ta.selectionEnd ?? 0)
    const name = raw
      .replace(/^[\s«»"„“”'‘’—–\-]+|[\s«»"„“”'‘’—–\-]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim()
    if (!name) return
    try {
      if (kind === 'character') await createCharacter(bookId, name, 'secondary')
      else await createLocation(bookId, name)
    } catch {
      /* ignore */
    }
  }


  const [caret, setCaret] = useState(0)
  const updateSel = () => {
  const ta = taRef.current
  if (!ta) return
  const s = ta.selectionStart ?? 0
  const e = ta.selectionEnd ?? 0
  setCaret(s)
  if (e <= s) {
  setSelInfo(null)
  return
  }
  const piece = ta.value.slice(s, e)
  setSelInfo({ w: wordsOf(piece), c: piece.length })
  }

  const saveNow = async () => {
    if (savingRef.current) return
    savingRef.current = true
    try {
      const exists = await checkChapterExists(id)
      if (!exists) {
        unregisterEditor(id)
        return
      }
      const res = await saveChapter(id, chTitle, c)
      setUnknownEvents(res?.unknownEvents ?? [])
      if (res?.stats?.justCompleted?.length && goalsUnlocked) {
        const fresh = res.stats.justCompleted.filter((p) => !toastSeen.current.has(p))
        for (const p of fresh) {
          toastSeen.current.add(p)
          pushToast(p)
        }
      }
      baseRef.current = { title: chTitle, content: c }
      lastAutoRef.current = Date.now()
      setIsDirty(false)
      setEditorDirty(id, false)
      setSavedAt(new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }))
    } finally {
      savingRef.current = false
    }
  }

  useEffect(() => {
    liveRef.current = { dirty: c !== baseRef.current.content || chTitle !== baseRef.current.title }
    saveRef.current = saveNow
  })

  useEffect(() => {
    const d = c !== baseRef.current.content || chTitle !== baseRef.current.title
    setIsDirty(d)
    setEditorDirty(id, d)
  }, [c, chTitle, id])

  useEffect(() => {
    registerEditor(id, () => saveRef.current())
    return () => unregisterEditor(id)
  }, [id])

  useEffect(() => {
    const iv = setInterval(() => {
      const sec = Number(localStorage.getItem('wv-autosave') ?? '60')
      if (!sec || sec <= 0) return
      if (!liveRef.current.dirty) return
      const now = Date.now()
      if (now - lastAutoRef.current < sec * 1000) return
      lastAutoRef.current = now
      void saveRef.current()
    }, 15000)
    return () => clearInterval(iv)
  }, [])

  const positions = useMemo(() => {
    const q = highlight?.trim() ?? ''
    if (q.length < 2) return [] as number[]
    const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi')
    const out: number[] = []
    let m: RegExpExecArray | null
    while ((m = re.exec(c)) !== null) {
      out.push(m.index)
      if (out.length > 200) break
    }
    return out
  }, [highlight, c])

  const [cur, setCur] = useState(0)

  const [refs, setRefs] = useState<RefKey[]>([])
  const openRef = (kind: 'char' | 'event', key: string) =>
    setRefs((cur) =>
      cur.some((r) => r.kind === kind && r.key === key) ? cur : [...cur, { kind, key }],
    )

  const reorderRefs = (fromKey: string, toKey: string) =>
    setRefs((curList) => {
      const from = curList.findIndex((r) => r.kind + ':' + r.key === fromKey)
      const to = curList.findIndex((r) => r.kind + ':' + r.key === toKey)
      if (from < 0 || to < 0 || from === to) return curList
      const next = [...curList]
      const [item] = next.splice(from, 1)
      next.splice(to, 0, item)
      return next
    })

  const scrollToPos = (ta: HTMLTextAreaElement, pos: number) => {
    const mirror = document.createElement('div')
    const cs = getComputedStyle(ta)
    mirror.style.position = 'absolute'
    mirror.style.visibility = 'hidden'
    mirror.style.left = '-9999px'
    mirror.style.width = ta.clientWidth + 'px'
    mirror.style.font = cs.font
    mirror.style.lineHeight = cs.lineHeight
    mirror.style.padding = cs.padding
    mirror.style.border = cs.border
    mirror.style.boxSizing = cs.boxSizing
    mirror.style.whiteSpace = 'pre-wrap'
    mirror.style.overflowWrap = 'break-word'
    mirror.textContent = ta.value.slice(0, pos)
    const marker = document.createElement('span')
    marker.textContent = ta.value.slice(pos, pos + 1)
    mirror.appendChild(marker)
    document.body.appendChild(mirror)
    const top = marker.offsetTop
    document.body.removeChild(mirror)
    ta.scrollTop = Math.max(0, top - ta.clientHeight / 2)
  }

  const jumpTo = (pos: number, len: number) => {
    const ta = taRef.current
    if (!ta) return
    ta.focus()
    ta.setSelectionRange(pos, pos + len)
    scrollToPos(ta, pos)
  }

  useEffect(() => {
    if (focusPos != null && focusPos >= 0) {
      const idx = positions.indexOf(focusPos)
      setCur(idx >= 0 ? idx : 0)
    }
  }, [focusPos, positions])

  useEffect(() => {
    if (autoOpen) {
      setOpen(true)
      setTimeout(() => {
        rootRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
        if (focusPos != null && focusPos >= 0) jumpTo(focusPos, highlight?.length ?? 0)
      }, 80)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoOpen, focusPos])

  const go = (d: number) => {
    if (positions.length === 0) return
    const n = (cur + d + positions.length) % positions.length
    setCur(n)
    jumpTo(positions[n], highlight?.trim().length ?? 0)
  }

  const [zen, setZen] = useState(false)

  const enterZen = () => {
    setZen(true)
    zenRef.current?.requestFullscreen?.().catch(() => {})
  }

  const exitZen = async () => {
    if (document.fullscreenElement) {
      try {
        await document.exitFullscreen()
      } catch {
        /* уже вне полноэкранного режима */
      }
    }
    setZen(false)
  }

  useEffect(() => {
    const onFs = () => {
      if (!document.fullscreenElement) setZen(false)
    }
    document.addEventListener('fullscreenchange', onFs)
    return () => document.removeEventListener('fullscreenchange', onFs)
  }, [])

  const [lq, setLq] = useState('')
  const [lcur, setLcur] = useState(0)

  const lpos = useMemo(() => {
    const q = lq.trim().toLowerCase()
    if (!q) return [] as number[]
    const out: number[] = []
    const low = c.toLowerCase()
    let i = low.indexOf(q)
    while (i !== -1 && out.length < 500) {
      out.push(i)
      i = low.indexOf(q, i + q.length)
    }
    return out
  }, [lq, c])

  useEffect(() => {
    setLcur(0)
  }, [lq])

  const step = (d: number) => {
    if (lpos.length === 0) return
    const n = (lcur + d + lpos.length) % lpos.length
    setLcur(n)
    jumpTo(lpos[n], lq.trim().length)
  }

  useEffect(() => {
    if (!zen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      const el = e.target as HTMLElement | null
      if (el && el.dataset && el.dataset.ls === '1') return
      void exitZen()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [zen])

  const restore = (ta: HTMLTextAreaElement, s: number, e: number, scroll: number) => {
    requestAnimationFrame(() => {
      ta.focus()
      ta.selectionStart = s
      ta.selectionEnd = e
      ta.scrollTop = scroll
    })
  }

  const applyWrap = (start: number, end: number, before: string, after: string) => {
    const ta = taRef.current
    const scroll = ta ? ta.scrollTop : 0
    const next = c.slice(0, start) + before + c.slice(start, end) + after + c.slice(end)
    setC(next)
    if (ta) restore(ta, start + before.length, end + before.length, scroll)
  }

  const starsBack = (pos: number) => {
    let k = 0
    while (pos - k - 1 >= 0 && c[pos - k - 1] === '*') k++
    return k
  }
  const starsFwd = (pos: number) => {
    let k = 0
    while (pos + k < c.length && c[pos + k] === '*') k++
    return k
  }

  const toggleWrap = (before: string, after: string) => {
    const ta = taRef.current
    if (!ta) return
    const scroll = ta.scrollTop
    const start = ta.selectionStart ?? c.length
    const end = ta.selectionEnd ?? c.length
    const single = before === '*'
    const outerMatch =
      start >= before.length &&
      end + after.length <= c.length &&
      c.slice(start - before.length, start) === before &&
      c.slice(end, end + after.length) === after
    const outerOk =
      outerMatch &&
      (!single ||
        ((starsBack(start) === 1 || starsBack(start) >= 3) &&
          (starsFwd(end) === 1 || starsFwd(end) >= 3)))
    if (outerOk) {
      const next =
        c.slice(0, start - before.length) + c.slice(start, end) + c.slice(end + after.length)
      setC(next)
      restore(ta, start - before.length, end - before.length, scroll)
      return
    }
    const innerMatch =
      end - start >= before.length + after.length &&
      c.slice(start, start + before.length) === before &&
      c.slice(end - after.length, end) === after
    const innerOk = innerMatch && (!single || (c[start + 1] !== ' ' && c[end - 2] !== ' '))
    if (innerOk) {
      const next =
        c.slice(0, start) + c.slice(start + before.length, end - after.length) + c.slice(end)
      setC(next)
      restore(ta, start, end - before.length - after.length, scroll)
      return
    }
    applyWrap(start, end, before, after)
  }

  const setSel = (s: number, e: number, scroll: number) => {
    const ta = taRef.current
    if (ta) restore(ta, s, e, scroll)
  }

  const applySize = (size: number) => {
    const ta = taRef.current
    if (!ta) return
    const scroll = ta.scrollTop
    const start = ta.selectionStart ?? c.length
    const end = ta.selectionEnd ?? c.length
    const CLOSE = '[/size]'
    const beforePart = c.slice(0, start)
    const mOpen = beforePart.match(/\[size=(\d+)\]$/)
    const afterPart = c.slice(end)
    if (mOpen && afterPart.startsWith(CLOSE)) {
      const curSize = parseInt(mOpen[1], 10)
      const openOld = mOpen[0].length
      if (curSize === size) {
        const next =
          beforePart.slice(0, beforePart.length - openOld) +
          c.slice(start, end) +
          afterPart.slice(CLOSE.length)
        setC(next)
        setSel(start - openOld, end - openOld, scroll)
      } else {
        const next =
          beforePart.slice(0, beforePart.length - openOld) +
          `[size=${size}]` +
          c.slice(start, end) +
          afterPart
        const delta = -openOld + `[size=${size}]`.length
        setC(next)
        setSel(start + delta, end + delta, scroll)
      }
      return
    }
    const selText = c.slice(start, end)
    const mIn = selText.match(/^\[size=(\d+)\]([\s\S]*?)\[\/size\]$/)
    if (mIn) {
      const curSize = parseInt(mIn[1], 10)
      const inner = mIn[2]
      if (curSize === size) {
        setC(c.slice(0, start) + inner + c.slice(end))
        setSel(start, start + inner.length, scroll)
      } else {
        setC(c.slice(0, start) + `[size=${size}]` + inner + CLOSE + c.slice(end))
        setSel(
          start + `[size=${size}]`.length,
          start + `[size=${size}]`.length + inner.length,
          scroll,
        )
      }
      return
    }
    applyWrap(start, end, `[size=${size}]`, CLOSE)
  }

  const clearFormatting = () => {
    const ta = taRef.current
    if (!ta) return
    const scroll = ta.scrollTop
    const start = ta.selectionStart ?? c.length
    const end = ta.selectionEnd ?? c.length
    if (end <= start) return
    let sel = c.slice(start, end)
    const original = sel
    sel = sel.replace(/\[size=\d+\]/g, '').replace(/\[\/size\]/g, '')
    for (let i = 0; i < 5; i++) {
      const next = sel.replace(/\*\*([\s\S]+?)\*\*/g, '$1')
      if (next === sel) break
      sel = next
    }
    for (let i = 0; i < 5; i++) {
      const next = sel.replace(/\*([\s\S]+?)\*/g, '$1')
      if (next === sel) break
      sel = next
    }
    sel = sel.replace(/^(\s*)\[(left|center|right)\]\s*/gim, '$1')
    if (sel === original) return
    setC(c.slice(0, start) + sel + c.slice(end))
    setSel(start, start + sel.length, scroll)
    sel = sel.replace(/\[lng\]/g, '').replace(/\[\/lng\]/g, '')
  }

  const setAlign = (align: 'left' | 'center' | 'right') => {
    const ta = taRef.current
    const scroll = ta ? ta.scrollTop : 0
    const s = ta?.selectionStart ?? 0
    const e = ta?.selectionEnd ?? s
    const MARK = /^\[(left|center|right)\]\s*/i
    const prefix = align === 'left' ? '' : `[${align}]`
    const lines: { start: number; end: number }[] = []
    let pos = 0
    for (const ln of c.split('\n')) {
      lines.push({ start: pos, end: pos + ln.length })
      pos += ln.length + 1
    }
    let newS = s
    let newE = e
    const nextLines = lines.map((L) => {
      const raw = c.slice(L.start, L.end)
      const touched = (e > L.start && s < L.end) || (s === e && s >= L.start && s <= L.end)
      if (!touched) return raw
      const stripped = raw.replace(MARK, '')
      const next = prefix + stripped
      const d = next.length - raw.length
      if (d !== 0) {
        if (L.start < s) newS += d
        if (L.start < e) newE += d
      }
      return next
    })
    const nextText = nextLines.join('\n')
    if (nextText === c) return
    setC(nextText)
    requestAnimationFrame(() => {
      if (!ta) return
      ta.focus()
      ta.selectionStart = Math.max(0, Math.min(newS, nextText.length))
      ta.selectionEnd = Math.max(0, Math.min(newE, nextText.length))
      ta.scrollTop = scroll
    })
  }

  const words = wordsOf(chTitle) + wordsOf(c)
  const chars = chTitle.length + c.length
  const zoneAt = findZoneAt(c, caret)
  const zoneSlug = zoneAt && zoneAt.kind.type === 'named' ? zoneAt.kind.slug : null
  const zoneGroup = zoneSlug ? (zoneGroups.find((x) => x.slug === zoneSlug) ?? null) : null
  const [punctOpen, setPunctOpen] = useState(false)
  const [repeatsOpen, setRepeatsOpen] = useState(false)
  const [repeatsText, setRepeatsText] = useState('')
  useEffect(() => {
    if (!repeatsOpen) return
    const id = window.setTimeout(() => setRepeatsText(c), 400)
    return () => window.clearTimeout(id)
  }, [repeatsOpen, c])
  const replaceRepeatDouble = (from: number, to: number) => {
    setC((prev) => {
      const start = from > 0 && prev[from - 1] === ' ' ? from - 1 : from
      return prev.slice(0, start) + prev.slice(to)
    })
    const pos = from > 0 && c[from - 1] === ' ' ? from - 1 : from
    const ta = taRef.current
    if (ta) {
      ta.focus()
      ta.setSelectionRange(pos, pos)
    }
  }
  const replaceRepeat = (from: number, to: number, replacement: string) => {
    setC((prev) => prev.slice(0, from) + replacement + prev.slice(to))
    const pos = from + replacement.length
    const ta = taRef.current
    if (ta) {
      ta.focus()
      ta.setSelectionRange(pos, pos)
    }
  }
  const [warnText, setWarnText] = useState<string | null>(null)
  const [unknownEvents, setUnknownEvents] = useState<string[]>([])
  const punctIssues = useMemo(
    () => (punctOpen ? [...checkPunctuation(c), ...checkGrammar(c)] : []),
    [punctOpen, c],
  )
  const fixIssue = (iss: PunctIssue) => {
    setC((prev) => prev.slice(0, iss.pos) + iss.fix + prev.slice(iss.pos + iss.len))
  }
  const fixAllPunct = () => {
    setC((prev) => {
      let out = prev
      const list = [...checkPunctuation(out), ...checkGrammar(out)].sort((a, b) => b.pos - a.pos)
      for (const iss of list) out = out.slice(0, iss.pos) + iss.fix + out.slice(iss.pos + iss.len)
      return out
    })
  }
  const applyQuotes = () => {
    const ta = taRef.current
    const style = getQuoteStyle()
    const s = ta?.selectionStart ?? 0
    const e = ta?.selectionEnd ?? 0
    if (e > s && ta) {
      const next = c.slice(0, s) + normalizeQuotes(c.slice(s, e), style) + c.slice(e)
      setC(next)
      restore(ta, s, e, ta.scrollTop)
    } else {
      setC(normalizeQuotes(c, style))
    }
  }

    const wrapEvent = () => {
    const ta = taRef.current
    if (!ta) return
    const s = ta.selectionStart ?? 0
    const e = ta.selectionEnd ?? 0
    if (e > s) {
      const sel = c.slice(s, e)
      if (sel.startsWith('[#') && sel.endsWith(']')) {
        const next = c.slice(0, s) + sel.slice(2, -1).replace(/_/g, ' ') + c.slice(e)
        setC(next)
        restore(ta, s, e - 3, ta.scrollTop)
        return
      }
      if (s >= 2 && e + 1 <= c.length && c.slice(s - 2, e + 1).startsWith('[#') && c.slice(s - 2, e + 1).endsWith(']')) {
        const next = c.slice(0, s - 2) + c.slice(s, e).replace(/_/g, ' ') + c.slice(e + 1)
        setC(next)
        restore(ta, s - 2, e - 2, ta.scrollTop)
        return
      }
      const rawSel = sel.trim()
      const next = c.slice(0, s) + '[#' + rawSel + ']' + c.slice(e)
      setC(next)
      restore(ta, s + 2, s + 2 + rawSel.length, ta.scrollTop)
      return
    }
    toggleWrap('[#', ']')
  }
  const wrapPair = (open: string, close: string) => {
    const ta = taRef.current
    if (!ta) return
    const s = ta.selectionStart ?? 0
    const e = ta.selectionEnd ?? 0
    const sel = c.slice(s, e)
    const outerOk =
      s >= open.length &&
      e + close.length <= c.length &&
      c.slice(s - open.length, s) === open &&
      c.slice(e, e + close.length) === close
    if (outerOk) {
      const next = c.slice(0, s - open.length) + sel + c.slice(e + close.length)
      setC(next)
      restore(ta, s - open.length, e - open.length, ta.scrollTop)
      return
    }
    const innerOk = sel.startsWith(open) && sel.endsWith(close) && sel.length >= open.length + close.length
    if (innerOk) {
      const next = c.slice(0, s) + sel.slice(open.length, sel.length - close.length) + c.slice(e)
      setC(next)
      restore(ta, s, e - open.length - close.length, ta.scrollTop)
      return
    }
    if (open === '[sc:]' && scenesWouldNest(c, s, e)) {
      setWarnText(t('scNestWarn'))
      return
    }
    const next = c.slice(0, s) + open + sel + close + c.slice(e)
    setC(next)
    restore(ta, s + open.length, e + open.length, ta.scrollTop)
  }

  return (
    <div className={`editor-shell ${refs.length > 0 && !zen && !paneMode ? 'with-dock' : ''} ${paneMode ? 'pane-mode' : ''}`}>
      <div className="acc min-w-0" ref={rootRef} data-chapter-row="1">
      <div
        role="button"
        tabIndex={0}
        className="acc-head acc-head-btn"
        onClick={() => setOpen(!open)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            setOpen(!open)
          }
        }}
      >
        <ChevronRight size={18} className={`acc-chev ${open ? 'acc-chev-open' : ''}`} />
        <span className="acc-title">{chTitle || t('chUntitled')}</span>
        <span className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            className="mini-btn"
            title={t('chMoveUp')}
            disabled={upDisabled}
            onClick={async () => {
              if (inBlock) await moveBlock(bookId, 'c:' + id, -1)
              else await moveChapter(id, -1)
            }}
          >
            <ArrowUp size={14} />
          </button>
          <button
            type="button"
            className="mini-btn"
            title={t('chMoveDown')}
            disabled={downDisabled}
            onClick={async () => {
              if (inBlock) await moveBlock(bookId, 'c:' + id, 1)
              else await moveChapter(id, 1)
            }}
          >
            <ArrowDown size={14} />
          </button>
          <select
            className="act-select"
            title={t('chAct')}
            defaultValue={actName ?? ''}
            onChange={async (e) => {
              await setChapterAct(id, e.target.value || null)
            }}
          >
            <option value="">{t('chNoAct')}</option>
            {actNames.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
          {newActOpen ? (
            <form
              className="flex items-center gap-1"
              onSubmit={async (e) => {
                e.preventDefault()
                const fd = new FormData(e.currentTarget)
                const name = String(fd.get('newact') ?? '').trim()
                if (name) await setChapterAct(id, name)
                setNewActOpen(false)
              }}
            >
              <input name="newact" className="act-select" placeholder={t('chActNewPh')} autoFocus />
              <button type="submit" className="mini-btn" title={t('chActNew')}>
                <Check size={13} />
              </button>
            </form>
          ) : (
            <button
              type="button"
              className="mini-btn"
              title={t('chActNew')}
              onClick={() => setNewActOpen(true)}
            >
              <Plus size={13} />
            </button>
          )}
        </span>
        <span className="chip">
          {words.toLocaleString('ru-RU')} {t('chWords')}
        </span>
      </div>
      {open && (
        <div className="acc-body">
          <form
            className="space-y-4 pt-4"
            onSubmit={async (e) => {
              e.preventDefault()
              await saveNow()
            }}
          >
            <input
              value={chTitle}
              onChange={(e) => setChTitle(e.target.value)}
              className="input font-semibold"
              placeholder={t('chTitlePh')}
            />
            {positions.length > 0 && (
              <div className="flex items-center gap-2">
                <span className="chip">{t('chMatchNav', { i: cur + 1, n: positions.length })}</span>
                <button type="button" className="mini-btn" title={t('chMoveUp')} onClick={() => go(-1)}>
                  <ArrowUp size={13} />
                </button>
                <button type="button" className="mini-btn" title={t('chMoveDown')} onClick={() => go(1)}>
                  <ArrowDown size={13} />
                </button>
              </div>
            )}
            <div
              ref={zenRef}
              style={
                zen
                  ? {
                      position: 'fixed',
                      inset: 0,
                      zIndex: 130,
                      background: '#ffffff',
                      color: '#201c17',
                      padding: '1.5rem 0',
                      overflow: 'auto',
                    }
                  : undefined
              }
            >
              <div
                style={
                  zen
                    ? {
                        width: '80%',
                        maxWidth: 'none',
                        margin: '0 auto',
                        height: '100%',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '.75rem',
                      }
                    : undefined
                }
              >
                {zen && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      className="mini-btn"
                      title={t('chZenExit')}
                      onClick={() => {
                        void exitZen()
                      }}
                    >
                      <Minimize size={15} />
                    </button>
                    <input
                      value={chTitle}
                      onChange={(e) => setChTitle(e.target.value)}
                      className="input flex-1 font-semibold"
                    />
                    <span className="text-xs" style={{ color: 'var(--soft)' }}>
                      {isDirty ? t('chUnsaved') : savedAt ? t('chSavedAt', { time: savedAt }) : t('chSaved')}
                    </span>
                    <button
                      type="button"
                      className="mini-btn"
                      title={t('chSave')}
                      onClick={() => {
                        void saveNow()
                      }}
                      style={isDirty ? { color: 'var(--gold)' } : undefined}
                    >
                      <Save size={15} />
                    </button>
                  </div>
                )}
                <div className="tb">
                  <button type="button" title={t('chTbBold')} onClick={() => toggleWrap('**', '**')}>
                    <Bold size={15} />
                  </button>
                  <button type="button" title={t('chTbItalic')} onClick={() => toggleWrap('*', '*')}>
                    <Italic size={15} />
                  </button>
                  <span className="tb-sep" />
                  <button type="button" title={t('chTbMention')} onClick={() => toggleWrap('[@', ']')}>
                    <AtSign size={15} />
                  </button>
                  <button type="button" title={t('chTbEvent')} onClick={wrapEvent}>
                    <Hash size={15} />
                  </button>
                  <button type="button" title={t('fnAdd')} onClick={() => void insertFootnote()}>
                    <Superscript size={15} />
                  </button>
                    <span className="zm-wrap">
                      {zoneAt && (
                        <button
                          type="button"
                          className="zm-chip"
                          title={zonesUnlocked ? t('zmChange') : zoneGroup?.name ?? t('zmCommon')}
                          style={zonesUnlocked ? undefined : { cursor: 'default' }}
                          onClick={() => {
                            if (zonesUnlocked) setZoneMenu((v) => !v)
                          }}
                        >
                          <span className="zm-dot" style={{ background: zoneGroup?.color || 'var(--soft)' }} />
                          {zoneGroup?.name ?? t('zmCommon')}
                        </button>
                      )}
                      <button type="button" title={t('chTbZoneCommon')} onClick={commonZoneToggle}>
                        <Languages size={15} />
                      </button>
                      {zonesUnlocked && (
                        <button
                          type="button"
                          title={t('chTbZonePick')}
                          style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}
                          onClick={() => setZoneMenu((v) => !v)}
                        >
                          <Earth size={15} />
                          <ChevronDown size={11} />
                        </button>
                      )}
                      {zoneMenu && (
                        <ZoneMenu
                          groups={zoneGroups}
                          unlocked={zonesUnlocked}
                          current={zoneAt ? zoneAt.kind : null}
                          onPick={applyZonePick}
                          onManage={() => {
                            setZoneMenu(false)
                            router.push(`/book/${bookId}?tab=dict`)
                          }}
                          onClose={() => setZoneMenu(false)}
                        />
                      )}
                    </span>
                  <button type="button" title={t('chTbPunct')} onClick={() => setPunctOpen(!punctOpen)}>
                    <SpellCheck size={15} />
                  </button>
                  <button type="button" title={t('chTbQuotes')} onClick={applyQuotes}>
                    <Quote size={15} />
                  </button>
                  <button type="button" title={t('chTbScene')} onClick={() => wrapPair('[sc:]', '[/sc]')}>
                    <Clapperboard size={15} />
                  </button>
                  {imgsUnlocked && (
                    <button type="button" title={t('siTb')} onClick={() => setImgOpen(true)}>
                      <ImageIcon size={15} />
                    </button>
                  )}
                  <span className="flex items-center gap-1">
                    {HL_COLORS.map((hc, hi) => (
                      <button
                        key={hi}
                        type="button"
                        title={t('chTbHl')}
                        style={{ width: 14, height: 14, borderRadius: 7, background: hc, border: '1px solid var(--line)' }}
                        onClick={() => wrapPair(`[hl=${hi + 1}]`, '[/hl]')}
                      />
                    ))}
                  </span>
                  <span className="tb-sep" />
                  <button type="button" title={t('chTbLeft')} onClick={() => setAlign('left')}>
                    <AlignLeft size={15} />
                  </button>
                  <button type="button" title={t('chTbCenter')} onClick={() => setAlign('center')}>
                    <AlignCenter size={15} />
                  </button>
                  <button type="button" title={t('chTbRight')} onClick={() => setAlign('right')}>
                    <AlignRight size={15} />
                  </button>
                  <span className="tb-sep" />
                  <select
                    title={t('chTbSize')}
                    defaultValue=""
                    onChange={(e) => {
                      const v = e.target.value
                      if (v) applySize(parseInt(v, 10))
                      e.target.value = ''
                    }}
                  >
                    <option value="" disabled>{t('chTbSizePh')}</option>
                    {SIZES.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                  <span className="tb-sep" />
                  <button type="button" title={t('chTbClear')} onClick={clearFormatting}>
                    <Eraser size={15} />
                  </button>
                  <button type="button" title={t('rpBtn')} onClick={() => setRepeatsOpen(!repeatsOpen)}>
                    <Repeat size={15} />
                  </button>
                  <span className="tb-sep" />
                  <input
                    ref={findRef}
                    data-ls="1"
                    value={lq}
                    onChange={(e) => setLq(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        step(e.shiftKey ? -1 : 1)
                      }
                      if (e.key === 'Escape') {
                        e.stopPropagation()
                        setLq('')
                      }
                    }}
                    className="tb-find"
                    placeholder={t('chFindPh')}
                  />
                  <span className="text-xs" style={{ color: 'var(--soft)', minWidth: '2.5rem', textAlign: 'center' }}>
                    {lq.trim() ? `${Math.min(lcur + 1, lpos.length || 0)}/${lpos.length}` : ''}
                  </span>
                  <button type="button" title={t('chFindPrev')} onClick={() => step(-1)}>
                    <ArrowUp size={14} />
                  </button>
                  <button type="button" title={t('chFindNext')} onClick={() => step(1)}>
                    <ArrowDown size={14} />
                  </button>
                  <span className="tb-sep" />
                  <button
                    type="button"
                    title={showPreview ? t('chTbPreviewHide') : t('chTbPreviewShow')}
                    onClick={() => setShowPreview(!showPreview)}
                  >
                    {showPreview ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                  <span className="tb-sep" />
                  <button
                    type="button"
                    title={t('chSave')}
                    onClick={() => {
                      void saveNow()
                    }}
                    style={isDirty ? { color: 'var(--gold)' } : undefined}
                  >
                    <Save size={15} />
                  </button>
                  <span className="tb-sep" />
                  <ExportButton bookId={bookId} baseName={chTitle || t('chUntitled')} chapterId={id} mini />
                  <SprintTriggerButton label={t('sprintOpen')} compact dataAttr="chapter-editor" />
                  <span className="tb-sep" />
                  {!paneMode && (
                    <button
                      type="button"
                      title={t('splitOpen')}
                      aria-label={t('splitOpen')}
                      onClick={() => {
                        try {
                          window.dispatchEvent(new CustomEvent('wv-split-open'))
                        } catch {
                          /* ignore */
                        }
                      }}
                      data-split-open="1"
                    >
                      <PanelRight size={15} />
                    </button>
                  )}
                  {!paneMode && <span className="tb-sep" />}
                  {selInfo && (
                    <>
                      <button
                        type="button"
                        title={t('selToChars')}
                        aria-label={t('selToChars')}
                        onClick={() => void selToEntity('character')}
                        data-sel-to-chars="1"
                      >
                        <UserPlus size={15} />
                      </button>
                      <button
                        type="button"
                        title={t('selToPlaces')}
                        aria-label={t('selToPlaces')}
                        onClick={() => void selToEntity('location')}
                        data-sel-to-places="1"
                      >
                        <MapPin size={15} />
                      </button>
                      <span className="tb-sep" />
                    </>
                  )}
                  {!paneMode && (
                    <button
                      type="button"
                      title={zen ? t('chZenExit') : t('chZen')}
                      onClick={() => {
                        if (zen) void exitZen()
                        else enterZen()
                      }}
                    >
                      {zen ? <Minimize size={15} /> : <Expand size={15} />}
                    </button>
                  )}
                </div>
        {punctOpen && (
          <div className="card p-3 mt-2 space-y-2" style={{ background: 'var(--soft-bg)' }}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold">
                {t('chPunctTitle')} · {punctIssues.length}
              </span>
              <span className="flex gap-1">
                <button type="button" className="mini-btn" disabled={punctIssues.length === 0} onClick={fixAllPunct}>
                  {t('chPunctFixAll')}
                </button>
                <button type="button" className="mini-btn" onClick={() => setPunctOpen(false)}>
                  <X size={13} />
                </button>
              </span>
            </div>
            {punctIssues.length === 0 ? (
              <div className="text-xs" style={{ color: 'var(--soft)' }}>{t('chPunctClean')}</div>
            ) : (
              <div className="space-y-1 max-h-40 overflow-y-auto">
                {punctIssues.slice(0, 50).map((iss, i) => (
                  <div key={i} className="flex items-center gap-2 text-xs">
                    <code className="chip">{iss.bad || '·'}</code>
                    <span className="flex-1 truncate" style={{ color: 'var(--soft)' }}>
                      {t(iss.msgKey as StrKey)}
                    </span>
                    <button type="button" className="mini-btn" title={t('chPunctJump')} onClick={() => jumpTo(iss.pos, iss.len)}>
                      →
                    </button>
                    <button type="button" className="mini-btn" title={t('chPunctFix')} onClick={() => fixIssue(iss)}>
                      ✓
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {repeatsOpen && (
          <RepeatsPanel
            content={repeatsText}
            caret={caret}
            onJump={jumpTo}
            onReplace={replaceRepeat}
            onReplaceDouble={replaceRepeatDouble}
            onClose={() => setRepeatsOpen(false)}
          />
        )}

                {unknownEvents.length > 0 && (
          <div className="card p-3 mt-2 space-y-2" style={{ background: 'var(--soft-bg)' }}>
            <div className="text-xs font-semibold">{t('chEvUnknown')}</div>
            <div className="flex flex-wrap gap-2">
              {unknownEvents.map((name) => (
                <span key={name} className="chip">
                  {name.replace(/_/g, ' ')}
                  <button
                    type="button"
                    className="mini-btn"
                    title={t('chEvCreate')}
                    onClick={async () => {
                      let pos = -1
                      for (const m of c.matchAll(/\[#(.*?)\]/g)) {
                        if (
                          m[1].trim().replace(/\s+/g, '_').toLowerCase() ===
                          String(name).trim().replace(/\s+/g, '_').toLowerCase()
                        ) {
                          pos = m.index ?? 0
                          break
                        }
                      }
                      await createEventFromMark(bookId, name, id, pos >= 0 ? pos : null)
                      setUnknownEvents((cur) => cur.filter((x) => x !== name))
                    }}
                  >
                    <Plus size={12} />
                  </button>
                </span>
              ))}
            </div>
          </div>
        )}
                <div style={{ position: 'relative' }} data-editor-stage="1">
                  {ANALYSIS_MENTIONS_ENABLED && (
                    <EntityHighlightLayer
                      text={c}
                      entities={analysisEntities ?? []}
                      enabled={entitiesOn && (analysisEntities?.length ?? 0) > 0}
                      taRef={taRef}
                    />
                  )}
                  <textarea
                  ref={taRef}
                  data-wv-editor="1"
                  value={c}
                  onChange={(e) => setC(e.target.value)}
                  onSelect={updateSel}
                  spellCheck={true}
                  lang={lang === 'ru' ? 'ru' : 'en'}
                  onKeyDown={(e) => {
                    if (e.key === 'F3') {
                      e.preventDefault()
                      step(e.shiftKey ? -1 : 1)
                    } else if (e.key === 'Escape' && !zen && lq.trim()) {
                      e.preventDefault()
                      findRef.current?.focus()
                    }
                  }}
                  className="textarea textarea-write"
                  style={
                    zen
                      ? {
                          flex: 1,
                          resize: 'none',
                          minHeight: 0,
                          border: 'none',
                          background: 'transparent',
                          boxShadow: 'none',
                          outline: 'none',
                          borderRadius: 0,
                          padding: 0,
                          color: 'inherit',
                          caretColor: '#201c17',
                        }
                      : undefined
                  }
                  placeholder={t('chTaPh')}
                />
                </div>
                {zen && (
                  <div className="text-xs" style={{ color: 'var(--soft)' }}>
                    {t('chCounters', {
                      w: words.toLocaleString('ru-RU'),
                      c: chars.toLocaleString('ru-RU'),
                    })}
                    {selInfo && (
                      <>
                        {' · '}
                        {t('chSel', {
                          w: selInfo.w.toLocaleString('ru-RU'),
                          c: selInfo.c.toLocaleString('ru-RU'),
                        })}
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>
            {showPreview && !zen && c.trim() !== '' && (
              <div className="pt-3 border-t" style={{ borderColor: 'var(--line)' }}>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-xs font-semibold" style={{ color: 'var(--soft)' }}>
                    {t('chPreviewTitle')}
                  </span>
                  <button
                    type="button"
                    className="mini-btn"
                    title={t('chTbPreviewHide')}
                    onClick={() => setShowPreview(false)}
                  >
                    <EyeOff size={14} />
                  </button>
                </div>
                <RichPreview
                  text={applyDictFull(c, dictRows, zoneGroups)}
                  highlight={highlight}
                  onRef={openRef}
                  footnotes={fnMap}
                  onFootnote={openFn}
                  images={imgsUnlocked ? imgMap : undefined}
                />
              </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs" style={{ color: 'var(--soft)' }}>
                {t('chCounters', { w: words.toLocaleString('ru-RU'), c: chars.toLocaleString('ru-RU') })}
                {selInfo && (
                  <>
                    {' · '}
                    {t('chSel', {
                      w: selInfo.w.toLocaleString('ru-RU'),
                      c: selInfo.c.toLocaleString('ru-RU'),
                    })}
                  </>
                )}
                {' · '}
                {isDirty ? t('chUnsaved') : savedAt ? t('chSavedAt', { time: savedAt }) : t('chSaved')}
              </span>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={async () => {
                    if (window.confirm(t('chDeleteConfirm', { title: chTitle }))) {
                      await deleteChapter(id)
                    }
                  }}
                >
                  <Trash2 size={13} /> {t('chDelete')}
                </button>
                <button type="submit" className="btn btn-primary btn-sm">
                  <Save size={14} /> {t('chSave')}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
        <WarnDialog text={warnText} onClose={() => setWarnText(null)} />
        {goalToasts.length > 0 && (
          <div
            className="fixed left-1/2 bottom-6 flex flex-col"
            style={{ transform: 'translateX(-50%)', gap: 8, zIndex: 400 }}
            data-goal-toast="1"
          >
            {goalToasts.map((toast) => (
              <div
                key={toast.id}
                className="flex items-center gap-3"
                style={{
                  background: 'var(--card)',
                  border: '1px solid var(--gold)',
                  borderRadius: 10,
                  padding: '10px 14px',
                  boxShadow: '0 8px 24px rgba(0,0,0,0.18)',
                }}
              >
                <span className="text-sm" style={{ color: 'var(--ink)' }}>
                  {t(toast.kind === 'day' ? 'glToastDay' : toast.kind === 'week' ? 'glToastWeek' : 'glToastMonth')}
                </span>
                <button
                  type="button"
                  className="mini-btn"
                  onClick={() => setGoalToasts((cur) => cur.filter((x) => x.id !== toast.id))}
                >
                  <X size={13} />
                </button>
              </div>
            ))}
          </div>
        )}
        {imgOpen && (
          <InsertImageDialog
            chapterId={id}
            onClose={() => setImgOpen(false)}
            onInsert={(marker) => {
              const ta = taRef.current
              const s = ta?.selectionStart ?? c.length
              const next = c.slice(0, s) + marker + c.slice(s)
              setC(next)
              if (ta) restore(ta, s + marker.length, s + marker.length, ta.scrollTop)
              setImgOpen(false)
            }}
          />
        )}
          {fnEditId && (
            <div
              className="fixed inset-0 flex items-center justify-center p-6"
              style={{ background: 'rgba(20, 17, 14, 0.35)', zIndex: 350 }}
              onClick={() => setFnEditId(null)}
            >
              <div className="card p-4 w-full max-w-md space-y-2" onClick={(e) => e.stopPropagation()}>
                <div className="field-label">{t('fnEdit')}</div>
                <textarea
                  className="textarea text-sm"
                  rows={3}
                  placeholder={t('fnPh')}
                  value={fnDraft}
                  autoFocus
                  onChange={(e) => setFnDraft(e.target.value)}
                />
                <div className="flex flex-wrap justify-end gap-2">
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={async () => {
                      await deleteFootnote(fnEditId)
                      setFnEditId(null)
                      await reloadFn()
                    }}
                  >
                    <Trash2 size={13} /> {t('fnDelete')}
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={async () => {
                      await updateFootnote(fnEditId, fnDraft)
                      setFnEditId(null)
                      await reloadFn()
                    }}
                  >
                    <Save size={13} /> {t('fnSave')}
                  </button>
                </div>
              </div>
            </div>
          )}
      </div>
      {refs.length > 0 && !zen && (
        <RefDock
          bookId={bookId}
          refs={refs}
          onClose={(r) =>
            setRefs((cur) => cur.filter((x) => !(x.kind === r.kind && x.key === r.key)))
          }
          onReorder={reorderRefs}
        />
      )}
    </div>
  )
}
