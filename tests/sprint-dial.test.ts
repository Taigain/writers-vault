import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { angleToMinutes, minutesToAngle, tickPositions } from '../lib/sprintDial.ts'

test('sprint-dial: angleToMinutes — перевод угла в минуты 0..60 с округлением', () => {
  assert.equal(angleToMinutes(0), 0)
  assert.equal(angleToMinutes(90), 15)
  assert.equal(angleToMinutes(150), 25)
  assert.equal(angleToMinutes(270), 45)
  assert.equal(angleToMinutes(-90), 45, 'отрицательный угол нормализуется')
  assert.equal(angleToMinutes(450), 15, 'угол >360 нормализуется')
  assert.equal(angleToMinutes(359), 60, 'округление к 60 в пределах 0..60')
})

test('sprint-dial: minutesToAngle — минуты в угол (6° на минуту) с clamp', () => {
  assert.equal(minutesToAngle(0), 0)
  assert.equal(minutesToAngle(15), 90)
  assert.equal(minutesToAngle(30), 180)
  assert.equal(minutesToAngle(60), 360)
  assert.equal(minutesToAngle(-10), 0, 'clamp снизу')
  assert.equal(minutesToAngle(95), 360, 'clamp сверху')
  assert.equal(minutesToAngle(24.6), 150, 'round до ближайшей минуты (25 → 150°)')
})

test('sprint-dial: round-trip для минут 0..55 и границы clamp', () => {
  for (let m = 0; m <= 55; m += 5) {
    assert.equal(angleToMinutes(minutesToAngle(m)), m, 'round-trip для ' + m)
  }
  const extreme = angleToMinutes(12345.6)
  assert.ok(extreme >= 0 && extreme <= 60)
})

test('sprint-dial: tickPositions — 12 тиков 0..55 через 30°, корректная геометрия', () => {
  const ticks = tickPositions(100, 100, 84, 73)
  assert.equal(ticks.length, 12)
  assert.equal(ticks[0].minute, 0)
  assert.equal(ticks[11].minute, 55)
  for (let i = 0; i < ticks.length; i++) {
    const t = ticks[i]
    assert.equal(t.angle, i * 30)
    assert.ok(Number.isFinite(t.x1) && Number.isFinite(t.y1) && Number.isFinite(t.x2) && Number.isFinite(t.y2))
  }
  // Первый тик (0 минут) — строго над центром.
  assert.ok(Math.abs(ticks[0].x1 - 100) < 1e-6 && ticks[0].y1 < 100, 'тик 0 вверху')
})

test('sprint-dial: SprintPanel содержит data-sprint-dial, mute-тоггл и событие wv-sprint-open без data-sprint-open', () => {
  const panel = readFileSync('components/SprintPanel.tsx', 'utf8')
  assert.ok(panel.includes('data-sprint-dial'), 'маркер data-sprint-dial')
  assert.ok(panel.includes('data-sprint-mute'), 'видимый mute-тумблер в шапке')
  assert.ok(panel.includes("localStorage.setItem(MUTE_KEY"), 'персист mute')
  assert.ok(panel.includes('playTick') && panel.includes('playFinishChime'), 'WebAudio тик и финиш-чайм')
  assert.ok(panel.includes("addEventListener('wv-sprint-open'"), 'слушатель wv-sprint-open сохранён')
  assert.ok(panel.includes("removeEventListener('wv-sprint-open'"), 'cleanup wv-sprint-open')
  assert.ok(!panel.includes('data-sprint-open'), 'нет запрещённого data-sprint-open')
})
