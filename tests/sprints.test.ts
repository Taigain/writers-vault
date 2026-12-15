import test from 'node:test'
import assert from 'node:assert/strict'
import {
  SPRINT_PRESETS,
  SPRINT_MIN,
  SPRINT_MAX,
  validateMinutes,
  sprintWordDelta,
  paceWpm,
  goalMet,
  formatMmSs,
} from '../lib/sprints.ts'

test('пресеты спринта: 15/25/45', () => {
  assert.deepEqual([...SPRINT_PRESETS], [15, 25, 45])
})

test('validateMinutes: пресеты и custom в диапазоне 5..120', () => {
  assert.equal(validateMinutes(15), 15)
  assert.equal(validateMinutes(25), 25)
  assert.equal(validateMinutes(45), 45)
  assert.equal(validateMinutes(5), SPRINT_MIN)
  assert.equal(validateMinutes(120), SPRINT_MAX)
  assert.equal(validateMinutes(4), null)
  assert.equal(validateMinutes(121), null)
  assert.equal(validateMinutes(Number.NaN), null)
  assert.equal(validateMinutes(25.4), 25)
})

test('sprintWordDelta: положительная и нулевая дельты', () => {
  assert.equal(sprintWordDelta(100, 250), 150)
  assert.equal(sprintWordDelta(100, 100), 0)
})

test('sprintWordDelta: отрицательная дельта (правки) обнуляется', () => {
  assert.equal(sprintWordDelta(250, 200), 0)
})

test('paceWpm: слов в минуту и нулевое время', () => {
  assert.equal(paceWpm(0, 60000), 0)
  assert.equal(paceWpm(100, 60000), 100)
  assert.equal(paceWpm(250, 25 * 60000), 10)
  assert.equal(paceWpm(100, 0), 0)
})

test('goalMet: цель достигнута/нет, нулевая цель', () => {
  assert.equal(goalMet(500, 500), true)
  assert.equal(goalMet(499, 500), false)
  assert.equal(goalMet(0, 0), true)
})

test('formatMmSs: mm:ss с ведущими нулями', () => {
  assert.equal(formatMmSs(25 * 60), '25:00')
  assert.equal(formatMmSs(9 * 60 + 5), '09:05')
  assert.equal(formatMmSs(0), '00:00')
  assert.equal(formatMmSs(-5), '00:00')
})
