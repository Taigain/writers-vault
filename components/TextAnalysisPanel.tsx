'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ScanSearch, Plus, Ban, Sparkles, Check, X, ChevronDown, ChevronRight } from 'lucide-react'
import { useLang } from '@/lib/useLang'
import { usePremium } from '@/components/LicenseProvider'
import { ANALYSIS_CANDIDATES_ENABLED, ANALYSIS_MENTIONS_ENABLED } from '@/lib/flags'
import {
  buildGazetteer,
  buildGazetteerLemmas,
  findMentions,
  findCandidates,
  extractTemplates,
  type Candidate,
  type GazEntity,
  type TemplateHit,
} from '@/lib/textAnalysis'
import type { StrKey } from '@/lib/i18n'
import {
  promoteAnalysisCandidate,
  ignoreAnalysisWord,
  applySuggestion,
  dismissSuggestion,
  createLocation,
  addCharacterRelation,
  createTimelineEvent,
} from '@/lib/actions'

const CAND_LIMIT = 10
const SUG_LIMIT = 8

function openKey(bookId: string): string {
  return 'wv-analysis-open:' + bookId
}

type Props = {
  bookId: string
  content: string
  entities: GazEntity[]
  ignored: string[]
  dismissed: { entityId: string; kind: string; value: string }[]
  characters: { id: string; name: string }[]
}

type CandidateRowProps = {
  c: Candidate
  busy: boolean
  onRun: (fn: () => Promise<unknown>) => Promise<void>
  bookId: string
  t: (k: StrKey, v?: Record<string, string | number>) => string
}

function CandidateRow({ c, busy, onRun, bookId, t }: CandidateRowProps) {
  return (
    <div className="flex items-center gap-2 flex-wrap text-xs" data-candidate={c.text} data-candidate-bucket={c.bucket}>
      <span className="font-bold">{c.text}</span>
      <span style={{ color: 'var(--soft)' }}>×{c.count}</span>
      {c.lemma && <span className="chip" title={c.lemma} data-candidate-lemma={c.lemma}>{c.lemma}</span>}
      <button
        type="button"
        className="btn btn-ghost btn-sm"
        disabled={busy}
        onClick={() => onRun(() => promoteAnalysisCandidate(bookId, c.text, 'character'))}
        data-candidate-to-char="1"
      >
        <Plus size={11} /> {t('taToCharacters')}
      </button>
      <button
        type="button"
        className="btn btn-ghost btn-sm"
        disabled={busy}
        onClick={() => onRun(() => promoteAnalysisCandidate(bookId, c.text, 'location'))}
        data-candidate-to-loc="1"
      >
        <Plus size={11} /> {t('taToLocations')}
      </button>
      <button
        type="button"
        className="mini-btn"
        disabled={busy}
        title={t('taIgnore')}
        onClick={() => onRun(() => ignoreAnalysisWord(bookId, c.text))}
        data-candidate-ignore="1"
      >
        <Ban size={11} />
      </button>
    </div>
  )
}

