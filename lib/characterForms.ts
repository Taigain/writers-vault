/**
 * Формы имени персонажа для поиска упоминаний (инверсия анализа: газеттир из карточек).
 *
 * Чистый TS без React/DOM. Источник форм — сама карточка: имя, варианты (aliases),
 * склонения (nameForms), прозвища (nicknames). Нормализация: lower + ё→е.
 */
import { forwardForms, normalizeYo } from './morph.ts'

export type CharacterFormsInput = {
  name: string
  aliases?: string | null
  nameForms?: string | null
  nicknames?: string | null
}

/** Строка comma-separated → массив очищенных непустых токенов (порядок сохраняется). */
export function parseFormsList(raw: string | null | undefined): string[] {
  if (!raw) return []
  return String(raw)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
}

/** Все поверхности карточки (без склонений): имя + варианты + прозвища. */
export function baseForms(character: CharacterFormsInput): string[] {
  const out: string[] = []
  const push = (s: string) => {
    const v = s.trim()
    if (v && !out.some((x) => normalizeYo(x) === normalizeYo(v))) out.push(v)
  }
  push(character.name ?? '')
  for (const a of parseFormsList(character.aliases)) push(a)
  for (const n of parseFormsList(character.nicknames)) push(n)
  return out
}

/**
 * Нормализованный (lower + ё→е) dedup-набор форм для газеттира/поиска:
 * name + aliases + nameForms + nicknames.
 */
export function buildFormSet(character: CharacterFormsInput): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  const add = (s: string) => {
    const n = normalizeYo(s)
    if (!n || seen.has(n)) return
    seen.add(n)
    out.push(n)
  }
  add(character.name ?? '')
  for (const a of parseFormsList(character.aliases)) add(a)
  for (const f of parseFormsList(character.nameForms)) add(f)
  for (const n of parseFormsList(character.nicknames)) add(n)
  return out
}

/**
 * Генерация склонений по name + aliases + nicknames (forwardForms): dedup (по нормализации),
 * исключая уже имеющиеся в карточке поверхности (имя/варианты/прозвища) и уже заданные склонения.
 * Несклоняемые (оканчивающиеся на гласную из INDECLINABLE) дают только сами себя → не попадают в результат.
 */
export function generateDeclensions(character: CharacterFormsInput): string[] {
  const existing = new Set<string>(buildFormSet(character))
  const seen = new Set<string>()
  const out: string[] = []
  for (const base of baseForms(character)) {
    for (const f of forwardForms(base)) {
      const n = normalizeYo(f)
      if (existing.has(n) || seen.has(n)) continue
      seen.add(n)
      out.push(f)
    }
  }
  return out
}

/** Слияние существующих склонений с новыми (dedup по нормализации, порядок: старые, затем новые). */
export function mergeForms(existingRaw: string | null | undefined, generated: string[]): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  const add = (s: string) => {
    const v = s.trim()
    const n = normalizeYo(v)
    if (!v || seen.has(n)) return
    seen.add(n)
    out.push(v)
  }
  for (const e of parseFormsList(existingRaw)) add(e)
  for (const g of generated) add(g)
  return out
}

export { normalizeYo }

export type FormMention = { start: number; end: number; form: string }

function isWordChar(ch: string): boolean {
  const c = ch.charCodeAt(0)
  return (c >= 0x30 && c <= 0x39) || (c >= 0x41 && c <= 0x5a) || (c >= 0x61 && c <= 0x7a) || (c >= 0x400 && c <= 0x4ff)
}

/**
 * Поиск упоминаний по набору форм с границами слов (кириллица/латиница/цифры).
 * Возвращает отсортированные непересекающиеся вхождения (длинные формы приоритетнее).
 */
export function findFormMentions(text: string, forms: string[]): FormMention[] {
  if (!text || forms.length === 0) return []
  const normForms = [...new Set(forms.map((f) => normalizeYo(f)).filter(Boolean))].sort((a, b) => b.length - a.length)
  const lowerText = text.toLowerCase().replace(/ё/g, 'е')
  const out: FormMention[] = []
  const taken: boolean[] = new Array(text.length).fill(false)
  for (const f of normForms) {
    let from = 0
    while (true) {
      const idx = lowerText.indexOf(f, from)
      if (idx < 0) break
      from = idx + 1
      const end = idx + f.length
      if (idx > 0 && isWordChar(text[idx - 1])) continue
      if (end < text.length && isWordChar(text[end])) continue
      let overlap = false
      for (let i = idx; i < end; i++) if (taken[i]) { overlap = true; break }
      if (overlap) continue
      for (let i = idx; i < end; i++) taken[i] = true
      out.push({ start: idx, end, form: text.slice(idx, end) })
    }
  }
  return out.sort((a, b) => a.start - b.start)
}

/** Сниппет вокруг позиции (±radius символов, схлопнутые пробелы). */
export function snippetAround(text: string, pos: number, len: number, radius = 60): string {
  const from = Math.max(0, pos - radius)
  const to = Math.min(text.length, pos + len + radius)
  return text.slice(from, to).replace(/\s+/g, ' ').trim()
}

