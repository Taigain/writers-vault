import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  tidyTreeLayout,
  layoutLocationGraph,
  elbowPath,
  GRAPH_NODE_W,
  GRAPH_NODE_H,
} from '../lib/locationGraph.ts'

function assertNoOverlaps(nodes: { id: string; x: number; y: number }[]) {
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      const a = nodes[i]
      const b = nodes[j]
      const overlapX = Math.abs(a.x - b.x) < GRAPH_NODE_W
      const overlapY = Math.abs(a.y - b.y) < GRAPH_NODE_H
      assert.ok(!(overlapX && overlapY), `карточки пересекаются: ${a.id} (${a.x},${a.y}) и ${b.id} (${b.x},${b.y})`)
    }
  }
}

test('location graph tidy: y = depth*140, листья слотами 190, родитель — среднее детей, детерминизм', () => {
  const input = [
    { id: 'root', name: 'Мир', type: 'world', parentLocationId: null },
    { id: 'b1', name: 'Страна A', type: 'country', parentLocationId: 'root' },
    { id: 'b2', name: 'Страна B', type: 'country', parentLocationId: 'root' },
    { id: 'c1', name: 'Город A1', type: 'city', parentLocationId: 'b1' },
    { id: 'c2', name: 'Город A2', type: 'city', parentLocationId: 'b1' },
    { id: 'c3', name: 'Город B1', type: 'city', parentLocationId: 'b2' },
  ]
  const out = layoutLocationGraph(input)
  assert.equal(out.nodes.length, 6)
  assert.equal(out.edges.length, 5)
  const byId = new Map(out.nodes.map((n) => [n.id, n]))
  for (const n of out.nodes) assert.equal(n.y, n.depth * 140, `y для ${n.id} = depth*140`)

  // На этом дереве нет столкновений — листья ровно на слотах 0,190,380, а родители — средние детей.
  const leaves = out.nodes.filter((n) => n.childrenCount === 0).map((n) => n.x).sort((a, b) => a - b)
  assert.deepEqual(leaves, [0, 190, 380], 'листья на последовательных слотах с шагом 190')
  assert.equal(byId.get('b1')!.x, (byId.get('c1')!.x + byId.get('c2')!.x) / 2, 'b1 x = среднее детей')
  assert.equal(byId.get('root')!.x, (byId.get('b1')!.x + byId.get('b2')!.x) / 2, 'root x = среднее детей')

  assert.deepEqual(layoutLocationGraph(input), out, 'детерминизм повторного вызова')
  assert.deepEqual(tidyTreeLayout(input), out, 'tidyTreeLayout и layoutLocationGraph совпадают')
  const shuffled = [...input].reverse()
  assert.deepEqual(tidyTreeLayout(shuffled), out, 'порядок входа не влияет на лейаут (детерминированная сортировка детей)')
})

test('location graph: отсутствие пересечений на большом асимметричном дереве, orphan → depth 0, циклы безопасны', () => {
  const input: { id: string; name: string; type: string; parentLocationId: string | null }[] = []
  for (let r = 0; r < 3; r++) {
    const rootId = `root-${r}`
    input.push({ id: rootId, name: `Корень ${r}`, type: 'continent', parentLocationId: null })
    for (let c = 0; c < 5; c++) {
      const branchId = `${rootId}-b${c}`
      input.push({ id: branchId, name: `Ветвь ${r}-${c}`, type: 'country', parentLocationId: rootId })
      const nLeaves = (c + r) % 4
      for (let l = 0; l < nLeaves; l++) {
        input.push({ id: `${branchId}-l${l}`, name: `Лист ${c}-${l}`, type: 'city', parentLocationId: branchId })
      }
    }
  }
  // Орфан: родитель отсутствует во входе.
  input.push({ id: 'orphan-1', name: 'Сирота', type: 'region', parentLocationId: 'missing-parent' })
  const out = layoutLocationGraph(input)
  assert.equal(out.nodes.length, input.length)
  const orphan = out.nodes.find((n) => n.id === 'orphan-1')
  assert.ok(orphan && orphan.depth === 0 && orphan.y === 0, 'орфан на корневом уровне')
  assertNoOverlaps(out.nodes)

  // Циклы во входных данных не приводят к зависанию или потере узлов.
  const cyclic = [
    { id: 'a', name: 'A', parentLocationId: 'b' },
    { id: 'b', name: 'B', parentLocationId: 'a' },
    { id: 'c', name: 'C', parentLocationId: 'c' },
  ]
  const cOut = layoutLocationGraph(cyclic)
  assert.equal(cOut.nodes.length, 3, 'циклические узлы не потеряны')
  assertNoOverlaps(cOut.nodes)
})

