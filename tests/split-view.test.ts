import test from 'node:test'
import assert from 'node:assert/strict'
import {
  clampRatio,
  splitKey,
  serializeSplit,
  restoreSplit,
  defaultSplit,
  modeForWidth,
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
  const s = {
    active: true,
    left: { kind: 'scene' as const, id: 'sc1' },
    right: { kind: 'note' as const, id: 'n1' },
    ratio: 0.6,
  }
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

test('split: kind chapter валиден в обеих панелях', () => {
  const s = {
    active: true,
    left: { kind: 'chapter' as const, id: 'ch1' },
    right: { kind: 'chapter' as const, id: 'ch2' },
    ratio: 0.72,
  }
  assert.deepEqual(restoreSplit(serializeSplit(s)), s)
})

test('split: старая пара scene+note (без chapter) восстанавливается', () => {
  const old = '{"left":{"kind":"scene","id":"s1"},"right":{"kind":"note","id":"n1"},"ratio":0.6}'
  const restored = restoreSplit(old)
  assert.deepEqual(restored.left, { kind: 'scene', id: 's1' })
  assert.deepEqual(restored.right, { kind: 'note', id: 'n1' })
  assert.equal(restored.ratio, 0.6)
})

test('split: старое сохранение без active → active=false', () => {
  const old = '{"left":{"kind":"chapter","id":"c1"},"right":{"kind":"scene","id":"s1"},"ratio":0.72}'
  const restored = restoreSplit(old)
  assert.equal(restored.active, false)
  assert.deepEqual(restored.right, { kind: 'scene', id: 's1' })
  assert.equal(restored.ratio, 0.72)
})

test('split: active=true сохраняется, дефолт active=false', () => {
  assert.equal(defaultSplit().active, false)
  const s = restoreSplit('{"active":true,"left":{"kind":"chapter","id":"c1"},"right":null,"ratio":0.72}')
  assert.equal(s.active, true)
  assert.equal(s.right, null)
})

test('split: неизвестный kind → дефолт', () => {
  assert.deepEqual(restoreSplit('{"left":{"kind":"bogus","id":"x"},"right":null,"ratio":0.5}'), defaultSplit())
})

test('split: дефолт — узкая правая панель 0.72 и без пары', () => {
  const d = defaultSplit()
  assert.equal(d.ratio, 0.72)
  assert.equal(d.right, null)
})

test('modeForWidth: >=900 row, иначе tabs', () => {
  assert.equal(modeForWidth(900), 'row')
  assert.equal(modeForWidth(1200), 'row')
  assert.equal(modeForWidth(899), 'tabs')
  assert.equal(modeForWidth(0), 'tabs')
  assert.equal(modeForWidth(300), 'tabs')
})
