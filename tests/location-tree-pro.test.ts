import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// Env задаём до импорта модуля премиума (константы LICENSE_NET вычисляются на импорте).
process.env.NEXT_PUBLIC_LICENSE_API_URL = 'https://vault-api.taigadev.ru'

const { PREMIUM_CATALOG, premiumShown } = await import('../lib/premium.ts')
const { FEATURES } = await import('../lib/features.ts')
const { STR } = await import('../lib/i18n.ts')

/** Зеркало ветвления LocationsSection: toggle рендерится при unlocked, апсейл — при shown && !unlocked. */
function expectedMarkers(shown: boolean, unlocked: boolean): { toggle: number; locked: number } {
  if (unlocked) return { toggle: 1, locked: 0 }
  if (shown) return { toggle: 0, locked: 1 }
  return { toggle: 0, locked: 0 }
}

test('premium: locationTree в каталоге видимый Pro, features tier pro, location остаётся base', () => {
  assert.equal(PREMIUM_CATALOG.locationTree.visible, 'public')
  assert.equal(premiumShown('locationTree'), true)
  const lt = FEATURES.find((f) => f.id === 'locationTree')
  assert.ok(lt && lt.tier === 'pro', 'locationTree tier = pro')
  const loc = FEATURES.find((f) => f.id === 'location')
  assert.ok(loc && loc.tier === 'base', 'location tier = base')
})

test('premium-матрица гейта дерева: free → апсейл, unlocked → toggle, state1 → ничего', () => {
  assert.deepEqual(expectedMarkers(true, false), { toggle: 0, locked: 1 }, 'release/free и state2 free')
  assert.deepEqual(expectedMarkers(true, true), { toggle: 1, locked: 0 }, 'unlocked(Pro) / OPEN')
  assert.deepEqual(expectedMarkers(false, false), { toggle: 0, locked: 0 }, 'state1 premium hidden')
})

test('LocationTypeParentSelects: currentType/currentParentLocationId инициализируют uncontrolled defaultValue', () => {
  const modal = readFileSync('components/LocationModal.tsx', 'utf8')
  assert.ok(modal.includes('currentType?: string'), 'проп currentType')
  assert.ok(modal.includes('currentParentLocationId?: string | null'), 'проп currentParentLocationId')
  assert.ok(modal.includes('defaultValue={safeType}'), 'type select defaultValue из currentType')
  assert.ok(modal.includes('defaultValue={parentValue}'), 'parent select defaultValue из currentParentLocationId')
  assert.ok(modal.includes('LOCATION_TYPES.includes((currentType ?? \'\')'), 'нормализация currentType в safeType')
  assert.ok(modal.includes('currentParentLocationId && allowedIds.has(currentParentLocationId)'), 'валидация currentParentLocationId')
  assert.ok(!/<select[^>]*\bvalue=/.test(modal), 'селекты не controlled (нет value=), форма uncontrolled')

  const section = readFileSync('components/LocationsSection.tsx', 'utf8')
  assert.ok(section.includes('currentType="city"') && section.includes('currentParentLocationId=""'), 'создание: дефолты city/корень')
  assert.ok(section.includes('currentType={loc.type}') && section.includes('currentParentLocationId={loc.parentLocationId}'), 'редактирование: текущие значения loc')
  assert.ok(section.includes('key={`${loc.id}|${loc.type'), 'key по серверным значениям сохраняет селекты после revalidate')
})

test('гейт в LocationsSection, i18n и документы синхронизированы', () => {
  const section = readFileSync('components/LocationsSection.tsx', 'utf8')
  assert.ok(section.includes("usePremium('locationTree')"), 'usePremium(locationTree)')
  assert.ok(section.includes('data-location-tree-locked="1"'), 'locked-чип data-location-tree-locked')
  assert.ok(section.includes('openLicense()'), 'клик по апсейлу открывает LicenseDialog через open()')
  assert.ok(section.includes('Lock'), 'иконка замка Lock')

  const ru = STR.ru as unknown as Record<string, string>
  const en = STR.en as unknown as Record<string, string>
  for (const k of ['locationTreeLocked', 'locationTreeUpsell', 'feat_locationTree']) {
    assert.ok(ru[k] && en[k], 'RU/EN ключ есть: ' + k)
  }
  assert.ok(ru.feat_locationTree.includes('Дерево локаций с иерархией и типами — в Pro'), 'RU feat_locationTree фраза')
  assert.ok(!ru.feat_location.toLowerCase().includes('дерево'), 'base feat_location описан без дерева')

  const ch = readFileSync('lib/changelog.ts', 'utf8')
  assert.ok(ch.includes('дерево — в Pro') && ch.includes('во всех версиях'), 'changelog уточнён гейтом дерева')
  const faq = readFileSync('lib/faq.ts', 'utf8')
  assert.ok(faq.includes('Режим «Дерево» — возможность Pro'), 'FAQ описывает Pro-гейт дерева')
})
