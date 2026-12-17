import test from 'node:test'
import assert from 'node:assert/strict'
import { forwardForms, reverseLemmas, normalizeYo } from '../lib/morph.ts'

test('normalizeYo: нижний регистр и ё→е', () => {
  assert.equal(normalizeYo('Пётр'), 'петр')
  assert.equal(normalizeYo('ЗЕМЛЁЙ'), 'землей')
})

test('forwardForms: Пётр — падежные формы', () => {
  const f = forwardForms('Пётр').map((x) => normalizeYo(x))
  for (const form of ['петр', 'петра', 'петру', 'петром', 'петре']) {
    assert.ok(f.includes(form), 'contains ' + form)
  }
})

test('forwardForms: Павел — беглая гласная (Павла)', () => {
  const f = forwardForms('Павел').map((x) => normalizeYo(x))
  assert.ok(f.includes('павла'), 'Павла')
  assert.ok(f.includes('павлу'), 'Павлу')
})

test('forwardForms: Земля — женское -я', () => {
  const f = forwardForms('Земля').map((x) => normalizeYo(x))
  for (const form of ['земля', 'земли', 'земле', 'землю', 'землей']) {
    assert.ok(f.includes(form), 'contains ' + form)
  }
})

test('forwardForms: несклоняемое имя', () => {
  assert.deepEqual(forwardForms('Данте'), ['Данте'])
})

test('forwardForms: Огонёк — беглая гласная (Огонька/Огоньку)', () => {
  const f = forwardForms('Огонёк').map((x) => normalizeYo(x))
  assert.ok(f.includes('огонька') || f.includes('огонка'), JSON.stringify(f))
})

test('reverseLemmas: Петра содержит петр (нормализованно)', () => {
  const l = reverseLemmas('Петра')
  assert.ok(l.includes('петр'), JSON.stringify(l))
})

test('reverseLemmas: Земле содержит земля', () => {
  const l = reverseLemmas('Земле')
  assert.ok(l.includes('земля'), JSON.stringify(l))
})

test('reverseLemmas: пустой токен → пусто', () => {
  assert.deepEqual(reverseLemmas(''), [])
})
