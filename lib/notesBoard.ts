/** Доска заметок (corkboard) — детерминированные хелперы цвета, поворота, пинов и сортировки (№142). */

export type NoteColor = 'pink' | 'yellow' | 'blue' | 'green'
export type PinColor = 'red' | 'teal' | 'gray'
export type NoteSortMode = 'upnext' | 'title' | 'manual'

export const NOTE_COLORS: NoteColor[] = ['pink', 'yellow', 'blue', 'green']
export const PIN_COLORS: PinColor[] = ['red', 'teal', 'gray']

/** Набор полей заметки, достаточный для сортировки/раскладки на доске. */
export type BoardNoteLike = {
  id: string
  title?: string
  order?: number
  createdAt?: string | Date | null
}

/** Детерминированный 32-бит хеш строки (FNV-1a). */
export function hashString(s: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

/** Цвет стикера: явный color ('pink'|'yellow'|'blue'|'green') или 'auto' → по хешу id. */
export function noteColor(id: string, color?: string | null): NoteColor {
  if (color && (NOTE_COLORS as string[]).includes(color)) return color as NoteColor
  return NOTE_COLORS[hashString(String(id ?? '')) % NOTE_COLORS.length]
}

/** Лёгкий поворот стикера в градусах: детерминированно в диапазоне -3..3. */
export function noteRotation(id: string): number {
  const v = (hashString('rot:' + String(id ?? '')) % 61) / 10 - 3
  return Math.round(v * 10) / 10
}

/** Цвет канцелярского пина (red | teal | gray) — детерминированно по id. */
export function pinColor(id: string): PinColor {
  return PIN_COLORS[hashString('pin:' + String(id ?? '')) % PIN_COLORS.length]
}

function toTime(c: BoardNoteLike['createdAt']): number {
  if (!c) return 0
  const t = c instanceof Date ? c.getTime() : new Date(c).getTime()
  return Number.isFinite(t) ? t : 0
}

/** Сортировка заметок доски: upnext (по дате), title (по заголовку), manual (по order). */
export function sortNotes<T extends BoardNoteLike>(notes: readonly T[], mode: NoteSortMode): T[] {
  const copy = [...notes]
  if (mode === 'title') {
    return copy.sort((a, b) => String(a.title ?? '').localeCompare(String(b.title ?? ''), 'ru', { sensitivity: 'base' }))
  }
  if (mode === 'manual') {
    return copy.sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
  }
  // upnext = по дате (стабильно при равных датах)
  return copy.sort((a, b) => toTime(a.createdAt) - toTime(b.createdAt))
}

/** Перестановка id для drag-to-reorder (возвращает новый массив id). */
export function reorderIds(ids: readonly string[], draggedId: string, targetId: string): string[] {
  if (draggedId === targetId) return [...ids]
  const from = ids.indexOf(draggedId)
  const to = ids.indexOf(targetId)
  if (from < 0 || to < 0) return [...ids]
  const next = [...ids]
  const [moved] = next.splice(from, 1)
  next.splice(to, 0, moved)
  return next
}
