'use client'

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useRouter } from 'next/navigation'
import { ArrowDown, ArrowUp, Clapperboard, PanelRight, Save, ArrowRight, Scissors } from 'lucide-react'
import { useLang } from '@/lib/useLang'
import { HL_COLORS } from '@/lib/scenes'
import {
  updateSceneText,
  setSceneCharacters,
  getSceneImages,
  mergeScenes,
  splitScene,
  type SceneRow,
  type SceneImageRow,
} from '@/lib/actions'
import RichPreview from './RichPreview'
import { applyDict, type DictMap } from '@/lib/dict'
import { usePremium } from './LicenseProvider'
import SceneImagesBlock from './SceneImagesBlock'
import TextToolbar from './TextToolbar'
import { useSplitHere } from './SplitViewContext'

function SceneCard({
  scene,
  characters,
  index,
  defaultOpen,
  bookId,
  dict,
  images,
  imgsUnlocked,
  picked,
  onPick,
  onSplit,
}: {
  scene: SceneRow
  characters: { id: string; name: string }[]
  index: number
  defaultOpen: boolean
  bookId: string
  dict?: DictMap
  images?: Record<string, SceneImageRow>
  imgsUnlocked: boolean
  picked: string[]
  onPick: (id: string, on: boolean) => void
  onSplit: (scene: SceneRow) => void
}) {
  const { t } = useLang()
  const router = useRouter()
  const splitHere = useSplitHere()
  const taRef = useRef<HTMLTextAreaElement | null>(null)
  const [text, setText] = useState(scene.text)
  const [caretPos, setCaretPos] = useState(0)
  const [on, setOn] = useState<Record<string, boolean>>(() => {
    const m: Record<string, boolean> = {}
    for (const c of scene.characters) m[c.id] = true
    return m
  })
  const wrapHl = (n: number) => {
    const ta = taRef.current
    if (!ta) return
    const s = ta.selectionStart ?? 0
    const e = ta.selectionEnd ?? 0
    const open = `[hl=${n}]`
    const close = '[/hl]'
    const sel = text.slice(s, e)
    const outerOk =
      s >= open.length &&
      e + close.length <= text.length &&
      text.slice(s - open.length, s) === open &&
      text.slice(e, e + close.length) === close
    const apply = (next: string, ns: number, ne: number) => {
      setText(next)
      requestAnimationFrame(() => {
        ta.focus()
        ta.setSelectionRange(ns, ne)
      })
    }
    if (outerOk) {
      apply(text.slice(0, s - open.length) + sel + text.slice(e + close.length), s - open.length, e - open.length)
      return
    }
    const innerOk = sel.startsWith(open) && sel.endsWith(close) && sel.length >= open.length + close.length
    if (innerOk) {
      apply(
        text.slice(0, s) + sel.slice(open.length, sel.length - close.length) + text.slice(e),
        s,
        e - open.length - close.length,
      )
      return
    }
    apply(text.slice(0, s) + open + sel + close + text.slice(e), s + open.length, e + open.length)
  }
  return (
    <details className="acc" open={defaultOpen}>
      <summary className="acc-head">
        <input
          type="checkbox"
          checked={picked.includes(scene.id)}
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => onPick(scene.id, e.target.checked)}
        />
        <Clapperboard size={15} style={{ color: 'var(--gold)' }} />
        <span className="acc-title">{scene.title || t('scAuto', { n: index + 1 })}</span>
        <span className="chip">{scene.chapterTitle}</span>
        <button
          type="button"
          className="mini-btn"
          title={t('splitHere')}
          aria-label={t('splitHere')}
          onClick={(e) => {
            e.preventDefault()
            e.stopPropagation()
            splitHere('scene', scene.id)
          }}
          data-split-here="1"
        >
          <PanelRight size={13} />
        </button>
      </summary>
      <div className="acc-body space-y-3 pt-3">
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="btn btn-ghost btn-sm" title={t('msSplit')} onClick={() => onSplit(scene)} data-ms-split="1">
            <Scissors size={13} /> {t('msSplit')}
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            title={t('scJump')}
            onClick={() => router.push(`/book/${bookId}?tab=chapters&ch=${scene.chapterId}&pos=${scene.start}`)}
          >
            <ArrowRight size={13} /> {t('scJump')}
          </button>
          <span className="flex items-center gap-1">
            {HL_COLORS.map((hc, hi) => (
              <button
                key={hi}
                type="button"
                title={t('chTbHl')}
                style={{ width: 14, height: 14, borderRadius: 7, background: hc, border: '1px solid var(--line)' }}
                onClick={() => wrapHl(hi + 1)}
              />
            ))}
          </span>
        </div>
        <form
          action={async (fd) => {
            await updateSceneText(scene.id, String(fd.get('text') ?? ''))
          }}
        >
          <TextToolbar
            taRef={taRef}
            getValue={() => text}
            setValue={(next, selFrom, selTo) => {
              setText(next)
              const ta = taRef.current
              if (!ta) return
              requestAnimationFrame(() => {
                ta.focus()
                ta.selectionStart = selFrom
                ta.selectionEnd = selTo
              })
            }}
            chapterId={scene.chapterId}
            bookId={bookId}
            caret={caretPos}
          />
          <textarea
            ref={taRef}
            name="text"
            value={text}
            onChange={(e) => {
              setText(e.target.value)
              setCaretPos(e.target.selectionStart ?? 0)
            }}
            onSelect={() => setCaretPos(taRef.current?.selectionStart ?? 0)}
            onClick={() => setCaretPos(taRef.current?.selectionStart ?? 0)}
            onKeyUp={() => setCaretPos(taRef.current?.selectionStart ?? 0)}
            rows={Math.min(18, Math.max(6, text.split('\n').length + 1))}
            className="textarea textarea-write"
          />
          <div>
            <div className="field-label">{t('scChars')}</div>
            <div className="flex flex-wrap gap-1.5 pt-1">
              {characters.map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  className={`chip-btn ${on[ch.id] ? 'chip-btn-active' : ''}`}
                  onClick={async () => {
                    const next = { ...on, [ch.id]: !on[ch.id] }
                    setOn(next)
                    await setSceneCharacters(
                      scene.id,
                      characters.filter((c) => next[c.id]).map((c) => c.id),
                    )
                  }}
                >
                  {ch.name}
                </button>
              ))}
            </div>
          </div>
          <SceneImagesBlock sceneId={scene.id} />
          <div className="pt-3 border-t" style={{ borderColor: 'var(--line)' }}>
            <div className="text-xs font-semibold mb-2" style={{ color: 'var(--soft)' }}>
              {t('chPreviewTitle')}
            </div>
            <RichPreview text={applyDict(text, dict ?? {})} images={imgsUnlocked ? images : undefined} />
          </div>
          <div className="flex justify-end pt-3">
            <button type="submit" className="btn btn-primary btn-sm">
              <Save size={13} /> {t('scSave')}
            </button>
          </div>
        </form>
      </div>
    </details>
  )
}

