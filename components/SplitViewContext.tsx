'use client'

import { createContext, useCallback, useContext, useMemo, useState } from 'react'
import type { PaneRef } from '@/lib/splitView'

export type SplitLift = {
  left: PaneRef | null
  right: PaneRef | null
  /** Сплит включён (контент вкладки сжат влево, справа панель). */
  active: boolean
  setLeft: (l: PaneRef) => void
  setRight: (r: PaneRef | null) => void
  setActive: (a: boolean) => void
  /** Открыть/закрыть сплит целиком (кнопка тулбара). Открытие → right=null (колонка «+»). */
  toggleSplit: () => void
}

type SplitCtx = SplitLift & {
  /** Открыть объект во второй панели (right) с текущей главой в левой (контекст). */
  splitHere: (kind: PaneRef['kind'], id: string) => void
  /** Закрыть сплит целиком (× правой панели / Esc). */
  closeSplit: () => void
}

const Ctx = createContext<SplitCtx | null>(null)

/** Хук для списков: кнопка «Открыть рядом» зовёт splitHere(kind, id). Без провайдера — no-op. */
export function useSplitHere(): SplitCtx['splitHere'] {
  const ctx = useContext(Ctx)
  return ctx ? ctx.splitHere : () => {}
}

/** Поднятое состояние сплита для SplitViewHost (left/right/active + сеттеры). */
export function useSplitLift(): SplitLift {
  const ctx = useContext(Ctx)
  if (!ctx) {
    return {
      left: null,
      right: null,
      active: false,
      setLeft: () => {},
      setRight: () => {},
      setActive: () => {},
      toggleSplit: () => {},
    }
  }
  return {
    left: ctx.left,
    right: ctx.right,
    active: ctx.active,
    setLeft: ctx.setLeft,
    setRight: ctx.setRight,
    setActive: ctx.setActive,
    toggleSplit: ctx.toggleSplit,
  }
}

/**
 * Провайдер поднятого состояния сплита: владеет active/right и отдаёт контекст useSplitHere.
 * Принимает children (серверные секции) и рендерит их; SplitViewHost читает lift через useSplitLift().
 */
export function SplitViewProvider({
  currentChapterId,
  children,
}: {
  /** Текущая открытая глава (контекст левой панели). */
  currentChapterId: string | null
  children: React.ReactNode
}) {
  const [active, setActive] = useState(false)
  const [right, setRightState] = useState<PaneRef | null>(null)
  const [leftOverride, setLeftOverride] = useState<PaneRef | null>(null)

  const left: PaneRef | null = leftOverride ?? (currentChapterId ? { kind: 'chapter', id: currentChapterId } : null)

  const setLeft = useCallback((l: PaneRef) => setLeftOverride(l), [])
  const setRight = useCallback((r: PaneRef | null) => setRightState(r), [])

  const splitHere = useCallback((kind: PaneRef['kind'], id: string) => {
    setRightState({ kind, id })
    setActive(true)
  }, [])

  const closeSplit = useCallback(() => {
    setActive(false)
    setRightState(null)
  }, [])

  const toggleSplit = useCallback(() => {
    setActive((a) => !a)
    setRightState(null)
  }, [])

  const value = useMemo<SplitCtx>(
    () => ({ left, right, active, setLeft, setRight, setActive, toggleSplit, splitHere, closeSplit }),
    [left, right, active, setLeft, setRight, toggleSplit, splitHere, closeSplit],
  )

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
