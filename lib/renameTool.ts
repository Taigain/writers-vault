/**
 * Массовое переименование сущности (персонаж/локация) по книге — чистое ядро без Prisma/DOM.
 * - buildRenamePairs: падежные формы через forwardForms (по индексам падежей) + варианты регистра;
 * - applyRenameToText: замена по границам слов в один проход (longest-first, без каскадных порч) с сохранением регистра;
 * - scanBookOccurrences: группировка вхождений {scope, id, field, count, samples}.
 */
import { forwardForms, normalizeYo } from './morph.ts'

export type RenamePair = { from: string; to: string }

export type RenameScope = 'chapters' | 'characters' | 'locations' | 'notes' | 'scenes' | 'timeline' | 'lore'

export const RENAME_SCOPES: RenameScope[] = [
  'chapters',
  'characters',
  'locations',
  'notes',
  'scenes',
  'timeline',
  'lore',
]

/** Поля, в которых ищем и заменяем имя. Служебные enum-поля (type/role) не трогаем. */
export const RENAME_FIELDS: Record<RenameScope, string[]> = {
  chapters: ['title', 'content', 'actName'],
  characters: [
    'name', 'bio', 'appearance', 'personality', 'decisions', 'arc', 'goal', 'conflict',
    'trauma', 'obsession', 'strengths', 'weaknesses', 'archetype', 'country', 'race',
    'clothing', 'voice', 'aliases', 'nameForms', 'nicknames',
  ],
  locations: ['name', 'desc'],
  notes: ['title', 'text', 'body'],
  scenes: ['title'],
  timeline: ['description', 'summary', 'tag'],
  lore: ['text', 'tags'],
}

export interface RenameOccurrenceGroup {
  scope: RenameScope
  id: string
  field: string
  count: number
  samples: string[]
}

export interface RenameScanInput {
  chapters?: Record<string, unknown>[]
  characters?: Record<string, unknown>[]
  locations?: Record<string, unknown>[]
  notes?: Record<string, unknown>[]
  scenes?: Record<string, unknown>[]
  timeline?: Record<string, unknown>[]
  timelineEvents?: Record<string, unknown>[]
  lore?: Record<string, unknown>[]
  loreEntries?: Record<string, unknown>[]
}

const LETTER_RE = /[\p{L}]/u

const capWord = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s)
const upperAll = (s: string) => s.toUpperCase()
const lowerAll = (s: string) => s.toLowerCase()

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** Паттерн регистра найденного в тексте слова → применяется к замене. */
function applyCasePattern(match: string, replacement: string): string {
  const letters = match.replace(/[^\p{L}]/gu, '')
  if (letters && letters === letters.toUpperCase()) return upperAll(replacement)
  const first = match.match(LETTER_RE)?.[0]
  if (first && first === first.toUpperCase() && first !== first.toLowerCase()) {
    return capWord(replacement)
  }
  return lowerAll(replacement)
}

export interface RenameTextResult {
  text: string
  count: number
  samples: string[]
}
/**
 * Пары замен oldName → newName: forwardForms(old)+[old] → forwardForms(new)+[new] по индексам падежей,
 * варианты регистра (Cap/lower/UPPER) и точный винительный для -я; longest-first, без пересечений from.
 * Пустые или равные имена → [].
 */
export function buildRenamePairs(oldName: string, newName: string): RenamePair[] {
  const o = (oldName ?? '').trim()
  const n = (newName ?? '').trim()
  if (!o || !n || o === n) return []

  const oldArr = Array.from(new Set([...forwardForms(o), o]))
  const newArr = Array.from(new Set([...forwardForms(n), n]))

  const mapByNorm = new Map<string, string>()
  const addCandidate = (fromRaw: string, toRaw: string) => {
    const f = (fromRaw ?? '').trim()
    const t = (toRaw ?? '').trim()
    if (!f || !t) return
    const key = normalizeYo(f)
    if (!mapByNorm.has(key)) mapByNorm.set(key, t)
  }

  addCandidate(o, n)
  addCandidate(capWord(o), capWord(n))
  addCandidate(lowerAll(o), lowerAll(n))

  const len = Math.min(oldArr.length, newArr.length)
  for (let i = 0; i < len; i++) addCandidate(oldArr[i], newArr[i])

  // Винительный падеж женского -я («Марию») — если при разной длине форм не попал на свой индекс.
  if (normalizeYo(o).endsWith('я')) {
    const accNew = newArr.find((x) => /у$/.test(normalizeYo(x)) && normalizeYo(x) !== normalizeYo(n))
    if (accNew) {
      for (const f of oldArr) if (/ю$/.test(normalizeYo(f))) addCandidate(f, accNew)
    }
  }

  const rows: RenamePair[] = []
  const seenExact = new Set<string>()
  for (const [normFrom, targetRaw] of mapByNorm.entries()) {
    const target = capWord(targetRaw)
    const srcCap = capWord(normFrom)
    const variants: RenamePair[] = [
      { from: srcCap, to: target },
      { from: lowerAll(srcCap), to: lowerAll(target) },
      { from: upperAll(srcCap), to: upperAll(target) },
    ]
    for (const v of variants) {
      if (v.from === v.to || seenExact.has(v.from)) continue
      seenExact.add(v.from)
      rows.push(v)
    }
  }

  rows.sort((a, b) => b.from.length - a.from.length || (a.from < b.from ? -1 : a.from > b.from ? 1 : 0))
  return rows
}

