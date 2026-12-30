'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useRouter } from 'next/navigation'
import { Loader2, Lock, Replace, Undo2, X } from 'lucide-react'
import { useLang } from '@/lib/useLang'
import type { StrKey } from '@/lib/i18n'
import { listEntitySourceForms, type RenameScope, type TypoCandidateGroup } from '@/lib/renameTool'
import { getRenameSourceFormCounts, getRenameTypoSuggestions, previewRenameEntity, renameEntityAcrossBook, restoreSnapshot } from '@/lib/actions'
import { usePremium } from './LicenseProvider'
import ConfirmDialog from './ConfirmDialog'

export type RenameEntityKind = 'character' | 'location' | 'creature'

type NameOption = { id: string; name: string; aliases?: string | null; nicknames?: string | null; nameForms?: string | null }

const EMPTY_LIST: NameOption[] = []

function parseEntityKind(v: unknown): RenameEntityKind {
  return v === 'location' ? 'location' : v === 'creature' ? 'creature' : 'character'
}
type PreviewOk = Extract<Awaited<ReturnType<typeof previewRenameEntity>>, { ok: true }>

const ALL_FORMS = '__all__'
const RENAME_EVENT = 'wv-rename-open'
const UNDO_MS = 10_000

const SCOPE_LABEL_KEY: Record<RenameScope, StrKey> = {
  chapters: 'renameScopeChapters',
  characters: 'renameScopeCharacters',
  creatures: 'renameScopeCreatures',
  locations: 'renameScopeLocations',
  notes: 'renameScopeNotes',
  scenes: 'renameScopeScenes',
  timeline: 'renameScopeTimeline',
  lore: 'renameScopeLore',
}

function emitRenameOpen(detail?: { kind?: RenameEntityKind; entityId?: string }) {
  window.dispatchEvent(new CustomEvent(RENAME_EVENT, { detail: detail ?? {} }))
}

function errText(code: string | undefined, t: (k: StrKey) => string): string {
  if (code === 'empty_name') return t('renameErrEmpty')
  if (code === 'same_name') return t('renameErrSame')
  if (code === 'entity_not_found' || code === 'invalid_kind') return t('renameErrNotFound')
  if (code === 'no_premium') return t('licProRequired')
  return t('renameErrGeneric')
}

