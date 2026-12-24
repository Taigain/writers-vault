import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import {
  pickStamp,
  stampJitter,
  stampRegistry,
  stampPngUrl,
  stampSvgUrl,
  isSettlement,
  SETTLEMENT_IDS,
  STAMP_ANCHOR,
  STAMP_IDS,
} from '../lib/mapStamps.ts'
import { MAP_PALETTE_IDS, paletteById } from '../lib/mapPalettes.ts'

test('реестр штампов: PNG предпочтителен, якорь низ-центр, settlement-группа', () => {
  const reg = stampRegistry()
  assert.equal(reg.length, 24, '13 природных + 11 поселений')
  assert.equal(STAMP_IDS.length, 24)
  assert.equal(SETTLEMENT_IDS.length, 11)
  for (const s of reg) {
    assert.equal(s.anchor.x, STAMP_ANCHOR.x)
    assert.equal(s.anchor.y, 60)
    assert.equal(s.isPng, true)
    assert.match(s.url, /\/mapv2\/stamps\/.+\.png$/)
    assert.match(s.fallbackUrl, /\/mapv2\/stamps\/.+\.svg$/)
    assert.equal(existsSync('public' + s.url), true, 'PNG существует: ' + s.url)
  }
  // settlement-группа: city/town/village/castle/fortress/tower/port/camp/ruins/temple/mine
  for (const id of SETTLEMENT_IDS) {
    assert.equal(isSettlement(id), true, id + ' — settlement')
    const def = reg.find((s) => s.id === id)
    assert.ok(def, 'есть в реестре: ' + id)
    assert.ok(def.scaleRange[0] < def.scaleRange[1])
  }
  // tower_1: PNG с штатным именем (файл tower_1.png на диске)
  assert.equal(stampPngUrl('tower_1'), '/mapv2/stamps/tower_1.png')
  assert.equal(existsSync('public' + stampPngUrl('tower_1')), true)
  assert.equal(stampSvgUrl('tower_1'), '/mapv2/stamps/tower_1.svg')
})

test('SVG-fallback: 13 природных штампов сохраняют viewBox/currentColor/ink', () => {
  const core = STAMP_IDS.filter((id) => !isSettlement(id))
  assert.equal(core.length, 13)
  for (const id of core) {
    const svg = readFileSync('public' + stampSvgUrl(id), 'utf8')
    assert.match(svg, /viewBox="0 0 64 64"/)
    assert.match(svg, /currentColor/)
    assert.match(svg, /#3a3226/)
    assert.match(svg, /stroke=/)
    assert.match(svg, /opacity=/)
  }
})

test('PNG-текстуры присутствуют (parchment/sea/grain/road_track/road_paved)', () => {
  for (const name of ['parchment.png', 'sea.png', 'grain.png', 'road_track.png', 'road_paved.png']) {
    const p = 'public/mapv2/tex/' + name
    assert.equal(existsSync(p), true, 'текстура есть: ' + name)
    const st = readFileSync(p)
    assert.equal(st.length > 1000, true, 'нетривиальный размер: ' + name)
  }
})

test('jitter детерминирован и в 0..1', () => {
  const a = stampJitter(42, 3, 7, 1)
  const b = stampJitter(42, 3, 7, 1)
  assert.equal(a, b)
  assert.ok(a >= 0 && a < 1)
  assert.notEqual(a, stampJitter(43, 3, 7, 1))
})

test('pickStamp остаётся в своей группе', () => {
  for (let i = 0; i < 20; i++) {
    const id = pickStamp('forest', i / 20)
    assert.match(id, /^tree_/)
  }
  assert.match(pickStamp('desert', 0.2), /^dune_/)
})

test('палитры и бесшовные тайлы', () => {
  assert.equal(MAP_PALETTE_IDS.length, 5)
  assert.equal(paletteById('nope').id, 'default')
  for (const name of ['parchment_tile.svg', 'sea_tile.svg', 'grain_overlay.svg']) {
    const svg = readFileSync('public/mapv2/tex/' + name, 'utf8')
    assert.match(svg, /width="256"/)
    assert.match(svg, /height="256"/)
    assert.doesNotMatch(svg, /x="-|y="-|M-\d/)
    assert.match(svg, /feTurbulence/)
    assert.match(svg, /stitchTiles="stitch"/)
  }
})

test('preview contains deterministic sample map canvases', () => {
  const html = readFileSync('public/mapv2/preview.html', 'utf8')
  for (const name of ['continent', 'archipelago', 'pangaea']) assert.match(html, new RegExp(name))
  assert.match(html, /width="600" height="400"/)
  assert.match(html, /SAMPLE_MAPS/)
})
