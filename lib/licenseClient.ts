import { APP_VERSION } from './appinfo'

export type LicenseKind = 'free' | 'trial' | 'pro'

export type LicenseDevice = { deviceId: string; name?: string; lastSeenAt?: string }

export type LicenseCache = {
  state: LicenseKind
  trialEndsAt: string | null
  isAdmin: boolean
  devices: LicenseDevice[]
  lastOkAt: string | null
  licenseKey?: string | null
}

export type TrialResult = {
  ok: boolean
  licenseToken: string | null
  status: LicenseKind
  trialEndsAt: string | null
  promoCode: string | null
}

export type HeartbeatResult = {
  ok: boolean
  status: LicenseKind
  trialEndsAt: string | null
  isAdmin: boolean
  devices: LicenseDevice[]
  revoked: boolean
  licenseKey?: string | null
}

export type ActivateResult = { ok: boolean; licenseToken: string | null; status: LicenseKind }

export type PaymentCheck = { ok: true; url: string } | { ok: false; error: string }

const DEVICE_KEY = 'wv-device-id'
const CACHE_KEY = 'wv-license-cache'
const TIMEOUT_MS = 8000

export class LicenseNetError extends Error {
  code: string
  status: number | null
  constructor(message = 'license_net_error', code?: string, status?: number | null) {
    super(message)
    this.name = 'LicenseNetError'
    this.code = code ?? message
    this.status = status ?? null
  }
}

export function licenseApiBase(): string {
  return (process.env.NEXT_PUBLIC_LICENSE_API_URL ?? '').replace(/\/+$/, '')
}

const base = licenseApiBase()

export const isConfigured = () => Boolean(base)

export function getDeviceId(): string {
  try {
    const cur = localStorage.getItem(DEVICE_KEY)
    if (cur) return cur
    const id =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
            const r = (Math.random() * 16) | 0
            const v = c === 'x' ? r : (r & 0x3) | 0x8
            return v.toString(16)
          })
    localStorage.setItem(DEVICE_KEY, id)
    return id
  } catch {
    return ''
  }
}

export function readCache(): LicenseCache | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY)
    if (!raw) return null
    const p = JSON.parse(raw) as Partial<LicenseCache>
    const state: LicenseKind = p.state === 'trial' || p.state === 'pro' ? p.state : 'free'
    return {
      state,
      trialEndsAt: typeof p.trialEndsAt === 'string' ? p.trialEndsAt : null,
      isAdmin: Boolean(p.isAdmin),
      devices: Array.isArray(p.devices) ? (p.devices as LicenseDevice[]) : [],
      lastOkAt: typeof p.lastOkAt === 'string' ? p.lastOkAt : null,
      licenseKey: typeof p.licenseKey === 'string' && p.licenseKey ? p.licenseKey : null,
    }
  } catch {
    return null
  }
}

export function writeCache(next: LicenseCache): void {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(next))
  } catch {
    /* квота или приватный режим — кэш необязателен */
  }
}

export function clearCache(): void {
  try {
    localStorage.removeItem(CACHE_KEY)
  } catch {
    /* ignore */
  }
}

/** Ключ хранилища токена для конкретного устройства. */
export function tokenKey(deviceId?: string): string {
  return 'wv-license-token:' + (deviceId ?? getDeviceId())
}

export function getToken(deviceId?: string): string {
  try {
    return localStorage.getItem(tokenKey(deviceId)) ?? ''
  } catch {
    return ''
  }
}

export function setToken(token: string | null, deviceId?: string): void {
  try {
    const key = tokenKey(deviceId)
    if (token) localStorage.setItem(key, token)
    else localStorage.removeItem(key)
  } catch {
    /* ignore */
  }
}

