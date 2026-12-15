import test from 'node:test'
import assert from 'node:assert/strict'
import {
  nameForms,
  tokenize,
  buildGazetteer,
  findMentions,
  countMentions,
  coOccurrence,
  findCandidates,
  extractTemplates,
  CANDIDATE_STOP,
  type GazEntity,
} from '../lib/textAnalysis.ts'

/** Морфология: падежные формы по правилам проекта. */
test('nameForms: мужское имя на согласный', () => {
  const f = nameForms('Олег').map((x) => x.toLowerCase())
  for (const form of ['олег', 'олега', 'олегу', 'олегом', 'олеге']) {
    assert.ok(f.includes(form), 'contains ' + form)
  }
})

test('nameForms: женское имя на -а', () => {
  const f = nameForms('Анна').map((x) => x.toLowerCase())
  for (const form of ['анна', 'анны', 'анне', 'анну', 'анной']) {
    assert.ok(f.includes(form), 'contains ' + form)
  }
})

test('nameForms: несклоняемое иноязычное имя', () => {
  assert.deepEqual(nameForms('Данте'), ['Данте'])
})

test('tokenize: границы слов, дефис внутри, знаки отброшены', () => {
  const t = tokenize('Анна-Мария, пришла. Олег!')
  assert.deepEqual(t.map((x) => x.text), ['Анна-Мария', 'пришла', 'Олег'])
})

test('buildGazetteer + findMentions: имя, алиас и падежная форма', () => {
  const ents: GazEntity[] = [{ id: 'c1', type: 'character', name: 'Олег', aliases: ['Олежка'] }]
  const g = buildGazetteer(ents)
  const m = findMentions('Олегу сказали. Олежка кивнул. Олег ушёл.', g)
  assert.equal(m.length, 3)
  assert.ok(m.every((x) => x.entityId === 'c1'))
})

test('стоп-лист кандидатов содержит служебные слова', () => {
  for (const w of ['он', 'потом', 'когда', 'если']) assert.ok(CANDIDATE_STOP.has(w), w)
})

test('findCandidates: имя с заглавной, freq>=2, начало предложения отсекается', () => {
  const text = 'Потом Теньроу пришёл. Потом Теньроу ушёл. Потом он вернулся.'
  const g = buildGazetteer([])
  const c = findCandidates(text, g)
  const found = c.find((x) => x.text === 'Теньроу')
  assert.ok(found, 'Теньроу найден (регистр сохранён)')
  assert.equal(found!.count, 2)
  assert.equal(c.find((x) => x.text === 'потом' || x.text === 'Потом'), undefined, 'Потом — начало предложения')
})

test('findCandidates: lowercase-токены никогда не кандидаты', () => {
  const text = 'теньроу пришёл и теньроу ушёл. Ещё раз теньроу.'
  const c = findCandidates(text, buildGazetteer([]))
  assert.equal(c.length, 0)
})

test('findCandidates: склонённая форма зарегистрированного имени — не кандидат', () => {
  const ents: GazEntity[] = [{ id: 'c1', type: 'character', name: 'Борис', aliases: [] }]
  const text = 'Пришёл Борис. Видел Бориса. Говорил с Борисом. Снова Бориса.'
  const c = findCandidates(text, buildGazetteer(ents))
  assert.equal(c.find((x) => x.text.toLowerCase() === 'бориса'), undefined)
  assert.equal(c.find((x) => x.text.toLowerCase() === 'борисом'), undefined)
})

test('findCandidates: частотный порог >=2 сохраняется', () => {
  const text = 'Уникум пришёл один раз.'
  const c = findCandidates(text, buildGazetteer([]))
  assert.equal(c.length, 0)
})

test('шаблон: место не ловит склонённые имена персонажей и стоп-слова', () => {
  const ents: GazEntity[] = [{ id: 'c1', type: 'character', name: 'Борис', aliases: [] }]
  const hits = extractTemplates('Он был в Борисе, а потом в этом доме. Потом поехал в Тарнхейме тихо.', ents)
  const places = hits.filter((h) => h.kind === 'place').map((h) => h.value)
  assert.equal(places.includes('Борисе'), false)
  assert.equal(places.includes('этом'), false)
  assert.ok(places.includes('Тарнхейме'))
})

