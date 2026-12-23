import test from 'node:test'
import assert from 'node:assert/strict'
import {
  generateMap,
  presetParams,
  MAP_PRESETS,
  BIOME_NAMES,
  marchingCoast,
  buildHeightmap,
  thermalErosion,
  flowAccumulation,
  extractRivers,
  mulberry32,
  makeNoise2D,
  fbm,
  DEFAULT_MAP_PARAMS,
} from '../lib/mapgen.ts'

test('mapgen: детерминизм по seed (одинаковый seed+params → одинаковый результат)', () => {
  const a = generateMap(42, { preset: 'continent' }, 96, 96)
  const b = generateMap(42, { preset: 'continent' }, 96, 96)
  assert.deepEqual([...a.elevation], [...b.elevation])
  assert.deepEqual([...a.biome], [...b.biome])
  assert.equal(a.rivers.length, b.rivers.length)
  assert.equal(a.coast.length, b.coast.length)
  assert.equal(a.landRatio, b.landRatio)
})

test('mapgen: разные seed → разные карты', () => {
  const a = generateMap(42, { preset: 'continent' }, 96, 96)
  const b = generateMap(43, { preset: 'continent' }, 96, 96)
  let diff = 0
  for (let i = 0; i < a.elevation.length; i++) if (Math.abs(a.elevation[i] - b.elevation[i]) > 1e-4) diff++
  assert.ok(diff > a.elevation.length * 0.2, 'карты заметно отличаются, diff=' + diff)
})

test('mapgen: высоты в [0,1], landRatio в [0,1]', () => {
  for (const preset of MAP_PRESETS) {
    const m = generateMap(7, presetParams(preset), 128, 128)
    for (let i = 0; i < m.elevation.length; i++) {
      assert.ok(m.elevation[i] >= 0 && m.elevation[i] <= 1, 'height in range')
    }
    assert.ok(m.landRatio >= 0 && m.landRatio <= 1)
    assert.ok(m.landRatio > 0.05, preset + ' has land')
    assert.ok(m.landRatio < 0.95, preset + ' has sea')
  }
})

test('mapgen: биомы — валидные значения (0=вода, 1..5=Biome+1) и есть суша-биомы', () => {
  const m = generateMap(42, { preset: 'continent' }, 128, 128)
  const counts = new Map<number, number>()
  for (let i = 0; i < m.biome.length; i++) {
    const b = m.biome[i]
    assert.ok(b >= 0 && b <= 5, 'biome in range: ' + b)
    counts.set(b, (counts.get(b) ?? 0) + 1)
  }
  assert.ok((counts.get(0) ?? 0) > 0, 'есть вода')
  let landBiomes = 0
  for (let k = 1; k <= 5; k++) if ((counts.get(k) ?? 0) > 0) landBiomes++
  assert.ok(landBiomes >= 2, 'есть хотя бы 2 типа суши, got ' + landBiomes)
  for (const b of [0, 1, 2, 3, 4] as const) {
    assert.ok(['snow', 'tundra', 'forest', 'grass', 'desert'].includes(BIOME_NAMES[b]))
  }
})

test('mapgen: реки — непрерывность (соседние точки на расстоянии ≤1, есть длина ≥3)', () => {
  const m = generateMap(42, { preset: 'continent' }, 128, 128)
  assert.ok(m.rivers.length > 0, 'есть реки')
  for (const r of m.rivers) {
    assert.ok(r.points.length >= 3, 'river length >= 3')
    assert.ok(r.width > 0 && r.width <= 1, 'width in (0,1]')
    assert.ok(r.flow > 0)
    for (let i = 1; i < r.points.length; i++) {
      const dx = Math.abs(r.points[i].x - r.points[i - 1].x)
      const dy = Math.abs(r.points[i].y - r.points[i - 1].y)
      assert.ok(dx <= 1 && dy <= 1, 'соседние точки непрерывны: ' + dx + ',' + dy)
    }
  }
})

test('mapgen: берег — полигоны замкнуты (первая ≈ последняя точка)', () => {
  const m = generateMap(42, { preset: 'continent' }, 128, 128)
  assert.ok(m.coast.length > 0, 'есть контуры берега')
  for (const poly of m.coast) {
    assert.ok(poly.points.length >= 8)
    const first = poly.points[0]
    const last = poly.points[poly.points.length - 1]
    const d = Math.hypot(first.x - last.x, first.y - last.y)
    assert.ok(d < 1e-3, 'полигон замкнут, d=' + d)
  }
})