async function post<T>(path: string, body: unknown): Promise<T> {
  const base = licenseApiBase()
  if (!base) throw new LicenseNetError('no_api_base')
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS)
  let res: Response
  try {
    res = await fetch(base + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    })
  } catch (e) {
    // Сетевой сбой / CORS / таймаут — до ответа дело не дошло.
    throw new LicenseNetError('network', 'network')
  } finally {
    clearTimeout(timer)
  }
  if (!res.ok) {
    if (res.status === 503) throw new LicenseNetError('unavailable', 'unavailable', res.status)
    // 401/404 — явный отказ сервера (устройство отвязано, лицензия удалена/отозвана):
    // клиент обязан понизить статус, а не жить по кэшу.
    if (res.status === 401 || res.status === 404) {
      throw new LicenseNetError('rejected', 'rejected', res.status)
    }
    throw new LicenseNetError('server', 'server', res.status)
  }
  try {
    return (await res.json()) as T
  } catch (e) {
    throw new LicenseNetError('server', 'server', res.status)
  }
}

const normalizeKind = (s: unknown): LicenseKind => (s === 'trial' || s === 'pro' ? s : 'free')

export async function applyPromo(
  code: string,
): Promise<
  | { valid: true; percent: number; finalAmount: number; is_admin?: boolean }
  | { valid: false; reason: string }
> {
  const r = await post<{ valid?: boolean; percent?: number; finalAmount?: number; reason?: string; is_admin?: boolean }>(
    '/api/v1/payment/yookassa/apply-promo',
    { code, deviceId: getDeviceId() },
  )
  if (r.valid && typeof r.percent === 'number' && typeof r.finalAmount === 'number') {
    return { valid: true, percent: r.percent, finalAmount: r.finalAmount, ...(r.is_admin ? { is_admin: true } : {}) }
  }
  return { valid: false, reason: r.reason ?? 'invalid' }
}

export async function createCheckout(
  email: string,
  promo?: string,
  promoCode?: string,
): Promise<
  | { ok: true; confirmationUrl: string; paymentId: string; licenseToken: string | null }
  | { ok: true; promoActivated: true; licenseKey: string; licenseToken: string | null; isAdmin: boolean }
  | { ok: false; error: string }
> {
  const r = await post<{
    confirmation_url?: string
    paymentId?: string | null
    promoActivated?: boolean
    licenseKey?: string
    licenseToken?: string | null
    is_admin?: boolean
    error?: string
  }>('/api/v1/payment/yookassa/create', { email, deviceId: getDeviceId(), promo, promoCode })
  const token = typeof r.licenseToken === 'string' && r.licenseToken ? r.licenseToken : null
  if (r.promoActivated && r.licenseKey) {
    return { ok: true, promoActivated: true, licenseKey: r.licenseKey, licenseToken: token, isAdmin: Boolean(r.is_admin) }
  }
  if (!r.confirmation_url || !r.paymentId) return { ok: false, error: r.error ?? 'payments_unavailable' }
  return { ok: true, confirmationUrl: r.confirmation_url, paymentId: r.paymentId, licenseToken: token }
}

export async function paymentStatus(
  paymentId: string,
): Promise<{ status: string; licenseKey: string | null }> {
  const base = licenseApiBase()
  if (!base) throw new LicenseNetError('no_api_base')
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS)
  try {
    const res = await fetch(`${base}/api/v1/payment/yookassa/status?paymentId=${encodeURIComponent(paymentId)}`, {
      signal: ctrl.signal,
    })
    if (!res.ok) throw new LicenseNetError('http_' + res.status)
    const data = (await res.json()) as { status?: string; licenseKey?: string | null }
    return { status: data.status ?? 'pending', licenseKey: data.licenseKey ?? null }
  } finally {
    clearTimeout(timer)
  }
}

export async function trial(email?: string): Promise<TrialResult> {
  const r = await post<{
    ok?: boolean
    licenseToken?: string | null
    status?: string
    trialEndsAt?: string | null
    promoCode?: string | null
  }>('/api/v1/license/trial', { deviceId: getDeviceId(), email })
  return {
    ok: Boolean(r.ok),
    licenseToken: r.licenseToken ?? null,
    status: normalizeKind(r.status),
    trialEndsAt: r.trialEndsAt ?? null,
    promoCode: r.promoCode ?? null,
  }
}