test('location graph collapse: сворачивание скрывает поддерево и рёбра, но сохраняет childrenCount', () => {
  const input = [
    { id: 'w', name: 'World', type: 'world', parentLocationId: null },
    { id: 'c', name: 'Country', type: 'country', parentLocationId: 'w' },
    { id: 't1', name: 'Town1', type: 'town', parentLocationId: 'c' },
    { id: 't2', name: 'Town2', type: 'town', parentLocationId: 'c' },
  ]
  const full = layoutLocationGraph(input)
  assert.equal(full.nodes.length, 4)
  const collapsed = layoutLocationGraph(input, ['c'])
  assert.equal(collapsed.nodes.length, 2, 'дети свёрнутой страны скрыты')
  assert.equal(collapsed.edges.length, 1, 'осталось одно ребро world→country')
  assert.equal(collapsed.nodes.find((n) => n.id === 'c')!.childrenCount, 2, 'счётчик детей остался полным (2)')
  assertNoOverlaps(collapsed.nodes)
})

test('elbowPath: ортогональный со скруглёнными углами от низа к верху', () => {
  const p = elbowPath(100, 42, 300, 182)
  assert.ok(p.startsWith('M 100 42'), 'начинается в (100, 42)')
  assert.ok(p.includes('Q'), 'скруглённые углы через Q')
  assert.ok(p.endsWith('300 182'), 'заканчивается в (300, 182)')
  const straight = elbowPath(100, 42, 100, 182)
  assert.equal(straight, 'M 100 42 L 100 182')
})
test('location graph маркеры: LocationGraph, переключатель трёх видов и Pro-гейт locationTree, i18n/FAQ/changelog', async () => {
  const lib = readFileSync('lib/locationGraph.ts', 'utf8')
  assert.ok(lib.includes('depth') && lib.includes('tidy') && lib.includes('edges'), 'lib маркеры depth/tidy/edges')

  const graph = readFileSync('components/LocationGraph.tsx', 'utf8').replace(/\r\n/g, '\n')
  assert.ok(graph.includes('elbowPath') && graph.includes('pan') && graph.includes('zoom') && graph.includes('LocationModal'), 'компонент маркеры elbow/pan/zoom/LocationModal')
  for (const m of ['data-location-graph-node', 'data-location-edge', 'data-location-fit', 'locationCollapseSubtree', 'wv-loc-graph-collapsed:', 'data-location-graph-empty', 'childrenCount']) {
    assert.ok(graph.includes(m), 'в LocationGraph есть: ' + m)
  }

  const section = readFileSync('components/LocationsSection.tsx', 'utf8')
  assert.ok(section.includes('data-location-view-switch="1"'), 'data-location-view-switch')
  assert.ok(section.includes("usePremium('locationTree')") && section.includes('locationTree'), 'гейт locationTree')
  assert.ok(section.includes("data-location-view-btn=\"scheme\"") && section.includes('data-location-scheme-locked="1"'), 'кнопка Схема и locked-чип')
  assert.ok(section.includes('data-location-tree-locked="1"'), 'locked-чип дерева для free')
  assert.ok(section.includes('data-location-tree-toggle') && section.includes('wv-locations-view-'), 'persist per-book и совместимость маркеров')
  assert.ok(section.includes('<LocationGraph bookId={bookId} locations={locations} />'), 'рендер LocationGraph при scheme')

  const i18n = readFileSync('lib/i18n.ts', 'utf8')
  for (const k of ['locationGraph', 'locationViewScheme', 'locationFit', 'locationCollapseSubtree']) {
    assert.ok(i18n.includes(`${k}: `), 'i18n ключ ' + k)
  }
  assert.ok(i18n.includes("locationGraph: 'Схема'") && i18n.includes("locationGraph: 'Scheme'"), 'locationGraph RU/EN')
  assert.ok(i18n.includes('feat_locationTree') && i18n.includes('Схема'), 'feat_locationTree включает схему')

  const faq = readFileSync('lib/faq.ts', 'utf8')
  assert.ok(faq.includes('Как пользоваться видом «Схема»') && faq.includes('How do I use the location "Scheme" view'), 'FAQ вопросы RU/EN')
  const { FAQ } = await import('../lib/faq.ts')
  assert.equal(FAQ.ru.length, FAQ.en.length, 'FAQ RU/EN парные по длине')
  assert.ok(FAQ.ru.some((i) => i.q.includes('видом «Схема»')) && FAQ.en.some((i) => i.q.includes('Scheme')), 'FAQ содержит вопрос про схему в RU и EN')
  const { CHANGELOG } = await import('../lib/changelog.ts')
  assert.equal(CHANGELOG[0].version, '1.7.7')
  assert.ok(CHANGELOG[0].ru.some((x) => x.includes('вид «Схема»')) && CHANGELOG[0].en.some((x) => x.includes('Scheme view')))
})
