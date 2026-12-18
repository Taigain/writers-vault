/**
 * Снапшот рабочего места (для восстановления после перезапуска/обновления).
 *
 * Чистые функции без React/DOM: сериализация/восстановление + восстановление спринта по epoch.
 * Хранится в localStorage под ключом 'wv-workspace'.
 */
import type { PaneRef } from './splitView.ts'

export const WORKSPACE_KEY = 'wv-workspace'

export type WorkspaceSnapshot = {
  bookId: string
  tab: string
  ch: string | null
  scrollByPane: { main: number; left: number; right: number }
  splitState: { active: boolean; right: PaneRef | null; ratio: number } | null
  /** Спринт: время старта (ms epoch) и длительность/цель, если шёл. */
  sprintRunningEpoch: number | null
  sprintMinutes: number | null
  sprintGoal: number | null
  updatedAt: number
}

export const defaultWorkspace = (): WorkspaceSnapshot => ({
  bookId: '',
  tab: 'chapters',
  ch: null,
  scrollByPane: { main: 0, left: 0, right: 0 },
  splitState: null,
  sprintRunningEpoch: null,
  sprintMinutes: null,
  sprintGoal: null,
  updatedAt: 0,
})

export function serializeWorkspace(s: WorkspaceSnapshot): string {
  return JSON.stringify(s)
}

const PaneKindValid = (k: unknown): k is PaneRef['kind'] =>
  k === 'chapter' || k === 'scene' || k === 'note' || k === 'character'

export function restoreWorkspace(raw: string | null): WorkspaceSnapshot | null {
  if (!raw) return null
  try {
    const p = JSON.parse(raw) as Partial<WorkspaceSnapshot>
    if (!p || typeof p !== 'object') return null
    if (typeof p.bookId !== 'string' || !p.bookId) return null
    if (typeof p.tab !== 'string' || !p.tab) return null
    const ch = typeof p.ch === 'string' && p.ch ? p.ch : null
    const sp = p.scrollByPane
    const scrollByPane = {
      main: sp && Number.isFinite(sp.main) && sp.main > 0 ? Math.round(sp.main) : 0,
      left: sp && Number.isFinite(sp.left) && sp.left > 0 ? Math.round(sp.left) : 0,
      right: sp && Number.isFinite(sp.right) && sp.right > 0 ? Math.round(sp.right) : 0,
    }
    let splitState: WorkspaceSnapshot['splitState'] = null
    if (p.splitState && typeof p.splitState === 'object') {
      const sr = p.splitState.right
      let right: PaneRef | null = null
      if (sr && typeof sr === 'object' && PaneKindValid(sr.kind) && typeof sr.id === 'string') {
        right = { kind: sr.kind, id: sr.id }
      }
      const ratio = typeof p.splitState.ratio === 'number' && Number.isFinite(p.splitState.ratio) ? p.splitState.ratio : 0.72
      splitState = { active: p.splitState.active === true, right, ratio }
    }
    const sprintRunningEpoch =
      typeof p.sprintRunningEpoch === 'number' && Number.isFinite(p.sprintRunningEpoch) ? p.sprintRunningEpoch : null
    const sprintMinutes = typeof p.sprintMinutes === 'number' && Number.isFinite(p.sprintMinutes) ? p.sprintMinutes : null
    const sprintGoal = typeof p.sprintGoal === 'number' && Number.isFinite(p.sprintGoal) ? p.sprintGoal : null
    const updatedAt = typeof p.updatedAt === 'number' && Number.isFinite(p.updatedAt) ? p.updatedAt : 0
    return {
      bookId: p.bookId,
      tab: p.tab,
      ch,
      scrollByPane,
      splitState,
      sprintRunningEpoch,
      sprintMinutes,
      sprintGoal,
      updatedAt,
    }
  } catch {
    return null
  }
}

export type SprintRestore =
  | { kind: 'none' }
  | { kind: 'running'; remainingMs: number; minutes: number; goal: number }
  | { kind: 'expired'; minutes: number; goal: number }

/** Восстановление спринта по epoch старта: идёт (remaining>0) / истёк / не было. */
export function restoreSprint(epoch: number | null, minutes: number | null, goal: number | null, now: number): SprintRestore {
  if (!epoch || !minutes || minutes <= 0) return { kind: 'none' }
  const g = goal && goal > 0 ? goal : 0
  const elapsed = now - epoch
  const total = minutes * 60000
  if (elapsed < 0 || elapsed >= total) return { kind: 'expired', minutes, goal: g }
  return { kind: 'running', remainingMs: total - elapsed, minutes, goal: g }
}

/** Свежесть снапшота: старше N часов — не восстанавливаем как «рабочее место» автоматически. */
export const WORKSPACE_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000

export function isWorkspaceFresh(s: WorkspaceSnapshot, now: number): boolean {
  if (!s.updatedAt) return true
  return now - s.updatedAt <= WORKSPACE_MAX_AGE_MS
}
