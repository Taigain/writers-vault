'use client'

import { useLicense } from '@/components/LicenseProvider'
import { LICENSE_NET, PAYMENTS_ENABLED, PREMIUM_OPEN } from './premium'

/**
 * Единый источник статуса плана и покупки.
 *
 * Правила:
 * - OPEN=1        → view 'open',   stub=false, покупки скрыты (exit-режим);
 * - !LICENSE_NET  → view 'hidden', stub=false — карточка не дразнит покупкой;
 * - LICENSE_NET && !PAYMENTS_ENABLED → stub=true (состояние 2);
 * - LICENSE_NET && PAYMENTS_ENABLED  → stub=false, canBuy/canTrial по серверному статусу;
 * - kind='pro'    → isPro + ключ.
 *
 * Компоненты рендерят статус плана ТОЛЬКО через этот хук; прямое чтение флагов запрещено.
 */
export type PlanView = 'open' | 'hidden' | 'free' | 'trial' | 'pro'

export type PlanStatus = {
  view: PlanView
  canBuy: boolean
  canTrial: boolean
  isPro: boolean
  licenseKey?: string
  stub: boolean
}

export function usePlanStatus(): PlanStatus {
  const { state } = useLicense()
  const kind = state.kind

  if (PREMIUM_OPEN) {
    return { view: 'open', canBuy: false, canTrial: false, isPro: kind === 'pro', stub: false }
  }
  if (!LICENSE_NET) {
    return { view: 'hidden', canBuy: false, canTrial: false, isPro: false, stub: false }
  }
  if (!PAYMENTS_ENABLED) {
    return { view: kind, canBuy: false, canTrial: false, isPro: kind === 'pro', stub: true }
  }
  return {
    view: kind,
    canBuy: kind === 'free',
    canTrial: kind === 'free',
    isPro: kind === 'pro',
    stub: false,
  }
}

/** Чистое вычисление без React — для серверных компонентов и юнитов. */
export function computePlanStatus(args: {
  open: boolean
  licenseNet: boolean
  paymentsEnabled: boolean
  kind: 'free' | 'trial' | 'pro'
}): PlanStatus {
  if (args.open) {
    return { view: 'open', canBuy: false, canTrial: false, isPro: args.kind === 'pro', stub: false }
  }
  if (!args.licenseNet) {
    return { view: 'hidden', canBuy: false, canTrial: false, isPro: false, stub: false }
  }
  if (!args.paymentsEnabled) {
    return { view: args.kind, canBuy: false, canTrial: false, isPro: args.kind === 'pro', stub: true }
  }
  return {
    view: args.kind,
    canBuy: args.kind === 'free',
    canTrial: args.kind === 'free',
    isPro: args.kind === 'pro',
    stub: false,
  }
}
