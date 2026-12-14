/**
 * Модель split view (две панели в рабочей области книги).
 * Чистые функции без React: тип панели, хелперы ratio, persist/restore в localStorage.
 */

export type PaneKind = 'scene' | 'note' | 'character'

export type PaneRef = { kind: PaneKind; id: string }

export type SplitState = {
  left: PaneRef
  right: PaneRef | null
  ratio: number
}

export const MIN_RATIO = 0.2
export const MAX_RATIO = 0.8

export const clampRatio = (r: number): number => Math.min(MAX_RATIO, Math.max(MIN_RATIO, r))

/** Ключ localStorage для состояния сплита книги. */
export const splitKey = (bookId: string): string => 'wv-split:' + bookId

/** Дефолт при отсутствии/битом JSON: 50/50 без правой панели. */
export const defaultSplit = (): SplitState => ({ left: { kind: 'scene', id: '' }, right: null, ratio: 0.5 })

/** Сериализация в JSON (для localStorage). */
export function serializeSplit(s: SplitState): string {
  return JSON.stringify(s)
}

/**
 * Восстановление из JSON. Битый/несовместимый JSON → дефолт (50/50 без пары).
 * ratio приводится к диапазону clampRatio.
 */
export function restoreSplit(raw: string | null): SplitState {
  if (!raw) return defaultSplit()
  try {
    const p = JSON.parse(raw) as Partial<SplitState>
    if (!p || typeof p !== 'object') return defaultSplit()
    if (!p.left || typeof p.left.kind !== 'string' || typeof p.left.id !== 'string') return defaultSplit()
    const left: PaneRef = { kind: p.left.kind as PaneKind, id: p.left.id }
    let right: PaneRef | null = null
    if (p.right && typeof p.right.kind === 'string' && typeof p.right.id === 'string') {
      right = { kind: p.right.kind as PaneKind, id: p.right.id }
    }
    const ratio = typeof p.ratio === 'number' && Number.isFinite(p.ratio) ? clampRatio(p.ratio) : 0.5
    return { left, right, ratio }
  } catch {
    return defaultSplit()
  }
}
