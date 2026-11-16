'use client'

import { X } from 'lucide-react'
import { useLang } from '@/lib/useLang'
import { findRepeats, synonymsFor, type RepeatFinding } from '@/lib/repeats'

export default function RepeatsPanel({
  content,
  caret,
  onJump,
  onReplace,
  onReplaceDouble,
  onClose,
}: {
  content: string
  caret: number
  onJump: (from: number, to: number) => void
  onReplace: (from: number, to: number, replacement: string) => void
  onReplaceDouble: (from: number, to: number) => void
  onClose: () => void
}) {
  const { t } = useLang()
  const findings = findRepeats(content)

  const targetFor = (f: RepeatFinding) => {
    const sel = f.occurrences.find((o) => o.from === caret) ?? f.occurrences.find((o) => o.from >= caret)
    return sel ?? f.occurrences[0]
  }

  return (
    <div className="card p-3 mt-2 space-y-2" style={{ background: 'var(--soft-bg)' }} data-repeats-panel="1">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold">
          {t('rpTitle')} · {findings.length}
        </span>
        <button type="button" className="mini-btn" title={t('rpClose')} onClick={onClose}>
          <X size={13} />
        </button>
      </div>
      <div className="text-xs" style={{ color: 'var(--soft)' }}>{t('rpHint')}</div>
      {findings.length === 0 ? (
        <div className="text-xs" style={{ color: 'var(--soft)' }}>{t('rpEmpty')}</div>
      ) : (
        <div className="space-y-2 max-h-72 overflow-y-auto">
          {findings.map((f, i) => {
            const syn = synonymsFor(f)
            return (
              <div key={`${f.kind}-${f.form}-${i}`} className="card p-2 space-y-1.5" data-repeat-card={f.kind}>
                <div className="flex items-center gap-2 text-xs">
                  <span className="chip">
                    {f.kind === 'tag'
                      ? t('rpRepeatsTag')
                      : f.kind === 'start'
                        ? t('rpRepeatsStart')
                        : f.kind === 'double'
                          ? t('rpRepeatsDouble')
                          : t('rpRepeatsWord')}
                  </span>
                  <span className="font-semibold">{f.form}</span>
                  {f.lemma && <span style={{ color: 'var(--soft)' }}>→ {f.lemma}</span>}
                  <span className="ml-auto flex gap-1" style={{ color: 'var(--soft)' }}>
                    <span>{t('rpCount', { n: String(f.count) })}</span>
                    {f.windowHint > 0 && <span>· {t('rpWindow', { n: String(f.window ?? f.windowHint) })}</span>}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1">
                  {f.occurrences.slice(0, 12).map((o, k) => (
                    <button
                      key={k}
                      type="button"
                      className="chip text-xs"
                      title={`${o.from}–${o.to}`}
                      onClick={() => onJump(o.from, o.to)}
                    >
                      {o.snippet}
                    </button>
                  ))}
                </div>
                {f.kind === 'start' ? (
                  <div className="text-xs" style={{ color: 'var(--soft)' }}>{t('rpStartHint')}</div>
                ) : f.kind === 'double' ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs" style={{ color: 'var(--soft)' }}>{t('rpDoubleHint')}</span>
                    <button
                      type="button"
                      className="chip text-xs"
                      onClick={() => {
                        const last = f.occurrences[f.occurrences.length - 1]
                        onReplaceDouble(last.from, last.to)
                      }}
                    >
                      {t('rpDoubleFix')}
                    </button>
                  </div>
                ) : syn.length === 0 ? (
                  <div className="text-xs" style={{ color: 'var(--soft)' }}>{t('rpNoPack')}</div>
                ) : (
                  <div className="flex flex-wrap gap-1">
                    {syn.map((s) => {
                      const tgt = targetFor(f)
                      return (
                        <button
                          key={s}
                          type="button"
                          className="chip text-xs"
                          onClick={() => onReplace(tgt.from, tgt.to, s)}
                        >
                          {s}
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
