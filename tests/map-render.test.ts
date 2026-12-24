import test from 'node:test'
import assert from 'node:assert/strict'
import { generateMap, presetParams } from '../lib/mapgen.ts'
import {
  renderWorldMap,
  renderMapLayers,
  resolvePalette,
  WORLD_MAP_LAYERS,
  EMPTY_ASSETS,
  type RenderAssets,
  type RenderStats,
  type WorldMapLayer,
} from '../lib/mapRender.ts'
import { MAP_PALETTES } from '../lib/mapPalettes.ts'
import type { StampId, StampImage } from '../lib/mapStamps.ts'

/** Canvas-stub: фиксирует вызовы fill/fillRect/drawImage и параметры — ловит скип слоёв. */
type Call = { free: number; rect: number; draw: number; stroke: number; text: string; fillStyles: string[] }

function makeCtx(): { ctx: CanvasRenderingContext2D; log: Call } {
  const log: Call = { free: 0, rect: 0, draw: 0, stroke: 0, text: '', fillStyles: [] }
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
  ({ id, image: {} as CanvasImageSource, ok: true })

const allStamps = (): Map<StampId, StampImage> => {
  const ids: StampId[] = [
    'mountain_1', 'mountain_2', 'mountain_3', 'hill_1', 'volcano_1', 'rock_1',
    'tree_conifer_1', 'tree_conifer_2', 'tree_broad_1', 'tree_broad_2', 'bush_1', 'grass_1', 'dune_1',
  ]
  return new Map(ids.map((id) => [id, fakeStamp(id)]))
}

function runDefault(seed: number, opts: { withStamps?: boolean; layers?: readonly WorldMapLayer[] } = {}) {
  const map = generateMap(seed, presetParams('continent'), 600, 400)
  const { ctx, log } = makeCtx()
  const stats: RenderStats = { ridgeStamps: 0, treeStamps: 0, riverMaxWidth: 0, coastInk: null }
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
  assert.ok(withStamps.stats.treeStamps >= 150, `плотность деревьев >=150, получено ${withStamps.stats.treeStamps}`)
  assert.ok(withStamps.stats.riverMaxWidth >= 2.5, `реки видимы до >=2.5px, получено ${withStamps.stats.riverMaxWidth}`)
  assert.equal(withStamps.stats.coastInk, '#3a3226', 'берег использует ink #3a3226')

  const noStamps = runDefault(131, { withStamps: false })
  assert.equal(noStamps.log.draw, 0, 'без штампов — процедурный fallback, drawImage не зовётся')
  assert.ok(noStamps.log.free > 0, 'fallback рисует proceduralPeak/proceduralTree через fill')
})

test('map-render: состав всех слоёв и stroke (WORLD_MAP_LAYERS)', () => {
  assert.deepEqual([...WORLD_MAP_LAYERS], ['sea', 'land', 'coast', 'lakes', 'rivers', 'ridges', 'trees', 'snow'])
  const { log } = runDefault(131, { withStamps: true })
  assert.ok(log.stroke > 0, 'берег/реки/контур градиента — stroke вызывается')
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