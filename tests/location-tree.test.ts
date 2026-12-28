import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  LOCATION_TYPES,
  isLocationType,
  parseLocationType,
  isDescendant,
  canBeParentOf,
  buildTree,
  filterTreeByName,
} from '../lib/locationTypes.ts'

test('locationTypes: состав из 13 типов и валидность типа при create/update', () => {
  assert.deepEqual(
    [...LOCATION_TYPES],
    ['world', 'continent', 'country', 'state', 'region', 'city', 'town', 'village', 'district', 'landmark', 'building', 'room', 'other'],
  )
  assert.equal(LOCATION_TYPES.length, 13)
  for (const t of LOCATION_TYPES) {
    assert.equal(isLocationType(t), true, 'валидный тип ' + t)
    assert.equal(parseLocationType(t), t, 'parse сохраняет валидный тип ' + t)
  }
  for (const bad of ['castle', '', null, undefined, 42, 'City']) {
    assert.equal(isLocationType(bad), false, 'невалидный тип отклоняется: ' + String(bad))
  }
  assert.equal(parseLocationType('invalid'), 'city', 'create fallback → city')
  assert.equal(parseLocationType('invalid', 'world'), 'world', 'update fallback сохраняет прежний тип')

  // Серверные create/update действительно применяют валидацию типов из хелпера.
  const actions = readFileSync('lib/actions.ts', 'utf8')
  assert.ok(actions.includes('parseLocationType(opts.type)'), 'createLocation валидирует тип')
  assert.ok(actions.includes('isLocationType(rawType)'), 'saveLocation валидирует тип при update')
})

test('isDescendant: иерархия и предотвращение циклов (включая существующие циклы в данных)', () => {
  const chain = [
    { id: 'A', name: 'Мир', parentLocationId: null },
    { id: 'B', name: 'Страна', parentLocationId: 'A' },
    { id: 'C', name: 'Город', parentLocationId: 'B' },
    { id: 'D', name: 'Комната', parentLocationId: 'C' },
  ]
  assert.equal(isDescendant('A', 'D', chain), true)
  assert.equal(isDescendant('A', 'C', chain), true)
  assert.equal(isDescendant('D', 'A', chain), false)
  assert.equal(isDescendant('A', 'A', chain), false, 'строгий потомок — не сам себя')

  // Мусорный цикл A↔B в данных: проверка итеративная и завершается без бесконечного цикла.
  const cyclic = [
    { id: 'A', parentLocationId: 'B' },
    { id: 'B', parentLocationId: 'A' },
    { id: 'X', parentLocationId: null },
  ]
  assert.equal(isDescendant('X', 'A', cyclic), false, 'вне цикла X потомком не является — не зависает')
  assert.equal(isDescendant('A', 'B', cyclic), true, 'B достижим из A за один шаг parent')

  assert.equal(canBeParentOf('B', 'B', chain), false, 'нельзя себя родителем')
  assert.equal(canBeParentOf('B', 'D', chain), false, 'нельзя потомка D родителем B')
  assert.equal(canBeParentOf('D', 'B', chain), true, 'можно под дедушку B (предок, не потомок D)')
  assert.equal(canBeParentOf('C', null, chain), true, 'можно снять родителя')
  assert.equal(canBeParentOf('C', 'GHOST', chain), false, 'несуществующий родитель запрещён')
})

test('buildTree: корни, дети, сироты и отсутствие мутации входа', () => {
  const rows = [
    { id: 'root2', name: 'Другой мир', parentLocationId: null, type: 'world' },
    { id: 'city1', name: 'Город', parentLocationId: 'country1', type: 'city' },
    { id: 'world', name: 'Мир', parentLocationId: null, type: 'world' },
    { id: 'room1', name: 'Зал', parentLocationId: 'city1', type: 'room' },
    { id: 'country1', name: 'Страна', parentLocationId: 'world', type: 'country' },
    { id: 'orphan', name: 'Сирота', parentLocationId: 'missing-id', type: 'region' },
  ]
  const snapshot = JSON.stringify(rows)
  const tree = buildTree(rows)
  assert.equal(JSON.stringify(rows), snapshot, 'вход не мутирован')
  assert.equal(tree.length, 3, '2 корня + сирота (родитель вне списка → корень)')
  assert.deepEqual(tree.map((n) => n.node.id).sort(), ['orphan', 'root2', 'world'])
  const w = tree.find((n) => n.node.id === 'world')!
  assert.equal(w.children.length, 1)
  assert.equal(w.children[0].node.id, 'country1')
  assert.equal(w.children[0].children[0].node.id, 'city1')
  assert.equal(w.children[0].children[0].children[0].node.id, 'room1')
})

test('filterTreeByName: поиск оставляет совпадения вместе с их родительской цепочкой', () => {
  const tree = buildTree([
    { id: 'w', name: 'Мир', parentLocationId: null },
    { id: 'c', name: 'Королевство', parentLocationId: 'w' },
    { id: 'g', name: 'Город Света', parentLocationId: 'c' },
    { id: 't', name: 'Деревня Тихая', parentLocationId: 'w' },
  ])
  const res = filterTreeByName(tree, 'света')
  assert.equal(res.matchedIds.has('g'), true)
  assert.equal(res.nodes.length, 1, 'показана только одна ветвь совпадения')
  assert.equal(res.nodes[0].node.id, 'w')
  assert.equal(res.nodes[0].children[0].node.id, 'c')
  assert.equal(res.nodes[0].children[0].children[0].node.id, 'g')
})

test('location UI/SSR-маркеры присутствуют в компонентах', () => {
  const tree = readFileSync('components/LocationTree.tsx', 'utf8')
  assert.ok(tree.includes('buildTree') && tree.includes('data-location-expand'))
  const modal = readFileSync('components/LocationModal.tsx', 'utf8')
  assert.ok(modal.includes('data-location-type-select') && modal.includes('data-location-parent-select'))
  assert.ok(modal.includes('type') && modal.includes('parent'))
  const section = readFileSync('components/LocationsSection.tsx', 'utf8')
  assert.ok(section.includes('data-location-tree-toggle') && section.includes('wv-locations-view-'))
  assert.ok(section.includes('data-location-type'))
})
