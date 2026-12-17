import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildPaneSections,
  MENTIONS_LIMIT,
  SCENES_LIMIT,
  type PaneChar,
  type PaneRelation,
  type PaneAnalytics,
  type PaneCustomValue,
} from '../lib/characterPane.ts'

const baseChar = (over: Partial<PaneChar> = {}): PaneChar => ({
  id: 'c1',
  name: 'Борис',
  role: 'protagonist',
  bio: 'Краткая биография героя.',
  appearance: '',
  personality: '',
  decisions: '',
  arc: '',
  aliases: 'Боря',
  age: '30',
  gender: 'male',
  birth: '',
  race: '',
  country: '',
  language: '',
  archetype: '',
  goal: '',
  conflict: '',
  trauma: '',
  obsession: '',
  strengths: '',
  weaknesses: '',
  height: '',
  weight: '',
  build: '',
  eyes: '',
  hair: '',
  clothing: '',
  posture: '',
  voice: '',
  ...over,
})

const emptyAnalytics: PaneAnalytics = { mentions: [], scenes: [], withScenes: 0 }

test('buildPaneSections: пустые поля досье не попадают', () => {
  const s = buildPaneSections(baseChar(), [], [], emptyAnalytics, [], false)
  const keys = s.dossier.flatMap((g) => g.fields.map((f) => f.key))
  assert.deepEqual(keys, ['bio', 'age'])
  assert.equal(s.dossier.length, 2)
  assert.equal(s.dossier[0].key, 'main')
  assert.equal(s.dossier[1].key, 'demographics')
})

test('buildPaneSections: пустой персонаж — пустое досье', () => {
  const s = buildPaneSections(baseChar({ bio: '', age: '', gender: '' }), [], [], emptyAnalytics, [], false)
  assert.equal(s.dossier.length, 0)
})

test('buildPaneSections: кастомные скрыты без Pro, видны с Pro и без пустых', () => {
  const custom: PaneCustomValue[] = [
    { fieldId: 'f1', label: 'Титул', kind: 'text', order: 0, value: 'Князь' },
    { fieldId: 'f2', label: 'Пусто', kind: 'text', order: 1, value: '  ' },
  ]
  const locked = buildPaneSections(baseChar(), [], [], emptyAnalytics, custom, false)
  assert.equal(locked.custom.length, 0)
  assert.equal(locked.customLocked, true)
  const unlocked = buildPaneSections(baseChar(), [], [], emptyAnalytics, custom, true)
  assert.equal(unlocked.custom.length, 1)
  assert.equal(unlocked.custom[0].label, 'Титул')
  assert.equal(unlocked.customLocked, false)
})

test('buildPaneSections: подписи связей и имя связанного (обе стороны)', () => {
  const rels: PaneRelation[] = [
    { id: 'r1', characterId: 'c1', relatedId: 'c2', note: 'брат' },
    { id: 'r2', characterId: 'c3', relatedId: 'c1', note: 'oneway: наставник' },
    { id: 'r3', characterId: 'c2', relatedId: 'c3', note: 'чужая' },
  ]
  const all = [
    { id: 'c1', name: 'Борис' },
    { id: 'c2', name: 'Анна' },
    { id: 'c3', name: 'Виктор' },
  ]
  const s = buildPaneSections(baseChar(), rels, all, emptyAnalytics, [], false)
  assert.equal(s.relations.length, 2)
  assert.equal(s.relations[0].relatedId, 'c2')
  assert.equal(s.relations[0].name, 'Анна')
  assert.equal(s.relations[0].kindLabel, 'ccRelMutual')
  assert.equal(s.relations[1].relatedId, 'c3')
  assert.equal(s.relations[1].name, 'Виктор')
  assert.equal(s.relations[1].kindLabel, 'ccRelOneway')
})

test('buildPaneSections: лимиты упоминаний и сцен', () => {
  const mentions = Array.from({ length: 12 }, (_, i) => ({
    id: 'm' + i,
    chapterId: 'ch' + i,
    chapterTitle: 'Глава ' + String(i).padStart(2, '0'),
    snippet: 'snippet ' + i,
  }))
  const scenes = Array.from({ length: 12 }, (_, i) => ({
    id: 's' + i,
    title: 'Сцена ' + i,
    chapterId: 'ch' + i,
    chapterTitle: 'Глава ' + i,
  }))
  const s = buildPaneSections(baseChar(), [], [], { mentions, scenes, withScenes: 12 }, [], false)
  assert.equal(s.mentions.length, MENTIONS_LIMIT)
  assert.equal(s.scenes.length, SCENES_LIMIT)
  assert.equal(s.mentions[0].chapterTitle, 'Глава 04')
  assert.equal(s.scenes[0].id, 's0')
})

test('buildPaneSections: длинные поля помечаются long', () => {
  const long = 'Очень длинный текст '.repeat(5).trim()
  const s = buildPaneSections(baseChar({ bio: long, age: '30' }), [], [], emptyAnalytics, [], false)
  const main = s.dossier.find((g) => g.key === 'main')
  const demo = s.dossier.find((g) => g.key === 'demographics')
  assert.equal(main?.fields[0].long, true)
  assert.equal(demo?.fields[0].long, false)
})
