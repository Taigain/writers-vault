'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { usePathname, useRouter } from 'next/navigation'
import { X } from 'lucide-react'
import { useLang } from '@/lib/useLang'
import { usePlanStatus } from '@/lib/planStatus'
import type { StrKey } from '@/lib/i18n'
import { createBook, createChapter, deleteBook, getBookExists } from '@/lib/actions'
import {
  DEMO_KEY,
  START_EVENT,
  clearOnboardActive,
  expectedPathname,
  isDemoStep,
  isForeignNavigation,
  restoreDemo,
  serializeDemo,
  setOnboardActive,
  sweepDemo,
  stepRoute,
  type OnbDemo,
} from '@/lib/onboarding'
import { cardPlacement, highlightRect, needsScroll } from '@/lib/onboardingGeometry'

const DONE_KEY = 'wv-onboard-done'

type Step = {
  /** Селекторы цели в порядке проб (primary → fallback); пусто — карточка по центру. */
  targets: string[]
  titleKey: StrKey
  textKey: StrKey
  /** Шаг премиум-тематики: скрывается, когда премиум не виден (state1). */
  pro?: boolean
  /** Шаг показывает демо-книгу (подсказка onbDemoNote). */
  demo?: boolean
}

const STEPS: Step[] = [
  { targets: ['[data-sb-books]', '[data-onb-empty]', '[data-onb-create]'], titleKey: 'onbStep1', textKey: 'onbStep1' },
  { targets: ['[data-onb-create]'], titleKey: 'onbStep2', textKey: 'onbStep2' },
  {
    targets: ['[data-chapter-row]', '[data-wv-editor]', '[data-onb-export]'],
    titleKey: 'onbStep3',
    textKey: 'onbStep3',
    demo: true,
  },
  { targets: ['[data-wv-editor]'], titleKey: 'onbStep4', textKey: 'onbStep4', demo: true },
  { targets: ['[data-onb-export]'], titleKey: 'onbStep5', textKey: 'onbStep5', demo: true },
  { targets: ['[data-lic-section]', '[data-sb-settings]'], titleKey: 'onbStep6', textKey: 'onbStep6' },
  { targets: ['[data-features-base]', '[data-sb-features]'], titleKey: 'onbStep7', textKey: 'onbStep7' },
  { targets: ['[data-features-pro]', '[data-sb-features]'], titleKey: 'onbStep8', textKey: 'onbStep8', pro: true },
]

/** Первый видимый элемент из списка селекторов (скрытые/нулевые пропускаются). */
function resolveTarget(targets: string[]): HTMLElement | null {
  for (const sel of targets) {
    const el = document.querySelector(sel) as HTMLElement | null
    if (!el) continue
    const r = el.getBoundingClientRect()
    if (r.width <= 0 || r.height <= 0) continue
    return el
  }
  return null
}

type Box = { top: number; left: number; width: number; height: number } | null

function readDemo(): OnbDemo | null {
  try {
    return restoreDemo(localStorage.getItem(DEMO_KEY))
  } catch {
    return null
  }
}

function clearDemoKey(): void {
  try {
    localStorage.removeItem(DEMO_KEY)
  } catch {
    /* ignore */
  }
}

