/** Циферблат спринт-таймера — чистые функции перевода угла в минуты и тиков (№142). */

export const DIAL_MIN_MINUTES = 0
export const DIAL_MAX_MINUTES = 60
export const DIAL_SETUP_MIN_MINUTES = 5

/** Ограничение значения. */
export function clampDial(v: number, lo: number, hi: number): number {
  if (!Number.isFinite(v)) return lo
  return Math.min(hi, Math.max(lo, v))
}

/**
 * Угол ручки (градусы по часовой стрелке от верхней точки 0°) → минуты 0..60 (округлённые).
 * Нормализация по модулю 360°: -90° → 45, 450° → 15.
 */
export function angleToMinutes(angle: number): number {
  if (!Number.isFinite(angle)) return 0
  const n = ((angle % 360) + 360) % 360
  return clampDial(Math.round(n / 6), DIAL_MIN_MINUTES, DIAL_MAX_MINUTES)
}

/** Минуты 0..60 (округлённые, clamp) → угол ручки в градусах 0..360 (0° — вверх). */
export function minutesToAngle(minutes: number): number {
  const m = clampDial(Math.round(minutes), DIAL_MIN_MINUTES, DIAL_MAX_MINUTES)
  return m * 6
}

export type DialTick = {
  minute: number
  angle: number
  x1: number
  y1: number
  x2: number
  y2: number
}

/** Позиции тиков 0..55 (12 основных делений по 5 минут) вокруг центра (cx, cy). */
export function tickPositions(
  cx = 100,
  cy = 100,
  rOuter = 86,
  rInner = 74,
  stepMinutes = 5,
): DialTick[] {
  const out: DialTick[] = []
  const step = Math.max(1, stepMinutes)
  for (let m = 0; m < 60; m += step) {
    const rad = ((minutesToAngle(m) - 90) * Math.PI) / 180
    const x1 = cx + Math.cos(rad) * rInner
    const y1 = cy + Math.sin(rad) * rInner
    const x2 = cx + Math.cos(rad) * rOuter
    const y2 = cy + Math.sin(rad) * rOuter
    out.push({ minute: m, angle: minutesToAngle(m), x1, y1, x2, y2 })
  }
  return out
}
