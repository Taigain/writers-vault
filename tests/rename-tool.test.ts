import test from 'node:test'
import assert from 'node:assert/strict'
import { buildRenamePairs, applyRenameToText, scanBookOccurrences } from '../lib/renameTool.ts'
import { forwardForms } from '../lib/morph.ts'

test('rename: падежные формы по индексам forwardForms(old) → forwardForms(new)', () => {
  const oldF = [...forwardForms('Иван'), 'Иван']
  const newF = [...forwardForms('Пётр'), 'Пётр']
  const pairs = buildRenamePairs('Иван', 'Пётр')
  const len = Math.min(oldF.length, newF.length)
  assert.ok(len >= 6)
  for (let i = 0; i < len; i++) {
    assert.ok(
      pairs.some((p) => p.from.toLowerCase() === oldF[i].toLowerCase() && p.to.toLowerCase() === newF[i].toLowerCase()),
      `индексная пара i=${i}: ${oldF[i]} → ${newF[i]}`,
    )
  }
  // Женская форма с винительным падежом — МариЮ заменяется на Анну.
  const pf = buildRenamePairs('Мария', 'Анна')
  assert.equal(applyRenameToText('Марию звали к столу.', pf), 'Анну звали к столу.')
  assert.equal(applyRenameToText('Мария и Марии.', pf), 'Анна и Анны.')
})

test('rename: варианты регистра Cap/lower/UPPER, longest-first, уникальность from, пустые/равные', () => {
  const pairs = buildRenamePairs('Иван', 'Пётр')
  assert.ok(pairs.some((p) => p.from === 'Иван' && p.to === 'Пётр'))
  assert.ok(pairs.some((p) => p.from === 'иван' && p.to === 'пётр'))
  assert.ok(pairs.some((p) => p.from === 'ИВАН' && p.to === 'ПЁТР'))

  for (let i = 1; i < pairs.length; i++) {
    assert.ok(pairs[i - 1].from.length >= pairs[i].from.length, 'сортировка longest-first')
  }
  assert.equal(new Set(pairs.map((p) => p.from)).size, pairs.length, 'нет пересечений from')

  assert.deepEqual(buildRenamePairs('', 'Пётр'), [])
  assert.deepEqual(buildRenamePairs('   ', 'Пётр'), [])
  assert.deepEqual(buildRenamePairs('Иван', ''), [])
  assert.deepEqual(buildRenamePairs('Иван', 'Иван'), [])
  assert.deepEqual(buildRenamePairs('Иван', 'Пётр'), buildRenamePairs('Иван', 'Пётр'), 'детерминизм')
})

test('rename: applyRenameToText — регистр матча, ё, границы слов и отсутствие каскадной порчи', () => {
  const pairs = buildRenamePairs('Иван', 'Пётр')
  assert.equal(
    applyRenameToText('Иван пришёл к Ивану. Иваном доволен, видел ивана. ИВАН! иван,', pairs),
    'Пётр пришёл к Петру. Петром доволен, видел петра. ПЁТР! пётр,',
  )
  // Границы слов: фамилии/производные с той же основой не заменяются.
  assert.equal(applyRenameToText('Иванов, Иваныч, Иванский, ивановский', pairs), 'Иванов, Иваныч, Иванский, ивановский')

  // Один проход: форма, появившаяся при замене, вторично не заменяется другой парой.
  const chain = [
    { from: 'Иван', to: 'Петр' },
    { from: 'Петр', to: 'Олег' },
  ]
  assert.equal(applyRenameToText('Иван и Петр', chain), 'Петр и Олег')
  assert.equal(applyRenameToText('', pairs), '')
  assert.equal(applyRenameToText('Текст', []), 'Текст')
})

test('rename: scanBookOccurrences группирует по scope/id/field с count и до 3 samples', () => {
  const bookData = {
    chapters: [
      { id: 'ch2', title: 'Олег уходит', content: 'Олег пошёл. Для Олега важно слово Олегом. Олег.' },
      { id: 'ch1', title: 'Тихий день', content: 'Здесь никого нет.' },
    ],
    characters: [{ id: 'ch-char', name: 'Олег', bio: 'Олег родился в лесу.', role: 'protagonist' }],
    locations: [{ id: 'loc1', name: 'Дом Олега', desc: 'Здесь живёт Олег' }],
    notes: [{ id: 'n1', title: 'Идея', text: 'Олег и Олег.' }],
    scenes: [{ id: 'sc1', title: 'Ссора Олега' }],
    timelineEvents: [{ id: 'ev1', description: 'Приезд Олега', summary: '' }],
    loreEntries: [{ id: 'lr1', text: 'Легенда об Олеге', tags: 'Олег' }],
  }
  const pairs = buildRenamePairs('Олег', 'Игорь')
  const groups = scanBookOccurrences(bookData, pairs)
  assert.ok(groups.length >= 8, 'группы во всех 7 scope присутствуют')
  const scopes = new Set(groups.map((g) => g.scope))
  for (const s of ['chapters', 'characters', 'locations', 'notes', 'scenes', 'timeline', 'lore']) {
    assert.ok(scopes.has(s as never), 'есть scope ' + s)
  }
  for (const g of groups) {
    assert.ok(g.id && g.field && g.count > 0)
    assert.ok(g.samples.length >= 1 && g.samples.length <= 3, 'samples[3] максимум')
  }
  // Производная «Олегов» или enum role ('protagonist') не попадают.
  const roleGroup = groups.find((g) => g.field === 'role')
  assert.equal(roleGroup, undefined, 'служебное поле role не сканируется')
  // Детерминизм порядка и содержимого.
  assert.deepEqual(scanBookOccurrences(bookData, pairs), groups)
  // samples не содержат пустых сниппетов и короче контекста.
  const ch1 = groups.find((g) => g.scope === 'chapters' && g.id === 'ch2' && g.field === 'content')
  assert.ok(ch1 && ch1.count === 4, '4 вхождения в content')
})
