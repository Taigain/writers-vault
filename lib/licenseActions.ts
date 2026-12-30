'use server'

import { prisma, schemaReady } from './prisma'
import { buildSyncedLicenseRow, computeState, verifyLicenseKey, type LicenseState, type SyncLicenseInput } from './license'

async function row() {
  await schemaReady
  const r = await prisma.license.findUnique({ where: { id: 'local' } })
  if (r) return r
  return prisma.license.create({ data: { id: 'local' } })
}

export async function getLicenseState(): Promise<LicenseState> {
  return computeState(await row())
}

/**
 * Синхронизация локальной записи License('local') с сетевым состоянием LicenseProvider:
 * активация/восстановление/триал/heartbeat → pro, выход/истечение/free → очистка.
 * Штатный upsert по id='local', идемпотентно (при совпадении полей запись не выполняется), книги не трогает.
 */
export async function syncLocalLicenseState(
  input: SyncLicenseInput,
): Promise<{ ok: true; isPro: boolean; source: LicenseState['source'] }> {
  await schemaReady
  const target = buildSyncedLicenseRow(input)
  const cur = await prisma.license.findUnique({ where: { id: 'local' } })
  const sameProUntil = (a: Date | null | undefined, b: Date | null) =>
    (a ? a.getTime() : null) === (b ? b.getTime() : null)
  if (cur && cur.keyText === target.keyText && sameProUntil(cur.proUntil, target.proUntil)) {
    const state = computeState(cur)
    return { ok: true, isPro: state.isPro, source: state.source }
  }
  const saved = await prisma.license.upsert({
    where: { id: 'local' },
    update: { keyText: target.keyText, proUntil: target.proUntil },
    create: { id: 'local', keyText: target.keyText, proUntil: target.proUntil },
  })
  const state = computeState(saved)
  return { ok: true, isPro: state.isPro, source: state.source }
}

/** Единый серверный Pro-гейт: синхронизированная License('local') + dev-override (и только здесь). */
export async function premiumOkServer(): Promise<boolean> {
  if (process.env.NODE_ENV === 'development') return true
  await schemaReady
  const ls = await getLicenseState()
  return ls.isPro
}

export async function activateTrial(): Promise<{ ok: true } | { ok: false; error: 'used' }> {
  const r = await row()
  if (r.trialUsedAt) return { ok: false, error: 'used' }
  await prisma.license.update({
    where: { id: 'local' },
    data: { trialUsedAt: new Date(), proUntil: new Date(Date.now() + 14 * 86400000) },
  })
  return { ok: true }
}

export async function activateKey(keyText: string): Promise<{ ok: true } | { ok: false; error: 'bad' }> {
  const payload = verifyLicenseKey(keyText.trim())
  if (!payload) return { ok: false, error: 'bad' }
  await prisma.license.update({ where: { id: 'local' }, data: { keyText: keyText.trim(), proUntil: null } })
  return { ok: true }
}

export async function dropKey(): Promise<{ ok: true }> {
  await prisma.license.update({ where: { id: 'local' }, data: { keyText: '', proUntil: null } })
  return { ok: true }
}