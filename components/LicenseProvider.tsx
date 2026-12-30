'use client'

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import {
  LicenseNetError,
  buildCounters,
  clearCache,
  getDeviceId,
  heartbeat,
  isStatsOptIn,
  readCache,
  setToken,
  writeCache,
  type LicenseDevice,
  type LicenseKind,
} from '@/lib/licenseClient'
import { PREMIUM_OPEN, premiumShown, type PremiumKey } from '@/lib/premium'
import { syncLocalLicenseState } from '@/lib/licenseActions'
import LicenseDialog from './LicenseDialog'

export type LicenseUIState = {
  kind: LicenseKind
  trialEndsAt: string | null
  isAdmin: boolean
  adminView: 'premium' | 'free'
  licenseKey: string | null
}

type Ctx = {
  state: LicenseUIState
  devices: LicenseDevice[]
  refresh: () => Promise<void>
  open: () => void
  setAdminView: (v: 'premium' | 'free') => void
  setDevices: (d: LicenseDevice[]) => void
  /** Запись токена в хранилище с синхронизацией состояния провайдера. */
  applyToken: (token: string | null) => void
}

const ADMIN_VIEW_KEY = 'wv-admin-view'
const HEARTBEAT_EVERY = 7 * 86400000

const LicenseCtx = createContext<Ctx | null>(null)

export function useLicense(): Ctx {
  const c = useContext(LicenseCtx)
  if (!c) throw new Error('LicenseProvider missing')
  return c
}

const inTrial = (s: LicenseUIState) =>
  s.kind === 'trial' && Boolean(s.trialEndsAt) && Date.now() < new Date(s.trialEndsAt as string).getTime()

export function usePremium(key: PremiumKey) {
  const { state, open } = useLicense()
  const dev = process.env.NODE_ENV === 'development'
  const shown = dev || premiumShown(key)
  if (PREMIUM_OPEN) return { shown, unlocked: shown, open, openMode: true }
  const adminPremium = state.isAdmin && state.adminView === 'premium'
  const unlocked = shown && (dev || adminPremium || state.kind === 'pro' || inTrial(state))
  return { shown, unlocked, open, openMode: false }
}

function initialView(): 'premium' | 'free' {
  try {
    return localStorage.getItem(ADMIN_VIEW_KEY) === 'free' ? 'free' : 'premium'
  } catch {
    return 'premium'
  }
}

