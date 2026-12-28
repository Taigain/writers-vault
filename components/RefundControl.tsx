'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { RotateCcw, X } from 'lucide-react'
import { useLang } from '@/lib/useLang'
import { useLicense } from './LicenseProvider'
import {
  LicenseNetError,
  getProRefundStatus,
  requestProRefund,
  type RefundStatusInfo,
} from '@/lib/licenseClient'

const REASON_OPTIONS = [
  { value: 'not_fit', key: 'refundReasonNotFit' },
  { value: 'bugs', key: 'refundReasonBugs' },
  { value: 'accidental', key: 'refundReasonAccidental' },
  { value: 'other', key: 'refundReasonOther' },
] as const

type Toast = { text: string; retry?: () => void } | null

/**
 * Кнопка «Запросить возврат» (data-refund-request), бейдж статуса возврата и модалка запроса Pro.
 * Используется в карточке лицензии Настроек и в ProfilePlanCard. Содержит polling refund-status.
 */
export default function RefundControl({
  activePro,
  compact = false,
}: {
  activePro: boolean
  compact?: boolean
}) {
  const { t } = useLang()
  const { refresh } = useLicense()
  const [info, setInfo] = useState<RefundStatusInfo>({ status: null, createdAt: null })
  const [modalOpen, setModalOpen] = useState(false)
  const [reason, setReason] = useState<string>('not_fit')
  const [comment, setComment] = useState('')
  const [agree, setAgree] = useState(false)
  const [busy, setBusy] = useState(false)
  const [formErr, setFormErr] = useState<string | null>(null)
  const [toast, setToast] = useState<Toast>(null)
  const refreshTimerRef = useRef<number | null>(null)
  const lastStatusRef = useRef<RefundStatusInfo['status']>(null)

  const mapError = useCallback(
    (e: unknown): string => {
      const code = e instanceof LicenseNetError ? e.code : 'network'
      switch (code) {
        case 'window_expired':
          return t('refundErrWindow')
        case 'duplicate_request':
          return t('refundErrDuplicate')
        case 'rate_limited':
          return t('refundErrRate')
        case 'not_pro':
        case 'no_payment':
          return t('refundErrNotPaid')
        default:
          return t('refundErrNetwork')
      }
    },
    [t],
  )

  // Polling refund-status: при открытии карточки (монтировании компонента) + интервал, пока pending/approved.
  // При переходе в refunded обновляем лицензию (heartbeat → Pro отключён).
  useEffect(() => {
    let cancelled = false
    const poll = (showNetToast: boolean) => {
      getProRefundStatus()
        .then((res) => {
          if (cancelled) return
          const prevStatus = lastStatusRef.current
          lastStatusRef.current = res.status
          setInfo(res)
          if (res.status === 'refunded' && prevStatus !== 'refunded') void refresh()
        })
        .catch((e) => {
          if (cancelled) return
          if (showNetToast) {
            setToast({ text: mapError(e), retry: () => poll(true) })
          }
        })
    }
    queueMicrotask(() => {
      if (!cancelled) poll(true)
    })
    const timer = window.setInterval(() => {
      poll(false)
    }, 15000)
    return () => {
      cancelled = true
      window.clearInterval(timer)
      if (refreshTimerRef.current) window.clearTimeout(refreshTimerRef.current)
    }
  }, [activePro, mapError, refresh])

  async function doSend(r: string, c: string) {
    setBusy(true)
    setFormErr(null)
    try {
      await requestProRefund({ reason: r, comment: c })
      setInfo({ status: 'pending', createdAt: new Date().toISOString(), reason: r })
      setModalOpen(false)
      setToast({ text: t('refundSentToast') })
      refreshTimerRef.current = window.setTimeout(() => setToast(null), 7000)
      void refresh()
    } catch (e) {
      const msg = mapError(e)
      setFormErr(msg)
      setToast({ text: msg, retry: () => void doSend(r, c) })
    } finally {
      setBusy(false)
    }
  }

  const s = info.status
  const pendingActive = s === 'pending' || s === 'approved'
  const showBtn = activePro && !pendingActive

  return (
    <div className={`flex flex-col ${compact ? 'items-center' : 'items-start'} gap-2 mt-2`} data-refund-control="1">
      {showBtn && (
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => {
            setFormErr(null)
            setModalOpen(true)
          }}
          data-refund-request="1"
        >
          {t('refundButton')}
        </button>
      )}

      {pendingActive && (
        <span className="chip text-xs" data-refund-status-badge="pending">
          {t('refundBadgePending')}
        </span>
      )}
      {s === 'refunded' && !activePro && (
        <span className="chip text-xs" data-refund-status-badge="refunded">
          {t('refundBadgeRefunded')}
        </span>
      )}
      {s === 'rejected' && (
        <span className="chip text-xs" data-refund-status-badge="rejected">
          {t('refundBadgeRejected', { reason: info.reason || t('refundReasonUnknown') })}
        </span>
      )}
      {s === 'failed' && (
        <span className="chip text-xs" data-refund-status-badge="failed">
          {t('refundBadgeFailed')}
        </span>
      )}

      {toast && !modalOpen && (
        <div
          className="flex flex-wrap items-center gap-2 text-xs rounded-lg px-3 py-2 border"
          style={{ background: 'var(--soft-bg)', borderColor: 'var(--line)', maxWidth: '100%' }}
          role="status"
          data-refund-toast="1"
        >
          <span>{toast.text}</span>
          {toast.retry && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                const fn = toast.retry
                setToast(null)
                fn?.()
              }}
              data-refund-retry="1"
            >
              <RotateCcw size={12} /> {t('refundRetry')}
            </button>
          )}
          <button type="button" className="mini-btn" onClick={() => setToast(null)} aria-label={t('ntClose')}>
            <X size={12} />
          </button>
        </div>
      )}

      {modalOpen &&
        createPortal(
          <div
            className="fixed inset-0 flex items-center justify-center p-4"
            style={{ zIndex: 900, background: 'rgba(20,16,12,.55)' }}
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) setModalOpen(false)
            }}
          >
            <div className="card p-5 w-full max-w-md flex flex-col gap-3" data-refund-modal="1">
              <div className="flex items-center justify-between gap-2">
                <div className="font-bold">{t('refundModalTitle')}</div>
                <button type="button" className="mini-btn" onClick={() => setModalOpen(false)} aria-label={t('ntClose')}>
                  <X size={15} />
                </button>
              </div>

              <label className="flex flex-col gap-1 text-xs">
                <span className="font-semibold">{t('refundReasonLabel')}</span>
                <select
                  className="input"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  data-refund-reason="1"
                >
                  {REASON_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {t(o.key)}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1 text-xs">
                <span className="font-semibold">{t('refundCommentLabel')}</span>
                <textarea
                  className="textarea text-sm"
                  rows={3}
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder={t('refundCommentPh')}
                  data-refund-comment="1"
                />
              </label>

              <div className="text-xs rounded-lg p-3" style={{ background: 'var(--soft-bg)', color: 'var(--fg)' }} data-refund-policy="1">
                {t('refundPolicyText')}
              </div>

              <label className="flex items-start gap-2 text-xs cursor-pointer select-none">
                <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} data-refund-agree="1" />
                <span>{t('refundAgree')}</span>
              </label>

              {formErr && (
                <div className="text-xs rounded p-2" style={{ background: 'rgba(170,60,40,.1)', color: '#9c3324' }} role="alert" data-refund-form-error="1">
                  {formErr}
                </div>
              )}

              <div className="flex flex-wrap justify-end gap-2">
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setModalOpen(false)}>
                  {t('refundCancel')}
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={busy || !agree}
                  onClick={() => void doSend(reason, comment)}
                  data-refund-submit="1"
                >
                  {busy ? t('refundSending') : t('refundSubmit')}
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  )
}
