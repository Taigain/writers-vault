'use client'

import { Timer } from 'lucide-react'

/**
 * Кнопка-триггер спринта (тулбар глав/редактора): всегда видима, диспатчит wv-sprint-open.
 * Панель SprintPanel смонтирована один раз в острове книги и слушает событие.
 */
export default function SprintTriggerButton({
  label,
  compact = false,
  dataAttr = 'sprint-open',
}: {
  label: string
  compact?: boolean
  dataAttr?: string
}) {
  return (
    <button
      type="button"
      className={compact ? 'btn btn-ghost btn-sm' : 'btn btn-ghost btn-sm'}
      title={label}
      aria-label={label}
      data-sprint-open="1"
      data-sprint-trigger-attr={dataAttr}
      onClick={() => {
        try {
          window.dispatchEvent(new CustomEvent('wv-sprint-open'))
        } catch {
          /* ignore */
        }
      }}
    >
      <Timer size={14} /> {compact ? null : <span className="hidden sm:inline">{label}</span>}
    </button>
  )
}
