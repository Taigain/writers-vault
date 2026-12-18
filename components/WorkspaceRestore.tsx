'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import {
  WORKSPACE_KEY,
  restoreWorkspace,
  isWorkspaceFresh,
  serializeWorkspace,
  type WorkspaceSnapshot,
} from '@/lib/workspaceSnapshot'

function readSplit(bookId: string): WorkspaceSnapshot['splitState'] {
  try {
    const raw = localStorage.getItem('wv-split:' + bookId)
    if (!raw) return null
    const p = JSON.parse(raw)
    if (!p || typeof p !== 'object') return null
    const r = p.right
    const right =
      r && typeof r === 'object' && typeof r.kind === 'string' && typeof r.id === 'string'
        ? { kind: r.kind, id: r.id }
        : null
    return {
      active: p.active === true,
      right: right as WorkspaceSnapshot['splitState'] extends { right: infer R } | null ? R : never,
      ratio: typeof p.ratio === 'number' ? p.ratio : 0.72,
    }
  } catch {
    return null
  }
}

function buildSnapshot(): WorkspaceSnapshot | null {
  const path = window.location.pathname
  const m = path.match(/^\/book\/([^/]+)/)
  if (!m || !m[1]) return null
  const bookId = m[1]
  const sp = new URLSearchParams(window.location.search)
  const num = (key: string) => {
    const n = Number(localStorage.getItem(key) || '')
    return Number.isFinite(n) && n > 0 ? n : null
  }
  return {
    bookId,
    tab: sp.get('tab') || 'chapters',
    ch: sp.get('ch') || null,
    scrollByPane: { main: 0, left: 0, right: 0 },
    splitState: readSplit(bookId),
    sprintRunningEpoch: num('wv-sprint-epoch'),
    sprintMinutes: num('wv-sprint-min'),
    sprintGoal: num('wv-sprint-goal'),
    updatedAt: Date.now(),
  }
}

/**
 * Снапшот рабочего места для восстановления после обновления/перезапуска.
 * Слушает 'wv-flush-save' (main диспатчит его перед quitAndInstall): пишет снапшот в
 * localStorage 'wv-workspace' + в userData через мост wvBridge.saveWorkspace.
 */
export default function WorkspaceRestore() {
  useEffect(() => {
    const saveNow = async () => {
      try {
        const snap = buildSnapshot()
        if (!snap) return
        const json = serializeWorkspace(snap)
        try {
          localStorage.setItem(WORKSPACE_KEY, json)
        } catch {
          /* ignore */
        }
        try {
          const bridge = (window as unknown as { wvBridge?: { saveWorkspace?: (j: string) => Promise<boolean> } }).wvBridge
          if (bridge?.saveWorkspace) await bridge.saveWorkspace(json)
        } catch {
          /* ignore */
        }
      } catch {
        /* ignore */
      }
    }
    const onFlush = () => void saveNow()
    window.addEventListener('wv-flush-save', onFlush)

    // Дебаунс 500 мс при изменениях: навигация по книге/вкладке/главе (popstate + изменение location).
    let timer: number | null = null
    let lastUrl = window.location.pathname + window.location.search
    const schedule = () => {
      if (timer) window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        const url = window.location.pathname + window.location.search
        if (url !== lastUrl) lastUrl = url
        void saveNow()
      }, 500)
    }
    const poll = window.setInterval(schedule, 1500)
    window.addEventListener('popstate', schedule)
    schedule()
    return () => {
      window.removeEventListener('wv-flush-save', onFlush)
      window.removeEventListener('popstate', schedule)
      window.clearInterval(poll)
      if (timer) window.clearTimeout(timer)
    }
  }, [])

  return null
}

export { restoreWorkspace }

/**
 * Восстановление рабочего места при старте приложения (только desktop/Electron — есть wvBridge):
 * если открыта главная `/` и есть свежий снапшот с книгой — переходим в книгу/вкладку/главу.
 * Сплит, глава и спринт восстанавливаются своими механизмами (wv-split:<bookId> / ??ch / sprint-epoch).
 */
export function WorkspaceAutoRestore() {
  const router = useRouter()
  useEffect(() => {
    const off = requestAnimationFrame(() => {
      try {
        const bridge = (window as unknown as { wvBridge?: unknown }).wvBridge
        if (!bridge) return // браузер — не трогаем главную
        if (window.location.pathname !== '/' || window.location.search !== '') return
        const raw = localStorage.getItem(WORKSPACE_KEY)
        const snap = restoreWorkspace(raw)
        if (!snap || !snap.bookId) return
        if (!isWorkspaceFresh(snap, Date.now())) return
        const sp = new URLSearchParams()
        sp.set('tab', snap.tab || 'chapters')
        if (snap.ch) sp.set('ch', snap.ch)
        router.replace(`/book/${snap.bookId}?${sp.toString()}`)
      } catch {
        /* ignore */
      }
    })
    return () => cancelAnimationFrame(off)
  }, [router])
  return null
}

