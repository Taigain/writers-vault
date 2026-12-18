'use client'

import { useLang } from '@/lib/useLang'
import { RefreshCw } from 'lucide-react'
import { useUpdate, UpdateSettingsCard } from './UpdateProvider'

/** Ручная проверка обновлений + карточка доступного обновления (фон/при выходе/позже). */
export default function CheckUpdatesButton() {
  const { t } = useLang()
  const u = useUpdate()

  const note =
    u.status === 'checking' ? t('updChecking')
    : u.status === 'latest' ? t('updLatest')
    : u.status === 'available' ? t('updAvailable')
    : u.status === 'downloaded' ? t('updDownloaded')
    : u.status === 'error' ? t('updError')
    : u.status === 'dev' ? t('updDev')
    : ''

  return (
    <div className="flex flex-col gap-2 items-end">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          disabled={u.status === 'checking'}
          onClick={() => void u.checkNow()}
          data-update-check="1"
        >
          <RefreshCw size={13} /> {t('updCheck')}
        </button>
        {note && (
          <span className="text-xs" style={{ color: 'var(--soft)' }}>{note}</span>
        )}
      </div>
      <UpdateSettingsCard />
    </div>
  )
}