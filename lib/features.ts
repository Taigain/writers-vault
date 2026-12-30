/**
 * Справочник функций для страницы /features.
 *
 * Источник правды — ФАКТИЧЕСКИЕ гейты приложения:
 * - base = всё, что работает без лицензии (экспорт DOCX/MD/FB2, сноски, иллюстрации-коллекция,
 *   повторы, доска, сюжет, таймлайн, панель сцен, кабинет, облачный резерв не входит);
 * - pro  = то, что открывается usePremium(key) или снимает лимит.
 *
 * Не добавлять функции, которых нет в коде: страница обязана быть правдивой.
 */
export type FeatureTier = 'base' | 'pro'

export type Feature = {
  id: string
  tier: FeatureTier
  /** Функция временно отключена (показывается бейдж «временно отключена», без обещания). */
  disabled?: boolean
}

export const FEATURES: Feature[] = [
  { id: 'books', tier: 'base' },
  { id: 'chapters', tier: 'base' },
  { id: 'scenes', tier: 'base' },
  { id: 'footnotes', tier: 'base' },
  { id: 'export', tier: 'base' },
  { id: 'repeats', tier: 'base' },
  { id: 'board', tier: 'base' },
  { id: 'plot', tier: 'base' },
  { id: 'world', tier: 'base' },
  { id: 'location', tier: 'base' },
  { id: 'dict', tier: 'base' },
  { id: 'characters', tier: 'base' },
  { id: 'analysis', tier: 'base' },
  { id: 'sprint', tier: 'base' },
  { id: 'notes', tier: 'base' },
  { id: 'refundPro', tier: 'base' },
  { id: 'split', tier: 'base' },
  { id: 'updates', tier: 'base' },
  { id: 'cloudSync', tier: 'pro' },
  { id: 'dictGroups', tier: 'pro' },
  { id: 'seriesRelations', tier: 'pro' },
  { id: 'inlineImages', tier: 'pro' },
  { id: 'familyTree', tier: 'pro' },
  { id: 'goals', tier: 'pro' },
  { id: 'plotTemplates', tier: 'pro' },
  { id: 'customFields', tier: 'pro' },
  { id: 'worldMap', tier: 'pro' },
  { id: 'textSuggestions', tier: 'pro' },
  { id: 'locationTree', tier: 'pro' },
  { id: 'renameTool', tier: 'pro' },
  { id: 'bestiary', tier: 'pro' },
]

export const baseFeatures = () => FEATURES.filter((f) => f.tier === 'base')
export const proFeatures = () => FEATURES.filter((f) => f.tier === 'pro')

/**
 * Режим Pro-секции справочника (№141).
 * Матрица состояний:
 * - state1 (premiumShown=false): секция скрыта целиком ('hidden');
 * - unlocked (Pro): секция видна, карточки enabled + бейдж «Включено», CTA скрыт ('unlocked');
 * - release/free (payments on): секция видна, locked-карточки + CTA покупки ('buy');
 * - state2 (payments off, license on): locked-карточки + CTA ввод/восстановление ключа ('key');
 * - OPEN (view 'open'): секция видна + CTA (план закрывает покупку, путь — ключ) ('key').
 */
export type FeaturesProMode = 'hidden' | 'unlocked' | 'buy' | 'key'

export function featuresProMode(args: {
  premiumVisible: boolean
  isPro: boolean
  view: string
  paymentsEnabled: boolean
  canBuy: boolean
}): FeaturesProMode {
  if (!args.premiumVisible) return 'hidden'
  if (args.isPro && args.view === 'pro') return 'unlocked'
  if (args.view === 'open') return 'key'
  if (args.paymentsEnabled && args.canBuy) return 'buy'
  return 'key'
}
