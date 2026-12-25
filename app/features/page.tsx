'use client'

import { Check, Crown, KeyRound, Lock, Sparkles } from 'lucide-react'
import { useLang } from '@/lib/useLang'
import { usePlanStatus } from '@/lib/planStatus'
import { useLicense } from '@/components/LicenseProvider'
import { baseFeatures, proFeatures, featuresProMode, type Feature } from '@/lib/features'
import { PAYMENTS_ENABLED, premiumShown } from '@/lib/premium'

/**
 * Справочник функций: базовые возможности и возможности Pro из фактических гейтов.
 * №141: Pro-секция видна всегда, когда премиум показан (premiumShown) — не только в Pro.
 * В бесплатной версии — locked-карточки (замок + бейдж Pro) и CTA-панель оформления/ввода ключа.
 */
export default function FeaturesPage() {
  const { t } = useLang()
  const plan = usePlanStatus()
  const { open } = useLicense()

  const base = baseFeatures()
  const pro = proFeatures()
  const proMode = featuresProMode({
    premiumVisible: premiumShown('cloudSync'),
    isPro: plan.isPro,
    view: plan.view,
    paymentsEnabled: PAYMENTS_ENABLED,
    canBuy: plan.canBuy,
  })
  const proVisible = proMode !== 'hidden'
  const unlocked = proMode === 'unlocked'

  const onCta = () => {
    open()
    if (proMode === 'key' && typeof document !== 'undefined') {
      // Штатный путь диалога лицензии: раскрываем блок ввода кода (восстановление — в Настройках).
      setTimeout(() => {
        try {
          const block = document.querySelector('[data-code-block="1"]')
          if (!block) (document.querySelector('[data-code-toggle="1"]') as HTMLButtonElement | null)?.click()
        } catch {
          /* диалог уже закрыт */
        }
      }, 80)
    }
  }

  const card = (f: Feature, isPro: boolean) => {
    const raw = t(('feat_' + f.id) as Parameters<typeof t>[0])
    const [title, desc] = raw.split('|')
    const locked = isPro && !unlocked
    return (
      <div
        key={f.id}
        className="card p-4 flex items-start gap-3"
        data-feature={f.id}
        data-feature-disabled={f.disabled ? '1' : undefined}
        data-feature-locked={locked ? '1' : undefined}
        data-feature-enabled={isPro && unlocked ? '1' : undefined}
      >
        <span
          className="flex items-center justify-center rounded-full flex-none"
          style={{
            width: 26,
            height: 26,
            background: isPro ? 'rgba(201,162,79,0.16)' : 'var(--soft-bg)',
            color: isPro ? 'var(--gold)' : 'var(--soft)',
          }}
        >
          {locked ? <Lock size={13} /> : isPro ? <Crown size={13} /> : <Check size={13} />}
        </span>
        <div>
          <div className="text-sm font-bold flex items-center gap-2 flex-wrap">
            {title}
            {locked && (
              <span className="chip text-[10px]" data-feature-badge="locked">
                {t('featLocked')}
              </span>
            )}
            {isPro && unlocked && (
              <span className="chip text-[10px]" data-feature-badge="included">
                {t('featIncluded')}
              </span>
            )}
            {f.disabled && <span className="chip" data-feature-badge="disabled">{t('featDisabled')}</span>}
          </div>
          <div className="text-xs mt-1" style={{ color: 'var(--soft)' }}>{desc}</div>
        </div>
      </div>
    )
  }

  return (
    <div className="p-6 max-w-4xl mx-auto" data-features-page="1">
      <h1 className="text-2xl font-bold mb-2 flex items-center gap-2">
        <Sparkles size={20} /> {t('featTitle')}
      </h1>

      <section className="mb-8" data-features-base="1">
        <h2 className="text-lg font-bold mb-1">{t('featBase')}</h2>
        <div className="text-xs mb-4" style={{ color: 'var(--soft)' }}>{t('featBaseNote')}</div>
        <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))' }}>
          {base.map((f) => card(f, false))}
        </div>
      </section>

      {proVisible && (
        <section id="pro" className="mb-8" data-features-pro="1" data-features-pro-section="1" data-features-pro-mode={proMode}>
          <h2 className="text-lg font-bold mb-1 flex items-center gap-2">
            <Crown size={16} /> {t('featProSection')}
          </h2>
          <div className="text-xs mb-4" style={{ color: 'var(--soft)' }}>{t('featProTeaser')}</div>

          {unlocked ? (
            <div className="chip mb-4 inline-flex items-center gap-1" data-features-included="1">
              <Check size={12} /> {t('featIncluded')}
            </div>
          ) : (
            <div className="card p-3 mb-4 flex items-center justify-between gap-3 flex-wrap" data-features-cta-panel="1">
              <div className="text-xs" style={{ color: 'var(--soft)' }}>{t('featProTeaser')}</div>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={onCta}
                data-features-cta="1"
                data-features-cta-mode={proMode === 'buy' ? 'buy' : 'key'}
              >
                {proMode === 'buy' ? <Crown size={13} /> : <KeyRound size={13} />}
                {proMode === 'buy' ? t('featCtaBuy') : t('featCtaKey')}
              </button>
            </div>
          )}

          <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))' }}>
            {pro.map((f) => card(f, true))}
          </div>
        </section>
      )}
    </div>
  )
}
