export const DEMO_KEY = 'wv-onb-demo'
export const ACTIVE_KEY = 'wv-onb-active'
export const START_EVENT = 'wv-onb-start'

export type OnbDemo = { bookId: string; chapterId: string }

/** Прочитать флаг активного тура ('1' — тур идёт, демо-книгу не трогать). */
export function isOnboardActive(): boolean {
  try {
    return localStorage.getItem(ACTIVE_KEY) === '1'
  } catch {
    return false
  }
}

/** Выставить флаг активного тура. */
export function setOnboardActive(): void {
  try {
    localStorage.setItem(ACTIVE_KEY, '1')
  } catch {
    /* ignore */
  }
}

/** Снять флаг активного тура. */
export function clearOnboardActive(): void {
  try {
    localStorage.removeItem(ACTIVE_KEY)
  } catch {
    /* ignore */
  }
}

/**
 * Sweep только когда тур не активен: активный тур владеет демо-книгой.
 * Возвращает true, если ключ демо был битым/пустым и его следует очистить.
 */
export function shouldSweepDemo(raw: string | null | undefined, active: boolean): boolean {
  if (active) return false
  return Boolean(raw)
}

/** Событие запуска обучения (диспатчат кнопки на /help и главной). */
export function dispatchOnboardStart(): void {
  try {
    window.dispatchEvent(new CustomEvent(START_EVENT))
  } catch {
    /* ignore */
  }
}

/** Сериализация демо-пары в строку для localStorage. */
export function serializeDemo(d: OnbDemo): string {
  return JSON.stringify({ bookId: d.bookId, chapterId: d.chapterId })
}

/** Восстановление демо-пары; битый JSON или неполные поля → null. */
export function restoreDemo(raw: string | null | undefined): OnbDemo | null {
  if (!raw) return null
  try {
    const v = JSON.parse(raw) as { bookId?: unknown; chapterId?: unknown }
    if (!v || typeof v.bookId !== 'string' || !v.bookId) return null
    const chapterId = typeof v.chapterId === 'string' ? v.chapterId : ''
    return { bookId: v.bookId, chapterId }
  } catch {
    return null
  }
}

/**
 * Safety-sweep: при старте тура/монтировании layout удалить остаток прерванного тура.
 * Возвращает bookId к удалению или null, если ключ пуст/битый (битый ключ просто чистится хранилищем).
 */
export function sweepDemo(raw: string | null | undefined): string | null {
  const d = restoreDemo(raw)
  return d ? d.bookId : null
}

/** Маршруты шагов тура (dep: demo-пара для шагов 3-5). */
export function stepRoute(step: number, demo: OnbDemo | null): string {
  const b = demo?.bookId ?? ''
  const c = demo?.chapterId ?? ''
  switch (step) {
    case 0:
    case 1:
      return '/'
    case 2:
      return b ? `/book/${b}?tab=chapters` : '/'
    case 3:
      return b ? `/book/${b}?tab=chapters${c ? `&ch=${c}` : ''}` : '/'
    case 4:
      return b ? `/book/${b}?tab=chapters${c ? `&ch=${c}` : ''}` : '/'
    case 5:
      return '/settings'
    case 6:
      return '/features'
    case 7:
      return '/features#pro'
    default:
      return '/'
  }
}

/** Шаги, показывающие демо-книгу (3-5 в 1-индексе: главы, редактор, экспорт). */
export function isDemoStep(step: number): boolean {
  return step === 2 || step === 3 || step === 4
}

/** Окно терпимости после собственного router.push (мс): навигация в grace — не чужая. */
export const NAV_GRACE_MS = 800

/** pathname без query и hash — для сравнения с usePathname. */
export function expectedPathname(route: string): string {
  return route.split('?')[0].split('#')[0]
}

/**
 * Чужая ли навигация: true, если pathname не равен ожидаемому маршруту шага,
 * не равен последнему собственному push и с момента push прошло больше graceMs.
 */
export function isForeignNavigation(
  pathname: string,
  expected: string,
  lastPushPathname: string | null,
  now: number,
  pushAt: number,
  graceMs: number = NAV_GRACE_MS,
): boolean {
  if (pathname === expected) return false
  if (lastPushPathname && pathname === lastPushPathname) return false
  if (now - pushAt < graceMs) return false
  return true
}
