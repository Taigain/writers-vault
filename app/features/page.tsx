'use client'

import { Check, Crown, Sparkles } from 'lucide-react'
import { useLang } from '@/lib/useLang'
import { usePlanStatus } from '@/lib/planStatus'
import { useLicense } from '@/components/LicenseProvider'
import { baseFeatures, proFeatures, type Feature } from '@/lib/features'

/** Справочник функций: базовые возможности и возможности Pro из фактических гейтов. */
export default function FeaturesPage() {
  const { t } = useLang()
  const plan = usePlanStatus()
  const { open } = useLicense()

  const base = baseFeatures()
  const pro = proFeatures()
  const proVisible = plan.view !== 'hidden'

  const card = (f: Feature, isPro: boolean) => {
    const raw = t(('feat_' + f.id) as Parameters<typeof t>[0])
    const [title, desc] = raw.split('|')
    return (
      <div key={f.id} className="card p-4 flex items-start gap-3" data-feature={f.id} data-feature-disabled={f.disabled ? '1' : undefined}>
        <span
          className="flex items-center justify-center rounded-full flex-none"
          style={{
            width: 26,
            height: 26,
            background: isPro ? 'rgba(201,162,79,0.16)' : 'var(--soft-bg)',
            color: isPro ? 'var(--gold)' : 'var(--soft)',
          }}
        >
          {isPro ? <Crown size={13} /> : <Check size={13} />}
        </span>
        <div>
          <div className="text-sm font-bold flex items-center gap-2 flex-wrap">
            {title}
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
        <section id="pro" className="mb-8" data-features-pro="1">
          <h2 className="text-lg font-bold mb-1 flex items-center gap-2">
            <Crown size={16} /> {t('featPro')}
          </h2>
          <div className="text-xs mb-4" style={{ color: 'var(--soft)' }}>{t('featProNote')}</div>

          {plan.isPro ? (
            <div className="chip mb-4 inline-flex items-center gap-1" data-features-included="1">
              <Check size={12} /> {t('featIncluded')}
            </div>
          ) : plan.canBuy ? (
            <button type="button" className="btn btn-primary btn-sm mb-4" onClick={() => open()} data-features-cta="1">
              <Crown size={13} /> {t('featBuyCta')}
            </button>
          ) : (
            <div className="text-xs mb-4" style={{ color: 'var(--soft)' }} data-features-paysoon="1">
              {t('featPaySoon')}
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
