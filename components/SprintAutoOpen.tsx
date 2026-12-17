'use client'

import { useEffect } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'

/**
 * Автозапуск панели спринта при переходе из профиля (?sprint=1):
 * после монтирования страницы книги диспатчит wv-sprint-open (через rAF — после эффектов/рендера),
 * затем снимает параметр sprint из URL (сохраняя tab/ch), чтобы перезагрузка не открывала модалку снова.
 */
export default function SprintAutoOpen() {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      try {
        window.dispatchEvent(new CustomEvent('wv-sprint-open'))
      } catch {
        /* ignore */
      }
      // Снимаем ?sprint=1 из URL, сохраняя остальные параметры (tab, ch, q, pos, scene).
      try {
        const sp = new URLSearchParams(searchParams?.toString() ?? '')
        if (sp.has('sprint')) {
          sp.delete('sprint')
          const qs = sp.toString()
          router.replace(qs ? `${pathname}?${qs}` : pathname)
        }
      } catch {
        /* ignore */
      }
    })
    return () => cancelAnimationFrame(raf)
  }, [pathname, router, searchParams])
  return null
}

