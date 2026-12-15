'use client'

import { useEffect } from 'react'
import { deleteBook } from '@/lib/actions'
import { DEMO_KEY, sweepDemo } from '@/lib/onboarding'

/**
 * Safety-sweep остаточной демо-книги онбординга при монтировании layout.
 * Если тур был прерван (перезагрузка/закрытие окна), ключ wv-onb-demo хранит
 * id демо-книги — удаляем её и чистим ключ. Свои книги не трогаются.
 */
export default function OnboardSweep() {
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const raw = localStorage.getItem(DEMO_KEY)
        if (!raw) return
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
        if (!cancelled) {
          try {
            localStorage.removeItem(DEMO_KEY)
          } catch {
            /* ignore */
          }
        }
      } catch {
        /* ignore */
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])
  return null
}
