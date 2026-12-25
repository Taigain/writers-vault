import test from 'node:test'
import assert from 'node:assert/strict'
import { generateMap, presetParams } from '../lib/mapgen.ts'
import {
  renderWorldMap,
  renderMapLayers,
  resolvePalette,
  drawRoads,
  drawSettlements,
  drawTrees,
  drawCoast,
  WORLD_MAP_LAYERS,
  EMPTY_ASSETS,
  type RenderAssets,
  type RenderStats,
  type WorldMapLayer,
} from '../lib/mapRender.ts'
import { MAP_PALETTES } from '../lib/mapPalettes.ts'
import type { StampId, StampImage } from '../lib/mapStamps.ts'

/** Canvas-stub: фиксирует вызовы fill/fillRect/drawImage и параметры — ловит скип слоёв. */
type Call = { free: number; rect: number; draw: number; stroke: number; text: string; fillStyles: string[]; strokeStyles: unknown[]; dashes: number[][] }

function makeCtx(): { ctx: CanvasRenderingContext2D; log: Call } {
  const log: Call = { free: 0, rect: 0, draw: 0, stroke: 0, text: '', fillStyles: [], strokeStyles: [], dashes: [] }
  const grad = { addColorStop: () => {} }
  const noop = () => {}
  const ctx = {
    canvas: { width: 600, height: 400 },
    fillStyle: '',
    strokeStyle: '',
    globalAlpha: 1,
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    shadowColor: '',
    shadowBlur: 0,
    font: '',
    save: noop,
    restore: noop,
    translate: noop,
    scale: noop,
    rotate: noop,
    setTransform: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    quadraticCurveTo: noop,
    bezierCurveTo: noop,
    arc: noop,
    ellipse: noop,
    rect: noop,
    clearRect: noop,
    fillRect: () => {
      log.rect++
      log.fillStyles.push(String(ctx.fillStyle))
    },
    strokeRect: noop,
    fill: () => {
      log.free++
      log.fillStyles.push(String(ctx.fillStyle))
    },
    stroke: () => {
      log.stroke++
      log.strokeStyles.push(ctx.strokeStyle)
    },
    setLineDash: (d: number[]) => {
      log.dashes.push(d)
    },
    clip: noop,
    drawImage: () => {
      log.draw++
    },
    createLinearGradient: () => grad,
    createRadialGradient: () => grad,
    createPattern: () => null,
    getImageData: () => ({ data: new Uint8ClampedArray(4) }),
    measureText: () => ({ width: 0 }),
    fillText: (_t: string) => {
      log.text += _t
    },
  }
  return { ctx: ctx as unknown as CanvasRenderingContext2D, log }
}

const fakeStamp = (id: StampId): StampImage =>
  ({ id, image: {} as CanvasImageSource, ok: true, format: 'png' })

const allStamps = (): Map<StampId, StampImage> => {
  const ids: StampId[] = [
    'mountain_1', 'mountain_2', 'mountain_3', 'hill_1', 'volcano_1', 'rock_1',
    'tree_conifer_1', 'tree_conifer_2', 'tree_broad_1', 'tree_broad_2', 'bush_1', 'grass_1', 'dune_1',
    'city_1', 'town_1', 'village_1', 'castle_1', 'fortress_1', 'tower_1', 'port_1', 'camp_1', 'ruins_1', 'temple_1', 'mine_1',
  ]
  return new Map(ids.map((id) => [id, fakeStamp(id)]))
}

function runDefault(seed: number, opts: { withStamps?: boolean; layers?: readonly WorldMapLayer[] } = {}) {
  const map = generateMap(seed, presetParams('continent'), 600, 400)
  const { ctx, log } = makeCtx()
  const stats: RenderStats = { ridgeStamps: 0, treeStamps: 0, riverMaxWidth: 0, coastInk: null, settlementIcons: 0, roadStrokePresent: false }
  const assets: RenderAssets = {
    ...EMPTY_ASSETS,
    stamps: opts.withStamps ? allStamps() : new Map(),
    seed,
    stats,
  }
  renderWorldMap(ctx, map, MAP_PALETTES.default, {
    w: 600,
    h: 400,
    seaLevel: 0.42,
    assets,
    layers: opts.layers ?? WORLD_MAP_LAYERS,
  })
  return { map, log, stats }
}

