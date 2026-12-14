/**
 * Локальный анализ текста без ИИ и без сети.
 *
 * Слои:
 *  - morph: правила русских падежных форм (муж/жен/несклоняемые);
 *  - gazetteer: сущности книги (персонажи, места) с формами и алиасами;
 *  - tokenize/match: токенизация с границами слов и поиск сущностей;
 *  - counters: счётчики по главам/сценам, первое/последнее появление, со-встречаемость;
 *  - candidates: capitalized-токены вне газеттира;
 *  - templates: предложения по карточке (возраст, родство, место, роль, внешность, событие).
 */

export type EntityType = 'character' | 'location'

export type GazEntity = {
  id: string
  type: EntityType
  name: string
  aliases: string[]
}

export type Token = { text: string; start: number; end: number }

export type Mention = { entityId: string; type: EntityType; start: number; end: number; form: string }

export type Counters = {
  total: number
  byChapter: Record<string, number>
  byScene: Record<string, number>
  first: { chapterId: string; offset: number } | null
  last: { chapterId: string; offset: number } | null
}

export type CoOccurrence = { a: string; b: string; count: number }

export type Candidate = { text: string; count: number; firstOffset: number }

export type TemplateHit = {
  kind: 'age' | 'kinship' | 'place' | 'role' | 'appearance' | 'event'
  field: string
  value: string
  snippet: string
  offset: number
}

const FEMALE_ENDINGS = ['а', 'я', 'ия', 'ья']
const INDECLINABLE = ['о', 'е', 'и', 'у', 'ю', 'э', 'ы']

/**
 * Падежные формы имени.
 * Мужские на согласный: +а/+я, +у/+ю, +ом/+ем, +е.
 * Женские на -а/-я: -а→-ы/-и, -а→-е, -а→-у, -а→-ой/-ей.
 * Несклоняемые на гласную (о/е/и/у/ю/э/ы): без изменений.
 */
export function nameForms(name: string): string[] {
  const n = name.trim()
  if (!n) return []
  const lower = n.toLowerCase()
  const out = new Set<string>([n])
  const last = lower.slice(-1)
  if (INDECLINABLE.includes(last)) return [...out]
  const isFemale = FEMALE_ENDINGS.some((e) => lower.endsWith(e))
  if (isFemale) {
    const stem = n.slice(0, -1)
    const soft = lower.endsWith('я')
    out.add(stem + (soft ? 'и' : 'ы'))
    out.add(stem + 'е')
    out.add(stem + 'у')
    out.add(stem + (soft ? 'ей' : 'ой'))
    return [...out]
  }
  out.add(n + 'а')
  out.add(n + 'я')
  out.add(n + 'у')
  out.add(n + 'ю')
  out.add(n + 'ом')
  out.add(n + 'ем')
  out.add(n + 'е')
  return [...out]
}

/** Кириллица, латиница или цифра — символ слова. */
function isLetter(ch: string): boolean {
  const c = ch.charCodeAt(0)
  return (c >= 0x30 && c <= 0x39) || (c >= 0x41 && c <= 0x5a) || (c >= 0x61 && c <= 0x7a) || (c >= 0x400 && c <= 0x4ff)
}

/** Токенизация: слова из букв и дефисов внутри слова. */
export function tokenize(text: string): Token[] {
  const out: Token[] = []
  let i = 0
  while (i < text.length) {
    if (!isLetter(text[i])) {
      i += 1
      continue
    }
    const start = i
    while (i < text.length && (isLetter(text[i]) || (text[i] === '-' && isLetter(text[i + 1] ?? '')))) i += 1
    out.push({ text: text.slice(start, i), start, end: i })
  }
  return out
}

/** Сборка газеттира: имя + алиасы + морф-формы. */
export function buildGazetteer(entities: GazEntity[]): Map<string, { entityId: string; type: EntityType }> {
  const map = new Map<string, { entityId: string; type: EntityType }>()
  for (const e of entities) {
    const bases = [e.name, ...e.aliases.map((a) => a.trim()).filter(Boolean)]
    for (const b of bases) {
      for (const f of nameForms(b)) map.set(f.toLowerCase(), { entityId: e.id, type: e.type })
    }
  }
  return map
}

/** Поиск упоминаний сущностей в тексте. */
export function findMentions(
  text: string,
  gazetteer: Map<string, { entityId: string; type: EntityType }>,
): Mention[] {
  const out: Mention[] = []
  for (const tok of tokenize(text)) {
    const hit = gazetteer.get(tok.text.toLowerCase())
    if (hit) out.push({ entityId: hit.entityId, type: hit.type, start: tok.start, end: tok.end, form: tok.text })
  }
  return out
}