export default function TextAnalysisPanel({ bookId, content, entities, ignored, dismissed, characters }: Props) {
  const { t } = useLang()
  const router = useRouter()
  const { unlocked: sugUnlocked } = usePremium('textSuggestions')
  const [highlight, setHighlight] = useState(false)
  const [busy, setBusy] = useState(false)
  // По умолчанию панель СВЁРНУТА; состояние персистится в localStorage.
  const [open, setOpen] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false
    try {
      return localStorage.getItem(openKey(bookId)) === '1'
    } catch {
      return false
    }
  })
  const [candLimit, setCandLimit] = useState(CAND_LIMIT)
  const [sugLimit, setSugLimit] = useState(SUG_LIMIT)
  const [placeOpen, setPlaceOpen] = useState(false)

  const gazetteer = useMemo(() => buildGazetteer(entities), [entities])
  const gazetteerLemmas = useMemo(() => buildGazetteerLemmas(entities), [entities])
  const ignoreSet = useMemo(() => new Set(ignored.map((w) => w.toLowerCase())), [ignored])
  const candidates = useMemo(
    () => findCandidates(content, gazetteer, ignoreSet, gazetteerLemmas),
    [content, gazetteer, ignoreSet, gazetteerLemmas],
  )
  const personCandidates = useMemo(() => candidates.filter((c) => c.bucket === 'person'), [candidates])
  const placeCandidates = useMemo(() => candidates.filter((c) => c.bucket === 'place'), [candidates])
  const mentions = useMemo(() => findMentions(content, gazetteer), [content, gazetteer])

  const dismissedSet = useMemo(
    () => new Set(dismissed.map((d) => d.entityId + '|' + d.kind + '|' + d.value)),
    [dismissed],
  )
  const suggestions = useMemo(() => {
    if (!sugUnlocked) return []
    return extractTemplates(content, entities).filter((h) => {
      const ent = entities.find((e) => e.type === 'character' && h.snippet.toLowerCase().includes(e.name.toLowerCase()))
      return !ent || !dismissedSet.has(ent.id + '|' + h.kind + '|' + h.value)
    })
  }, [content, entities, sugUnlocked, dismissedSet])

  const byType = useMemo(() => {
    const chars = new Set(entities.filter((e) => e.type === 'character').map((e) => e.id))
    let c = 0
    let l = 0
    for (const m of mentions) {
      if (chars.has(m.entityId)) c += 1
      else l += 1
    }
    return { c, l }
  }, [entities, mentions])

  useEffect(() => {
    try {
      document.body.dataset.entitiesHighlight = highlight ? '1' : '0'
    } catch {
      /* ignore */
    }
  }, [highlight])

  const toggleOpen = () => {
    setOpen((v) => {
      const next = !v
      try {
        localStorage.setItem(openKey(bookId), next ? '1' : '0')
      } catch {
        /* ignore */
      }
      return next
    })
  }

  const run = useCallback(
    async (fn: () => Promise<unknown>) => {
      setBusy(true)
      try {
        await fn()
        router.refresh()
      } finally {
        setBusy(false)
      }
    },
    [router],
  )

  const kindLabel = (k: TemplateHit['kind']) =>
    t(('taKind' + k.charAt(0).toUpperCase() + k.slice(1)) as Parameters<typeof t>[0])

  const fieldLabel = (field: string) => {
    const key = ('sugField' + field.charAt(0).toUpperCase() + field.slice(1)) as Parameters<typeof t>[0]
    return t(key)
  }

  const findChar = (name: string) =>
    characters.find((c) => c.name.toLowerCase() === name.toLowerCase()) ?? null

  /** Строка-семантика предложения (бейдж kind + описание). */
  const suggestionLine = (h: TemplateHit) => {
    if (h.kind === 'place') return t('sugTargetLocation', { name: h.value })
    if (h.kind === 'kinship') return t('sugTargetRelation', { name: h.targetName || '—', value: h.value })
    if (h.kind === 'event') return t('sugTargetEvent', { value: h.value })
    return t('sugTargetField', {
      name: h.targetName || '—',
      field: fieldLabel(h.field),
      value: h.value,
    })
  }

  /** Применить предложение по типу. */
  const acceptSuggestion = (h: TemplateHit) => {
    if (h.kind === 'place') {
      return run(() => createLocation(bookId, h.value))
    }
    if (h.kind === 'event') {
      return run(() =>
        createTimelineEvent(bookId, {
          dateType: 'book',
          date: '',
          bookYear: null,
          bookDay: null,
          description: h.value,
          summary: h.value,
          chapterId: null,
          tag: null,
        }),
      )
    }
    if (h.kind === 'kinship') {
      const target = findChar(h.targetName)
      const relative = findChar(h.value.replace(/^[^\s]+\s+/, ''))
      if (target && relative && target.id !== relative.id) {
        return run(() => addCharacterRelation(target.id, relative.id, h.value))
      }
      if (target) return run(() => applySuggestion(bookId, target.id, h.field, h.value, h.kind))
      return Promise.resolve()
    }
    const target = characters.find((ch) => h.snippet.toLowerCase().includes(ch.name.toLowerCase()))
    if (!target) return Promise.resolve()
    return run(() => applySuggestion(bookId, target.id, h.field, h.value, h.kind))
  }

  const dismiss = (h: TemplateHit) => {
    const target = characters.find((ch) => h.snippet.toLowerCase().includes(ch.name.toLowerCase()))
    const entityId = target?.id ?? h.targetName ?? h.kind
    return run(() => dismissSuggestion(bookId, entityId, h.kind, h.value))
  }

  if (!ANALYSIS_MENTIONS_ENABLED && !ANALYSIS_CANDIDATES_ENABLED) {
    return (
      <div className="card p-4 flex flex-col gap-2" data-analysis-disabled="1">
        <div className="text-sm font-bold flex items-center gap-2">
          <ScanSearch size={15} /> {t('taTitle')}
        </div>
        <div className="text-xs" style={{ color: 'var(--soft)' }} data-analysis-disabled-note="1">
          {t('analysisDisabledNote')}
        </div>
        <a className="text-xs" href="/help#analysis" data-analysis-disabled-link="1" style={{ color: 'var(--gold)' }}>
          {t('analysisDisabledLink')}
        </a>
      </div>
    )
  }

  return (
    <div className="card p-4 flex flex-col gap-3" data-analysis-panel="1" data-analysis-mentions={ANALYSIS_MENTIONS_ENABLED ? '1' : '0'} data-analysis-candidates={ANALYSIS_CANDIDATES_ENABLED ? '1' : '0'}>
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="font-bold text-sm flex items-center gap-2">
          <ScanSearch size={15} /> {t('taTitle')}
        </div>
        <div className="flex items-center gap-2">
          {ANALYSIS_MENTIONS_ENABLED && (
            <button
              type="button"
              className={`mini-btn ${highlight ? 'chip-btn-active' : ''}`}
              title={t('taToggle')}
              aria-pressed={highlight}
              onClick={() => setHighlight((v) => !v)}
              data-entities-toggle="1"
            >
              <Sparkles size={14} />
            </button>
          )}
          <button
            type="button"
            className="mini-btn"
            title={open ? t('analysisCollapse') : t('analysisExpand')}
            aria-expanded={open}
            aria-label={open ? t('analysisCollapse') : t('analysisExpand')}
            onClick={toggleOpen}
            data-analysis-toggle="1"
          >
            {open ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
          </button>
        </div>
      </div>

      <div className="text-xs" style={{ color: 'var(--soft)' }} data-analysis-counts="1">
        {ANALYSIS_MENTIONS_ENABLED ? (
          <span data-analysis-mentions-summary="1">
            {t('analysisMentionsSummary', { m: byType.c + byType.l, c: byType.c, l: byType.l })}
          </span>
        ) : (
          t('analysisCounts', {
            m: byType.c + byType.l,
            c: candidates.length,
            s: suggestions.length,
          })
        )}
      </div>

      {!open && (
        <div className="text-xs" style={{ color: 'var(--soft)' }} data-analysis-collapsed="1" />
      )}

      {open && !ANALYSIS_CANDIDATES_ENABLED && (
        <div className="text-xs" style={{ color: 'var(--soft)' }} data-analysis-candidates-off="1">
          {t('analysisCandidatesOff')}
        </div>
      )}

      {open && ANALYSIS_CANDIDATES_ENABLED && (
        <>
      <div>
        <div className="text-xs font-bold mb-2" data-analysis-person-title="1">{t('taCandidatesPerson')}</div>
        <div className="text-xs mb-2" style={{ color: 'var(--soft)' }} data-analysis-hint="1">{t('taCandidatesHint')}</div>
        {personCandidates.length === 0 ? (
          <div className="text-xs" style={{ color: 'var(--soft)' }}>{t('taNoCandidates')}</div>
        ) : (
          <div className="flex flex-col gap-1.5" data-analysis-candidates="1" data-analysis-person="1">
            {personCandidates.slice(0, candLimit).map((c) => (
              <CandidateRow key={c.text} c={c} busy={busy} onRun={run} bookId={bookId} t={t} />
            ))}
            {personCandidates.length > candLimit && (
              <button
                type="button"
                className="btn btn-ghost btn-sm self-start"
                onClick={() => setCandLimit((n) => n + CAND_LIMIT)}
                data-analysis-more-candidates="1"
              >
                {t('analysisMore')}
              </button>
            )}
          </div>
        )}
        <div className="mt-3">
          <button
            type="button"
            className="text-xs font-bold"
            style={{ display: 'flex', alignItems: 'center', gap: 4, background: 'none', border: 'none', padding: 0, color: 'inherit', cursor: 'pointer' }}
            aria-expanded={placeOpen}
            onClick={() => setPlaceOpen((v) => !v)}
            data-analysis-place-toggle="1"
          >
            {placeOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />} {t('taCandidatesPlaces')} ({placeCandidates.length})
          </button>
          {placeOpen && (
            <div className="flex flex-col gap-1.5 mt-1.5" data-analysis-places="1">
              {placeCandidates.length === 0 ? (
                <div className="text-xs" style={{ color: 'var(--soft)' }}>{t('taNoCandidatesPlaces')}</div>
              ) : (
                placeCandidates.slice(0, candLimit).map((c) => (
                  <CandidateRow key={c.text} c={c} busy={busy} onRun={run} bookId={bookId} t={t} />
                ))
              )}
            </div>
          )}
        </div>
      </div>


      {sugUnlocked && (
        <div data-analysis-suggestions="1">
          <div className="text-xs font-bold mb-2">{t('taSuggestions')}</div>
          {suggestions.length === 0 ? (
            <div className="text-xs" style={{ color: 'var(--soft)' }}>{t('taNoSuggestions')}</div>
          ) : (
            <div className="flex flex-col gap-2">
              {suggestions.slice(0, sugLimit).map((h, i) => {
                return (
                  <div key={h.kind + h.value + i} className="text-xs flex flex-col gap-1" data-suggestion={h.kind}>
                    <div>
                      <span className="chip">{kindLabel(h.kind)}</span> {suggestionLine(h)}
                    </div>
                    <div style={{ color: 'var(--soft)' }}>…{h.snippet}…</div>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={busy}
                        onClick={() => void acceptSuggestion(h)}
                        data-suggestion-accept="1"
                        data-sug-accept="1"
                      >
                        <Check size={11} /> {t('sugAccept')}
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        disabled={busy}
                        onClick={() => void dismiss(h)}
                        data-suggestion-dismiss="1"
                        data-sug-dismiss="1"
                      >
                        <X size={11} /> {t('sugDismiss')}
                      </button>
                    </div>
                  </div>
                )
              })}
              {suggestions.length > sugLimit && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm self-start"
                  onClick={() => setSugLimit((n) => n + SUG_LIMIT)}
                  data-analysis-more-suggestions="1"
                >
                  {t('analysisMore')}
                </button>
              )}
            </div>
          )}
        </div>
      )}
        </>
      )}
    </div>
  )
}