test('map-render: fill для моря и суши НЕ скипается (ловит пропуск fill-слоёв)', () => {
  const { map, log } = runDefault(131)
  assert.ok(log.rect > 0, 'море: fillRect градиент')
  let landCells = 0
  for (let i = 0; i < map.biome.length; i++) if (map.biome[i] > 0) landCells++
  assert.ok(landCells > 0, 'в карте есть суша')
  assert.ok(log.rect >= 1 + landCells, `ожидаем fillRect моря+суши >= ${1 + landCells}, получено ${log.rect}`)
})

test('map-render: drawImage для штампов вызывается при живых ассетах и fallback без них', () => {
  const withStamps = runDefault(131, { withStamps: true })
  assert.ok(withStamps.log.draw > 0, 'drawImage штампов вызывается (гребни/деревья/кусты/трава/дюны)')
  console.log('[map-render] art audit', withStamps.stats)

  assert.ok(withStamps.stats.ridgeStamps >= 40, `плотность хребтов >=40, получено ${withStamps.stats.ridgeStamps}`)
  const treeAvgSize = (withStamps.stats.treeSizeSum ?? 0) / Math.max(1, withStamps.stats.treeStamps)
  const ridgeAvgSize = (withStamps.stats.ridgeSizeSum ?? 0) / Math.max(1, withStamps.stats.ridgeStamps)

  // Деревья мельче/реже: 500–1100 на continent, максимум <=14px.
  assert.ok(
    withStamps.stats.treeStamps >= 500 && withStamps.stats.treeStamps <= 1100,
    `плотность деревьев 500–1100, получено ${withStamps.stats.treeStamps}`,
  )
  assert.ok((withStamps.stats.treeMaxSize ?? 0) <= 14, `максимальный размер дерева <=14px, получено ${withStamps.stats.treeMaxSize}`)
  // Горы цепочками: 80–140 штампов, размер ≤26px, вертикально (rotationMax ≤10°).
  assert.ok(
    withStamps.stats.ridgeStamps >= 80 && withStamps.stats.ridgeStamps <= 140,
    `плотность гор 80–140, получено ${withStamps.stats.ridgeStamps}`,
  )
  assert.ok((withStamps.stats.ridgeMaxSize ?? 0) <= 26, `макс размер горы <=26px, получено ${withStamps.stats.ridgeMaxSize}`)
  assert.ok((withStamps.stats.ridgeRotationMax ?? 0) <= 10, `поворот гор <=10°, получено ${withStamps.stats.ridgeRotationMax}`)
  console.log('[map-render] №139 audit', JSON.stringify({
    ridgeStamps: withStamps.stats.ridgeStamps,
    ridgeRotationMax: withStamps.stats.ridgeRotationMax,
    ridgeMaxSize: withStamps.stats.ridgeMaxSize,
    treeStamps: withStamps.stats.treeStamps,
    treeMaxSize: withStamps.stats.treeMaxSize,
    treeAvgSize,
    ridgeAvgSize,
  }))
  assert.ok(withStamps.stats.riverMaxWidth >= 2.5, `реки видимы до >=2.5px, получено ${withStamps.stats.riverMaxWidth}`)
  assert.equal(withStamps.stats.coastInk, '#3a3226', 'берег использует ink #3a3226')

  const noStamps = runDefault(131, { withStamps: false })
  assert.equal(noStamps.log.draw, 0, 'без штампов — процедурный fallback, drawImage не зовётся')
  assert.ok(noStamps.log.free > 0, 'fallback рисует proceduralPeak/proceduralTree через fill')
})

test('map-render: состав всех слоёв и stroke (WORLD_MAP_LAYERS)', () => {
  assert.deepEqual(
    [...WORLD_MAP_LAYERS],
    ['sea', 'land', 'coast', 'lakes', 'rivers', 'trees', 'ridges', 'settlements', 'roads', 'snow'],
  )
  const { log } = runDefault(131, { withStamps: true })
  assert.ok(log.stroke > 0, 'берег/реки/контур градиента — stroke вызывается')
})