export default function LicenseProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<LicenseUIState>({
    kind: 'free',
    trialEndsAt: null,
    isAdmin: false,
    adminView: 'premium',
    licenseKey: null,
  })
  const [devices, setDevices] = useState<LicenseDevice[]>([])
  const [openDlg, setOpenDlg] = useState(false)
  const refreshingRef = useRef(false)

  useEffect(() => {
    setState((s) => ({ ...s, adminView: initialView() }))
  }, [])

  const applyCache = useCallback(() => {
    const c = readCache()
    if (!c) return
    setState((s) => ({
      ...s,
      kind: c.state,
      trialEndsAt: c.trialEndsAt,
      isAdmin: c.isAdmin,
      licenseKey: c.licenseKey ?? (c.state === 'pro' ? s.licenseKey : null),
    }))
    setDevices(c.devices)
  }, [])

  const refresh = useCallback(async () => {
    if (PREMIUM_OPEN) return
    // Guard от параллельных вызовов: mount + focus + online + visibilitychange
    // срабатывают почти одновременно и слали бы дубли heartbeat.
    if (refreshingRef.current) return
    refreshingRef.current = true
    applyCache()
    try {
      const hb = await heartbeat(isStatsOptIn() ? buildCounters({ words: 0, chapters: 0, footnotes: 0, images: 0, cloudUploads: 0 }) : undefined)
      // ok:false (например device_limit) приходит с HTTP 200 и без status:
      // такой ответ не является решением сервера «лицензия free» — не трогаем состояние.
      if (!hb.ok) return
      if (hb.revoked || hb.status === 'free') {
        setState((s) => ({ ...s, kind: 'free', trialEndsAt: null, isAdmin: false, licenseKey: null }))
        setDevices([])
        setToken(null)
        clearCache()
        return
      }
      // Ключ держим в кэше: heartbeat отвечает раз в 7 дней, а спойлер в настройках
      // должен показывать ключ и сразу после перезапуска приложения.
      const prevKey = readCache()?.licenseKey ?? null
      const nextKey = hb.licenseKey ?? prevKey
      const next = {
        state: hb.status,
        trialEndsAt: hb.trialEndsAt,
        isAdmin: hb.isAdmin,
        devices: hb.devices,
        lastOkAt: new Date().toISOString(),
        licenseKey: nextKey,
      }
      writeCache(next)
      setState((s) => ({ ...s, kind: hb.status, trialEndsAt: hb.trialEndsAt, isAdmin: hb.isAdmin, licenseKey: nextKey }))
      setDevices(hb.devices)
    } catch (e) {
      if (e instanceof LicenseNetError) {
        // Явный отказ сервера (401/404): устройство отвязано или лицензия удалена/отозвана.
        // Держаться за кэш здесь нельзя — премиум навсегда остался бы включённым.
        if (e.status === 401 || e.status === 404 || e.code === 'rejected') {
          setState((s) => ({ ...s, kind: 'free', trialEndsAt: null, isAdmin: false, licenseKey: null }))
          setDevices([])
          setToken(null)
          clearCache()
        }
        // 'network' / 'unavailable' / 'server' — связи нет или сервер недоступен:
        // офлайн-политика, кэш последней успешной проверки сохраняется.
        return
      }
      return
    } finally {
      // Сброс в finally: ошибка не должна блокировать последующие вызовы refresh.
      refreshingRef.current = false
    }
  }, [applyCache])

  useEffect(() => {
    if (PREMIUM_OPEN) return
    applyCache()
    void getDeviceId()
    void refresh()
    const tick = () => {
      const c = readCache()
      const last = c?.lastOkAt ? new Date(c.lastOkAt).getTime() : 0
      if (Date.now() - last >= HEARTBEAT_EVERY) void refresh()
    }
    const iv = setInterval(tick, 3600000)
    // focus и visibilitychange приходят парой при возврате в окно — склеиваем
    // в одно окно 300 мс, чтобы не слать два heartbeat подряд.
    let wakeTimer: ReturnType<typeof setTimeout> | null = null
    const onWake = () => {
      if (wakeTimer) clearTimeout(wakeTimer)
      wakeTimer = setTimeout(() => {
        wakeTimer = null
        void refresh()
      }, 300)
    }
    window.addEventListener('online', onWake)
    const onVisible = () => {
      if (document.visibilityState === 'visible') onWake()
    }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', onWake)
    return () => {
      clearInterval(iv)
      if (wakeTimer) clearTimeout(wakeTimer)
      window.removeEventListener('online', onWake)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', onWake)
    }
  }, [applyCache, refresh])

  // Синхронизация локальной таблицы License('local') при активации/восстановлении/триале/heartbeat/выходе:
  // срабатывает при каждом изменении состояния лицензии; server action идемпотентна и не пишет при совпадении.
  useEffect(() => {
    const params = PREMIUM_OPEN
      ? { kind: 'pro', trialEndsAt: null, keyText: state.licenseKey, isAdmin: false }
      : {
          kind: state.kind,
          trialEndsAt: state.trialEndsAt,
          keyText: state.licenseKey,
          isAdmin: state.isAdmin && state.adminView === 'premium',
        }
    void syncLocalLicenseState(params).catch(() => {
      /* офлайн/ошибка записи локальной синхронизации не должны ломать UI лицензии */
    })
  }, [state.kind, state.trialEndsAt, state.licenseKey, state.isAdmin, state.adminView])

  // Токен живёт в localStorage; state провайдера синхронизируется здесь же,
  // чтобы UI не расходился с хранилищем после активации/промо.
  const applyToken = useCallback((token: string | null) => {
    setToken(token)
    if (!token) return
    setState((s) => (s.kind === 'free' ? { ...s, kind: 'pro' } : s))
  }, [])

  const setAdminView = useCallback((v: 'premium' | 'free') => {
    try {
      localStorage.setItem(ADMIN_VIEW_KEY, v)
    } catch {
      /* ignore */
    }
    setState((s) => ({ ...s, adminView: v }))
  }, [])

  return (
    <LicenseCtx.Provider
      value={{ state, devices, refresh, open: () => setOpenDlg(true), setAdminView, setDevices, applyToken }}
    >
      {children}
      {openDlg && (
        <LicenseDialog
          onClose={() => {
            setOpenDlg(false)
            void refresh()
          }}
        />
      )}
    </LicenseCtx.Provider>
  )
}