export async function heartbeat(counters?: Record<string, unknown>): Promise<HeartbeatResult> {
  const r = await post<{
    ok?: boolean
    status?: string
    trialEndsAt?: string | null
    isAdmin?: boolean
    devices?: LicenseDevice[]
    revoked?: boolean
    licenseKey?: string | null
  }>('/api/v1/license/heartbeat', {
    licenseToken: getToken(),
    deviceId: getDeviceId(),
    counters,
  })
  return {
    ok: Boolean(r.ok),
    status: normalizeKind(r.status),
    trialEndsAt: r.trialEndsAt ?? null,
    isAdmin: Boolean(r.isAdmin),
    devices: Array.isArray(r.devices) ? r.devices : [],
    revoked: Boolean(r.revoked),
    licenseKey: typeof r.licenseKey === 'string' && r.licenseKey ? r.licenseKey : null,
  }
}

export async function activate(code: string): Promise<ActivateResult> {
  const r = await post<{ ok?: boolean; licenseToken?: string | null; status?: string }>(
    '/api/v1/license/activate',
    { code: code.trim(), deviceId: getDeviceId() },
  )
  return { ok: Boolean(r.ok), licenseToken: r.licenseToken ?? null, status: normalizeKind(r.status) }
}

export async function releaseDevice(deviceId: string): Promise<LicenseDevice[]> {
  const r = await post<{ ok?: boolean; devices?: LicenseDevice[] }>('/api/v1/license/devices/release', {
    licenseToken: getToken(),
    deviceId,
  })
  return Array.isArray(r.devices) ? r.devices : []
}

export async function recoverLicense(email: string): Promise<{ ok: boolean; message: string }> {
  const r = await post<{ ok?: boolean; message?: string }>('/api/v1/license/recover', {
    email: email.trim().toLowerCase(),
    deviceId: getDeviceId(),
  })
  return { ok: Boolean(r.ok), message: r.message ?? '' }
}

export async function cabinetToken(): Promise<{ ok: boolean; ot: string | null }> {
  const r = await post<{ ok?: boolean; ot?: string }>('/api/v1/license/cabinet-token', {
    licenseToken: getToken(),
  })
  return { ok: Boolean(r.ok), ot: r.ot ?? null }
}

/* --- Возврат Pro (№143): запрос из приложения и опрос статуса --- */

export type RefundStatusValue = 'pending' | 'approved' | 'rejected' | 'refunded' | 'failed' | null

export type RefundStatusInfo = {
  status: RefundStatusValue
  createdAt: string | null
  /** Причина (для rejected — причина отказа reasonReject). */
  reason?: string
}

/** Текущие credentials лицензии для сервера (постоянный ключ + подписанный licenseToken). */
function refundCredentials(): { licenseKey: string; token: string } {
  const licenseKey = (readCache()?.licenseKey ?? '').trim()
  const token = getToken().trim()
  return { licenseKey, token }
}

/** POST /api/v1/license/refund-request. При отказе бросает LicenseNetError с серверным кодом ошибки. */
export async function requestProRefund(input: { reason: string; comment: string }): Promise<{ ok: boolean; status: string }> {
  const base = licenseApiBase()
  if (!base) throw new LicenseNetError('no_api_base')
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 10000)
  let res: Response
  try {
    res = await fetch(base + '/api/v1/license/refund-request', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...refundCredentials(), reason: input.reason, comment: input.comment }),
      signal: ctrl.signal,
    })
  } catch {
    throw new LicenseNetError('network', 'network')
  } finally {
    clearTimeout(timer)
  }
  const data = (await res.json().catch(() => ({}))) as { ok?: boolean; status?: string; error?: string }
  if (!res.ok || data.ok === false) {
    const code = data.error || (res.status === 429 ? 'rate_limited' : res.status === 404 ? 'license_not_found' : 'server')
    throw new LicenseNetError(code, code, res.status)
  }
  return { ok: true, status: data.status ?? 'pending' }
}