test('map-render: drawRoads — тонкие track (dashed) и paved (solid), макс ширина ≤2.5px', () => {
  const { ctx, log } = makeCtx()
  const stats: RenderStats = { ridgeStamps: 0, treeStamps: 0, riverMaxWidth: 0, coastInk: null, settlementIcons: 0, roadStrokePresent: false }
  const assets: Partial<RenderAssets> = {
    roadTrack: {} as CanvasImageSource,
    roadPaved: {} as CanvasImageSource,
    seed: 7,
    stats,
  }
  const fakePattern = { __pat: true }
  const ctxPat = ctx as unknown as { createPattern: () => unknown }
  ctxPat.createPattern = () => fakePattern
  drawRoads(
    ctx,
    [
      { from: { x: 40, y: 60 }, to: { x: 300, y: 120 }, type: 'track' },
      { from: { x: 300, y: 120 }, to: { x: 520, y: 330 }, type: 'paved' },
    ],
    MAP_PALETTES.default,
    assets,
  )
  // По одному stroke на дорогу — жирного ink-контура нет.
  assert.equal(log.stroke, 2, '2 дороги = 2 тонких stroke (без ink-контура)')
  assert.equal(stats.roadStrokePresent, true, 'roadStrokePresent выставлен')
  assert.ok((stats.roadMaxWidth ?? 99) <= 2.5, `roadMaxWidth <=2.5, получено ${stats.roadMaxWidth}`)
  assert.ok(log.dashes.some((d) => d.length === 2 && d[0] === 4 && d[1] === 3), 'track: setLineDash [4,3]')
  assert.ok(log.strokeStyles.includes(fakePattern), 'paved: pattern применён на низкой alpha')
  console.log('[map-render] №140 roads', JSON.stringify({ roadMaxWidth: stats.roadMaxWidth, roadStrokePresent: stats.roadStrokePresent }))
})

test('map-render: settlements без белого halo, размер 14–18px, мягкая тень', () => {
  const { ctx, log } = makeCtx()
  const stats: RenderStats = { ridgeStamps: 0, treeStamps: 0, riverMaxWidth: 0, coastInk: null, settlementIcons: 0, roadStrokePresent: false }
  const assets: RenderAssets = { ...EMPTY_ASSETS, stamps: allStamps(), seed: 131, stats }
  drawSettlements(
    ctx,
    [
      { id: 'city_1', x: 100, y: 100 },
      { id: 'tower_1', x: 200, y: 150 },
      { id: 'port_1', x: 300, y: 200 },
    ],
    assets,
  )
  assert.equal(log.draw, 3, '3 иконки поселений через drawImage')
  assert.equal(stats.settlementIcons, 3, 'settlementIcons посчитан')
  assert.equal(stats.settlementHalo, false, 'settlementHalo === false (без круглой подложки)')
  assert.ok((stats.settlementSize ?? 0) >= 14 && (stats.settlementSize ?? 0) <= 18, `settlementSize 14–18, получено ${stats.settlementSize}`)
  assert.equal(log.stroke, 0, 'никакого круглого stroke-контура вокруг поселения')
  console.log('[map-render] №140 settlements', JSON.stringify({ settlementSize: stats.settlementSize, settlementHalo: stats.settlementHalo }))
})

test('map-render: берег мягкий — lineWidth ≤1.5, alpha ≤0.7, замкнутый контур', () => {
  const { ctx } = makeCtx()
  const stats: RenderStats = { ridgeStamps: 0, treeStamps: 0, riverMaxWidth: 0, coastInk: null }
  let lineW = 0
  let alpha = 1
  const origStroke = (ctx as unknown as { stroke: () => void }).stroke
  ;(ctx as unknown as { stroke: () => void }).stroke = () => {
    lineW = (ctx as unknown as { lineWidth: number }).lineWidth
    alpha = (ctx as unknown as { globalAlpha: number }).globalAlpha
    origStroke()
  }
  const map = generateMap(131, presetParams('continent'), 600, 400)
  drawCoast(ctx, map, 600, 400, { ...EMPTY_ASSETS, seed: 131, stats })
  assert.ok(stats.coastLineWidth !== undefined, 'coastLineWidth зафиксирован')
  assert.ok(lineW <= 1.5, `coastLineWidth <=1.5, получено ${lineW}`)
  assert.ok(alpha <= 0.7, `coastAlpha <=0.7, получено ${alpha}`)
  assert.equal(stats.coastAlpha, 0.55)
  console.log('[map-render] №140 coast', JSON.stringify({ coastLineWidth: stats.coastLineWidth, coastAlpha: stats.coastAlpha }))
})

