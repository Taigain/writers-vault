'use client'

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { CheckCircle2, Download, RotateCw, X } from 'lucide-react'

import { useLang } from '@/lib/useLang'

type Bridge = {
  checkForUpdates: () => Promise<{ ok: boolean; reason?: string; version?: string | null }>
  installUpdate: () => Promise<{ ok: boolean; reason?: string }>
  getUpdateState: () => Promise<{ ok: boolean; downloaded?: { version: string | null; size: number | null } | null; version?: string; packaged?: boolean }>
  onUpdateStatus: (cb: (status: string, payload: UpdatePayload | null) => void) => () => void
}

export type UpdatePayload = {
  version?: string | null
  releaseDate?: string | null
  size?: number | null
  percent?: number
  transferred?: number
  total?: number
  message?: string
}

export type UpdateStatus = 'idle' | 'checking' | 'available' | 'downloading' | 'downloaded' | 'latest' | 'error' | 'dev'

export type UpdateCtx = {
  status: UpdateStatus
  version: string | null
  size: number | null
  percent: number
  /** Пользователь нажал «Позже» — скрыто на 24ч (localStorage). */
  snoozed: boolean
  /** Есть доступное обновление и оно не заснуто. */
  visible: boolean
  checkNow: () => Promise<void>
  installNow: () => Promise<void>
  snooze: () => void
  retry: () => Promise<void>
  dismissToast: () => void
  toastDismissed: boolean
}

const SNOOZE_KEY = 'wv-update-snooze'
const SNOOZE_MS = 24 * 60 * 60 * 1000

const Ctx = createContext<UpdateCtx | null>(null)

export function useUpdate(): UpdateCtx {
  const ctx = useContext(Ctx)
  if (ctx) return ctx
  return {
    status: 'idle',
    version: null,
    size: null,
    percent: 0,
    snoozed: false,
    visible: false,
    checkNow: async () => {},
    installNow: async () => {},
    snooze: () => {},
    retry: async () => {},
    dismissToast: () => {},
    toastDismissed: false,
  }
}

function readSnooze(): boolean {
  try {
    const raw = localStorage.getItem(SNOOZE_KEY)
    if (!raw) return false
    const n = Number(raw)
    return Number.isFinite(n) && n > Date.now()
  } catch {
    return false
  }
}

/** Неблокирующий тост при downloaded: «Перезапустить и установить» / «Установить при выходе» / «Позже». */
function UpdateToast() {
  const { t } = useLang()
  const u = useUpdate()
  return (
    <div
      className="card p-3 flex items-start gap-3"
      style={{
        position: 'fixed',
        right: 16,
        bottom: 16,
        zIndex: 480,
        width: 360,
        maxWidth: 'calc(100vw - 32px)',
        boxShadow: '0 8px 30px rgba(0,0,0,.22)',
      }}
      role="status"
      data-update-toast="1"
    >
      <CheckCircle2 size={18} style={{ color: 'var(--gold)', flex: 'none', marginTop: 2 }} />
      <div className="min-w-0 flex-1">
        <div className="text-sm font-bold">{t('updToastTitle')}</div>
        <div className="text-xs mt-1" style={{ color: 'var(--soft)' }}>
          {t('updToastText', { v: u.version ?? '' })}
        </div>
        <div className="text-[11px] mt-1" style={{ color: 'var(--soft)' }}>
          {t('updFlushNote')}
        </div>
        <div className="flex flex-wrap items-center gap-1.5 mt-2">
          <button type="button" className="btn btn-primary btn-sm" onClick={() => void u.installNow()} data-update-install-now="1">
            <RotateCw size={12} /> {t('updInstallNow')}
          </button>
          <span className="text-[11px] flex items-center gap-1" style={{ color: 'var(--soft)' }} data-update-armed="1">
            <Download size={11} /> {t('updInstallOnQuit')}
          </span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={u.snooze} data-update-snooze="1">
            {t('updSnooze')}
          </button>
        </div>
      </div>
      <button
        type="button"
        className="mini-btn"
        title={t('cmClose')}
        aria-label={t('cmClose')}
        onClick={u.dismissToast}
        data-update-dismiss="1"
      >
        <X size={13} />
      </button>
    </div>
  )
}

/** Бейдж в футере сайдбара: «Доступно обновление X.Y.Z» → клик ведёт в Настройки (карточка обновления). */
export function UpdateBadge() {
  const { t } = useLang()
  const u = useUpdate()
  if (!u.visible) return null
  return (
    <a
      href="/settings"
      className="text-[10px] flex items-center gap-1 px-4 pb-1 sb-hide"
      style={{ color: 'var(--gold)' }}
      data-update-badge="1"
      title={t('updBadge', { v: u.version ?? '' })}
    >
      <Download size={10} /> {t('updBadge', { v: u.version ?? '' })}
    </a>
  )
}

/**
 * Подкарточка в настройках видна только когда есть предмет показа: доступное обновление (в т.ч. загрузка
 * с прогресс-баром 'downloading'), скачанное обновление или ошибка проверки. При idle/checking/latest/dev — null.
 */
export function shouldRenderUpdateSettingsCard(status: UpdateStatus): boolean {
  return status === 'available' || status === 'downloading' || status === 'downloaded' || status === 'error'
}

