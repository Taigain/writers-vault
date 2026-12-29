'use client'

import { useLang } from '@/lib/useLang'
import { RefreshCw } from 'lucide-react'
import { useUpdate } from './UpdateProvider'

/**
 * Единственная кнопка ручной проверки обновлений (btn-sm, иконка RefreshCw, data-update-check="1").
 * Карточка обновления и статус-подпись рендерятся страницей настроек отдельно — здесь нет вложенных островов.
 */
export default function CheckUpdatesButton() {
  const { t } = useLang()
  const u = useUpdate()
  return (
    <button
      type="button"
      className="btn btn-ghost btn-sm"
      disabled={u.status === 'checking'}
      onClick={() => void u.checkNow()}
      data-update-check="1"
    >
      <RefreshCw size={13} className={u.status === 'checking' ? 'animate-spin' : undefined} /> {t('updCheck')}
    </button>
  )
}