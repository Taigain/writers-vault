'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Check, Copy, Loader2 } from 'lucide-react'
import { useLang } from '@/lib/useLang'
import { paymentStatus, heartbeat } from '@/lib/licenseClient'
import { useLicense } from '@/components/LicenseProvider'

export default function PaymentSuccessPage() {
  const { t } = useLang()
  const { refresh } = useLicense()
  const [state, setState] = useState<'polling' | 'done' | 'timeout'>('polling')
  const [key, setKey] = useState<string | null>(null)
  const [isAdminPromo, setIsAdminPromo] = useState(false)
  const [isPromo, setIsPromo] = useState(false)
  const [emailSent, setEmailSent] = useState('')
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const promoKey = params.get('key')
    const promoFlag = params.get('promo') === '1'
    setIsPromo(promoFlag)
    setIsAdminPromo(params.get('admin') === '1')
    setEmailSent((params.get('email') ?? '').trim())
    if (promoFlag && promoKey) {
      setKey(promoKey)
      setState('done')
      let alive = true
      const started = Date.now()
      const pollStatus = async () => {
        if (!alive) return
        try {
          const hb = await heartbeat()
          if (!alive) return
          if (hb.ok && hb.status === 'pro') {
            await refresh()
            return
          }
        } catch {
          /* сетевой сбой — продолжаем до лимита */
        }
        if (Date.now() - started > 10_000) return
        window.setTimeout(pollStatus, 2000)
      }
      void pollStatus()
      return () => {
        alive = false
      }
    }
    const paymentId = params.get('paymentId') ?? ''
    if (!paymentId) {
      setState('timeout')
      return
    }
    let alive = true
    const started = Date.now()
    const tick = async () => {
      if (!alive) return
      try {
        const st = await paymentStatus(paymentId)
        if (!alive) return
        if (st.status === 'succeeded' && st.licenseKey) {
          setKey(st.licenseKey)
          setState('done')
          void refresh()
          return
        }
      } catch {
        /* сетевой сбой — продолжаем polling до таймаута */
      }
      if (Date.now() - started > 60_000) {
        setState('timeout')
        return
      }
      window.setTimeout(tick, 2000)
    }
    void tick()
    return () => {
      alive = false
    }
  }, [])

  return (
    <div className="page-wrap mx-auto px-8 py-16 max-w-xl">
      <div className="card p-8 space-y-4 text-center" data-payment-success="1">
        {state === 'polling' && (
          <>
            <Loader2 size={28} className="mx-auto animate-spin" style={{ color: 'var(--gold)' }} />
            <div className="font-semibold">{t('payPolling')}</div>
            <div className="text-sm" style={{ color: 'var(--soft)' }}>{t('payPollingHint')}</div>
          </>
        )}
        {state === 'done' && (
          <>
            <Check size={28} className="mx-auto" style={{ color: '#2f6f4c' }} />
            <div className="font-semibold" data-success-title={isPromo ? 'promo' : 'paid'}>
              {isPromo ? t('licPromoTitle') : t('payDone')}
            </div>
            {isPromo && (
              <div className="chip text-xs inline-flex" style={{ color: 'var(--gold)' }} data-plan-pro="1">
                ★ {t('pfPlanLifetime')}
              </div>
            )}
            {isAdminPromo && (
              <div className="chip text-xs inline-flex" style={{ color: 'var(--gold)' }} data-promo-admin="1">
                ★ {t('promoAdminActivated')}
              </div>
            )}
            {key && (
              <div className="flex flex-wrap items-center gap-2 justify-center" data-key-row="1">
                <code
                  className="chip text-xs"
                  style={{ maxWidth: '100%', padding: '.3rem .6rem', wordBreak: 'break-all', whiteSpace: 'normal' }}
                  data-license-key="1"
                >
                  {key}
                </code>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(key)
                      setCopied(true)
                    } catch {
                      setCopied(false)
                    }
                  }}
                >
                  <Copy size={13} /> {copied ? t('payCopied') : t('payCopy')}
                </button>
              </div>
            )}
            <div className="text-sm" style={{ color: 'var(--soft)' }}>{t('payKeyHint')}</div>
            {emailSent && (
              <div className="text-xs" style={{ color: 'var(--soft)' }} data-key-sent="1">
                {t('licKeySent', { email: emailSent })}
              </div>
            )}
            <div className="flex flex-wrap items-center justify-center gap-2">
              <Link className="btn btn-primary btn-sm inline-flex" href="/settings">
                {t('payToCabinet')}
              </Link>
              <Link className="btn btn-ghost btn-sm inline-flex" href="/" data-continue="1">
                {t('licContinue')}
              </Link>
            </div>
          </>
        )}
        {state === 'timeout' && (
          <>
            <div className="font-semibold">{t('payPending')}</div>
            <div className="text-sm" style={{ color: 'var(--soft)' }}>{t('payPendingHint')}</div>
            <Link className="btn btn-ghost btn-sm inline-flex" href="/settings">
              {t('payToCabinet')}
            </Link>
          </>
        )}
      </div>
    </div>
  )
}