/** Счётчики упоминаний по главам и сценам. */
export function countMentions(
  entityId: string,
  chapters: { id: string; content: string }[],
  gazetteer: Map<string, { entityId: string; type: EntityType }>,
  scenesOf: (content: string) => { key: string; start: number; end: number }[] = () => [],
): Counters {
  const byChapter: Record<string, number> = {}
  const byScene: Record<string, number> = {}
  let total = 0
  let first: Counters['first'] = null
  let last: Counters['last'] = null
  for (const ch of chapters) {
    const mentions = findMentions(ch.content, gazetteer).filter((m) => m.entityId === entityId)
    if (mentions.length === 0) continue
    byChapter[ch.id] = mentions.length
    total += mentions.length
    if (!first) first = { chapterId: ch.id, offset: mentions[0].start }
    last = { chapterId: ch.id, offset: mentions[mentions.length - 1].start }
    for (const sc of scenesOf(ch.content)) {
      const inScene = mentions.filter((m) => m.start >= sc.start && m.start < sc.end).length
      if (inScene > 0) byScene[sc.key] = (byScene[sc.key] ?? 0) + inScene
    }
  }
  return { total, byChapter, byScene, first, last }
}

/** Со-встречаемость пар сущностей в пределах одной сцены. */
export function coOccurrence(
  scenes: { key: string; text: string }[],
  gazetteer: Map<string, { entityId: string; type: EntityType }>,
): CoOccurrence[] {
  const pairs = new Map<string, CoOccurrence>()
  for (const sc of scenes) {
    const ids = [...new Set(findMentions(sc.text, gazetteer).map((m) => m.entityId))]
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        const [a, b] = ids[i] < ids[j] ? [ids[i], ids[j]] : [ids[j], ids[i]]
        const key = a + '|' + b
        const cur = pairs.get(key)
        if (cur) cur.count += 1
        else pairs.set(key, { a, b, count: 1 })
      }
    }
  }
  return [...pairs.values()].sort((x, y) => y.count - x.count)
}

/** Стоп-лист кандидатов: служебные и частые слова, в т.ч. начинающие предложение. */
export const CANDIDATE_STOP = new Set(
  [
    'но', 'а', 'и', 'он', 'она', 'они', 'оно', 'это', 'этот', 'эта', 'эти', 'тот', 'та', 'те',
    'когда', 'потом', 'затем', 'если', 'что', 'чтобы', 'как', 'где', 'кто', 'чем', 'так',
    'вдруг', 'снова', 'опять', 'уже', 'ещё', 'еще', 'даже', 'только', 'просто', 'всё', 'все',
    'один', 'одна', 'одно', 'два', 'две', 'три', 'несколько', 'каждый', 'любой', 'весь', 'вся',
    'the', 'and', 'but', 'when', 'then', 'if', 'what', 'who', 'how', 'one', 'two', 'all',
  ].map((w) => w.toLowerCase()),
)

/**
 * Кандидаты в сущности: слова с заглавной буквы вне газеттира, freq >= 2.
 * Слово сразу после терминатора предложения считается началом предложения
 * и не засчитывается (эвристика против «Он», «Потом»).
 */
export function findCandidates(
  text: string,
  gazetteer: Map<string, { entityId: string; type: EntityType }>,
  ignore: Set<string> = new Set(),
): Candidate[] {
  const acc = new Map<string, { count: number; firstOffset: number }>()
  for (const tok of tokenize(text)) {
    const firstCh = tok.text[0]
    if (!firstCh || firstCh !== firstCh.toUpperCase() || firstCh === firstCh.toLowerCase()) continue
    const lower = tok.text.toLowerCase()
    if (lower.length < 3) continue
    if (CANDIDATE_STOP.has(lower)) continue
    if (ignore.has(lower)) continue
    if (gazetteer.has(lower)) continue
    const before = text.slice(Math.max(0, tok.start - 3), tok.start)
    if (/[.!?…]\s*$/.test(before)) continue
    const cur = acc.get(lower)
    if (cur) cur.count += 1
    else acc.set(lower, { count: 1, firstOffset: tok.start })
  }
  return [...acc.entries()]
    .filter(([, v]) => v.count >= 2)
    .map(([t, v]) => ({ text: t, count: v.count, firstOffset: v.firstOffset }))
    .sort((a, b) => b.count - a.count || a.firstOffset - b.firstOffset)
}

