export type PremiumKey =
  | 'cloudSync'
  | 'worldCalendar'
  | 'dictGroups'
  | 'seriesRelations'
  | 'inlineImages'
  | 'familyTree'
  | 'goals'
  | 'plotTemplates'
| 'customFields'
| 'worldMap'
| 'textSuggestions'
  | 'locationTree'
  | 'renameTool'
  | 'bestiary'

export const PREMIUM_LAUNCH = true

const LICENSE_RAW = (process.env.NEXT_PUBLIC_LICENSE_API_URL ?? '').trim()
export const LICENSE_API_URL = LICENSE_RAW && LICENSE_RAW.toLowerCase() !== 'off' ? LICENSE_RAW : ''
export const LICENSE_NET = Boolean(LICENSE_API_URL)
export const PAYMENTS_ENABLED = process.env.NEXT_PUBLIC_PAYMENTS_ENABLED === '1'
/**
 * Exit-режим: премиум открыт всем без сервера лицензий.
 * Включается NEXT_PUBLIC_PREMIUM_OPEN=1 — покупка/триал/кабинет скрыты,
 * heartbeat не выполняется, данные и текст остаются локальными.
 */
export const PREMIUM_OPEN = process.env.NEXT_PUBLIC_PREMIUM_OPEN === '1'

export const PREMIUM_CATALOG: Record<PremiumKey, { visible: 'hidden' | 'badge' | 'public' }> = {
  cloudSync: { visible: 'public' },
  worldCalendar: { visible: 'hidden' },
  dictGroups: { visible: 'public' },
  seriesRelations: { visible: 'public' },
  inlineImages: { visible: 'public' },
  familyTree: { visible: 'public' },
  goals: { visible: 'public' },
  plotTemplates: { visible: 'public' },
  customFields: { visible: 'public' },
  worldMap: { visible: 'public' },
  textSuggestions: { visible: 'public' },
  locationTree: { visible: 'public' }, // tier: 'pro' — дерево локаций в Pro, список остаётся base
  renameTool: { visible: 'public' }, // массовое переименование сущности — Pro
  bestiary: { visible: 'public' }, // бестиарий (существа книги) — Pro
}

export const premiumShown = (k: PremiumKey) =>
  PREMIUM_CATALOG[k].visible !== 'hidden' &&
  (PREMIUM_OPEN || process.env.NODE_ENV === 'development' || LICENSE_NET)