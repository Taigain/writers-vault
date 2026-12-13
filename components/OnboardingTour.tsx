'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { useLang } from '@/lib/useLang'
import { usePlanStatus } from '@/lib/planStatus'
import type { StrKey } from '@/lib/i18n'

const DONE_KEY = 'wv-onboard-done'

type Step = {
  /** Селектор цели; null — карточка по центру. */
  target: string | null
  titleKey: StrKey
  textKey: StrKey
  /** Шаг премиум-тематики: скрывается, когда премиум не виден (state1). */
  pro?: boolean
}

const STEPS: Step[] = [
  { target: '[data-sb-books]', titleKey: 'onbStep1', textKey: 'onbStep1' },
  { target: '[data-onb-create]', titleKey: 'onbStep2', textKey: 'onbStep2' },
  { target: null, titleKey: 'onbStep3', textKey: 'onbStep3' },
  { target: null, titleKey: 'onbStep4', textKey: 'onbStep4' },
  { target: null, titleKey: 'onbStep5', textKey: 'onbStep5' },
  { target: '[data-sb-settings]', titleKey: 'onbStep6', textKey: 'onbStep6' },
  { target: '[data-sb-features]', titleKey: 'onbStep7', textKey: 'onbStep7' },
  { target: '[data-sb-features]', titleKey: 'onbStep8', textKey: 'onbStep8', pro: true },
]

type Box = { top: number; left: number; width: number; height: number } | null

export default function OnboardingTour({ force }: { force?: boolean }) {
  const { t } = useLang()
  const plan = usePlanStatus()
  // Инициализация из localStorage в ленивом инициализаторе: без setState в эффекте
  // и без рассинхрона SSR (на сервере localStorage нет — вернётся false).
  const [running, setRunning] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false
    if (force) return true
    try {
      return localStorage.getItem(DONE_KEY) !== '1'
    } catch {
      return false
    }
  })
  const [idx, setIdx] = useState(0)
  const [box, setBox] = useState<Box>(null)

  const steps = useMemo(() => STEPS.filter((s) => !(s.pro && plan.view === 'hidden')), [plan.view])

  const finish = useCallback(() => {
    try {
      localStorage.setItem(DONE_KEY, '1')
    } catch {
      /* ignore */
    }
    setRunning(false)
  }, [])

  // Позиция подсветки цели: считаем в layout-эффекте (DOM уже смонтирован).
  useEffect(() => {
    if (!running) return
    const measure = () => {
      const step = steps[idx]
      if (!step?.target) {
        setBox(null)
        return
      }
      const el = document.querySelector(step.target)
      if (!el) {
        setBox(null)
        return
      }
      const r = el.getBoundingClientRect()
      setBox({ top: r.top, left: r.left, width: r.width, height: r.height })
    }
    measure()
    window.addEventListener('resize', measure)
    window.addEventListener('scroll', measure, true)
    return () => {
      window.removeEventListener('resize', measure)
      window.removeEventListener('scroll', measure, true)
    }
  }, [running, idx, steps])

  // Esc — пропустить обучение.
  useEffect(() => {
    if (!running) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') finish()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [running, finish])

  if (!running) return null
  const step = steps[idx]
  if (!step) return null

  const [title, text] = t(step.titleKey).split('|')
  const isLast = idx >= steps.length - 1

  const cardStyle: React.CSSProperties = box
    ? {
        position: 'fixed',
        top: Math.min(window.innerHeight - 220, box.top + box.height + 12),
        left: Math.max(16, Math.min(window.innerWidth - 336, box.left)),
        width: 320,
        zIndex: 501,
      }
    : {
        position: 'fixed',
        top: '50%',
        left: '50%',
        transform: 'translate(-50%, -50%)',
        width: 320,
        zIndex: 501,
      }

  return createPortal(
    <div data-onb-tour="1">
      <div
        className="fixed inset-0"
        style={{ background: 'rgba(20,17,14,.55)', zIndex: 499 }}
        onClick={finish}
      />
      {box && (
        <div
          style={{
            position: 'fixed',
            top: box.top - 4,
            left: box.left - 4,
            width: box.width + 8,
            height: box.height + 8,
            border: '2px solid var(--gold)',
            borderRadius: 10,
            boxShadow: '0 0 0 9999px rgba(20,17,14,.55)',
            pointerEvents: 'none',
            zIndex: 500,
          }}
          data-onb-target="1"
        />
      )}
      <div className="card p-5 flex flex-col gap-3" style={cardStyle} data-onb-card="1">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs" style={{ color: 'var(--soft)' }}>{idx + 1} / {steps.length}</span>
          <button type="button" className="mini-btn" onClick={finish} aria-label="close">
            <X size={14} />
          </button>
        </div>
        <div className="text-base font-bold">{title}</div>
        <div className="text-sm" style={{ color: 'var(--soft)' }}>{text}</div>
        <div className="flex items-center justify-end gap-2">
          <button type="button" className="text-xs underline" style={{ background: 'none', border: 'none', color: 'var(--soft)' }} onClick={finish}>
            {t('onbSkip')}
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => (isLast ? finish() : setIdx((i) => i + 1))}
            data-onb-next="1"
          >
            {isLast ? t('onbDone') : t('onbNext')}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}

/** Снять флаг обучения (кнопка «Показать обучение снова» на /help). */
export function resetOnboarding(): void {
  try {
    localStorage.removeItem(DONE_KEY)
  } catch {
    /* ignore */
  }
}