const KINSHIP = ['брат', 'сестра', 'мать', 'отец', 'сын', 'дочь', 'жена', 'муж', 'дядя', 'тётя', 'дед', 'бабка']
const APPEARANCE = ['высокий', 'низкий', 'худой', 'полный', 'бледный', 'рыжий', 'седой', 'смуглый', 'красивый', 'старый', 'молодой']
const EVENT_MARKERS = ['утром', 'вечером', 'ночью', 'на рассвете', 'через год', 'через месяц', 'на следующий день']

function snippet(text: string, start: number, end: number): string {
  const from = Math.max(0, start - 24)
  const to = Math.min(text.length, end + 24)
  return text.slice(from, to).replace(/\s+/g, ' ').trim()
}

function isCapitalized(s: string): boolean {
  return Boolean(s[0]) && s[0] === s[0].toUpperCase() && s[0] !== s[0].toLowerCase()
}

/**
 * Шаблоны предложений по карточке. Возвращает находки «поле → значение».
 * Чистая функция: только текст и сущности, без БД и DOM.
 */
export function extractTemplates(text: string, entities: GazEntity[]): TemplateHit[] {
  const hits: TemplateHit[] = []
  const names = new Set<string>()
  for (const e of entities) for (const f of nameForms(e.name)) names.add(f.toLowerCase())
  const tokens = tokenize(text)
  const lower = (s: string) => s.toLowerCase()

  for (let i = 0; i < tokens.length; i++) {
    const w = lower(tokens[i].text)

    // Возраст: «N лет/года/год»
    if (/^\d{1,3}$/.test(tokens[i].text) && i + 1 < tokens.length) {
      const unit = lower(tokens[i + 1].text)
      if (unit === 'лет' || unit === 'года' || unit === 'год') {
        hits.push({
          kind: 'age',
          field: 'age',
          value: tokens[i].text,
          snippet: snippet(text, tokens[i].start, tokens[i + 1].end),
          offset: tokens[i].start,
        })
      }
    }

    // Родство: «брат/сестра/… + Имя»
    if (KINSHIP.includes(w) && i + 1 < tokens.length && names.has(lower(tokens[i + 1].text))) {
      hits.push({
        kind: 'kinship',
        field: 'relations',
        value: tokens[i].text + ' ' + tokens[i + 1].text,
        snippet: snippet(text, tokens[i].start, tokens[i + 1].end),
        offset: tokens[i].start,
      })
    }

    // Место: «в/на + Capitalized»
    if ((w === 'в' || w === 'на') && i + 1 < tokens.length) {
      const nx = tokens[i + 1].text
      if (isCapitalized(nx) && !CANDIDATE_STOP.has(lower(nx)) && nx.length >= 3) {
        hits.push({
          kind: 'place',
          field: 'location',
          value: nx,
          snippet: snippet(text, tokens[i].start, tokens[i + 1].end),
          offset: tokens[i].start,
        })
      }
    }

    // Внешность: прилагательное + имя
    if (APPEARANCE.includes(w) && i + 1 < tokens.length && names.has(lower(tokens[i + 1].text))) {
      hits.push({
        kind: 'appearance',
        field: 'appearance',
        value: tokens[i].text,
        snippet: snippet(text, tokens[i].start, tokens[i + 1].end),
        offset: tokens[i].start,
      })
    }

    // Роль-аппозиция: «Имя, король» / «Имя — король»
    if (names.has(w) && i + 1 < tokens.length) {
      const sep = text.slice(tokens[i].end, tokens[i + 1].start)
      const role = tokens[i + 1].text
      if (/^[,\s—-]+$/.test(sep) && role.length >= 3 && !CANDIDATE_STOP.has(lower(role)) && !names.has(lower(role))) {
        hits.push({
          kind: 'role',
          field: 'role',
          value: role,
          snippet: snippet(text, tokens[i].start, tokens[i + 1].end),
          offset: tokens[i].start,
        })
      }
    }
  }

  // Событие: маркеры времени по вхождению подстроки
  const low = text.toLowerCase()
  for (const marker of EVENT_MARKERS) {
    let idx = low.indexOf(marker)
    while (idx >= 0) {
      hits.push({
        kind: 'event',
        field: 'timeline',
        value: marker,
        snippet: snippet(text, idx, idx + marker.length),
        offset: idx,
      })
      idx = low.indexOf(marker, idx + marker.length)
    }
  }
  return hits
}
