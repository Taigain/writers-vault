import test from 'node:test'
import assert from 'node:assert/strict'
import {
  serializeDemo,
  restoreDemo,
  sweepDemo,
  stepRoute,
  isDemoStep,
  shouldSweepDemo,
  expectedPathname,
  isForeignNavigation,
  NAV_GRACE_MS,
  ACTIVE_KEY,
  START_EVENT,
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

test('shouldSweepDemo: активный тур НЕ трогает демо-книгу; без флага — свипает', () => {
  assert.equal(shouldSweepDemo(serializeDemo({ bookId: 'b1', chapterId: 'c1' }), true), false)
  assert.equal(shouldSweepDemo(serializeDemo({ bookId: 'b1', chapterId: 'c1' }), false), true)
  assert.equal(shouldSweepDemo(null, false), false)
  assert.equal(shouldSweepDemo('', false), false)
})

test('константы флага и события', () => {
  assert.equal(ACTIVE_KEY, 'wv-onb-active')
  assert.equal(START_EVENT, 'wv-onb-start')
})

test('expectedPathname: отбрасывает query и hash', () => {
  assert.equal(expectedPathname('/book/b1?tab=chapters&ch=c1'), '/book/b1')
  assert.equal(expectedPathname('/features#pro'), '/features')
  assert.equal(expectedPathname('/'), '/')
})

test('isForeignNavigation: свой маршрут не чужой, query не мешает', () => {
  assert.equal(isForeignNavigation('/book/b1', '/book/b1', null, 10_000, 0), false)
})

test('isForeignNavigation: чужой pathname после grace → чужой', () => {
  assert.equal(isForeignNavigation('/settings', '/book/b1', '/book/b1', 10_000, 9_000), true)
})

test('isForeignNavigation: внутри grace не чужой', () => {
  assert.equal(isForeignNavigation('/settings', '/book/b1', null, 10_000, 9_500), false)
  assert.equal(isForeignNavigation('/settings', '/book/b1', null, 10_000, 10_000 - (NAV_GRACE_MS - 1)), false)
  assert.equal(isForeignNavigation('/settings', '/book/b1', null, 10_000, 10_000 - NAV_GRACE_MS), true)
})

test('isForeignNavigation: pathname == lastPush не чужой даже после grace', () => {
  assert.equal(isForeignNavigation('/settings', '/book/b1', '/settings', 20_000, 0), false)
})

test('isForeignNavigation: свой переход с query не чужой (expected без query)', () => {
  const route = stepRoute(3, { bookId: 'b1', chapterId: 'c1' })
  assert.equal(isForeignNavigation('/book/b1', expectedPathname(route), null, 100_000, 0), false)
})
