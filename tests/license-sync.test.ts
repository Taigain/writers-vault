import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { buildSyncedLicenseRow, computeState } from '../lib/license.ts'

test('license sync логика: активация → local pro → isPro; триал активный → trial; истёк/выход/free → очищено и false', () => {
  const now = Date.now()

  // 1. Сетевая активация ключа → запись в License('local') → computeState isPro=true, source='key'.
  const proRow = buildSyncedLicenseRow({ kind: 'pro', keyText: 'WV-ABCD-1234', trialEndsAt: null, isAdmin: false })
  assert.ok(proRow.keyText.includes('WV-ABCD-1234'), 'ключ сохранён')
  const proState = computeState({ ...proRow, trialUsedAt: null })
  assert.equal(proState.isPro, true, 'сетевой Pro → isPro=true')
  assert.equal(proState.source, 'key', 'source=key')
  assert.equal(computeState({ ...buildSyncedLicenseRow({ kind: 'pro' }), trialUsedAt: null }).isPro, true)

  // Админ в режиме премиума (isAdmin=true при free) — Pro для серверного гейта.
  assert.equal(computeState({ ...buildSyncedLicenseRow({ kind: 'free', isAdmin: true }), trialUsedAt: null }).isPro, true, 'admin premium → isPro=true')

  // 2. Активный триал → proUntil = trialEndsAt, isPro=true, source='trial'.
  const trialEnd = new Date(now + 60 * 60 * 1000).toISOString()
  const trialRow = buildSyncedLicenseRow({ kind: 'trial', trialEndsAt: trialEnd, keyText: null, isAdmin: false })
  assert.equal(trialRow.proUntil?.getTime(), new Date(trialEnd).getTime(), 'proUntil совпадает с trialEndsAt')
  const trialState = computeState({ ...trialRow, trialUsedAt: new Date(now - 10000) })
  assert.equal(trialState.isPro, true, 'активный триал → isPro=true')
  assert.equal(trialState.source, 'trial', 'source=trial')

  // 3. Истёкший триал: очищается при синхронизации и сам по себе даёт false при proUntil в прошлом.
  const expiredRow = buildSyncedLicenseRow({ kind: 'trial', trialEndsAt: new Date(now - 60000).toISOString() })
  assert.deepEqual(expiredRow, { keyText: '', proUntil: null }, 'истёкший триал очищает запись')
  assert.equal(computeState({ ...expiredRow, trialUsedAt: null }).isPro, false, 'после очистки gate false')
  assert.equal(computeState({ keyText: trialRow.keyText, proUntil: new Date(now - 5000), trialUsedAt: null }).isPro, false, 'proUntil в прошлом → false')

  // 4. Выход / free → local очищен, isPro=false.
  const freeRow = buildSyncedLicenseRow({ kind: 'free', keyText: 'старый-ключ' })
  assert.deepEqual(freeRow, { keyText: '', proUntil: null }, 'выход очищает keyText и proUntil')
  assert.equal(computeState({ ...freeRow, trialUsedAt: null }).isPro, false, 'free → isPro=false')
  assert.equal(computeState({ keyText: '', proUntil: null, trialUsedAt: null }).source, null, 'source=null при free')

  // Обратная совместимость старого формата (локальный proUntil в будущем без маркера) сохранена.
  assert.equal(computeState({ keyText: '', proUntil: new Date(now + 10000), trialUsedAt: null }).isPro, true)
})
test('license sync маркеры: единый premiumOkServer, нет ad-hoc проверок в actions.ts, вызов из LicenseProvider', () => {
  const actions = readFileSync('lib/actions.ts', 'utf8')
  const licAct = readFileSync('lib/licenseActions.ts', 'utf8')
  const prov = readFileSync('components/LicenseProvider.tsx', 'utf8')

  for (const old of [
    'seriesPremiumOk', 'cloudPremiumOk', 'familyPremiumOk', 'customFieldsPremiumOk',
    'worldMapPremiumOk', 'goalsPremiumOk', 'plotTemplatesPremiumOk', 'getLicenseState',
  ]) {
    assert.equal(actions.includes(old), false, 'в lib/actions.ts не осталось: ' + old)
  }
  assert.ok(!actions.includes("process.env.NODE_ENV === 'development'"), 'в actions.ts нет своих NODE_ENV-проверок премиума')

  const calls = actions.match(/premiumOkServer\(\)/g) ?? []
  // 13 серверных точек из №155 + 4 точки бестиария из №156 (create/save/delete creature + rename creature) = 17.
  assert.equal(calls.length, 17, 'ровно 17 вызовов единого premiumOkServer() в lib/actions.ts (13 из №155 + 4 из №156)')
  assert.ok(actions.includes("import { premiumOkServer } from './licenseActions'"), 'импорт premiumOkServer')

  assert.ok(licAct.includes('export async function syncLocalLicenseState('), 'syncLocalLicenseState экспортирована')
  assert.ok(licAct.includes('export async function premiumOkServer('), 'premiumOkServer экспортирован')
  assert.ok(licAct.includes('prisma.license.upsert({'), 'штатный upsert')
  assert.ok(licAct.includes("where: { id: 'local' }") && licAct.includes('cur.keyText === target.keyText'), 'идемпотентность')
  assert.ok(licAct.includes("process.env.NODE_ENV === 'development'"), 'dev-override в premiumOkServer')
  const syncStart = licAct.indexOf('export async function syncLocalLicenseState(')
  const syncEnd = licAct.indexOf('export async function premiumOkServer(', syncStart)
  assert.ok(!licAct.slice(syncStart, syncEnd).includes('prisma.book'), 'syncLocalLicenseState не обращается к книгам')

  assert.ok(prov.includes("import { syncLocalLicenseState } from '@/lib/licenseActions'"), 'импорт syncLocalLicenseState')
  assert.ok(prov.includes('syncLocalLicenseState(params)') && prov.includes('trialEndsAt: state.trialEndsAt') && prov.includes('keyText: state.licenseKey'), 'параметры синхронизации')
  assert.ok(prov.includes("isAdmin: state.isAdmin && state.adminView === 'premium'"), 'учёт админ-тумблера')
  assert.ok(prov.includes('PREMIUM_OPEN'), 'учёт PREMIUM_OPEN')
})