/** GET /api/v1/license/refund-status?licenseKey=… — статус последнего запроса на возврат. */
export async function getProRefundStatus(): Promise<RefundStatusInfo> {
  const { licenseKey, token } = refundCredentials()
  if (!licenseKey && !token) return { status: null, createdAt: null }
  const base = licenseApiBase()
  if (!base) throw new LicenseNetError('no_api_base')
  const qs = licenseKey ? 'licenseKey=' + encodeURIComponent(licenseKey) : 'token=' + encodeURIComponent(token)
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 8000)
  let res: Response
  try {
    res = await fetch(base + '/api/v1/license/refund-status?' + qs, {
      method: 'GET',
      headers: { 'Content-Type': 'application/json' },
      signal: ctrl.signal,
    })
  } catch {
    throw new LicenseNetError('network', 'network')
  } finally {
    clearTimeout(timer)
  }
  // Лицензия не найдена на сервере — не считаем это сбоем UI карточки.
  if (res.status === 404) return { status: null, createdAt: null }
  const data = (await res.json().catch(() => ({}))) as {
    status?: string | null
    createdAt?: string | null
    reason?: string
  }
  if (!res.ok) throw new LicenseNetError('server', 'server', res.status)
  const s = data.status
  const valid: RefundStatusValue =
    s === 'pending' || s === 'approved' || s === 'rejected' || s === 'refunded' || s === 'failed' ? s : null
  return { status: valid, createdAt: data.createdAt ?? null, reason: data.reason ?? undefined }
}

export async function paymentUrl(promo?: string): Promise<PaymentCheck> {
  const base = licenseApiBase()
  if (!base) return { ok: false, error: 'no_api_base' }
  const qs = new URLSearchParams({ device: getDeviceId() })
  if (promo) qs.set('promo', promo)
  const url = base + '/api/v1/payment/create?' + qs.toString()
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS)
  try {
    const res = await fetch(url, { method: 'GET', redirect: 'manual', signal: ctrl.signal })
    if (res.status === 503) {
      let code = 'payments_unavailable'
      try {
        const body = (await res.json()) as { error?: string }
        if (body && body.error) code = body.error
      } catch {
        /* тело не JSON — оставляем код по умолчанию */
      }
      return { ok: false, error: code }
    }
    if (res.type === 'opaqueredirect' || (res.status >= 300 && res.status < 400) || res.status === 200) {
      return { ok: true, url }
    }
    return { ok: false, error: 'http_' + res.status }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'net' }
  } finally {
    clearTimeout(timer)
  }
}

export function isStatsOptIn(): boolean {
  try {
    return (localStorage.getItem('wv-stats-optin') ?? '1') === '1'
  } catch {
    return false
  }
}

export function setStatsOptIn(on: boolean): void {
  try {
    localStorage.setItem('wv-stats-optin', on ? '1' : '0')
  } catch {
    /* ignore */
  }
}

export function platformTag(): string {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : ''
  if (/Windows/i.test(ua)) return 'win'
  if (/Mac OS X|Macintosh/i.test(ua)) return 'mac'
  if (/Linux/i.test(ua)) return 'linux'
  return 'web'
}

export function bucket(n: number): string {
  if (n <= 0) return '0'
  if (n <= 5) return '1-5'
  if (n <= 20) return '6-20'
  if (n <= 50) return '21-50'
  if (n <= 100) return '51-100'
  if (n <= 300) return '101-300'
  return '300+'
}

export function buildCounters(input: {
  words: number
  chapters: number
  footnotes: number
  images: number
  cloudUploads: number
}): Record<string, unknown> {
  return {
    v: APP_VERSION,
    platform: platformTag(),
    words: bucket(input.words),
    chapters: bucket(input.chapters),
    footnotes: bucket(input.footnotes),
    images: bucket(input.images),
    cloudUploads: bucket(input.cloudUploads),
  }
}