test('шаблон: семантика — targetName, fieldLabel, source', () => {
  const ents: GazEntity[] = [{ id: 'c1', type: 'character', name: 'Олег', aliases: [] }]
  const hits = extractTemplates('Олег, король. Рядом стоял брат Олег. Он пришёл в Тарнхейм.', ents)
  const role = hits.find((h) => h.kind === 'role')
  assert.ok(role)
  assert.equal(role!.targetName, 'Олег')
  assert.equal(role!.fieldLabel, 'role')
  assert.equal(role!.source, '')
  const kin = hits.find((h) => h.kind === 'kinship')
  assert.ok(kin)
  assert.equal(kin!.targetName, 'Олег')
  assert.equal(kin!.fieldLabel, 'relations')
  const place = hits.find((h) => h.kind === 'place')
  assert.ok(place)
  assert.equal(place!.targetName, 'Тарнхейм')
})

test('findCandidates: игнор-лист уважается', () => {
  const text = 'Мрак пришёл. Мрак ушёл.'
  const c = findCandidates(text, buildGazetteer([]), new Set(['мрак']))
  assert.equal(c.length, 0)
})

test('шаблон: возраст «N лет»', () => {
  const hits = extractTemplates('Ему было 43 года, а брату 12 лет.', [])
  const ages = hits.filter((h) => h.kind === 'age').map((h) => h.value)
  assert.deepEqual(ages, ['43', '12'])
})

test('шаблон: родство «брат Имя»', () => {
  const ents: GazEntity[] = [{ id: 'c1', type: 'character', name: 'Олег', aliases: [] }]
  const hits = extractTemplates('Рядом стоял брат Олег.', ents)
  const k = hits.find((h) => h.kind === 'kinship')
  assert.ok(k, 'родство найдено')
  assert.equal(k!.value, 'брат Олег')
})

test('шаблон: место «в + Capitalized»', () => {
  const hits = extractTemplates('Они пришли в Тарнхейм вечером.', [])
  const p = hits.find((h) => h.kind === 'place')
  assert.ok(p, 'место найдено')
  assert.equal(p!.value, 'Тарнхейм')
})

test('шаблон: событие — маркер времени', () => {
  const hits = extractTemplates('Утром они вышли. Вечером вернулись.', [])
  assert.ok(hits.filter((h) => h.kind === 'event').length >= 2)
})

test('countMentions: счётчики по главам, первое/последнее появление', () => {
  const ents: GazEntity[] = [{ id: 'c1', type: 'character', name: 'Олег', aliases: [] }]
  const g = buildGazetteer(ents)
  const chapters = [
    { id: 'ch1', content: 'Олег пришёл. Олег ушёл.' },
    { id: 'ch2', content: 'Никого нет.' },
    { id: 'ch3', content: 'Олегу сказали.' },
  ]
  const c = countMentions('c1', chapters, g)
  assert.equal(c.total, 3)
  assert.equal(c.byChapter.ch1, 2)
  assert.equal(c.byChapter.ch3, 1)
  assert.equal(c.first?.chapterId, 'ch1')
  assert.equal(c.last?.chapterId, 'ch3')
})

test('coOccurrence: пары в пределах сцены', () => {
  const ents: GazEntity[] = [
    { id: 'c1', type: 'character', name: 'Олег', aliases: [] },
    { id: 'c2', type: 'character', name: 'Анна', aliases: [] },
  ]
  const g = buildGazetteer(ents)
  const scenes = [
    { key: 's1', text: 'Олег и Анна говорили.' },
    { key: 's2', text: 'Анна и Олег снова.' },
    { key: 's3', text: 'Только Олег.' },
  ]
  const co = coOccurrence(scenes, g)
  assert.equal(co.length, 1)
  assert.equal(co[0].count, 2)
})

test('бенч: глава 50k знаков индексируется < 100 мс', () => {
  const ents: GazEntity[] = [
    { id: 'c1', type: 'character', name: 'Олег', aliases: ['Олежка'] },
    { id: 'c2', type: 'character', name: 'Анна', aliases: [] },
    { id: 'l1', type: 'location', name: 'Тарнхейм', aliases: [] },
  ]
  const base = 'Олег пришёл в Тарнхейм и встретил Анну. Она кивнула Олегу. Потом все ушли домой. '
  const text = base.repeat(Math.ceil(50000 / base.length)).slice(0, 50000)
  const g = buildGazetteer(ents)
  const t0 = performance.now()
  const mentions = findMentions(text, g)
  findCandidates(text, g)
  extractTemplates(text, ents)
  const ms = performance.now() - t0
  console.log(`[bench] 50k chars: ${ms.toFixed(1)} ms, mentions=${mentions.length}`)
  assert.ok(mentions.length > 0)
  assert.ok(ms < 100, `indexing must be < 100ms, got ${ms.toFixed(1)}`)
})
