import test from 'node:test'
import assert from 'node:assert/strict'
import {
  clampRatio,
  splitKey,
  serializeSplit,
  restoreSplit,
  defaultSplit,
  MIN_RATIO,
  MAX_RATIO,
} from '../lib/splitView.ts'

test('clampRatio: границы 0.2..0.8', () => {
  assert.equal(clampRatio(0.5), 0.5)
  assert.equal(clampRatio(0.05), MIN_RATIO)
  assert.equal(clampRatio(0.95), MAX_RATIO)
  assert.equal(clampRatio(0.2), MIN_RATIO)
  assert.equal(clampRatio(0.8), MAX_RATIO)
})

test('splitKey: содержит bookId', () => {
  assert.equal(splitKey('bk1'), 'wv-split:bk1')
})

test('serialize/restore roundtrip', () => {
  const s = { left: { kind: 'scene' as const, id: 'sc1' }, right: { kind: 'note' as const, id: 'n1' }, ratio: 0.6 }
  const restored = restoreSplit(serializeSplit(s))
  assert.deepEqual(restored, s)
})

test('restoreSplit: null → дефолт', () => {
  assert.deepEqual(restoreSplit(null), defaultSplit())
})

test('restoreSplit: битый JSON → дефолт', () => {
  assert.deepEqual(restoreSplit('{oops'), defaultSplit())
})

test('restoreSplit: несовместимая структура → дефолт', () => {
  assert.deepEqual(restoreSplit('{"foo":1}'), defaultSplit())
  assert.deepEqual(restoreSplit('[]'), defaultSplit())
})

test('restoreSplit: ratio вне диапазона → clamp', () => {
  const s = restoreSplit('{"left":{"kind":"scene","id":"s"},"right":null,"ratio":1.5}')
  assert.equal(s.ratio, MAX_RATIO)
  const s2 = restoreSplit('{"left":{"kind":"scene","id":"s"},"right":null,"ratio":0.01}')
  assert.equal(s2.ratio, MIN_RATIO)
})

test('restoreSplit: правая панель null сохраняется', () => {
  const s = restoreSplit('{"left":{"kind":"scene","id":"s"},"right":null,"ratio":0.5}')
  assert.equal(s.right, null)
})