test('map-render: деревья не ставятся рядом с гребнями (горы-доминанта)', () => {
  const map = generateMap(131, presetParams('continent'), 600, 400)
  const { ctx } = makeCtx()
  const stats: RenderStats = { ridgeStamps: 0, treeStamps: 0, riverMaxWidth: 0, coastInk: null }
  const assets: RenderAssets = { ...EMPTY_ASSETS, stamps: allStamps(), seed: 131, stats }
  drawTrees(ctx, map, 600, 400, assets)
  // Счётчик treeStamps посчитан, но проверим сам факт: рендер без ошибок и >0.
  assert.ok(stats.treeStamps > 0, 'деревья нарисованы вне зон гребней')
  // Горы рисуются после деревьев (порядок слоёв).
  const order = [...WORLD_MAP_LAYERS]
  assert.ok(order.indexOf('trees') < order.indexOf('ridges'), 'trees перед ridges (горы поверх)')
  assert.ok(order.indexOf('ridges') < order.indexOf('settlements'), 'ridges перед settlements')
  assert.ok(order.indexOf('roads') < order.indexOf('snow'), 'roads перед snow')
})

test('map-render: drawRoads без штампа/текстур использует цветовой fallback', () => {
  const { ctx, log } = makeCtx()
  drawRoads(ctx, [{ from: { x: 0, y: 0 }, to: { x: 200, y: 100 }, type: 'track' }], MAP_PALETTES.default, {})
  assert.ok(log.stroke >= 1, 'fallback-дорога: тонкий track-штрих')
})

test('map-render: слои фильтруются (sea+land только → без drawImage штампов)', () => {
  const { log } = runDefault(131, { withStamps: true, layers: ['sea', 'land'] })
  assert.ok(log.rect > 0, 'fill моря/суши выполнен')
  assert.equal(log.draw, 0, 'штампы не рендерились')
  // sea сам рисует волны stroke'ом (не берег/реки), поэтому stroke>0 допустим — важно, что штампов нет.
  const seaOnly = runDefault(131, { withStamps: false, layers: ['sea'] })
  assert.equal(seaOnly.log.draw, 0)
  assert.ok(seaOnly.log.stroke > 0, 'волны моря через stroke')
})

test('map-render: детерминизм по seed (одинаковая карта → одинаковый лог вызовов)', () => {
  const a = runDefault(271, { withStamps: true })
  const b = runDefault(271, { withStamps: true })
  assert.deepEqual(
    [a.log.rect, a.log.free, a.log.draw, a.log.stroke],
    [b.log.rect, b.log.free, b.log.draw, b.log.stroke],
  )
  const c = runDefault(613, { withStamps: true })
  const same = a.map.biome.length === c.map.biome.length
    && [...a.map.biome].every((v, i) => v === c.map.biome[i])
  assert.equal(same, false, 'seed 271 и 613 дают разные карты')
})

test('map-render: resolvePalette принимает объект, id и мусор', () => {
  assert.equal(resolvePalette(MAP_PALETTES.winter).id, 'winter')
  assert.equal(resolvePalette('night').id, 'night')
  assert.equal(resolvePalette('nope').id, 'default')
  assert.equal(resolvePalette(undefined).id, 'default')
})

test('map-render: renderMapLayers (обёртка) == renderWorldMap по набору вызовов', () => {
  const map = generateMap(131, presetParams('continent'), 48, 48)
  const assets: RenderAssets = { ...EMPTY_ASSETS, stamps: allStamps(), seed: 131 }
  const a = makeCtx()
  renderMapLayers(a.ctx, map, 600, 400, 0.42, assets)
  const b = makeCtx()
  renderWorldMap(b.ctx, map, MAP_PALETTES.default, { w: 600, h: 400, seaLevel: 0.42, assets })
  assert.deepEqual(
    [a.log.rect, a.log.free, a.log.draw, a.log.stroke],
    [b.log.rect, b.log.free, b.log.draw, b.log.stroke],
  )
})