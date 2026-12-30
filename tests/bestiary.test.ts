import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  CREATURE_KINDS,
  CREATURE_KIND_I18N_KEY,
  isCreatureKind,
  parseCreatureKind,
  isCreatureDanger,
  parseCreatureDanger,
  packCreaturesToRows,
  buildImportedCreatureData,
} from '../lib/creatureTypes.ts'
import { buildFormSet, findFormMentions, snippetAround } from '../lib/characterForms.ts'
import { scanBookOccurrences, buildRenamePairs, RENAME_SCOPES, RENAME_FIELDS } from '../lib/renameTool.ts'

test('creature kinds и danger 1..5: валидация и i18n-ключи', () => {
  assert.deepEqual([...CREATURE_KINDS], [
    'beast', 'undead', 'spirit', 'dragon', 'construct', 'fae', 'aberration', 'elemental', 'other',
  ])
  for (const k of CREATURE_KINDS) {
    assert.equal(isCreatureKind(k), true)
    assert.equal(parseCreatureKind(k), k)
    assert.ok(CREATURE_KIND_I18N_KEY[k].startsWith('creatureKind'), 'i18n ключ вида ' + k)
  }
  assert.equal(isCreatureKind('elf'), false)
  assert.equal(parseCreatureKind('elf'), 'beast', 'невалидный kind → beast')
  assert.equal(parseCreatureKind(null), 'beast')

  assert.equal(isCreatureDanger(1), true)
  assert.equal(isCreatureDanger(5), true)
  assert.equal(isCreatureDanger(0), false)
  assert.equal(isCreatureDanger(6), false)
  assert.equal(isCreatureDanger(2.5), false)
  assert.equal(parseCreatureDanger('3'), 3)
  assert.equal(parseCreatureDanger(99), 5)
  assert.equal(parseCreatureDanger(-2), 1)
  assert.equal(parseCreatureDanger('abc'), 1)
})

test('creature forms и упоминания: buildFormSet + findFormMentions по границам слов и pos для перехода', () => {
  const forms = buildFormSet({
    name: 'Дракон',
    aliases: 'Огнедыш, Драко',
    nicknames: 'Громыхло',
    nameForms: 'Дракона',
  })
  assert.ok(forms.includes('дракон') && forms.includes('огнедыш') && forms.includes('громыхло') && forms.includes('дракона'), 'buildFormSet собирает все 4 категории форм')

  const text = 'В лесу встретили Дракона. Огнедыш рычал. Драко улетел, а Драконий след остался.'
  const hits = findFormMentions(text, forms)
  assert.equal(hits.length, 3, '3 точных вхождения по границам слов (Драконий не ловится)')
  const first = hits[0]
  assert.equal(text.slice(first.start, first.end).toLowerCase(), 'дракона')
  assert.ok(snippetAround(text, first.start, first.end - first.start).includes('Огнедыш'))
})

