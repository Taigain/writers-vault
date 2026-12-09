'use client'

import { useState } from 'react'
import { createPortal } from 'react-dom'
import { KeyRound, Mail, X } from 'lucide-react'
import { useLang } from '@/lib/useLang'
import { useLicense } from './LicenseProvider'
import { activate, recoverLicense, setToken } from '@/lib/licenseClient'

/** Восстановление лицензии по почте: шаг 1 — email, шаг 2 — одноразовый код. */
export default function RecoverDialog({ onClose, onRecovered }: { onClose: () => void; onRecovered: () => void }) {
  const { t } = useLang()
  const { refresh } = useLicense()
  const [step, setStep] = useState<'email' | 'code'>('email')
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [sent, setSent] = useState(false)

  const sendCode = async () => {
    if (!email.trim()) return
    setBusy(true)
    setErr(null)
    try {
      await recoverLicense(email)
      setSent(true)
      setStep('code')
    } catch {
      setErr(t('licPayNetwork'))
    } finally {
      setBusy(false)
    }
  }

  const doActivate = async () => {
    if (!code.trim()) return
    setBusy(true)
    setErr(null)
    try {
      const r = await activate(code.trim())
      if (!r.ok) {
        setErr(t('licKeyBad'))
        return
      }
      if (r.licenseToken) setToken(r.licenseToken)
      await refresh()
      onRecovered()
      onClose()
    } catch {
      setErr(t('licPayNetwork'))
    } finally {
      setBusy(false)
    }
  }

  if (typeof document === 'undefined') return null

  return createPortal(
    <div className="fixed inset-0 flex items-center justify-center p-6" style={{ background: 'rgba(20,17,14,.45)', zIndex: 360 }}>
      <div className="card p-6 w-full max-w-md flex flex-col gap-3" data-recover-dialog="1">
        <div className="flex items-center justify-between gap-2">
          <span className="font-bold">{t('licRecoverTitle')}</span>
          <button type="button" className="mini-btn" onClick={onClose} aria-label="close">
            <X size={15} />
          </button>
        </div>

        {step === 'email' ? (
          <>
            <label className="text-xs" style={{ color: 'var(--soft)' }}>{t('licRecoverEmail')}</label>
            <input
              className="input w-full"
              style={{ display: 'block', width: '100%' }}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              data-recover-email="1"
            />
            <button type="button" className="btn btn-primary btn-sm" disabled={busy || !email.trim()} onClick={sendCode}>
              <Mail size={13} /> {t('licRecoverSent')}
            </button>
          </>
        ) : (
          <>
            <div className="text-xs" style={{ color: 'var(--soft)' }} data-recover-generic="1">{t('licRecoverGeneric')}</div>
            <label className="text-xs" style={{ color: 'var(--soft)' }}>{t('licRecoverCode')}</label>
            <input
              className="input w-full"
              style={{ display: 'block', width: '100%' }}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="WV-XXXX-XXXX"
              data-recover-code="1"
            />
            <button type="button" className="btn btn-primary btn-sm" disabled={busy || !code.trim()} onClick={doActivate}>
              <KeyRound size={13} /> {t('licActivate')}
            </button>
            <button type="button" className="text-xs underline" style={{ background: 'none', border: 'none', color: 'var(--soft)', padding: 0 }} disabled={busy} onClick={sendCode}>
              {t('licRecoverAgain')}
            </button>
            {sent && <div className="text-xs" style={{ color: 'var(--soft)' }} data-recover-hint="1">{t('licRecoverGeneric')}</div>}
          </>
        )}

        {err && <div className="text-xs" style={{ color: '#8c3a2b' }} data-recover-error="1">{err}</div>}
      </div>
    </div>,
    document.body,
  )
}