/** Карточка в настройках: «Доступно обновление X.Y.Z (размер)» + действия + прогресс. */
export function UpdateSettingsCard() {
  const { t } = useLang()
  const u = useUpdate()
  if (!shouldRenderUpdateSettingsCard(u.status)) return null
  const showDetails = u.status === 'available' || u.status === 'downloading' || u.status === 'downloaded'
  return (
    <div className="card p-4" data-update-card="1" data-update-status={u.status}>
      <div className="font-bold text-sm flex items-center gap-2">
        <Download size={15} />
        {showDetails ? t('updCardTitle', { v: u.version ?? '' }) : t('updError')}
      </div>
      {showDetails && (
        <>
          {u.size ? (
            <div className="text-xs mt-1" style={{ color: 'var(--soft)' }} data-update-size="1">
              {t('updCardSize', { s: mbOf(u.size) })}
            </div>
          ) : null}
          {u.status === 'downloading' && (
            <div className="mt-2">
              <div style={{ height: 8, background: 'var(--soft-bg)', borderRadius: 6, overflow: 'hidden' }}>
                <div style={{ width: u.percent + '%', height: '100%', background: 'var(--gold)' }} data-update-progress={u.percent} />
              </div>
              <div className="text-xs mt-1" style={{ color: 'var(--soft)' }}>{t('updProgress', { p: u.percent })}</div>
            </div>
          )}
          <div className="text-xs mt-2" style={{ color: 'var(--soft)' }}>{t('updInstallOnQuitHint')}</div>
          {u.status === 'downloaded' && (
            <div className="text-[11px] mt-1" style={{ color: 'var(--soft)' }}>{t('updFlushNote')}</div>
          )}
          <div className="flex flex-wrap gap-2 mt-3">
            {u.status === 'downloaded' && (
              <button type="button" className="btn btn-primary btn-sm" onClick={() => void u.installNow()} data-update-install-now="1">
                <RotateCw size={12} /> {t('updInstallNow')}
              </button>
            )}
            <button type="button" className="btn btn-ghost btn-sm" onClick={u.snooze} data-update-snooze="1">
              {t('updSnooze')}
            </button>
          </div>
        </>
      )}
      {u.status === 'error' && (
        <div className="flex items-center gap-2 mt-2">
          <span className="text-xs" style={{ color: 'var(--soft)' }}>{t('updError')}</span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => void u.retry()} data-update-retry="1">
            {t('updRetry')}
          </button>
        </div>
      )}
    </div>
  )
}

export function mbOf(size: number | null): string {
  if (!size || size <= 0) return '—'
  return (size / 1024 / 1024).toFixed(1)
}

export function UpdateProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<UpdateStatus>('idle')
  const [version, setVersion] = useState<string | null>(null)
  const [size, setSize] = useState<number | null>(null)
  const [percent, setPercent] = useState(0)
  const [snoozed, setSnoozed] = useState<boolean>(() => (typeof window !== 'undefined' ? readSnooze() : false))
  const [toastDismissed, setToastDismissed] = useState(false)

  useEffect(() => {
    const bridge = (window as unknown as { wvBridge?: Bridge }).wvBridge
    if (!bridge) return
    // Если приложение стартовало с уже скачанным обновлением — показываем бейдж.
    bridge
      .getUpdateState()
      .then((st) => {
        if (st && st.downloaded && st.downloaded.version) {
          setVersion(st.downloaded.version)
          setSize(st.downloaded.size ?? null)
          setStatus('downloaded')
        }
      })
      .catch(() => {})
    const off = bridge.onUpdateStatus((s, payload) => {
      if (s === 'available') {
        setStatus('available')
        if (payload?.version) setVersion(payload.version)
        if (payload?.size) setSize(payload.size)
      } else if (s === 'progress') {
        setStatus('downloading')
        if (typeof payload?.percent === 'number') setPercent(payload.percent)
      } else if (s === 'downloaded') {
        setStatus('downloaded')
        if (payload?.version) setVersion(payload.version)
        if (payload?.size) setSize(payload.size)
        setPercent(100)
      } else if (s === 'not-available') {
        setStatus('latest')
      } else if (s === 'error') {
        setStatus('error')
      }
    })
    return off
  }, [])

  const checkNow = useCallback(async () => {
    const bridge = (window as unknown as { wvBridge?: Bridge }).wvBridge
    if (!bridge) {
      setStatus('dev')
      return
    }
    setStatus('checking')
    const res = await bridge.checkForUpdates()
    if (!res.ok && res.reason === 'dev') setStatus('dev')
    if (!res.ok && res.reason === 'error') setStatus('error')
    if (res.ok && res.version) setVersion(res.version)
  }, [])

  const installNow = useCallback(async () => {
    const bridge = (window as unknown as { wvBridge?: Bridge }).wvBridge
    if (!bridge) return
    try {
      await bridge.installUpdate()
    } catch {
      /* ignore */
    }
  }, [])

  const snooze = useCallback(() => {
    try {
      localStorage.setItem(SNOOZE_KEY, String(Date.now() + SNOOZE_MS))
    } catch {
      /* ignore */
    }
    setSnoozed(true)
  }, [])

  const retry = useCallback(async () => {
    setStatus('idle')
    await checkNow()
  }, [checkNow])

  const dismissToast = useCallback(() => {
    setToastDismissed(true)
  }, [])

  const visible = (status === 'downloaded' || status === 'available' || status === 'downloading') && !snoozed

  const value = useMemo<UpdateCtx>(
    () => ({
      status,
      version,
      size,
      percent,
      snoozed,
      visible,
      checkNow,
      installNow,
      snooze,
      retry,
      dismissToast,
      toastDismissed,
    }),
    [status, version, size, percent, snoozed, visible, checkNow, installNow, snooze, retry, dismissToast, toastDismissed],
  )

  return (
    <Ctx.Provider value={value}>
      {children}
      {status === 'downloaded' && !snoozed && !toastDismissed && <UpdateToast />}
    </Ctx.Provider>
  )
}
