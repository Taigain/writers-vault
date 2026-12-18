import test from 'node:test'
import assert from 'node:assert/strict'
import {
  WORKSPACE_KEY,
  defaultWorkspace,
  serializeWorkspace,
  restoreWorkspace,
  restoreSprint,
  isWorkspaceFresh,
  WORKSPACE_MAX_AGE_MS,
} from '../lib/workspaceSnapshot.ts'

test('workspace: ключ localStorage', () => {
  assert.equal(WORKSPACE_KEY, 'wv-workspace')
})

test('workspace: serialize/restore roundtrip', () => {
  const s = {
    bookId: 'bk1',
    tab: 'chapters',
    ch: 'c1',
    scrollByPane: { main: 120, left: 40, right: 300 },
    splitState: { active: true, right: { kind: 'scene' as const, id: 's1' }, ratio: 0.7 },
    sprintRunningEpoch: 1000,
    sprintMinutes: 25,
    sprintGoal: 500,
    updatedAt: 2000,
  }
  assert.deepEqual(restoreWorkspace(serializeWorkspace(s)), s)
})

test('workspace: null/битый JSON → null', () => {
  assert.equal(restoreWorkspace(null), null)
  assert.equal(restoreWorkspace('{oops'), null)
  assert.equal(restoreWorkspace('[]'), null)
})

test('workspace: без bookId/tab → null', () => {
  assert.equal(restoreWorkspace('{"tab":"chapters"}'), null)
  assert.equal(restoreWorkspace('{"bookId":"b"}'), null)
  assert.equal(restoreWorkspace('{"bookId":"","tab":"chapters"}'), null)
})

test('workspace: отрицательный скролл и мусор → 0', () => {
  const s = restoreWorkspace('{"bookId":"b","tab":"chapters","scrollByPane":{"main":-5,"left":"x","right":10.6}}')
  assert.deepEqual(s?.scrollByPane, { main: 0, left: 0, right: 11 })
})

test('workspace: неизвестный kind right → right=null, active сохраняется', () => {
  const s = restoreWorkspace('{"bookId":"b","tab":"chapters","splitState":{"active":true,"right":{"kind":"bogus","id":"x"},"ratio":0.6}}')
  assert.equal(s?.splitState?.active, true)
  assert.equal(s?.splitState?.right, null)
  assert.equal(s?.splitState?.ratio, 0.6)
})

test('workspace: дефолт — сплит выключен, спринта нет', () => {
  const d = defaultWorkspace()
  assert.equal(d.splitState, null)
  assert.equal(d.sprintRunningEpoch, null)
  assert.equal(d.updatedAt, 0)
})

test('workspace: isWorkspaceFresh — старый снапшот >14д не свежий', () => {
  const now = 10_000_000_000
  const s = { ...defaultWorkspace(), bookId: 'b', updatedAt: now - WORKSPACE_MAX_AGE_MS - 1 }
  assert.equal(isWorkspaceFresh(s, now), false)
  assert.equal(isWorkspaceFresh({ ...s, updatedAt: now - 1000 }, now), true)
  assert.equal(isWorkspaceFresh({ ...s, updatedAt: 0 }, now), true)
})

test('restoreSprint: без epoch → none', () => {
  assert.deepEqual(restoreSprint(null, 25, 500, 1000), { kind: 'none' })
  assert.deepEqual(restoreSprint(0, 25, 500, 1000), { kind: 'none' })
})

test('restoreSprint: идёт — remainingMs>0', () => {
  const now = 1_000_000
  const r = restoreSprint(now - 60_000, 25, 500, now)
  assert.equal(r.kind, 'running')
  if (r.kind === 'running') {
    assert.equal(r.remainingMs, 25 * 60000 - 60000)
    assert.equal(r.minutes, 25)
    assert.equal(r.goal, 500)
  }
})

test('restoreSprint: истёк → expired', () => {
  const now = 1_000_000
  const r = restoreSprint(now - 26 * 60000, 25, 500, now)
  assert.equal(r.kind, 'expired')
  const r2 = restoreSprint(now + 5000, 25, 500, now)
  assert.equal(r2.kind, 'expired')
})