test('rename creature: scope creatures в ядре и действиях, формы в корпусе, гейт premiumOkServer', () => {
  assert.ok(RENAME_SCOPES.includes('creatures'), 'scope creatures в RENAME_SCOPES')
  assert.ok(RENAME_FIELDS.creatures.includes('abilities') && RENAME_FIELDS.creatures.includes('weaknesses'))

  const pairs = buildRenamePairs('Дракон', 'Тиран')
  const groups = scanBookOccurrences(
    {
      chapters: [{ id: 'ch1', title: 'Глава', content: 'Дракон прилетел. У Дракона страшный крик.' }],
      creatures: [{ id: 'cr1', name: 'Дракон', abilities: 'Крик Дракона', weaknesses: '' }],
    },
    pairs,
  )
  const crGroups = groups.filter((g) => g.scope === 'creatures')
  assert.ok(crGroups.some((g) => g.field === 'name' && g.count === 1), 'поле name существа переименовывается')
  assert.ok(crGroups.some((g) => g.field === 'abilities'), 'поле abilities существа тоже участвует в замене')

  const actions = readFileSync('lib/actions.ts', 'utf8')
  assert.ok(actions.includes("type RenameKind = 'character' | 'location' | 'creature'"), 'RenameKind включает creature')
  assert.ok(actions.includes("kind === 'creature' && !(await premiumOkServer())"), 'серверный rename существа проверяет premiumOkServer')
  assert.ok(actions.includes("prisma.creature.findMany({ where: { bookId, id: { not: entityId } }") || actions.includes("prisma.creature.findMany"), 'формы существ включаются в корпус/опечатки')
  // Мутации существ — все через premiumOkServer.
  for (const fnName of ['createCreature', 'saveCreature', 'deleteCreature']) {
    const start = actions.indexOf(`export async function ${fnName}(`)
    assert.ok(start >= 0, 'есть функция ' + fnName)
    const end = actions.indexOf('\nexport async function ', start + 10)
    const body = actions.slice(start, end > 0 ? end : start + 2200)
    assert.ok(body.includes('premiumOkServer()'), fnName + ' вызывает premiumOkServer')
  }
})
test('.wvproj roundtrip существ: сериализация → JSON → импорт (новый id без старого, habitat по имени локации)', () => {
  const originals = [
    {
      id: 'cr-old-1',
      name: 'Крылатый вепрь',
      kind: 'beast',
      danger: 4,
      habitatLocationId: 'loc-old-forest',
      habitat: { name: 'Чёрный лес' },
      desc: 'Кабан с крыльями',
      abilities: 'Полёт, натиск',
      weaknesses: 'Серебро',
      imageBase64: null,
      aliases: 'Вепрь, Крылатый',
      nameForms: 'Вепря',
      nicknames: 'Шип',
    },
    {
      id: 'cr-old-2',
      name: 'Страж-голем',
      kind: 'construct',
      danger: 9, // валидируется в 5
      habitatLocationId: null,
      habitat: null,
      desc: '',
      abilities: 'Каменная кожа',
      weaknesses: 'Ржавчина',
      imageBase64: 'data:image/png;base64,AAAA',
      aliases: '',
      nameForms: '',
      nicknames: '',
    },
  ]
  // packBook сериализует через packCreaturesToRows и кладёт в JSON внутри zip.
  const packedRows = packCreaturesToRows(originals)
  const jsonInZip = JSON.stringify(packedRows)
  const parsedFromZip = JSON.parse(jsonInZip) as Record<string, unknown>[]

  // Имитация импорта в новую книгу: локации получили новые id, но имя локации то же.
  const locNewIdByName = new Map<string, string>([['чёрный лес', 'loc-NEW-777']])
  const locNewIdByOldId = new Map<string, string>([['loc-old-forest', 'loc-NEW-777']])

  const imported = parsedFromZip.map((raw) => buildImportedCreatureData(raw, locNewIdByName, locNewIdByOldId))
  assert.equal(imported.length, 2, 'импортированы оба существа')

  const first = imported[0]
  assert.equal('id' in (first as Record<string, unknown>), false, 'старый id существа не копируется (Prisma даст новый)')
  assert.equal(first.name, 'Крылатый вепрь')
  assert.equal(first.kind, 'beast')
  assert.equal(first.danger, 4)
  assert.equal(first.habitatLocationId, 'loc-NEW-777', 'habitat сопоставлен по ИМЕНИ локации (новый id локации)')
  assert.equal(first.aliases, 'Вепрь, Крылатый')
  assert.equal(first.nameForms, 'Вепря')
  assert.equal(first.nicknames, 'Шип')
  assert.equal(first.abilities, 'Полёт, натиск')
  assert.equal(first.weaknesses, 'Серебро')

  const second = imported[1]
  assert.equal(second.kind, 'construct')
  assert.equal(second.danger, 5, 'опасность ограничена 1..5 при импорте')
  assert.equal(second.habitatLocationId, null, 'без ареала остаётся null')
  assert.equal(second.imageBase64, 'data:image/png;base64,AAAA')

  // Если имя ареала не передано напрямую — запасной remap по старому id карты локаций.
  const fallback = buildImportedCreatureData({ name: 'Тест', habitatLocationId: 'loc-old-forest' }, new Map(), locNewIdByOldId)
  assert.equal(fallback.habitatLocationId, 'loc-NEW-777', 'fallback remap по старому id')

  // Старые архивы без creatures.json: пустой массив после read-fallback [] — совместимость без ошибок.
  const emptyLegacy = packCreaturesToRows([])
  assert.deepEqual(emptyLegacy, [])
})

test('bestiary маркеры модели, миграций, гейта, навигации и .wvproj', async () => {
  const schema = readFileSync('prisma/schema.prisma', 'utf8')
  assert.ok(schema.includes('model Creature {') && schema.includes('danger            Int') && schema.includes('habitatLocationId String?'))
  assert.ok(schema.includes('onDelete: SetNull') && schema.includes('@@index([habitatLocationId])'))

  const prismaTs = readFileSync('lib/prisma.ts', 'utf8')
  assert.ok(prismaTs.includes('CREATE TABLE IF NOT EXISTS Creature') && prismaTs.includes('Creature_habitatLocationId_idx'), 'MIGRATIONS таблицы и индексов Creature')

  const premium = readFileSync('lib/premium.ts', 'utf8')
  assert.ok(premium.includes("bestiary: { visible: 'public' }"), 'ключ bestiary в PREMIUM_CATALOG visible public')
  const features = readFileSync('lib/features.ts', 'utf8')
  assert.ok(features.includes("{ id: 'bestiary', tier: 'pro' }"), 'features bestiary pro')

  const section = readFileSync('components/BestiarySection.tsx', 'utf8')
  for (const m of ['usePremium(\'bestiary\')', 'bestiary', 'danger', 'data-bestiary-locked', 'ConfirmDialog', 'PawPrint']) {
    assert.ok(section.includes(m), 'BestiarySection содержит: ' + m)
  }

  const pack = readFileSync('lib/projectPack.ts', 'utf8')
  assert.ok(pack.includes("zip.file('creatures.json'") && pack.includes("read<Row[]>('creatures.json', [])"), 'packBook/unpackBook creatures.json с fallback [] для старых архивов')

  const page = readFileSync('app/book/[id]/page.tsx', 'utf8')
  assert.ok(page.includes("'bestiary'") && page.includes('<BestiarySection'), 'вкладка bestiary в VIEWS и BestiarySection смонтирован в page.tsx')

  const bookBar = readFileSync('components/BookBar.tsx', 'utf8')
  assert.ok(bookBar.includes('PawPrint') && bookBar.includes('bestiaryShown'), 'BookBar пункт с PawPrint и Pro-гейтом видимости')

  const { FAQ } = await import('../lib/faq.ts')
  assert.equal(FAQ.ru.length, FAQ.en.length, 'FAQ RU/EN парные')
  assert.ok(FAQ.ru.some((x) => x.q.includes('Бестиарий')) && FAQ.en.some((x) => x.q.includes('Bestiary')), 'FAQ вопрос про бестиарий RU/EN')

  const { CHANGELOG } = await import('../lib/changelog.ts')
  assert.ok(CHANGELOG[0].version === '1.7.7' && CHANGELOG[0].ru.some((x) => x.startsWith('Бестиарий (Pro):')), 'changelog 1.7.7 ru пункт бестиария')
})
