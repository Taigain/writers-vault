/** Пресеты длительности спринта (минуты). */
export const SPRINT_PRESETS = [15, 25, 45] as const

/** Допустимый диапазон своей длительности (минуты). */
export const SPRINT_MIN = 5
export const SPRINT_MAX = 120

/** Валидация минут спринта: пресет или custom 5..120. Возвращает null для невалидных. */
export function validateMinutes(min: number): number | null {
  if (!Number.isFinite(min)) return null
  const m = Math.round(min)
  if (m < SPRINT_MIN || m > SPRINT_MAX) return null
  return m
}

/** Дельта слов за спринт: отрицательная при правках (удалении) обнуляется до 0. */
export function sprintWordDelta(before: number, after: number): number {
  return Math.max(0, Math.round(after) - Math.round(before))
}

/** Скорость письма, слов в минуту (0 при нулевом времени). */
export function paceWpm(words: number, elapsedMs: number): number {
  if (elapsedMs <= 0) return 0
  const mins = elapsedMs / 60000
  return Math.round(words / mins)
}

/** Достигнута ли цель по словам (цель <= 0 считается достигнутой при 0 слов). */
export function goalMet(words: number, goal: number): boolean {
  if (goal <= 0) return true
  return words >= goal
}

/** Формат времени mm:ss (например, 25:00 или 09:05). */
export function formatMmSs(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds))
  const mm = Math.floor(s / 60)
  const ss = s % 60
  return String(mm).padStart(2, '0') + ':' + String(ss).padStart(2, '0')
}
