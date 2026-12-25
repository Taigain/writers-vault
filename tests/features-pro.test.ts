import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { featuresProMode, proFeatures } from '../lib/features.ts'
import { FAQ } from '../lib/faq.ts'
import { STR } from '../lib/i18n.ts'

const base = { premiumVisible: true, isPro: false, view: 'free', paymentsEnabled: true, canBuy: true }

test('features: матрица режимов Pro-секции (release/free, unlocked, state1, state2, OPEN)', () => {
  assert.equal(featuresProMode(base), 'buy', 'release/free → CTA покупки')
  assert.equal(
    featuresProMode({ ...base, isPro: true, view: 'pro', canBuy: false }),
    'unlocked',
    'release/unlocked(Pro) → enabled-карточки, без CTA',
  )
  assert.equal(
    featuresProMode({ ...base, premiumVisible: false, view: 'hidden', canBuy: false }),
    'hidden',
    'state1 (premiumShown=false) → секция скрыта',
  )
  assert.equal(
    featuresProMode({ ...base, paymentsEnabled: false, canBuy: false }),
    'key',
    'state2 (payments off, license on) → CTA ввод/восстановление ключа',
  )
  assert.equal(
    featuresProMode({ ...base, view: 'open', canBuy: false }),
    'key',
    'OPEN → секция видна и CTA (матрица OPEN: cta=1)',
  )
})

test('features: маркеры страницы для SSR-контракта матрицы', () => {
  const src = readFileSync('app/features/page.tsx', 'utf8')
  for (const marker of [
    'premiumShown',
    'data-features-pro-section',
    'data-features-cta="1"',
    'data-features-cta-mode',
    'data-feature-locked',
    'data-feature-enabled',
    'featLocked',
    'featIncluded',
    'featProTeaser',
    'featProSection',
  ]) {
    assert.ok(src.includes(marker), 'есть маркер: ' + marker)
  }
  // CTA рендерится только при !unlocked и скрывается при unlocked.
  assert.ok(src.includes('{unlocked ? ('), 'ветка unlocked без CTA присутствует')
  assert.ok(proFeatures().length >= 5, 'Pro-карточек достаточно для locked-списка')
})

test('features: i18n ключи RU/EN парные, FAQ содержит новый вопрос RU/EN', () => {
  const ru = STR.ru as unknown as Record<string, string>
  const en = STR.en as unknown as Record<string, string>
  for (const k of ['featProSection', 'featProTeaser', 'featLocked', 'featIncluded', 'featCtaBuy', 'featCtaKey']) {
    assert.ok(typeof ru[k] === 'string' && ru[k].length > 0, 'ru ' + k)
    assert.ok(typeof en[k] === 'string' && en[k].length > 0, 'en ' + k)
  }
  assert.ok(FAQ.ru.some((i) => i.q === 'Что даёт Pro и где посмотреть список?'), 'FAQ RU: вопрос есть')
  assert.ok(FAQ.en.some((i) => i.q === 'What does Pro give you, and where can I see the list?'), 'FAQ EN: вопрос есть')
  assert.equal(FAQ.ru.length, FAQ.en.length, 'FAQ RU и EN одинаковой длины')

  const idxRu = FAQ.ru.findIndex((i) => i.q === 'Что даёт Pro и где посмотреть список?')
  assert.equal(FAQ.ru[idxRu].group, 'Редактор и текст')
  assert.equal(FAQ.ru[idxRu - 1].group, 'Редактор и текст', 'RU пункт внутри своей группы')
  assert.equal(FAQ.ru[idxRu + 1].group, 'Редактор и текст', 'RU пункт не разрывает группу')
  const idxEn = FAQ.en.findIndex((i) => i.q === 'What does Pro give you, and where can I see the list?')
  assert.equal(FAQ.en[idxEn - 1].group, FAQ.en[idxEn + 1].group, 'EN пункт внутри своей группы')
})