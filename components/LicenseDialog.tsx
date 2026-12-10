'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Sparkles, KeyRound, Crown, X } from 'lucide-react'
import { useLang } from '@/lib/useLang'
import { useLicense } from './LicenseProvider'
import {
  LicenseNetError,
  activate,
  applyPromo,
  cabinetToken,
  createCheckout,
  getDeviceId,
  isConfigured,
  licenseApiBase,
  readCache,
  releaseDevice,
  trial,
  writeCache,
} from '@/lib/licenseClient'
import { usePlanStatus } from '@/lib/planStatus'
import { APP_URL } from '@/lib/appinfo'

export default function LicenseDialog({ onClose }: { onClose: () => void }) {
  const { t } = useLang()
  const { state, devices, refresh, setAdminView, setDevices, applyToken } = useLicense()
  const router = useRouter()
  const plan = usePlanStatus()
  const [code, setCode] = useState('')
  const [codeOpen, setCodeOpen] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [emailErr, setEmailErr] = useState(false)
  const [payOpened, setPayOpened] = useState(false)
  const emailRef = useRef<HTMLInputElement>(null)
  const [promo, setPromo] = useState<string | null>(null)
  const [buyEmail, setBuyEmail] = useState('')
  const [promoInput, setPromoInput] = useState('')
  const [promoInfo, setPromoInfo] = useState<
    | { valid: true; percent: number; finalAmount: number; is_admin?: boolean }
    | { valid: false; reason: string }
    | null
  >(null)
  const [promoBusy, setPromoBusy] = useState(false)
  const left = state.trialEndsAt
    ? Math.max(0, Math.ceil((new Date(state.trialEndsAt).getTime() - Date.now()) / 86400000))
    : 0
  const current = getDeviceId()

  const statusLine =
    state.kind === 'pro'
      ? t('licStatusPro')
      : state.kind === 'trial'
        ? t('licTrialLeft', { n: String(left) })
        : t('licStatusFree')

  const doTrial = async () => {
    setBusy(true)
    setErr(null)
    try {
      const r = await trial()
      if (!r.ok) {
        setErr(t('licTrialUsed'))
        return
      }
      applyToken(r.licenseToken)
      setPromo(r.promoCode)
      writeCache({
        state: r.status,
        trialEndsAt: r.trialEndsAt,
        isAdmin: state.isAdmin,
        devices,
        lastOkAt: new Date().toISOString(),
        licenseKey: readCache()?.licenseKey ?? null,
      })
      await refresh()
    } catch (e) {
      if (e instanceof LicenseNetError) setErr(t('licPayUnavailable'))
    } finally {
      setBusy(false)
    }
  }
  const doApplyPromo = async () => {
    const code = promoInput.trim()
    if (!code) return
    setPromoBusy(true)
    setErr(null)
    try {
      const r = await applyPromo(code)
      setPromoInfo(r)
    } catch (e) {
      if (e instanceof LicenseNetError) setErr(t('licPayUnavailable'))
    } finally {
      setPromoBusy(false)
    }
  }

  const payErrorMessage = (e: LicenseNetError): string => {
    const code = (e as { code?: string }).code ?? ''
    if (code === 'network' || code === 'no_api_base') return t('licPayNetwork')
    if (code === 'unavailable') return t('licPayUnavailable')
    return t('licPayServer')
  }

  const doBuy = async () => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(buyEmail.trim())) {
      setErr(t('licEmailRequired'))
      setEmailErr(true)
      emailRef.current?.focus()
      return
    }
    setErr(null)
    setEmailErr(false)
    setBusy(true)
    try {
      const r = await createCheckout(
        buyEmail.trim(),
        promo ?? undefined,
        promoInfo?.valid ? promoInput.trim().toUpperCase() : undefined,
      )
      if (!r.ok) {
        setErr(t('licPayUnavailable'))
        return
      }
      if ('promoActivated' in r) {
        // Токен лицензии обязателен: без него heartbeat 401 и статус не станет Pro.
        if (r.licenseToken) applyToken(r.licenseToken)
        const c = readCache()
        writeCache({
          state: 'pro',
          trialEndsAt: c?.trialEndsAt ?? null,
          isAdmin: r.isAdmin || Boolean(c?.isAdmin),
          devices: devices.length > 0 ? devices : [{ deviceId: current }],
          lastOkAt: new Date().toISOString(),
          licenseKey: r.licenseKey,
        })
        await refresh()
        const adminParam = r.isAdmin ? '&admin=1' : ''
        const emailParam = buyEmail.trim() ? `&email=${encodeURIComponent(buyEmail.trim())}` : ''
        router.push(`/payment/success?promo=1&key=${encodeURIComponent(r.licenseKey)}${adminParam}${emailParam}`)
        return
      }
      if (r.licenseToken) applyToken(r.licenseToken)
      const desktop = (window as { wvDesktop?: { openExternal?: (url: string) => Promise<boolean> } }).wvDesktop
      if (desktop?.openExternal) {
        await desktop.openExternal(r.confirmationUrl)
      } else {
        window.open(r.confirmationUrl, '_blank', 'noopener')
      }
      setPayOpened(true)
    } catch (e) {
      if (e instanceof LicenseNetError) setErr(payErrorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  const doActivate = async () => {
    if (!code.trim()) return
    setBusy(true)
    setErr(null)
    try {
      const r = await activate(code)
      if (!r.ok) {
        setErr(t('licKeyBad'))
        return
      }
      applyToken(r.licenseToken)
      setCode('')
      await refresh()
    } catch (e) {
      if (e instanceof LicenseNetError) setErr(t('licPayUnavailable'))
    } finally {
      setBusy(false)
    }
  }

  const doRelease = async (deviceId: string) => {
    setBusy(true)
    setErr(null)
    try {
      const list = await releaseDevice(deviceId)
      setDevices(list)
      const c = readCache()
      if (c) writeCache({ ...c, devices: list })
    } catch (e) {
      if (e instanceof LicenseNetError) setErr(t('licPayUnavailable'))
    } finally {
      setBusy(false)
    }
  }

  const openCabinet = async () => {
    try {
      const r = await cabinetToken()
      if (!r.ok || !r.ot) {
        console.warn('[license] cabinet-token failed')
        return
      }
      const url = `${licenseApiBase()}/cabinet/entry?ot=${encodeURIComponent(r.ot)}`
      const desktop = (window as { wvDesktop?: { openExternal?: (u: string) => Promise<boolean> } }).wvDesktop
      if (desktop?.openExternal) await desktop.openExternal(url)
      else window.open(url, '_blank', 'noopener,noreferrer')
    } catch {
      console.warn('[license] cabinet-token request error')
    }
  }

  return (
    <div
      className="fixed inset-0 flex items-center justify-center p-6"
      style={{ background: 'rgba(20, 17, 14, 0.45)', zIndex: 300 }}
      onClick={onClose}
    >
      <div className="card p-5 w-full max-w-md space-y-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <span className="font-bold text-lg flex items-center gap-2">
            <Sparkles size={16} /> {t('licDialogTitle')}
          </span>
          <button type="button" className="mini-btn" onClick={onClose}>
            <X size={14} />
          </button>
        </div>
        <div className="text-sm" style={{ color: 'var(--soft)' }}>{statusLine}</div>
        {plan.view === 'open' ? (
          <div className="text-sm" data-lic-open-banner="1">{t('licOpenBanner')}</div>
        ) : !isConfigured() ? (
          <div className="text-xs" style={{ color: 'var(--soft)' }}>{t('licNetStub')}</div>
        ) : (
          <>
        {state.kind === 'trial' && left > 0 && plan.canBuy && (
          <div className="text-xs" style={{ color: 'var(--gold)' }}>
            {t('licPromoLine', { n: String(left) })}
          </div>
        )}
        {state.kind === 'free' && (
          <button type="button" className="btn btn-primary w-full" disabled={busy} onClick={doTrial}>
            <Sparkles size={14} /> {t('licTrialStart')}
          </button>
        )}
        <div className="flex flex-wrap gap-2">
          <input
            className="input flex-1"
            placeholder={t('promoLabel')}
            value={promoInput}
            onChange={(e) => {
              setPromoInput(e.target.value)
              setPromoInfo(null)
            }}
            data-promo-input="1"
          />
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={promoBusy || !promoInput.trim()}
            onClick={doApplyPromo}
            data-promo-apply="1"
          >
            {t('promoApply')}
          </button>
        </div>
        {promoInfo?.valid && (
          <div className="text-xs" style={{ color: 'var(--gold)' }} data-promo-valid="1">
            {promoInfo.is_admin ? (
              <span data-promo-admin="1">★ {t('promoAdminActivated')}</span>
            ) : promoInfo.percent >= 100 ? (
              `${t('promoFree')} · ${t('promoValid')}`
            ) : (
              `${t('promoValid')} · ${t('promoPrice', { amount: String(promoInfo.finalAmount) })}`
            )}
          </div>
        )}
        {promoInfo && !promoInfo.valid && (
          <div className="text-xs" style={{ color: '#8c3a2b' }} data-promo-invalid="1">
            {promoInfo.reason === 'expired'
              ? t('promoExpired')
              : promoInfo.reason === 'exhausted'
                ? t('promoExhausted')
                : promoInfo.reason === 'used'
                  ? t('promoUsed')
                  : t('promoInvalid')}
          </div>
        )}
        {plan.canBuy ? (
          <>
            <div className="text-xs" style={{ color: 'var(--soft)' }} data-auto-hint="1">{t('licAutoHint')}</div>
            <input
              ref={emailRef}
              className="input w-full"
              style={{ display: 'block', width: '100%' }}
              placeholder={t('licEmailPh')}
              value={buyEmail}
              onChange={(e) => {
                setBuyEmail(e.target.value)
                setEmailErr(false)
              }}
              data-checkout-email="1"
            />
            {emailErr && (
              <div className="text-xs" style={{ color: '#8c3a2b' }} data-email-error="1">{t('licEmailRequired')}</div>
            )}
            <div className="flex items-center gap-2">
              <button type="button" className="btn btn-primary w-full" disabled={busy} onClick={doBuy} data-buy-btn="1">
                <Crown size={13} /> {busy ? t('licPayWaiting') : t('licBuy')}
              </button>
              <span className="chip text-xs" style={{ flex: 'none' }}>ЮKassa</span>
            </div>
            {payOpened && (
              <div className="text-xs" style={{ color: 'var(--soft)' }} data-pay-opened="1">{t('licPayOpened')}</div>
            )}
            {err && (
              <div className="text-xs" style={{ color: '#8c3a2b' }} data-pay-error="1">{err}</div>
            )}
            <div className="flex flex-wrap gap-2">
              <a className="text-xs self-center" href="/offer" style={{ color: 'var(--soft)' }} data-offer-link="1">
                {t('licOfferLink')}
              </a>
              <a className="btn btn-ghost btn-sm" href={APP_URL} target="_blank" rel="noopener noreferrer">
                {t('licLearn')}
              </a>
            </div>
          </>
        ) : (
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled className="btn btn-ghost btn-sm" title={t('licPaySoon')}>
              {t('licBuy')}
            </button>
            <a className="btn btn-ghost btn-sm" href={APP_URL} target="_blank" rel="noopener noreferrer">
              {t('licLearn')}
            </a>
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          {state.kind === 'pro' && (
            <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={openCabinet}>
              {t('licCabinet')}
            </button>
          )}
        </div>
        <button
          type="button"
          className="text-xs text-left underline"
          style={{ color: 'var(--soft)', background: 'none', border: 'none', padding: 0 }}
          onClick={() => setCodeOpen((v) => !v)}
          data-code-toggle="1"
        >
          {t('licHaveCode')}
        </button>
        {codeOpen && (
          <div className="space-y-2" data-code-block="1">
            <div className="flex gap-2">
              <input
                className="input flex-1"
                placeholder={t('licCodePh')}
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
              <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={doActivate}>
                <KeyRound size={13} /> {t('licActivate')}
              </button>
            </div>
            {err && <div className="text-xs" style={{ color: '#8c3a2b' }}>{err}</div>}
          </div>
        )}
        {devices.length > 0 && (
          <div className="space-y-1">
            <div className="field-label">{t('licDevices')}</div>
            {devices.map((d) => (
              <div key={d.deviceId} className="flex items-center gap-2 text-xs">
                <code className="truncate flex-1" style={{ color: 'var(--soft)' }}>{d.name || d.deviceId}</code>
                {d.deviceId === current && <span className="chip">{t('licDeviceCurrent')}</span>}
                {d.deviceId !== current && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={busy}
                    onClick={() => doRelease(d.deviceId)}
                  >
                    {t('licDeviceRelease')}
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
        {state.isAdmin && (
          <div className="flex items-center gap-2 text-xs">
            <span style={{ color: 'var(--soft)' }}>{t('licAdminView')}</span>
            <button
              type="button"
              className={`chip-btn ${state.adminView === 'premium' ? 'chip-btn-active' : ''}`}
              onClick={() => setAdminView('premium')}
            >
              {t('licAdminPremium')}
            </button>
            <button
              type="button"
              className={`chip-btn ${state.adminView === 'free' ? 'chip-btn-active' : ''}`}
              onClick={() => setAdminView('free')}
            >
              {t('licAdminFree')}
            </button>
          </div>
        )}
          </>
        )}
      </div>
    </div>
  )
}