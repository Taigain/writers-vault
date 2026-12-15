'use client'

import { createContext, useCallback, useContext, useMemo, useState } from 'react'
import type { PaneRef } from '@/lib/splitView'

export type SplitLift = {
  left: PaneRef | null
  right: PaneRef | null
  setLeft: (l: PaneRef) => void
  setRight: (r: PaneRef | null) => void
}

type SplitCtx = SplitLift & {
  /** Открыть объект во второй панели (right) с текущей главой в левой (контекст). */
  splitHere: (kind: PaneRef['kind'], id: string) => void
}

const Ctx = createContext<SplitCtx | null>(null)

/** Хук для списков: кнопка «Открыть рядом» зовёт splitHere(kind, id). Без провайдера — no-op. */
export function useSplitHere(): SplitCtx['splitHere'] {
  const ctx = useContext(Ctx)
  return ctx ? ctx.splitHere : () => {}
}

/** Поднятое состояние сплита для SplitViewHost (left/right + сеттеры). */
export function useSplitLift(): SplitLift {
  const ctx = useContext(Ctx)
  if (!ctx) return { left: null, right: null, setLeft: () => {}, setRight: () => {} }
  return { left: ctx.left, right: ctx.right, setLeft: ctx.setLeft, setRight: ctx.setRight }
}

/**
 * Провайдер поднятого состояния сплита: владеет left/right и отдаёт контекст useSplitHere.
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
  const [right, setRightState] = useState<PaneRef | null>(null)
  const [leftOverride, setLeftOverride] = useState<PaneRef | null>(null)

  const left: PaneRef | null = leftOverride ?? (currentChapterId ? { kind: 'chapter', id: currentChapterId } : null)

  const setLeft = useCallback((l: PaneRef) => setLeftOverride(l), [])
  const setRight = useCallback((r: PaneRef | null) => setRightState(r), [])

  const splitHere = useCallback((kind: PaneRef['kind'], id: string) => {
    setRightState({ kind, id })
  }, [])

  const value = useMemo<SplitCtx>(
    () => ({ left, right, setLeft, setRight, splitHere }),
    [left, right, setLeft, setRight, splitHere],
  )

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
