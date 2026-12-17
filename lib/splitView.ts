/**
 * Модель split view (две панели в рабочей области книги).
 * Чистые функции без React: тип панели, хелперы ratio, persist/restore в localStorage.
 */

export type PaneKind = 'chapter' | 'scene' | 'note' | 'character'

export type PaneRef = { kind: PaneKind; id: string }

export type SplitState = {
  /** Сплит включён (контент вкладки сжат влево, справа панель). */
  active: boolean
  left: PaneRef
  right: PaneRef | null
  ratio: number
}

export const MIN_RATIO = 0.2
export const MAX_RATIO = 0.8
export const DEFAULT_RATIO = 0.72

export const clampRatio = (r: number): number => Math.min(MAX_RATIO, Math.max(MIN_RATIO, r))

/** Ключ localStorage для состояния сплита книги. */
export const splitKey = (bookId: string): string => 'wv-split:' + bookId

/** Дефолт при отсутствии/битом JSON: сплит выключен, узкая правая панель (0.72), без пары. */
export const defaultSplit = (): SplitState => ({
  active: false,
  left: { kind: 'chapter', id: '' },
  right: null,
  ratio: DEFAULT_RATIO,
})

/** Сериализация в JSON (для localStorage). */
export function serializeSplit(s: SplitState): string {
  return JSON.stringify(s)
}

const KINDS: PaneKind[] = ['chapter', 'scene', 'note', 'character']

/** Порог реальной ширины контейнера сплита: >=900 — две панели в ряд, иначе вкладки. */
export const SPLIT_ROW_MIN = 900

/** Режим отображения сплита по реальной ширине контейнера. */
export function modeForWidth(width: number): 'row' | 'tabs' {
  return width >= SPLIT_ROW_MIN ? 'row' : 'tabs'
}

/**
 * Восстановление из JSON. Битый/несовместимый JSON → дефолт (0.72 без пары, active=false).
 * Старые сохранения без `active` → active=false; старые пары без 'chapter' валидны;
 * неизвестный kind → дефолт. ratio приводится к диапазону clampRatio.
 */
export function restoreSplit(raw: string | null): SplitState {
  if (!raw) return defaultSplit()
  try {
    const p = JSON.parse(raw) as Partial<SplitState>
    if (!p || typeof p !== 'object') return defaultSplit()
    if (!p.left || typeof p.left.kind !== 'string' || typeof p.left.id !== 'string') return defaultSplit()
    if (!KINDS.includes(p.left.kind as PaneKind)) return defaultSplit()
    const left: PaneRef = { kind: p.left.kind as PaneKind, id: p.left.id }
    let right: PaneRef | null = null
    if (p.right && typeof p.right.kind === 'string' && typeof p.right.id === 'string') {
      if (KINDS.includes(p.right.kind as PaneKind)) {
        right = { kind: p.right.kind as PaneKind, id: p.right.id }
      }
    }
    const ratio = typeof p.ratio === 'number' && Number.isFinite(p.ratio) ? clampRatio(p.ratio) : DEFAULT_RATIO
    const active = p.active === true
    return { active, left, right, ratio }
  } catch {
    return defaultSplit()
  }
}
