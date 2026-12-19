import test from 'node:test'
import assert from 'node:assert/strict'
import {
  parseFormsList,
  baseForms,
  buildFormSet,
  generateDeclensions,
  mergeForms,
  findFormMentions,
  snippetAround,
} from '../lib/characterForms.ts'

test('parseFormsList: comma-separated → массив, пустые/пробелы убираются', () => {
  assert.deepEqual(parseFormsList('Вася, Василий ,  ,Васька'), ['Вася', 'Василий', 'Васька'])
  assert.deepEqual(parseFormsList(''), [])
  assert.deepEqual(parseFormsList(null), [])
})

test('baseForms: имя + варианты + прозвища, dedup по нормализации (ё→е)', () => {
  const b = baseForms({ name: 'Пётр', aliases: 'Петя, Пётр', nicknames: 'Кот' })
  assert.deepEqual(b, ['Пётр', 'Петя', 'Кот'])
})

test('buildFormSet: нормализация lower+ё→е, dedup по всем группам', () => {
  const set = buildFormSet({
    name: 'Василий',
    aliases: 'Вася',
    nameForms: 'Василия, Василию, ВАСЮ',
    nicknames: 'Васька',
  })
  assert.ok(set.includes('василий'))
  assert.ok(set.includes('вася'))
  assert.ok(set.includes('василия'))
  assert.ok(set.includes('василию'))
  assert.ok(set.includes('васю'))
  assert.ok(set.includes('васька'))
  // дубли по нормализации не повторяются
  assert.equal(new Set(set).size, set.length)
  const withYo = buildFormSet({ name: 'Пётр', aliases: 'Петр' })
  assert.deepEqual(withYo, ['петр'])
})

test('generateDeclensions: Вася → Васю/Васи/Васе/Васей (без самого Вася)', () => {
  const gen = generateDeclensions({ name: 'Вася' })
  const norm = gen.map((s) => s.toLowerCase())
  assert.ok(norm.includes('васю'))
  assert.ok(norm.includes('васи'))
  assert.ok(norm.includes('васе'))
  assert.ok(norm.includes('васей'))
  assert.ok(!norm.includes('вася'), 'сама поверхность не генерируется')
})

test('generateDeclensions: Василий → Василия/Василию/Василием/Василии', () => {
  const gen = generateDeclensions({ name: 'Василий' })
  const norm = gen.map((s) => s.toLowerCase())
  assert.ok(norm.includes('василия'))
  assert.ok(norm.includes('василию'))
  assert.ok(norm.includes('василием'))
  assert.ok(norm.includes('василии'))
})

test('generateDeclensions: прозвище Васька и Костыль тоже склоняются', () => {
  const gen = generateDeclensions({ name: 'Вася', nicknames: 'Васька, Костыль' })
  const norm = gen.map((s) => s.toLowerCase())
  assert.ok(norm.includes('ваську'))
  assert.ok(norm.includes('ваське'))
  assert.ok(norm.includes('костыля'))
  assert.ok(norm.includes('костылю'))
})

test('generateDeclensions: не дублирует уже заданные формы и саму поверхность', () => {
  const gen = generateDeclensions({ name: 'Вася', nameForms: 'Васю, Васе' })
  const norm = gen.map((s) => s.toLowerCase())
  assert.ok(!norm.includes('васю'))
  assert.ok(!norm.includes('васе'))
  assert.ok(norm.includes('васи'))
})

test('generateDeclensions: несклоняемые не генерируются (Игорь? — нет; Мэри/Джо/Али)', () => {
  assert.deepEqual(generateDeclensions({ name: 'Али' }), [])
  assert.deepEqual(generateDeclensions({ name: 'Джо' }), [])
  assert.deepEqual(generateDeclensions({ name: 'Мэри' }), [])
})

test('generateDeclensions: результат детерминирован (два вызова равны)', () => {
  const a = generateDeclensions({ name: 'Пётр', nicknames: 'Петруха' })
  const b = generateDeclensions({ name: 'Пётр', nicknames: 'Петруха' })
  assert.deepEqual(a, b)
})

test('mergeForms: старые + новые, dedup по нормализации', () => {
  const merged = mergeForms('Васю, Васе', ['Васи', 'ВАСЮ', 'Васей'])
  assert.deepEqual(merged, ['Васю', 'Васе', 'Васи', 'Васей'])
})

test('findFormMentions: находит все формы с границами слов, без подстрок', () => {
  const text = 'Вася пришёл к Василию. Василий и Васька ждали Васю; Василию было весело.'
  const ch = { name: 'Вася', aliases: 'Василий', nicknames: 'Васька' }
  const forms = [...buildFormSet(ch), ...generateDeclensions(ch)]
  const hits = findFormMentions(text, forms)
  const found = hits.map((h) => h.form.toLowerCase())
  assert.ok(found.includes('вася'))
  assert.ok(found.includes('василию'))
  assert.ok(found.includes('василий'))
  assert.ok(found.includes('васька'))
  assert.ok(found.includes('васю'))
  // нет подстроки внутри другого слова (например «Василиса» не должно ловиться формой «васил…»)
  const text2 = 'Василиса пришла. Василий ушёл.'
  const hits2 = findFormMentions(text2, buildFormSet({ name: 'Василий' }))
  assert.ok(hits2.every((h) => h.form.toLowerCase() !== 'василис'))
  assert.equal(hits2.filter((h) => h.form.toLowerCase() === 'василий').length, 1)
})

test('findFormMentions: ё→е и регистр не важны; пустой текст/формы → []', () => {
  const ch = { name: 'Пётр' }
  const forms = [...buildFormSet(ch), ...generateDeclensions(ch)]
  const hits = findFormMentions('ПЕТР и Петра, и петру.', forms)
  assert.ok(hits.length >= 3)
  assert.deepEqual(findFormMentions('', forms), [])
  assert.deepEqual(findFormMentions('Пётр', []), [])
})

test('findFormMentions: приоритет длинных форм (не пересекаются)', () => {
  const forms = buildFormSet({ name: 'Ян', nameForms: 'Яна' })
  const hits = findFormMentions('Яна позвали. Ян молчал.', forms)
  const texts = hits.map((h) => h.form)
  assert.ok(texts.includes('Яна'), 'длинная форма Яна выбрана целиком')
  for (let i = 1; i < hits.length; i++) assert.ok(hits[i].start >= hits[i - 1].end)
})

test('snippetAround: контекст ±radius со схлопнутыми пробелами', () => {
  const text = 'Он   сказал:   Вася   пришёл   домой.'
  const hits = findFormMentions(text, ['Вася'])
  const snip = snippetAround(text, hits[0].start, hits[0].end - hits[0].start, 10)
  assert.ok(snip.includes('Вася'))
  assert.ok(!/\s{2,}/.test(snip), 'пробелы схлопнуты')
})
