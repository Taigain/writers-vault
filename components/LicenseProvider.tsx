'use client'

import { createContext, useCallback, useContext, useEffect, useState } from 'react'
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

  useEffect(() => {
    setState((s) => ({ ...s, adminView: initialView() }))
  }, [])

  const applyCache = useCallback(() => {
    const c = readCache()
    if (!c) return
    setState((s) => ({ ...s, kind: c.state, trialEndsAt: c.trialEndsAt, isAdmin: c.isAdmin }))
    setDevices(c.devices)
  }, [])

  const refresh = useCallback(async () => {
    if (PREMIUM_OPEN) return
    applyCache()
    try {
      const hb = await heartbeat(isStatsOptIn() ? buildCounters({ words: 0, chapters: 0, footnotes: 0, images: 0, cloudUploads: 0 }) : undefined)
      if (hb.revoked || hb.status === 'free') {
        setState((s) => ({ ...s, kind: 'free', trialEndsAt: null, isAdmin: false }))
        setDevices([])
        setToken(null)
        clearCache()
        return
      }
      const next = {
        state: hb.status,
        trialEndsAt: hb.trialEndsAt,
        isAdmin: hb.isAdmin,
        devices: hb.devices,
        lastOkAt: new Date().toISOString(),
      }
      writeCache(next)
      setState((s) => ({ ...s, kind: hb.status, trialEndsAt: hb.trialEndsAt, isAdmin: hb.isAdmin, licenseKey: hb.licenseKey ?? null }))
      setDevices(hb.devices)
    } catch (e) {
      if (e instanceof LicenseNetError) return
      return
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
    const onOnline = () => {
      void refresh()
    }
    window.addEventListener('online', onOnline)
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refresh()
    }
    const onFocus = () => {
      void refresh()
    }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', onFocus)
    return () => {
      clearInterval(iv)
      window.removeEventListener('online', onOnline)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', onFocus)
    }
  }, [applyCache, refresh])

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
      value={{ state, devices, refresh, open: () => setOpenDlg(true), setAdminView, setDevices }}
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