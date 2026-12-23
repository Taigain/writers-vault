import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { pickStamp, stampJitter, stampRegistry, STAMP_ANCHOR, STAMP_IDS } from '../lib/mapStamps.ts'
import { MAP_PALETTE_IDS, paletteById } from '../lib/mapPalettes.ts'

test('реестр штампов полон и якорь низ-центр', () => {
  const reg = stampRegistry()
  assert.equal(reg.length, 13)
  assert.equal(STAMP_IDS.length, 13)
  for (const s of reg) {
    assert.equal(s.anchor.x, STAMP_ANCHOR.x)
    assert.equal(s.anchor.y, 60)
    assert.match(s.url, /\/mapv2\/stamps\/.+\.svg$/)
    const svg = readFileSync('public' + s.url, 'utf8')
    assert.match(svg, /viewBox="0 0 64 64"/)
    assert.match(svg, /currentColor/)
    assert.match(svg, /#3a3226/)
    assert.match(svg, /stroke=/)
    assert.match(svg, /opacity=/)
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
