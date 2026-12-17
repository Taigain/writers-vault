'use client'

import { useEffect } from 'react'

/**
 * Автозапуск панели спринта при переходе из профиля (?sprint=1):
 * после монтирования страницы книги диспатчит wv-sprint-open (через rAF — после эффектов/рендера).
 */
export default function SprintAutoOpen() {
  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      try {
        window.dispatchEvent(new CustomEvent('wv-sprint-open'))
      } catch {
        /* ignore */
      }
    })
    return () => cancelAnimationFrame(raf)
  }, [])
  return null
}
