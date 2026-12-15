import test from 'node:test'
import assert from 'node:assert/strict'
import {
  serializeDemo,
  restoreDemo,
  sweepDemo,
  stepRoute,
  isDemoStep,
  type OnbDemo,
} from '../lib/onboarding.ts'

test('serialize/restore: круговая поездка', () => {
  const d: OnbDemo = { bookId: 'b1', chapterId: 'c1' }
  assert.deepEqual(restoreDemo(serializeDemo(d)), d)
})

test('restore: битый JSON → null', () => {
  assert.equal(restoreDemo('{oops'), null)
  assert.equal(restoreDemo(''), null)
  assert.equal(restoreDemo(null), null)
  assert.equal(restoreDemo('42'), null)
})

test('restore: пустой bookId → null, отсутствующий chapterId → пустая строка', () => {
  assert.equal(restoreDemo('{"bookId":""}'), null)
  assert.deepEqual(restoreDemo('{"bookId":"b1"}'), { bookId: 'b1', chapterId: '' })
})

test('sweep: вернёт bookId для существующей демо-книги, null для битого ключа', () => {
  assert.equal(sweepDemo(serializeDemo({ bookId: 'b9', chapterId: 'c9' })), 'b9')
  assert.equal(sweepDemo('not json'), null)
  assert.equal(sweepDemo(null), null)
})

test('stepRoute: маршруты шагов по demo-паре', () => {
  const d = { bookId: 'b1', chapterId: 'c1' }
  assert.equal(stepRoute(0, d), '/')
  assert.equal(stepRoute(1, d), '/')
  assert.equal(stepRoute(2, d), '/book/b1?tab=chapters')
  assert.equal(stepRoute(3, d), '/book/b1?tab=chapters&ch=c1')
  assert.equal(stepRoute(4, d), '/book/b1?tab=chapters&ch=c1')
  assert.equal(stepRoute(5, d), '/settings')
  assert.equal(stepRoute(6, d), '/features')
  assert.equal(stepRoute(7, d), '/features#pro')
  assert.equal(stepRoute(3, null), '/')
})

test('isDemoStep: только шаги 3-5 (индексы 2-4)', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7].filter(isDemoStep), [2, 3, 4])
})
