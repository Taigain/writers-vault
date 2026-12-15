'use client'

import { useEffect } from 'react'
import { deleteBook } from '@/lib/actions'
import { DEMO_KEY, isOnboardActive, shouldSweepDemo, sweepDemo } from '@/lib/onboarding'

/**
 * Safety-sweep остаточной демо-книги онбординга при монтировании layout.
 * Если тур был прерван (перезагрузка/закрытие окна), ключ wv-onb-demo хранит
 * id демо-книги — удаляем её и чистим ключ. Активный тур (флаг wv-onb-active)
 * владеет демо-книгой и не трогается. Свои книги не затрагиваются.
 */
export function sweepOnce(): Promise<void> {
  return (async () => {
    try {
      const raw = localStorage.getItem(DEMO_KEY)
      const active = isOnboardActive()
      if (!shouldSweepDemo(raw, active)) return
      const bookId = sweepDemo(raw)
      if (!bookId) {
        localStorage.removeItem(DEMO_KEY)
        return
      }
      try {
        await deleteBook(bookId)
      } catch {
        /* книга уже удалена */
      }
      localStorage.removeItem(DEMO_KEY)
    } catch {
      /* ignore */
    }
  })()
}

export default function OnboardSweep() {
  useEffect(() => {
    void sweepOnce()
  }, [])
  return null
}
