'use client'

import { useEffect, useId, useRef } from 'react'
import { createPortal } from 'react-dom'
import { useLang } from '@/lib/useLang'

/**
 * Штатная модалка подтверждения в общем стиле приложения (замена нативного браузерного confirm).
 * Портал поверх модальных окон (zIndex 1400 > RenameTool 1200 и тоста 1300).
 * Escape и клик по оверлею — отмена; при открытии фокус на кнопке подтверждения.
 */
export default function ConfirmDialog({
  title,
  body,
  confirmLabel,
  onConfirm,
  onCancel,
}: {
  title: string
  body: string
  confirmLabel?: string
  onConfirm: () => void
  onCancel: () => void
}) {
  const { t } = useLang()
  const confirmRef = useRef<HTMLButtonElement | null>(null)
  const titleId = useId()

  useEffect(() => {
    confirmRef.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopImmediatePropagation()
        onCancel()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onCancel])

  if (typeof document === 'undefined') return null

  return createPortal(
    <div
      className="fixed inset-0 flex items-center justify-center p-4"
      style={{ zIndex: 1400, background: 'rgba(20,16,12,.55)' }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel()
      }}
      data-confirm-overlay="1"
    >
      <div
        className="card p-5 w-full max-w-md space-y-4"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(e) => e.stopPropagation()}
        data-confirm-dialog="1"
      >
        <div className="font-bold text-base" id={titleId}>{title}</div>
        <div className="text-sm leading-relaxed" style={{ color: 'var(--soft)' }}>{body}</div>
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel} data-confirm-cancel="1">
            {t('confirmCancel')}
          </button>
          <button
            ref={confirmRef}
            type="button"
            className="btn btn-primary btn-sm"
            onClick={onConfirm}
            data-confirm-ok="1"
          >
            {confirmLabel || t('confirmOk')}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
