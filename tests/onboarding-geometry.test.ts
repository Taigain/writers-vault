import test from 'node:test'
import assert from 'node:assert/strict'
import {
  highlightRect,
  cardPlacement,
  needsScroll,
  HIGHLIGHT_PAD,
  HIGHLIGHT_MIN,
  CARD_MARGIN,
  CARD_GAP,
} from '../lib/onboardingGeometry.ts'

const VP = { width: 1280, height: 800 }
const CARD = { width: 320, height: 180 }

test('highlightRect: pad 4 вокруг цели', () => {
  const r = highlightRect({ left: 100, top: 100, width: 200, height: 50 }, VP)
  assert.equal(r.left, 100 - HIGHLIGHT_PAD)
  assert.equal(r.top, 100 - HIGHLIGHT_PAD)
  assert.equal(r.width, 200 + HIGHLIGHT_PAD * 2)
  assert.equal(r.height, 50 + HIGHLIGHT_PAD * 2)
})

test('highlightRect: клампится за левый/верхний край', () => {
  const r = highlightRect({ left: 0, top: 0, width: 100, height: 40 }, VP)
  assert.equal(r.left, 0)
  assert.equal(r.top, 0)
  assert.equal(r.width, 100 + HIGHLIGHT_PAD)
  assert.equal(r.height, 40 + HIGHLIGHT_PAD)
})

test('highlightRect: клампится за правый/нижний край', () => {
  const r = highlightRect({ left: 1200, top: 780, width: 200, height: 50 }, VP)
  assert.ok(r.left + r.width <= VP.width)
  assert.ok(r.top + r.height <= VP.height)
})

test('highlightRect: min размер 8px при нулевой цели', () => {
  const r = highlightRect({ left: 10, top: 10, width: 0, height: 0 }, VP)
  assert.equal(r.width, HIGHLIGHT_MIN)
  assert.equal(r.height, HIGHLIGHT_MIN)
})

test('cardPlacement: цель в центре — карточка справа или снизу, без пересечения', () => {
  const hl = highlightRect({ left: 500, top: 300, width: 200, height: 100 }, VP)
  const p = cardPlacement(hl, CARD, VP)
  const r = { left: p.left, top: p.top, width: CARD.width, height: CARD.height }
  const overlap = r.left < hl.left + hl.width && hl.left < r.left + r.width && r.top < hl.top + hl.height && hl.top < r.top + r.height
  assert.equal(overlap, false)
  assert.ok(p.left >= CARD_MARGIN)
  assert.ok(p.top >= CARD_MARGIN)
})

test('cardPlacement: цель у левого края (свёрнутый сайдбар) → карточка справа от цели', () => {
  const hl = highlightRect({ left: 0, top: 200, width: 60, height: 40 }, VP)
  const p = cardPlacement(hl, CARD, VP)
  assert.equal(p.side, 'right')
  assert.equal(p.left, hl.left + hl.width + CARD_GAP)
})

test('cardPlacement: цель у правого края → карточка слева', () => {
  const hl = highlightRect({ left: 1240, top: 200, width: 40, height: 40 }, VP)
  const p = cardPlacement(hl, CARD, VP)
  assert.equal(p.side, 'left')
  assert.equal(p.left, hl.left - CARD_GAP - CARD.width)
})

test('cardPlacement: цель внизу → карточка выше', () => {
  const hl = highlightRect({ left: 400, top: 760, width: 300, height: 40 }, VP)
  const p = cardPlacement(hl, CARD, VP)
  assert.equal(p.side, 'above')
  assert.equal(p.top, hl.top - CARD_GAP - CARD.height)
})

test('cardPlacement: клампится во viewport с margin 12', () => {
  const hl = highlightRect({ left: 2, top: 2, width: 40, height: 40 }, VP)
  const p = cardPlacement(hl, CARD, VP)
  assert.ok(p.left >= CARD_MARGIN)
  assert.ok(p.top >= CARD_MARGIN)
  assert.ok(p.left + CARD.width <= VP.width - CARD_MARGIN)
  assert.ok(p.top + CARD.height <= VP.height - CARD_MARGIN)
})

test('cardPlacement: малый viewport не ломается, пересечение минимизировано', () => {
  const vp = { width: 360, height: 300 }
  const hl = highlightRect({ left: 60, top: 100, width: 240, height: 100 }, vp)
  const p = cardPlacement(hl, { width: 320, height: 180 }, vp)
  assert.ok(Number.isFinite(p.left) && Number.isFinite(p.top))
  assert.ok(p.left >= 0 && p.top >= 0)
})

test('needsScroll: вне вьюпорта / нулевой rect → true, внутри → false', () => {
  assert.equal(needsScroll({ left: 100, top: 100, width: 50, height: 20 }, VP), false)
  assert.equal(needsScroll({ left: 100, top: -50, width: 50, height: 20 }, VP), true)
  assert.equal(needsScroll({ left: 100, top: 900, width: 50, height: 20 }, VP), true)
  assert.equal(needsScroll({ left: 100, top: 100, width: 0, height: 0 }, VP), true)
})