export default function SceneSection({
  bookId,
  scenes,
  characters,
  focusScene,
  dict,
}: {
  bookId: string
  scenes: SceneRow[]
  characters: { id: string; name: string }[]
  focusScene: string | null
  dict?: DictMap
}) {
  const { t } = useLang()
  const router = useRouter()
  const { unlocked: imgsUnlocked } = usePremium('inlineImages')
  const [imgMap, setImgMap] = useState<Record<string, SceneImageRow>>({})
  const [picked, setPicked] = useState<string[]>([])
  const [mergeOpen, setMergeOpen] = useState(false)
  const [mergeTitle, setMergeTitle] = useState('')
  const [mergeOrder, setMergeOrder] = useState<string[]>([])
  const [splitFor, setSplitFor] = useState<SceneRow | null>(null)
  const [splitPos, setSplitPos] = useState(0)
  const [splitSecond, setSplitSecond] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)

  const openMerge = () => {
    setMergeOrder(picked)
    setMergeTitle('')
    setMsg(null)
    setMergeOpen(true)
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
    const first = scenes.find((s) => s.id === mergeOrder[0])
    if (!first || !mergeTitle.trim() || mergeOrder.length < 2) return
    setBusy(true)
    const res = await mergeScenes(bookId, first.chapterId, mergeOrder, mergeTitle.trim())
    setBusy(false)
    if (res.ok) {
      setPicked([])
      setMergeOpen(false)
      setMsg(t('msDone'))
      router.refresh()
    } else {
      setMsg(res.error === 'bad_input' ? t('msNeedTwo') : t('msBadSplit'))
    }
  }

  const confirmSplit = async () => {
    if (!splitFor) return
    setBusy(true)
    const res = await splitScene(bookId, splitFor.chapterId, splitFor.id, splitPos, splitSecond.trim() || t('msPart2'))
    setBusy(false)
    if (res.ok) {
      setSplitFor(null)
      setMsg(t('msDone'))
      router.refresh()
    } else {
      setMsg(t('msBadSplit'))
    }
  }
  useEffect(() => {
    if (!imgsUnlocked) {
      setImgMap({})
      return
    }
    void getSceneImages(bookId).then((rows) => {
      const m: Record<string, SceneImageRow> = {}
      for (const r of rows) m[r.id] = r
      setImgMap(m)
    })
  }, [bookId, imgsUnlocked])
  const byChapter = new Map<string, SceneRow[]>()
  for (const s of scenes) {
    const arr = byChapter.get(s.chapterId) ?? []
    arr.push(s)
    byChapter.set(s.chapterId, arr)
  }
  return (
    <div>
      {scenes.length === 0 && (
        <div className="card p-10 text-center text-sm" style={{ color: 'var(--soft)' }}>
          {t('scEmpty')}
        </div>
      )}
      <div className="space-y-6">
        {[...byChapter.entries()].map(([chId, list]) => (
          <section key={chId}>
            <h3 className="text-sm font-bold mb-2" style={{ color: 'var(--soft)' }}>
              {list[0].chapterTitle}
            </h3>
            <div className="space-y-3">
              {list.map((s, i) => (
                <SceneCard
                  key={s.id}
                  scene={s}
                  characters={characters}
                  index={i}
                  defaultOpen={focusScene === s.id}
                  bookId={bookId}
                  dict={dict}
                  images={imgMap}
                  imgsUnlocked={imgsUnlocked}
                  picked={picked}
                  onPick={(id, on) => setPicked((cur) => (on ? [...cur, id] : cur.filter((x) => x !== id)))}
                  onSplit={(s) => {
                    setSplitFor(s)
                    setSplitPos(Math.floor(s.text.length / 2))
                    setSplitSecond('')
                    setMsg(null)
                  }}
                />
              ))}
            </div>
          </section>
        ))}
      </div>
      {picked.length > 0 && (
        <div className="card p-2 flex flex-wrap items-center gap-2 mt-3" data-scenes-panel="1">
          <span className="chip text-xs">{t('msSelected', { n: String(picked.length) })}</span>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={picked.length < 2}
            onClick={openMerge}
            data-ms-merge="1"
          >
            {t('msMergeScenes')}
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPicked([])}>
            {t('msClearSel')}
          </button>
          {picked.length < 2 && <span className="text-xs" style={{ color: 'var(--soft)' }}>{t('msNeedTwo')}</span>}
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
              <div className="font-bold">{t('msMergeScenes')}</div>
              <label className="text-xs" style={{ color: 'var(--soft)' }}>{t('msTitle')}</label>
              <input className="input" value={mergeTitle} onChange={(e) => setMergeTitle(e.target.value)} />
              <div className="text-xs" style={{ color: 'var(--soft)' }}>{t('msOrder')}</div>
              <div className="space-y-1">
                {mergeOrder.map((id, i) => (
                  <div key={id} className="flex items-center gap-1.5 text-xs">
                    <span className="flex-1 truncate">{scenes.find((s) => s.id === id)?.title ?? id}</span>
                    <button type="button" className="mini-btn" onClick={() => moveInOrder(i, -1)}>
                      <ArrowUp size={13} />
                    </button>
                    <button type="button" className="mini-btn" onClick={() => moveInOrder(i, 1)}>
                      <ArrowDown size={13} />
                    </button>
                  </div>
                ))}
              </div>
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
      {splitFor &&
        createPortal(
          <div
            className="fixed inset-0 flex items-center justify-center p-6"
            style={{ background: 'rgba(20, 17, 14, 0.45)', zIndex: 360 }}
            onClick={() => setSplitFor(null)}
          >
            <div
              className="card p-5 w-full max-w-xl space-y-3"
              style={{ maxHeight: '86vh', overflowY: 'auto' }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="font-bold">{t('msSplit')}</div>
              <textarea
                className="textarea text-xs"
                rows={6}
                value={splitFor.text}
                onClick={(e) => setSplitPos(e.currentTarget.selectionStart ?? 0)}
                onKeyUp={(e) => setSplitPos(e.currentTarget.selectionStart ?? 0)}
                onChange={() => {}}
                readOnly
              />
              <div className="text-xs" style={{ color: 'var(--soft)' }}>
                {t('msSplitAt')}: {splitPos}
              </div>
              <div className="text-xs">
                <div>{t('msLeft')}: {splitFor.text.slice(0, splitPos).length} — «{splitFor.text.slice(Math.max(0, splitPos - 60), splitPos)}»</div>
                <div>{t('msRight')}: {splitFor.text.slice(splitPos).length} — «{splitFor.text.slice(splitPos, splitPos + 60)}»</div>
              </div>
              <label className="text-xs" style={{ color: 'var(--soft)' }}>{t('msSecondTitle')}</label>
              <input
                className="input"
                value={splitSecond}
                placeholder={`${t('msSecondTitle')} 2`}
                onChange={(e) => setSplitSecond(e.target.value)}
              />
              <div className="flex justify-end gap-2">
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSplitFor(null)}>
                  {t('msCancel')}
                </button>
                <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => void confirmSplit()}>
                  {t('msSplitConfirm')}
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}

    </div>
  )
}
/** Single scene for a split view pane (SceneCard, opened). */
export function ScenePane({
  bookId,
  scene,
  characters,
  dict,
}: {
  bookId: string
  scene: SceneRow
  characters: { id: string; name: string }[]
  dict?: DictMap
}) {
  const { unlocked: imgsUnlocked } = usePremium('inlineImages')
  return (
    <div style={{ minWidth: 0, width: '100%' }} data-scene-pane="1">
      <SceneCard
        scene={scene}
        characters={characters}
        index={0}
        defaultOpen={true}
        bookId={bookId}
        dict={dict}
        images={undefined}
        imgsUnlocked={imgsUnlocked}
        picked={[]}
        onPick={() => {}}
        onSplit={() => {}}
      />
    </div>
  )
}