/** Кнопка входа «Переименовать везде» в карточках персонажа/локации (префилл сущности через событие). */
export function RenameEntityButton({
  kind,
  entityId,
}: {
  bookId?: string
  kind: RenameEntityKind
  entityId: string
}) {
  const { t } = useLang()
  const { shown, unlocked, open: openLicense } = usePremium(kind === 'creature' ? 'bestiary' : 'renameTool')
  if (!shown || !entityId) return null
  if (!unlocked) {
    return (
      <button
        type="button"
        className="btn btn-ghost btn-sm"
        title={t('renameUpsell')}
        onClick={(e) => {
          e.preventDefault()
          e.stopPropagation()
          openLicense()
        }}
        data-rename-entity-locked="1"
      >
        <Lock size={12} /> {t('renameEntityEverywhere')} · Pro
      </button>
    )
  }
  return (
    <button
      type="button"
      className="btn btn-ghost btn-sm"
      onClick={(e) => {
        e.preventDefault()
        e.stopPropagation()
        emitRenameOpen({ kind, entityId })
      }}
      data-rename-entity-open="1"
    >
      <Replace size={12} /> {t('renameEntityEverywhere')}
    </button>
  )
}
export default function RenameTool({
  bookId,
  characters,
  locations,
  creatures = EMPTY_LIST,
}: {
  bookId: string
  characters: NameOption[]
  locations: NameOption[]
  creatures?: NameOption[]
}) {
  const { t } = useLang()
  const router = useRouter()
  const { unlocked, open: openLicense } = usePremium('renameTool')
  const [open, setOpen] = useState(false)
  const [tab, setTab] = useState<'replace' | 'typos'>('replace')
  const [pendingAction, setPendingAction] = useState<{ title: string; body: string; run: () => void } | null>(null)
  const [typoGroups, setTypoGroups] = useState<TypoCandidateGroup[]>([])
  const [typosLoading, setTyposLoading] = useState(false)
  const [ignoredTypos, setIgnoredTypos] = useState<string[]>([])
  const [kind, setKind] = useState<RenameEntityKind>('character')
  const [entityId, setEntityId] = useState('')
  const [sourceForm, setSourceForm] = useState('')
  const [formCounts, setFormCounts] = useState<Record<string, number>>({})
  const [newName, setNewName] = useState('')
  const [agree, setAgree] = useState(false)
  const [busy, setBusy] = useState<'preview' | 'apply' | 'undo' | null>(null)
  const [preview, setPreview] = useState<PreviewOk | null>(null)
  const [errorMsg, setErrorMsg] = useState('')
  const [toast, setToast] = useState<{ snapshotId?: string; text: string; canUndo: boolean } | null>(null)
  const [mounted, setMounted] = useState(false)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const undoToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const clearTimer = () => {
    if (timerRef.current) clearTimeout(timerRef.current)
    timerRef.current = null
  }

  useEffect(() => {
    queueMicrotask(() => setMounted(true))
    return () => {
      clearTimer()
      if (undoToastTimerRef.current) clearTimeout(undoToastTimerRef.current)
    }
  }, [])

  useEffect(() => {
    const onOpen = (e: Event) => {
      if (!unlocked) {
        openLicense()
        return
      }
      const detail = (e as CustomEvent<{ kind?: RenameEntityKind; entityId?: string }>).detail ?? {}
      const k = parseEntityKind(detail.kind)
      const list = k === 'location' ? locations : k === 'creature' ? creatures : characters
      const chosen = detail.entityId && list.some((x) => x.id === detail.entityId) ? detail.entityId : list[0]?.id ?? ''
      const chosenEntity = list.find((x) => x.id === chosen)
      const initialForm = chosenEntity ? (listEntitySourceForms(chosenEntity)[0]?.value ?? '') : ''
      setTab('replace')
      setPendingAction(null)
      setTypoGroups([])
      setKind(k)
      setEntityId(chosen)
      setSourceForm(initialForm)
      setFormCounts({})
      setNewName('')
      setAgree(false)
      setPreview(null)
      setErrorMsg('')
      setOpen(true)
    }
    window.addEventListener(RENAME_EVENT, onOpen)
    return () => window.removeEventListener(RENAME_EVENT, onOpen)
  }, [characters, creatures, locations, openLicense, unlocked])

  // Счётчики вхождений форм выбранной сущности (серверный read-only подсчёт по scanBookOccurrences).
  const activeList = kind === 'location' ? locations : kind === 'creature' ? creatures : characters
  const activeEntity = activeList.find((x) => x.id === entityId)
  const sourceFormsKey = activeEntity
    ? listEntitySourceForms(activeEntity).map((f) => f.value).join('\u0000')
    : ''
  useEffect(() => {
    if (!open || !sourceFormsKey) return
    let alive = true
    const forms = sourceFormsKey.split('\u0000')
    getRenameSourceFormCounts(bookId, forms)
      .then((res) => {
        if (alive) setFormCounts(res)
      })
      .catch(() => {
        /* счётчики не блокируют предпросмотр */
      })
    return () => {
      alive = false
    }
  }, [bookId, open, sourceFormsKey])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !pendingAction) {
        e.stopPropagation()
        if (!busy) setOpen(false)
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [busy, open, pendingAction])

  const runPreview = useCallback(async () => {
    setBusy('preview')
    setErrorMsg('')
    try {
      const opts = sourceForm && sourceForm !== ALL_FORMS ? { sourceForm } : undefined
      const res = await previewRenameEntity(bookId, kind, entityId, newName, opts)
      if (res.ok) setPreview(res)
      else {
        setPreview(null)
        setErrorMsg(errText(res.error, t))
      }
    } catch {
      setErrorMsg(t('renameErrGeneric'))
    } finally {
      setBusy(null)
    }
  }, [bookId, entityId, kind, newName, sourceForm, t])

  const runApply = useCallback(async () => {
    if (!agree || !preview || busy) return
    setBusy('apply')
    setErrorMsg('')
    try {
      const opts = sourceForm && sourceForm !== ALL_FORMS ? { sourceForm } : undefined
      const res = await renameEntityAcrossBook(bookId, kind, entityId, newName, opts)
      if (res.ok) {
        clearTimer()
        setOpen(false)
        setPreview(null)
        setAgree(false)
        setNewName('')
        router.refresh()
        setToast({
          snapshotId: res.snapshotId,
          text: t('renameDoneToast', { from: res.oldName, to: res.newName, n: res.total }),
          canUndo: true,
        })
        timerRef.current = setTimeout(() => {
          setToast(null)
          timerRef.current = null
        }, UNDO_MS)
      } else if (res.error === 'no_premium') {
        openLicense()
      } else {
        setErrorMsg(errText(res.error, t))
      }
    } catch {
      setErrorMsg(t('renameErrGeneric'))
    } finally {
      setBusy(null)
    }
  }, [agree, busy, bookId, entityId, kind, newName, openLicense, preview, router, sourceForm, t])

  const runUndo = useCallback(async () => {
    if (!toast?.snapshotId || busy) return
    setBusy('undo')
    clearTimer()
    try {
      await restoreSnapshot(toast.snapshotId)
      router.refresh()
      setToast({ text: t('renameUndoneToast'), canUndo: false })
      if (undoToastTimerRef.current) clearTimeout(undoToastTimerRef.current)
      undoToastTimerRef.current = setTimeout(() => setToast(null), 4000)
    } catch {
      setErrorMsg(t('renameErrGeneric'))
    } finally {
      setBusy(null)
    }
  }, [busy, router, t, toast])
  const showUndoToast = (snapshotId: string, text: string) => {
    clearTimer()
    setToast({ snapshotId, text, canUndo: true })
    timerRef.current = setTimeout(() => {
      setToast(null)
      timerRef.current = null
    }, UNDO_MS)
  }

  const loadTyposFor = useCallback((k: RenameEntityKind, id: string) => {
    if (!id) return
    setTyposLoading(true)
    setErrorMsg('')
    try {
      const raw = localStorage.getItem(`wv-rename-ignore:${bookId}:${id}`)
      const parsed = raw ? JSON.parse(raw) : []
      setIgnoredTypos(Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [])
    } catch {
      setIgnoredTypos([])
    }
    getRenameTypoSuggestions(bookId, k, id)
      .then((res) => setTypoGroups(res))
      .catch(() => {
        setTypoGroups([])
        setErrorMsg(t('renameErrGeneric'))
      })
      .finally(() => setTyposLoading(false))
  }, [bookId, t])

  const runTypoGo = (g: TypoCandidateGroup) => {
    const occ = g.occurrences[0]
    if (!occ) return
    setOpen(false)
    router.push(
      `/book/${bookId}?tab=chapters&ch=${encodeURIComponent(occ.chapterId)}&q=${encodeURIComponent(g.token)}&pos=${occ.pos}`,
    )
  }

  // Кнопка «Заменить» открывает штатную модалку-подтверждение через состояние pendingAction.
  const runTypoFix = (g: TypoCandidateGroup) => {
    if (busy) return
    setPendingAction({
      title: t('renameConfirmTitle'),
      body: t('renameTypoConfirm', { token: g.token, form: g.form }),
      run: () => void applyTypoFix(g),
    })
  }

  const applyTypoFix = async (g: TypoCandidateGroup) => {
    setBusy('apply')
    setErrorMsg('')
    try {
      const res = await renameEntityAcrossBook(bookId, kind, entityId, g.form, { sourceForm: g.token })
      if (res.ok) {
        setTypoGroups((prev) => prev.filter((x) => x.token !== g.token))
        showUndoToast(res.snapshotId, t('renameDoneToast', { from: res.oldName, to: res.newName, n: res.total }))
        router.refresh()
      } else {
        setErrorMsg(errText(res.error, t))
      }
    } catch {
      setErrorMsg(t('renameErrGeneric'))
    } finally {
      setBusy(null)
    }
  }

  const runTypoIgnore = (g: TypoCandidateGroup) => {
    const next = [...new Set([...ignoredTypos, g.token.toLowerCase()])]
    setIgnoredTypos(next)
    try {
      localStorage.setItem(`wv-rename-ignore:${bookId}:${entityId}`, JSON.stringify(next))
    } catch {
      /* localStorage недоступен — фильтр действует до перезагрузки */
    }
  }

  const visibleTypos = typoGroups.filter((g) => !ignoredTypos.includes(g.token.toLowerCase()))

  if (!mounted || typeof document === 'undefined') return null

  const list = kind === 'location' ? locations : kind === 'creature' ? creatures : characters
  const scopeTotals = preview
    ? (Object.keys(SCOPE_LABEL_KEY) as RenameScope[]).filter((s) => preview.counts[s] > 0)
    : []

  return createPortal(
    <>
      {open && (
        <div
          className="fixed inset-0 flex items-center justify-center p-4"
          style={{ zIndex: 1200, background: 'rgba(20,16,12,.55)' }}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !busy) setOpen(false)
          }}
        >
          <div
            className="card p-5 w-full max-w-2xl flex flex-col gap-3"
            style={{ maxHeight: '88vh', overflowY: 'auto' }}
            role="dialog"
            aria-modal="true"
            data-rename-modal="1"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="font-bold flex items-center gap-2">
                <Replace size={16} /> {t('renameTitle')}
              </div>
              <button type="button" className="mini-btn" onClick={() => !busy && setOpen(false)} aria-label={t('ntClose')}>
                <X size={15} />
              </button>
            </div>

            <div className="flex items-center gap-1.5" data-rename-tabs="1">
              <button
                type="button"
                className={`chip-btn ${tab === 'replace' ? 'chip-btn-active' : ''}`}
                onClick={() => setTab('replace')}
                data-rename-replace-tab="1"
              >
                {t('renameTabReplace')}
              </button>
              <button
                type="button"
                className={`chip-btn ${tab === 'typos' ? 'chip-btn-active' : ''}`}
                onClick={() => {
                  setTab('typos')
                  loadTyposFor(kind, entityId)
                }}
                data-rename-typos-tab="1"
              >
                {t('renameTyposTab')}
              </button>
            </div>

            {tab === 'replace' ? (
            <>
            <div className="flex flex-wrap items-center gap-2">
              <select
                className="input text-sm"
                style={{ width: 'auto' }}
                value={kind}
                onChange={(e) => {
                  const k = parseEntityKind(e.target.value)
                  const firstEnt = (k === 'location' ? locations : k === 'creature' ? creatures : characters)[0]
                  setKind(k)
                  setEntityId(firstEnt?.id ?? '')
                  setSourceForm(firstEnt ? (listEntitySourceForms(firstEnt)[0]?.value ?? '') : '')
                  setFormCounts({})
                  setPreview(null)
                  setAgree(false)
                }}
                data-rename-kind-select="1"
              >
                <option value="character">{t('renameKindCharacter')}</option>
                <option value="location">{t('renameKindLocation')}</option>
                <option value="creature">{t('renameKindCreature')}</option>
              </select>
              <select
                className="input text-sm flex-1"
                style={{ minWidth: 180 }}
                value={entityId}
                onChange={(e) => {
                  const id = e.target.value
                  const ent = list.find((x) => x.id === id)
                  setEntityId(id)
                  setSourceForm(ent ? (listEntitySourceForms(ent)[0]?.value ?? '') : '')
                  setFormCounts({})
                  setPreview(null)
                  setAgree(false)
                }}
                data-rename-entity-select="1"
              >
                <option value="" disabled>{t('renameEntityLabel')}</option>
                {list.map((o) => (
                  <option key={o.id} value={o.id}>{o.name}</option>
                ))}
              </select>
            </div>
            {activeEntity && (
              <div className="flex flex-col gap-2" data-rename-source="1">
                <div className="text-xs font-semibold">{t('renameSource')}</div>
                <div className="flex flex-wrap gap-1.5">
                  {listEntitySourceForms(activeEntity).map((sf) => {
                    const active = sourceForm === sf.value
                    return (
                      <button
                        key={sf.value}
                        type="button"
                        className={`chip-btn ${active ? 'chip-btn-active' : ''}`}
                        aria-pressed={active}
                        onClick={() => {
                          setSourceForm(sf.value)
                          setPreview(null)
                          setAgree(false)
                        }}
                        data-rename-source-form={sf.value}
                        data-count={formCounts[sf.value] ?? -1}
                      >
                        <span>{sf.value}</span>
                        <span className="chip text-[10px]">{formCounts[sf.value] ?? '…'}</span>
                      </button>
                    )
                  })}
                  <button
                    type="button"
                    className={`chip-btn ${sourceForm === ALL_FORMS ? 'chip-btn-active' : ''}`}
                    aria-pressed={sourceForm === ALL_FORMS}
                    onClick={() => {
                      setSourceForm(ALL_FORMS)
                      setPreview(null)
                      setAgree(false)
                    }}
                    data-rename-source-all="1"
                  >
                    {t('renameSourceAll')}
                  </button>
                </div>
                <div className="text-[11px]" style={{ color: 'var(--soft)' }}>{t('renameFormsHint')}</div>
              </div>
            )}

            <label className="flex flex-col gap-1 text-xs" style={{ color: 'var(--soft)' }}>
              <span className="font-semibold" data-rename-looking-for="1">
                {sourceForm === ALL_FORMS ? t('renameSourceAll') : t('renameLookingFor', { form: sourceForm || activeEntity?.name || '' })}
              </span>
              <span>{t('renameNewNameLabel')}</span>
              <input
                className="input"
                value={newName}
                placeholder={t('renameNewNamePlaceholder')}
                onChange={(e) => {
                  setNewName(e.target.value)
                  setPreview(null)
                  setAgree(false)
                }}
                data-rename-new-name="1"
              />
            </label>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={!entityId || !newName.trim() || Boolean(busy)}
                onClick={runPreview}
                data-rename-preview="1"
              >
                {busy === 'preview' && <Loader2 size={13} className="animate-spin" />} {t('renamePreview')}
              </button>
              {preview && (
                <span className="text-xs font-semibold" data-rename-total={preview.total}>
                  {t('renameOccurrencesCount', { n: preview.total })}
                </span>
              )}
            </div>

            {preview && (
              <div className="flex flex-col gap-2" data-rename-results="1" style={{ maxHeight: 260, overflowY: 'auto' }}>
                {scopeTotals.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 text-[11px]">
                    {scopeTotals.map((s) => (
                      <span key={s} className="chip">
                        {t(SCOPE_LABEL_KEY[s])}: {preview.counts[s]}
                      </span>
                    ))}
                  </div>
                )}
                {preview.groups.length === 0 ? (
                  <div className="text-xs" style={{ color: 'var(--soft)' }}>{t('renameEmptyPreview')}</div>
                ) : (
                  preview.groups.map((g) => (
                    <div key={`${g.scope}:${g.id}:${g.field}`} className="card p-2 text-xs space-y-1" data-rename-group={`${g.scope}:${g.field}`}>
                      <div className="font-semibold flex flex-wrap gap-1.5">
                        <span>{t(SCOPE_LABEL_KEY[g.scope])}</span>
                        <span style={{ color: 'var(--soft)' }}>· {t('renameFieldLabel')}: {g.field} · ×{g.count}</span>
                      </div>
                      {g.samples.map((s, i) => (
                        <div key={i} className="text-[11px] truncate" style={{ color: 'var(--soft)' }} title={s}>{s}</div>
                      ))}
                    </div>
                  ))
                )}
              </div>
            )}

            <div className="card p-3 text-xs space-y-2">
              <div>{t('renameWarning')}</div>
              <label className="flex items-center gap-2 cursor-pointer font-medium">
                <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} data-rename-agree="1" />
                <span>{t('renameAgree')}</span>
              </label>
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              {busy === 'apply' ? (
                <span className="text-xs flex items-center gap-1.5" data-rename-busy="1">
                  <Loader2 size={13} className="animate-spin" /> {t('renameApplying')}
                </span>
              ) : (
                <span className="text-[11px]" style={{ color: 'var(--soft)' }}>{t('renameUndoHint')}</span>
              )}
              <div className="flex gap-2">
                <button type="button" className="btn btn-ghost btn-sm" disabled={Boolean(busy)} onClick={() => setOpen(false)}>
                  {t('cmCancel')}
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={!preview || !agree || Boolean(busy)}
                  onClick={runApply}
                  data-rename-apply="1"
                >
                  {t('renameApply')}
                </button>
              </div>
            </div>
            </>
            ) : (
            <>
            <div className="flex flex-wrap items-center gap-2">
              <select
                className="input text-sm"
                style={{ width: 'auto' }}
                value={kind}
                onChange={(e) => {
                  const k = parseEntityKind(e.target.value)
                  const firstEnt = (k === 'location' ? locations : k === 'creature' ? creatures : characters)[0]
                  const nextId = firstEnt?.id ?? ''
                  setKind(k)
                  setEntityId(nextId)
                  setPreview(null)
                  loadTyposFor(k, nextId)
                }}
                data-rename-typo-kind-select="1"
              >
                <option value="character">{t('renameKindCharacter')}</option>
                <option value="location">{t('renameKindLocation')}</option>
                <option value="creature">{t('renameKindCreature')}</option>
              </select>
              <select
                className="input text-sm flex-1"
                style={{ minWidth: 180 }}
                value={entityId}
                onChange={(e) => {
                  const id = e.target.value
                  setEntityId(id)
                  loadTyposFor(kind, id)
                }}
                data-rename-typo-entity-select="1"
              >
                <option value="" disabled>{t('renameEntityLabel')}</option>
                {list.map((o) => (
                  <option key={o.id} value={o.id}>{o.name}</option>
                ))}
              </select>
            </div>
            <div className="text-[11px]" style={{ color: 'var(--soft)' }}>{t('renameTyposHint')}</div>

            {typosLoading ? (
              <div className="text-xs flex items-center gap-2" style={{ color: 'var(--soft)' }} data-rename-typos-loading="1">
                <Loader2 size={14} className="animate-spin" /> {t('renameTyposLoading')}
              </div>
            ) : visibleTypos.length === 0 ? (
              <div className="text-xs" style={{ color: 'var(--soft)' }} data-rename-typos-empty="1">{t('renameTyposEmpty')}</div>
            ) : (
              <div className="flex flex-col gap-1.5" data-rename-typos-list="1" style={{ maxHeight: 340, overflowY: 'auto' }}>
                {visibleTypos.map((g) => (
                  <div key={g.token} className="card p-2 flex flex-col gap-1.5" data-rename-typo-row={g.token}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-sm">
                        <span className="font-semibold">{g.token}</span>
                        <span className="text-xs" style={{ color: 'var(--soft)' }}> ×{g.count} → </span>
                        <span className="font-semibold">{g.form}</span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => runTypoGo(g)} data-rename-typo-go="1">
                          {t('renameTypoGo')}
                        </button>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          disabled={Boolean(busy)}
                          onClick={() => runTypoFix(g)}
                          data-rename-typo-fix="1"
                        >
                          {t('renameTypoFix')}
                        </button>
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => runTypoIgnore(g)} data-rename-typo-ignore="1">
                          {t('renameTypoIgnore')}
                        </button>
                      </div>
                    </div>
                    {g.occurrences[0] && (
                      <div className="text-[11px] truncate" style={{ color: 'var(--soft)' }} title={g.occurrences[0].snippet}>
                        {g.occurrences[0].chapterTitle || t('chUntitled')} · {g.occurrences[0].snippet}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
            </>
            )}

            {errorMsg && <div className="text-xs text-red-600" data-rename-error="1">{errorMsg}</div>}
          </div>
        </div>
      )}

      {pendingAction && (
        <ConfirmDialog
          title={pendingAction.title}
          body={pendingAction.body}
          onConfirm={() => {
            const run = pendingAction.run
            setPendingAction(null)
            run()
          }}
          onCancel={() => setPendingAction(null)}
        />
      )}

      {toast && (
        <div
          className="card p-3 flex flex-wrap items-center gap-3 shadow-lg"
          style={{ position: 'fixed', right: 20, bottom: 20, zIndex: 1300, maxWidth: 440 }}
          role="status"
          data-rename-toast="1"
        >
          <span className="text-sm">{toast.text}</span>
          {toast.canUndo && (
            <button type="button" className="btn btn-primary btn-sm" disabled={busy === 'undo'} onClick={runUndo} data-rename-undo="1">
              {busy === 'undo' ? <Loader2 size={13} className="animate-spin" /> : <Undo2 size={13} />} {t('renameUndo')}
            </button>
          )}
        </div>
      )}
    </>,
    document.body,
  )
}


