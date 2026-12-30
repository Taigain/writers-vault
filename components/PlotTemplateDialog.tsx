'use client'

import { useState } from 'react'
import { createPortal } from 'react-dom'
import { X, LayoutTemplate, Lock } from 'lucide-react'
import { useLang } from '@/lib/useLang'
import { PLOT_TEMPLATES } from '@/lib/plottemplates'
import { applyPlotTemplate } from '@/lib/actions'
import { usePremium } from './LicenseProvider'

export default function PlotTemplateDialog({
  bookId,
  onClose,
  onApplied,
}: {
  bookId: string
  onClose: () => void
  onApplied: (name: string) => void
}) {
  const { t, lang } = useLang()
  // Единый источник гейта: usePremium('plotTemplates') (pro/trial/admin/OPEN/dev → unlocked).
  const { shown: tplShown, unlocked: tplUnlocked, open: openLicense } = usePremium('plotTemplates')
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)

  const apply = async (id: string) => {
    if (!tplUnlocked) {
      openLicense()
      return
    }
    setBusy(id)
    setMsg(null)
    const tpl = PLOT_TEMPLATES.find((x) => x.id === id)
    const local = tpl ? (lang === 'ru' ? tpl.ru : tpl.en) : null
    try {
      const res = await applyPlotTemplate(bookId, id, lang === 'ru' ? 'ru' : 'en')
      if (res.ok && local) {
        onApplied(local.name)
        onClose()
        return
      }
      setMsg(t('ptApplyError'))
    } catch {
      setMsg(t('ptApplyError'))
    } finally {
      setBusy(null)
    }
  }

  // state1 (premium hidden): модалка шаблонов полностью скрыта.
  if (!tplShown) return null

  return createPortal(
    <div
      className="fixed inset-0 flex items-center justify-center p-6"
      style={{ background: 'rgba(20, 17, 14, 0.45)', zIndex: 350 }}
      onClick={onClose}
    >
      <div
        className="card p-5 w-full max-w-2xl space-y-3"
        style={{ maxHeight: '86vh', overflowY: 'auto' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <span className="font-bold text-lg flex items-center gap-2">
            <LayoutTemplate size={16} /> {t('ptTemplates')}
          </span>
          <button type="button" className="mini-btn" onClick={onClose}>
            <X size={14} />
          </button>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {PLOT_TEMPLATES.map((tpl) => {
            const local = lang === 'ru' ? tpl.ru : tpl.en
            return (
              <div key={tpl.id} className="card p-3 space-y-2">
                <div className="font-semibold">{local.name}</div>
                <div className="text-xs" style={{ color: 'var(--soft)' }}>{local.desc}</div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="chip">{t('ptBeats', { n: String(local.beats.length) })}</span>
                  {local.beats.slice(0, 3).map((b) => (
                    <span key={b} className="text-xs" style={{ color: 'var(--soft)' }}>{b}</span>
                  ))}
                </div>
                <div className="flex justify-end">
                  {tplUnlocked ? (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={busy === tpl.id}
                      onClick={() => void apply(tpl.id)}
                      data-plot-template-apply={tpl.id}
                    >
                      {t('ptApply')}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => openLicense()}
                      data-plot-template-locked={tpl.id}
                    >
                      <Lock size={12} /> {t('ptApply')} <span className="chip text-[10px]">Pro</span>
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
        {msg && <div className="text-xs" style={{ color: '#8c3a2b' }}>{msg}</div>}
        <div className="text-xs" style={{ color: 'var(--soft)' }}>{t('ptExistsNote')}</div>
        <div className="text-xs" style={{ color: 'var(--soft)' }}>{t('ptHint')}</div>
      </div>
    </div>,
    document.body,
  )
}