export default function OnboardingTour() {
  const { t } = useLang()
  const plan = usePlanStatus()
  const router = useRouter()
  const pathname = usePathname()
  // Инициализация из localStorage в ленивом инициализаторе: без setState в эффекте
  // и без рассинхрона SSR (на сервере localStorage нет — вернётся false).
  const [running, setRunning] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false
    try {
      return localStorage.getItem(DONE_KEY) !== '1'
    } catch {
      return false
    }
  })
  const [idx, setIdx] = useState(0)
  const [box, setBox] = useState<Box>(null)
  const [demo, setDemo] = useState<OnbDemo | null>(() => (typeof window === 'undefined' ? null : readDemo()))
  const [navHint, setNavHint] = useState(false)
  const [failNote, setFailNote] = useState(false)
  // Последний маршрут, инициированный туром, и момент push (для grace-окна).
  const lastPushRef = useRef<string | null>(null)
  const pushAtRef = useRef<number>(0)

  const steps = useMemo(() => STEPS.filter((s) => !(s.pro && plan.view === 'hidden')), [plan.view])

  /** Зачистка демо-книги: удалить из БД и очистить ключ. */
  const cleanupDemo = useCallback(async (bookId?: string) => {
    let bid = bookId
    if (!bid) {
      try {
        bid = sweepDemo(localStorage.getItem(DEMO_KEY)) ?? undefined
      } catch {
        bid = undefined
      }
    }
    if (bid) {
      try {
        await deleteBook(bid)
      } catch {
        /* книга уже удалена */
      }
    }
    clearDemoKey()
  }, [])

  /** Полная остановка тура: флаги снимаются, демо удаляется. */
  const stop = useCallback(
    (opts: { goHome?: boolean } = {}) => {
      const { goHome = true } = opts
      try {
        localStorage.setItem(DONE_KEY, '1')
      } catch {
        /* ignore */
      }
      clearOnboardActive()
      setRunning(false)
      setIdx(0)
      setBox(null)
      setNavHint(false)
      lastPushRef.current = null
      pushAtRef.current = 0
      setDemo(null)
      void cleanupDemo(undefined)
      if (goHome) router.push('/')
    },
    [cleanupDemo, router],
  )

  const finish = useCallback(() => stop({ goHome: true }), [stop])
  const cancel = useCallback(() => stop({ goHome: false }), [stop])

  // Запуск событием 'wv-onb-start' (кнопки обучения на /help и главной).
  useEffect(() => {
    const onStart = () => {
      try {
        localStorage.removeItem(DONE_KEY)
      } catch {
        /* ignore */
      }
      setOnboardActive()
      setFailNote(false)
      setIdx(0)
      setBox(null)
      setNavHint(false)
      setRunning(true)
    }
    window.addEventListener(START_EVENT, onStart)
    return () => window.removeEventListener(START_EVENT, onStart)
  }, [])

  // Флаг активного тура: ставим синхронно при старте, снимаем при остановке.
  useEffect(() => {
    if (!running) {
      clearOnboardActive()
      return
    }
    setOnboardActive()
  }, [running])

  /** Создать демо-книгу с главой; при успехе — записать ключ и вернуть пару. */
  const makeDemo = useCallback(async (): Promise<OnbDemo | null> => {
    try {
      const fd = new FormData()
      fd.set('title', t('onbDemoBook'))
      const res = await createBook(fd)
      const bookId = res && res.ok ? res.bookId : null
      if (!bookId) return null
      const chapterId = await createChapter(bookId, 1)
      const d: OnbDemo = { bookId, chapterId }
      try {
        localStorage.setItem(DEMO_KEY, serializeDemo(d))
      } catch {
        /* ignore */
      }
      return d
    } catch {
      return null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Старт тура: если демо-пары нет — safety-sweep остатка прошлого тура и создание демо-книги с главой.
  useEffect(() => {
    if (!running) return
    let cancelled = false
    ;(async () => {
      try {
        const raw = localStorage.getItem(DEMO_KEY)
        const stale = sweepDemo(raw)
        if (stale && (!demo || stale !== demo.bookId)) {
          try {
            await deleteBook(stale)
          } catch {
            /* уже удалена */
          }
        }
        if (raw && !stale) clearDemoKey()
      } catch {
        /* ignore */
      }
      if (demo) return
      const d = await makeDemo()
      if (cancelled) return
      if (d) setDemo(d)
    })()
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running])

  // Навигация при смене шага: router.push на маршрут шага.
  useEffect(() => {
    if (!running) return
    const target = stepRoute(idx, demo)
    lastPushRef.current = expectedPathname(target)
    pushAtRef.current = Date.now()
    router.push(target)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, idx, demo])

  // Отмена тура при чужой навигации: pathname не совпадает с маршрутом шага,
  // не совпадает с последним собственным push и прошло больше grace-окна.
  useEffect(() => {
    if (!running) return
    const expected = expectedPathname(stepRoute(idx, demo))
    if (!isForeignNavigation(pathname, expected, lastPushRef.current, Date.now(), pushAtRef.current)) return
    queueMicrotask(() => cancel())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname, running, idx])

  // Self-heal демо-книги на шагах 3-5: если книги нет в БД — пересоздать;
  // если не удалось — отменить тур и показать карточку onbFailNote.
  useEffect(() => {
    if (!running) return
    if (!isDemoStep(idx)) return
    if (!demo?.bookId) return
    let cancelled = false
    ;(async () => {
      try {
        const exists = await getBookExists(demo.bookId)
        if (cancelled || exists) return
        const d = await makeDemo()
        if (cancelled) return
        if (d) {
          setDemo(d)
        } else {
          setFailNote(true)
          queueMicrotask(() => cancel())
        }
      } catch {
        /* ignore: следующая проверка/отмена */
      }
    })()
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, idx, demo?.bookId])

  // Геометрия цели: resolveTarget (реестр с fallback), scrollIntoView, rAF-retry до 2 с,
  // пересчёт на resize/scroll (rAF-throttle). На resize пересчитываем highlightRect/cardPlacement.
  useEffect(() => {
    if (!running) return
    const step = steps[idx]
    let raf = 0
    let stopped = false
    let started = 0
    let scrolled = false
    const vp = () => ({ width: window.innerWidth, height: window.innerHeight })

    const measure = () => {
      if (stopped) return
      if (!step || step.targets.length === 0 || (step.demo && !demo)) {
        setBox(null)
        setNavHint(false)
        return
      }
      const el = resolveTarget(step.targets)
      if (el) {
        const raw = el.getBoundingClientRect()
        if (!scrolled && needsScroll({ left: raw.left, top: raw.top, width: raw.width, height: raw.height }, vp())) {
          scrolled = true
          el.scrollIntoView({ block: 'center', behavior: 'instant' as ScrollBehavior })
        }
        const hl = highlightRect({ left: raw.left, top: raw.top, width: raw.width, height: raw.height }, vp())
        setBox(hl)
        setNavHint(false)
        return
      }
      setBox(null)
      setNavHint(true)
    }

    const tick = (now: number) => {
      if (stopped) return
      if (!started) started = now
      measure()
      if (now - started > 2000) return
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)

    let throttle = 0
    const onMove = () => {
      if (throttle) return
      throttle = requestAnimationFrame(() => {
        throttle = 0
        measure()
      })
    }
    window.addEventListener('resize', onMove)
    window.addEventListener('scroll', onMove, true)
    return () => {
      stopped = true
      cancelAnimationFrame(raf)
      if (throttle) cancelAnimationFrame(throttle)
      window.removeEventListener('resize', onMove)
      window.removeEventListener('scroll', onMove, true)
    }
  }, [running, idx, steps, demo])
  // Esc — пропустить обучение.
  useEffect(() => {
    if (!running) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') finish()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [running, finish])

  if (!running) {
    if (!failNote) return null
    return createPortal(
      <div data-onb-fail="1">
        <div className="fixed inset-0" style={{ background: 'rgba(20,17,14,.55)', zIndex: 499 }} />
        <div
          className="card p-5 flex flex-col gap-3"
          style={{
            position: 'fixed',
            top: '50%',
            left: '50%',
            transform: 'translate(-50%, -50%)',
            width: 320,
            zIndex: 501,
          }}
        >
          <div className="text-sm" style={{ color: 'var(--soft)' }}>
            {t('onbFailNote')}
          </div>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => {
                setFailNote(false)
                router.push('/')
              }}
            >
              {t('bookMissingBack')}
            </button>
          </div>
        </div>
      </div>,
      document.body,
    )
  }
  const step = steps[idx]
  if (!step) return null

  const [title, text] = t(step.titleKey).split('|')
  const isLast = idx >= steps.length - 1

  const cardSize = { width: 320, height: 180 }
  const cardPos = box
    ? cardPlacement(box, cardSize, { width: window.innerWidth, height: window.innerHeight })
    : null
  const cardStyle: React.CSSProperties = cardPos
    ? {
        position: 'fixed',
        top: cardPos.top,
        left: cardPos.left,
        width: cardSize.width,
        zIndex: 501,
      }
    : {
        position: 'fixed',
        top: '50%',
        left: '50%',
        transform: 'translate(-50%, -50%)',
        width: cardSize.width,
        zIndex: 501,
      }

  return createPortal(
    <div data-onb-tour="1">
      <div
        className="fixed inset-0"
        style={{ background: 'rgba(20,17,14,.55)', zIndex: 499 }}
        onClick={finish}
      />
      {box && (
        <div
          style={{
            position: 'fixed',
            top: box.top,
            left: box.left,
            width: box.width,
            height: box.height,
            border: '2px solid var(--gold)',
            borderRadius: 10,
            boxShadow: '0 0 0 9999px rgba(20,17,14,.55)',
            pointerEvents: 'none',
            zIndex: 500,
          }}
          data-onb-target="1"
        />
      )}
      <div className="card p-5 flex flex-col gap-3" style={cardStyle} data-onb-card="1">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs" style={{ color: 'var(--soft)' }}>{idx + 1} / {steps.length}</span>
          <button type="button" className="mini-btn" onClick={finish} aria-label="close">
            <X size={14} />
          </button>
        </div>
        <div className="text-base font-bold">{title}</div>
        <div className="text-sm" style={{ color: 'var(--soft)' }}>{text}</div>
        {step.demo && demo && (
          <div className="text-xs" style={{ color: 'var(--soft)' }} data-onb-demo-note="1">
            {t('onbDemoNote')}
          </div>
        )}
        {navHint && (
          <div className="text-xs" style={{ color: 'var(--gold)' }} data-onb-nav-hint="1">
            {t('onbNavHint')}
          </div>
        )}
        <div className="flex items-center justify-end gap-2">
          <button type="button" className="text-xs underline" style={{ background: 'none', border: 'none', color: 'var(--soft)' }} onClick={finish}>
            {t('onbSkip')}
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => (isLast ? finish() : setIdx((i) => i + 1))}
            data-onb-next="1"
          >
            {isLast ? t('onbDone') : t('onbNext')}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}