function compileRenameRegex(pairs: RenamePair[]): { re: RegExp; mapByNorm: Map<string, string> } | null {
  const mapByNorm = new Map<string, string>()
  for (const p of pairs ?? []) {
    if (!p || typeof p.from !== 'string' || !p.from.trim()) continue
    const key = normalizeYo(p.from.trim())
    // Эталонный target хранится в естественном Cap-виде («Петром»), а регистр выставляет applyCasePattern(match).
    if (!mapByNorm.has(key)) {
      const t = p.to.trim()
      mapByNorm.set(key, t.charAt(0).toUpperCase() + t.slice(1).toLowerCase())
    }
  }
  if (mapByNorm.size === 0) return null
  const keys = [...mapByNorm.keys()].sort((a, b) => b.length - a.length || (a < b ? -1 : a > b ? 1 : 0))
  const alt = keys.map((k) => escapeRegExp(k).replace(/е/g, '[её]')).join('|')
  const re = new RegExp(`(?<![\\p{L}\\p{N}_])(${alt})(?![\\p{L}\\p{N}_])`, 'giu')
  return { re, mapByNorm }
}

function replaceInternal(text: string, re: RegExp, mapByNorm: Map<string, string>, collectSamples: boolean): RenameTextResult {
  let count = 0
  const samples: string[] = []
  const next = text.replace(re, (match: string, offset: number) => {
    count++
    if (collectSamples && samples.length < 3) {
      const before = text.slice(Math.max(0, offset - 32), offset)
      const after = text.slice(offset + match.length, Math.min(text.length, offset + match.length + 32))
      samples.push(`…${before}${match}${after}…`)
    }
    return applyCasePattern(match, mapByNorm.get(normalizeYo(match)) ?? match)
  })
  return { text: next, count, samples }
}

/** Замена вхождений в тексте по границам слов с сохранением регистр-паттерна матча (Cap/lower/UPPER). */
export function applyRenameToText(text: string, pairs: RenamePair[]): string {
  if (typeof text !== 'string' || !text || !pairs?.length) return text
  const compiled = compileRenameRegex(pairs)
  if (!compiled) return text
  return replaceInternal(text, compiled.re, compiled.mapByNorm, false).text
}

export function scanFieldsForScope(scope: RenameScope): string[] {
  if (scope === 'notes') return ['title', 'text']
  return RENAME_FIELDS[scope]
}

/** Группировка вхождений {scope, id, field, count, samples[3]} (только count > 0), детерминированно. */
export function scanBookOccurrences(bookData: RenameScanInput, pairs: RenamePair[]): RenameOccurrenceGroup[] {
  const compiled = compileRenameRegex(pairs)
  if (!compiled || !bookData) return []
  const out: RenameOccurrenceGroup[] = []
  const sources: { scope: RenameScope; rows: Record<string, unknown>[] }[] = [
    { scope: 'chapters', rows: bookData.chapters ?? [] },
    { scope: 'characters', rows: bookData.characters ?? [] },
    { scope: 'locations', rows: bookData.locations ?? [] },
    { scope: 'notes', rows: bookData.notes ?? [] },
    { scope: 'scenes', rows: bookData.scenes ?? [] },
    { scope: 'timeline', rows: bookData.timeline ?? bookData.timelineEvents ?? [] },
    { scope: 'lore', rows: bookData.lore ?? bookData.loreEntries ?? [] },
  ]
  for (const { scope, rows } of sources) {
    const fields = scanFieldsForScope(scope)
    for (const row of rows) {
      const id = String(row.id ?? '')
      if (!id) continue
      for (const field of fields) {
        const val = row[field]
        if (typeof val !== 'string' || !val) continue
        const res = replaceInternal(val, compiled.re, compiled.mapByNorm, true)
        if (res.count > 0) out.push({ scope, id, field, count: res.count, samples: res.samples.slice(0, 3) })
      }
    }
  }
  out.sort((a, b) => {
    const sa = RENAME_SCOPES.indexOf(a.scope)
    const sb = RENAME_SCOPES.indexOf(b.scope)
    return sa !== sb ? sa - sb : a.id !== b.id ? (a.id < b.id ? -1 : 1) : a.field < b.field ? -1 : a.field > b.field ? 1 : 0
  })
  return out
}