test('mapgen: marchingCoast на простом поле — квадрат суши даёт замкнутый полигон', () => {
  const w = 20
  const h = 20
  const hm = new Float32Array(w * h)
  for (let y = 5; y < 15; y++) for (let x = 5; x < 15; x++) hm[y * w + x] = 1
  const polys = marchingCoast(hm, w, h, 0.5)
  assert.ok(polys.length >= 1)
  const p = polys[0]
  const d = Math.hypot(p.points[0].x - p.points[p.points.length - 1].x, p.points[0].y - p.points[p.points.length - 1].y)
  assert.ok(d < 1e-3, 'замкнут')
})

test('mapgen: озёра — валидные координаты в пределах сетки и положительный радиус', () => {
  const m = generateMap(42, { preset: 'pangaea' }, 128, 128)
  for (const l of m.lakes) {
    assert.ok(l.x >= 0 && l.x < m.width)
    assert.ok(l.y >= 0 && l.y < m.height)
    assert.ok(l.r > 0)
  }
})

test('mapgen: гребни — валидные координаты и сила в (0,1]', () => {
  const m = generateMap(42, { preset: 'continent' }, 128, 128)
  assert.ok(m.ridges.length > 0, 'есть гребни')
  for (const r of m.ridges) {
    assert.ok(r.x >= 0 && r.x < m.width)
    assert.ok(r.y >= 0 && r.y < m.height)
    assert.ok(r.strength > 0 && r.strength <= 1)
  }
})

test('mapgen: seaLevel влияет на долю суши (выше уровень → меньше суши)', () => {
  const low = generateMap(42, { preset: 'continent', seaLevel: 0.3 }, 96, 96)
  const high = generateMap(42, { preset: 'continent', seaLevel: 0.6 }, 96, 96)
  assert.ok(low.landRatio > high.landRatio, low.landRatio + ' > ' + high.landRatio)
})

test('mapgen: flowAccumulation — вода течёт вниз и накапливается', () => {
  const w = 48
  const h = 48
  const hm = buildHeightmap(w, h, 42, { ...DEFAULT_MAP_PARAMS, preset: 'pangaea' })
  const { flow, next } = flowAccumulation(hm, w, h, DEFAULT_MAP_PARAMS.seaLevel)
  let land = 0
  let maxFlow = 0
  for (let i = 0; i < w * h; i++) {
    if (hm[i] > DEFAULT_MAP_PARAMS.seaLevel) {
      land++
      assert.ok(flow[i] >= 1)
      if (flow[i] > maxFlow) maxFlow = flow[i]
    }
    if (next[i] >= 0) assert.ok(hm[next[i]] <= hm[i], 'течёт вниз')
  }
  assert.ok(land > 0)
  assert.ok(maxFlow >= 2, 'есть накопление стока')
})

test('mapgen: extractRivers — больше rivers → не меньше рек', () => {
  const w = 96
  const h = 96
  const hm = buildHeightmap(w, h, 42, { ...DEFAULT_MAP_PARAMS, preset: 'pangaea' })
  thermalErosion(hm, w, h, 4)
  const few = extractRivers(hm, w, h, DEFAULT_MAP_PARAMS.seaLevel, 0.1)
  const many = extractRivers(hm, w, h, DEFAULT_MAP_PARAMS.seaLevel, 0.9)
  assert.ok(many.rivers.length >= few.rivers.length)
})

test('mapgen: mulberry32/noise/fbm — детерминированность и диапазоны', () => {
  const r1 = mulberry32(5)
  const r2 = mulberry32(5)
  for (let i = 0; i < 10; i++) assert.equal(r1(), r2())
  const n = makeNoise2D(9)
  for (let i = 0; i < 50; i++) {
    const v = n(i * 0.37, i * 0.11)
    assert.ok(v >= -1.2 && v <= 1.2, 'noise range: ' + v)
  }
  const f = fbm(n, 0.5, 0.7, 4)
  assert.ok(f >= -1.5 && f <= 1.5, 'fbm range: ' + f)
})

test('mapgen: bench 512x512 < 300 мс (3 пресета)', () => {
  const times: number[] = []
  for (const preset of MAP_PRESETS) {
    const t0 = performance.now()
    generateMap(42, presetParams(preset), 512, 512)
    times.push(performance.now() - t0)
  }
  const max = Math.max(...times)
  assert.ok(max < 300, 'bench max ' + max.toFixed(1) + ' ms (times ' + times.map((t) => t.toFixed(0)).join('/') + ')')
})


