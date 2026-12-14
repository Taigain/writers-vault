'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ScanSearch, Plus, Ban, Sparkles, Check, X } from 'lucide-react'
import { useLang } from '@/lib/useLang'
import { usePremium } from '@/components/LicenseProvider'
import {
  buildGazetteer,
  findMentions,
  findCandidates,
  extractTemplates,
  type GazEntity,
  type TemplateHit,
} from '@/lib/textAnalysis'
import { promoteAnalysisCandidate, ignoreAnalysisWord, applySuggestion, dismissSuggestion } from '@/lib/actions'

type Props = {
  bookId: string
  content: string
  entities: GazEntity[]
  ignored: string[]
  dismissed: { entityId: string; kind: string; value: string }[]
  characters: { id: string; name: string }[]
}

export default function TextAnalysisPanel({ bookId, content, entities, ignored, dismissed, characters }: Props) {
  const { t } = useLang()
  const router = useRouter()
  const { unlocked: sugUnlocked } = usePremium('textSuggestions')
  const [highlight, setHighlight] = useState(false)
  const [busy, setBusy] = useState(false)

  const gazetteer = useMemo(() => buildGazetteer(entities), [entities])
  const ignoreSet = useMemo(() => new Set(ignored.map((w) => w.toLowerCase())), [ignored])
  const candidates = useMemo(() => findCandidates(content, gazetteer, ignoreSet), [content, gazetteer, ignoreSet])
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

  return (
    <div className="card p-4 flex flex-col gap-3" data-analysis-panel="1">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="font-bold text-sm flex items-center gap-2">
          <ScanSearch size={15} /> {t('taTitle')}
        </div>
        <button
          type="button"
          className={`mini-btn ${highlight ? 'chip-btn-active' : ''}`}
          title={t('taToggle')}
          onClick={() => setHighlight((v) => !v)}
          data-entities-toggle="1"
        >
          <Sparkles size={14} />
        </button>
      </div>

      <div className="text-xs" style={{ color: 'var(--soft)' }} data-analysis-counts="1">
        {t('taMentions')}: {byType.c + byType.l} · персонажи {byType.c} · места {byType.l}
      </div>

      <div>
        <div className="text-xs font-bold mb-2">{t('taCandidates')}</div>
        {candidates.length === 0 ? (
          <div className="text-xs" style={{ color: 'var(--soft)' }}>{t('taNoCandidates')}</div>
        ) : (
          <div className="flex flex-col gap-1.5" data-analysis-candidates="1">
            {candidates.slice(0, 12).map((c) => (
              <div key={c.text} className="flex items-center gap-2 flex-wrap text-xs" data-candidate={c.text}>
                <span className="font-bold">{c.text}</span>
                <span style={{ color: 'var(--soft)' }}>×{c.count}</span>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={busy}
                  onClick={() => run(() => promoteAnalysisCandidate(bookId, c.text, 'character'))}
                  data-candidate-to-char="1"
                >
                  <Plus size={11} /> {t('taToCharacters')}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={busy}
                  onClick={() => run(() => promoteAnalysisCandidate(bookId, c.text, 'location'))}
                  data-candidate-to-loc="1"
                >
                  <Plus size={11} /> {t('taToLocations')}
                </button>
                <button
                  type="button"
                  className="mini-btn"
                  disabled={busy}
                  title={t('taIgnore')}
                  onClick={() => run(() => ignoreAnalysisWord(bookId, c.text))}
                  data-candidate-ignore="1"
                >
                  <Ban size={11} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>


      {sugUnlocked && (
        <div data-analysis-suggestions="1">
          <div className="text-xs font-bold mb-2">{t('taSuggestions')}</div>
          {suggestions.length === 0 ? (
            <div className="text-xs" style={{ color: 'var(--soft)' }}>{t('taNoSuggestions')}</div>
          ) : (
            <div className="flex flex-col gap-2">
              {suggestions.slice(0, 10).map((h, i) => {
                const target = characters.find((ch) => h.snippet.toLowerCase().includes(ch.name.toLowerCase()))
                return (
                  <div key={h.kind + h.value + i} className="text-xs flex flex-col gap-1" data-suggestion={h.kind}>
                    <div>
                      <span className="chip">{kindLabel(h.kind)}</span> {h.value}
                    </div>
                    <div style={{ color: 'var(--soft)' }}>…{h.snippet}…</div>
                    {target && (
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          disabled={busy}
                          onClick={() => run(() => applySuggestion(bookId, target.id, h.field, h.value, h.kind))}
                          data-suggestion-accept="1"
                        >
                          <Check size={11} /> {t('taAccept')}
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          disabled={busy}
                          onClick={() => run(() => dismissSuggestion(bookId, target.id, h.kind, h.value))}
                          data-suggestion-dismiss="1"
                        >
                          <X size={11} /> {t('taDismiss')}
                        </button>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
