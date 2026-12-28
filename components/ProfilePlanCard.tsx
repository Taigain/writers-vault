'use client'

import { useEffect, useState } from 'react'
import { Crown, Sparkles } from 'lucide-react'
import { useLang } from '@/lib/useLang'
import { usePlanStatus } from '@/lib/planStatus'
import { useLicense } from '@/components/LicenseProvider'
import LicenseDialog from '@/components/LicenseDialog'
import RefundControl from '@/components/RefundControl'

/** Карточка «План и подписка» на профиле: рендерится только через usePlanStatus. */
export default function ProfilePlanCard() {
  const { t } = useLang()
  const plan = usePlanStatus()
  const { refresh } = useLicense()
  const [dialogOpen, setDialogOpen] = useState(false)

  // Принудительный опрос статуса при монтировании: карточка обязана показать
  // актуальный Pro сразу после возврата из браузера/оплаты, не дожидаясь focus.
  useEffect(() => {
    void refresh()
  }, [refresh])

  return (
    <div className="card p-5 flex flex-col items-center justify-center gap-3 text-center" data-plan-card="1">
      <div className="field-label">{t('pfPlan')}</div>

      {plan.view === 'pro' ? (
        <>
          <div className="pf-plan-name">{t('pfPlanPro')}</div>
          <div className="text-xs" style={{ color: 'var(--soft)' }}>{t('pfPlanLifetime')}</div>
          <RefundControl activePro={plan.isPro} compact />
        </>
      ) : plan.view === 'open' ? (
        <>
          <div className="pf-plan-name">{t('pfPlanPro')}</div>
          <div className="text-xs" style={{ color: 'var(--soft)' }} data-plan-open="1">{t('licOpenBanner')}</div>
        </>
      ) : plan.view === 'trial' ? (
        <>
          <div className="pf-plan-name">{t('pfPlanTrial')}</div>
          {plan.canBuy && (
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setDialogOpen(true)} data-plan-buy="1">
              <Crown size={13} /> {t('pfUpgrade')}
            </button>
          )}
        </>
      ) : (
        <div className="pf-plan-name">{t('pfPlanFree')}</div>
      )}

      {plan.stub && (
        <>
          <span className="chip" data-plan-stub="1">{t('pfInDev')}</span>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled
            style={{ opacity: 0.55, cursor: 'not-allowed' }}
            data-plan-disabled="1"
          >
            <Crown size={13} /> {t('pfUpgrade')}
          </button>
          <div className="text-xs" style={{ color: 'var(--soft)' }}>{t('pfPlanHint')}</div>
        </>
      )}

      {plan.canBuy && (
        <button type="button" className="btn btn-primary btn-sm" onClick={() => setDialogOpen(true)} data-plan-buy="1">
          <Crown size={13} /> {t('pfUpgrade')}
        </button>
      )}

      {plan.canTrial && (
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDialogOpen(true)} data-plan-trial="1">
          <Sparkles size={13} /> {t('licTrialStart')}
        </button>
      )}

      {dialogOpen && <LicenseDialog onClose={() => setDialogOpen(false)} />}
    </div>
  )
}
