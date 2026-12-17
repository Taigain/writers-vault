/**
 * Локальный анализ текста без ИИ и без сети.
 *
 * Слои:
 *  - morph: правила русских падежных форм (муж/жен/несклоняемые) — lib/morph.ts;
 *  - gazetteer: сущности книги (персонажи, места) с формами и алиасами;
 *  - tokenize/match: токенизация с границами слов и поиск сущностей;
 *  - counters: счётчики по главам/сценам, первое/последнее появление, со-встречаемость;
 *  - candidates: capitalized-токены вне газеттира (фильтр начала предложения, лемма-группировка);
 *  - templates: предложения по карточке (возраст, родство, место, роль, внешность, событие).
 */

import { forwardForms, reverseLemmas, normalizeYo } from './morph.ts'
import { bucketOf, contextInfo, nameLikeness, placeContextScore } from './nameEvidence.ts'

export { forwardForms, reverseLemmas, normalizeYo }
export { bucketOf, contextInfo, nameLikeness, placeContextScore } from './nameEvidence.ts'
export type { CandidateBucket } from './nameEvidence.ts'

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

export type Candidate = {
  text: string
  count: number
  firstOffset: number
  lemma?: string
  bucket?: 'person' | 'place'
  surfaces?: string[]
}

export type TemplateKind = 'age' | 'kinship' | 'place' | 'role' | 'appearance' | 'event'

export type TemplateHit = {
  kind: TemplateKind
  /** Поле карточки: age/appearance/role/relations/location/timeline. */
  field: string
  value: string
  /** Имя цели (персонаж/место), если распознано. */
  targetName: string
  /** Человекочитаемая подпись поля (возраст/роль/внешность/…). */
  fieldLabel: string
  snippet: string
  /** Источник: глава/сцена (пусто, если не задано). */
  source: string
  offset: number
}

/** Падежные формы имени (делегирует в lib/morph.ts: беглая гласная, ё→е). */
export function nameForms(name: string): string[] {
  return forwardForms(name)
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

/** Сборка газеттира: имя + алиасы + морф-формы; ключи нормализованы (нижний регистр, ё→е). */
export function buildGazetteer(entities: GazEntity[]): Map<string, { entityId: string; type: EntityType }> {
  const map = new Map<string, { entityId: string; type: EntityType }>()
  for (const e of entities) {
    const bases = [e.name, ...e.aliases.map((a) => a.trim()).filter(Boolean)]
    for (const b of bases) {
      for (const f of nameForms(b)) map.set(normalizeYo(f), { entityId: e.id, type: e.type })
    }
  }
  return map
}

/** Леммы газеттира (нормализованные: имена + алиасы) — для исключения склонённых форм. */
export function buildGazetteerLemmas(entities: GazEntity[]): Set<string> {
  const lem = new Set<string>()
  for (const e of entities) {
    for (const b of [e.name, ...e.aliases.map((a) => a.trim()).filter(Boolean)]) lem.add(normalizeYo(b))
  }
  return lem
}

/** Поиск упоминаний сущностей в тексте (токен нормализуется: ё→е, нижний регистр). */
export function findMentions(
  text: string,
  gazetteer: Map<string, { entityId: string; type: EntityType }>,
): Mention[] {
  const out: Mention[] = []
  for (const tok of tokenize(text)) {
    const hit = gazetteer.get(normalizeYo(tok.text))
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

/** Стоп-лист кандидатов: служебные и частые слова, в т.ч. начинающие предложение/реплику. */
export const CANDIDATE_STOP = new Set(
  [
    'но', 'а', 'и', 'он', 'она', 'они', 'оно', 'это', 'этот', 'эта', 'эти', 'тот', 'та', 'те',
    'когда', 'потом', 'затем', 'если', 'что', 'чтобы', 'как', 'где', 'кто', 'чем', 'так',
    'вдруг', 'снова', 'опять', 'уже', 'ещё', 'еще', 'даже', 'только', 'просто', 'всё', 'все',
    'один', 'одна', 'одно', 'два', 'две', 'три', 'несколько', 'каждый', 'любой', 'весь', 'вся',
    'тут', 'там', 'здесь', 'теперь', 'после', 'перед', 'через', 'около', 'возле', 'между',
    'пока', 'раз', 'нет', 'да', 'не', 'ни', 'бы', 'же', 'ли', 'вот', 'ведь', 'для', 'при',
    'без', 'над', 'под', 'про', 'его', 'её', 'их', 'мой', 'моя', 'наш', 'ваш', 'свой', 'сам',
    'сама', 'само', 'сами', 'был', 'была', 'были', 'было', 'будет', 'может', 'надо', 'нужно',
    // Частые начала реплик/предложений (чтобы не всплывали кандидатами в диалогах):
    'спасибо', 'значит', 'наверное', 'конечно', 'возможно', 'правда', 'верно', 'хорошо',
    'ладно', 'точно', 'ясно', 'понятно', 'послушай', 'слушай', 'смотри', 'погоди', 'подожди',
    'давай', 'давайте', 'извини', 'прости', 'прошу', 'пожалуйста', 'здравствуй', 'здравствуйте',
    'привет', 'прощай', 'прощайте', 'пока', 'дальше', 'впрочем', 'однако', 'итак', 'кстати',
    'наконец', 'вдобавок', 'напротив', 'наоборот', 'похоже', 'видимо', 'очевидно', 'разумеется',
    'безусловно', 'несомненно', 'наверняка', 'вероятно', 'кажется', 'думаю', 'скажи', 'скажу',
    'the', 'and', 'but', 'when', 'then', 'if', 'what', 'who', 'how', 'one', 'two', 'all',
  ].map((w) => w.toLowerCase()),
)

/** Стоп-лист для шаблона «место»: дополнительно служебные/предлоги. */
const PLACE_STOP = new Set(
  [
    'этом', 'этой', 'этих', 'него', 'неё', 'них', 'нём', 'неё', 'свою', 'своей', 'своём',
    'том', 'той', 'тех', 'эту', 'того', 'туда', 'сюда', 'оттуда', 'отсюда', 'куда', 'когда',
    'утро', 'вечер', 'ночь', 'день', 'полдень', 'рассвет', 'закат',
  ].map((w) => w.toLowerCase()),
)

/**
 * Начало предложения (или реплики): перед токеном — терминатор (.!?…),
 * начало строки или тире реплики (— / –) после пробела/начала.
 * Запятая/кавычка/двоеточие/скобка НЕ считаются началом предложения.
 */
/**
 * Начало предложения (или реплики): перед токеном — терминатор (.!?…),
 * начало строки или тире реплики (— / –) после пробела/начала.
 * Запятая/кавычка/двоеточие/скобка НЕ считаются началом предложения.
 * O(1): читаем только ограниченный контекст перед токеном (до 8 символов).
 */
export function isSentenceStartAt(text: string, pos: number): boolean {
  if (pos <= 0) return true
  const from = Math.max(0, pos - 8)
  const rawBefore = text.slice(from, pos)
  if (/^\s*$/.test(rawBefore)) return true // перед токеном только пробелы/новые строки (начало строки/текста)
  const before = rawBefore.replace(/[ \t]+$/, '')
  if (/\n/.test(rawBefore)) {
    const afterNl = rawBefore.slice(rawBefore.lastIndexOf('\n') + 1)
    if (/^[ \t]*$/.test(afterNl)) return true
  }
  if (/[.!?…]["»”'()\]]*$/.test(before)) return true
  // открывающие кавычки/тире реплики тоже начало предложения (реплика «— Он …» / «Он …»)
  if (/[—–«"„'‘][ \t]*$/.test(before)) return true
  return false
}

/**
 * Кандидаты в сущности: capitalized-токены вне газеттира, freq >= 2.
 * Lowercase-токены никогда не кандидаты.
 * Исключение газеттира — по формам И по леммам (reverseLemmas ∩ gazetteerLemmas):
 * склонённая форма зарегистрированного имени («Петра» при «Пётр») — упоминание, не кандидат.
 * Токен засчитывается ТОЛЬКО если есть >= 1 вхождение с заглавной ВНУТРИ предложения
 * (не в начале); токены только в начале предложения/реплики — не кандидаты.
 * Лемма-группировка: поверхности с общей леммой-гипотезой объединяются в одного кандидата
 * (отображение — наиболее частая поверхность, в поле lemma — нормализованная лемма).
 */
/**
 * Лемма-именительный: выбор леммы из гипотез с приоритетом формы, равной наблюдаемой поверхности
 * в именительном (Федя→федя, Ваня→ваня, Логика→логика, Беляй→беляй); иначе -я/-а гипотеза
 * (Земле/Земли→земля); иначе основа (Марса→марс). Чистая функция, нормализованные строки.
 */
export function lemmaNominative(best: string, surfaces: string[]): string {
  const b = normalizeYo(best)
  const shared = new Map<string, number>()
  for (const s of surfaces) for (const l of reverseLemmas(s)) shared.set(l, (shared.get(l) ?? 0) + 1)
  const hyps = [...shared.entries()].filter(([, n]) => n >= 2 || surfaces.length <= 1).map(([l]) => l)
  const pool = hyps.length > 0 ? hyps : reverseLemmas(b)
  // 1) косвенная форма (-е/-и/-у/-ю) → -я/-а гипотеза (земле/земли → земля)
  if (/[еиую]$/.test(b)) {
    const ya = pool.find((l) => l.endsWith('я'))
    const a = pool.find((l) => l.endsWith('а'))
    return ya ?? a ?? b
  }
  // 2) поверхность в именительном: -я/-ей/-ий/-ай/-ой/-ь, либо обычное сущ. на -ика (логика)
  if (/(я|ей|ий|ай|ой|ь)$/.test(b) || b.endsWith('ика')) return b
  // 3) основа (марса → марс)
  const stem = pool.find((l) => l.length < b.length && b.startsWith(l))
  return stem ?? pool.find((l) => l.endsWith('я')) ?? pool.find((l) => l.endsWith('а')) ?? pool[0] ?? b
}

export function findCandidates(
  text: string,
  gazetteer: Map<string, { entityId: string; type: EntityType }>,
  ignore: Set<string> = new Set(),
  gazetteerLemmas: Set<string> = new Set(),
): Candidate[] {
  const tokens = tokenize(text)
  // Позиции токенов для O(1)-контекста: токены до/после.
  type Acc = {
    text: string
    count: number
    firstOffset: number
    placeHits: number
    personHits: number
    inner: number
  }
  const acc = new Map<string, Acc>()
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i]
    const firstCh = tok.text[0]
    if (!firstCh || firstCh !== firstCh.toUpperCase() || firstCh === firstCh.toLowerCase()) continue
    const norm = normalizeYo(tok.text)
    if (norm.length < 3) continue
    if (ignore.has(norm)) continue
    if (gazetteer.has(norm)) continue
    if (gazetteerLemmas.size > 0 && reverseLemmas(tok.text).some((l) => gazetteerLemmas.has(l))) continue
    const before = tokens.slice(Math.max(0, i - 2), i).map((t) => t.text)
    const after = tokens.slice(i + 1, i + 3).map((t) => t.text)
    const ctx = contextInfo(text, tok.start, tok.end, before, after)
    const pc = placeContextScore(before)
    const nl = nameLikeness(tok.text)
    const bucket = bucketOf({ norm, surface: tok.text, nameLikeness: nl, context: ctx, placeContext: pc })
    const startOfSentence = isSentenceStartAt(text, tok.start)
    let cur = acc.get(norm)
    if (!cur) {
      cur = { text: tok.text, count: 1, firstOffset: tok.start, placeHits: 0, personHits: 0, inner: startOfSentence ? 0 : 1 }
      acc.set(norm, cur)
    } else {
      cur.count += 1
      if (!startOfSentence) cur.inner += 1
    }
    if (bucket === 'place') cur.placeHits += 1
    else if (bucket === 'person') cur.personHits += 1
  }

  // Bucket: токен получает place/person по большинству сигналов; иначе подавляется.
  const cands: [string, Acc][] = []
  for (const entry of acc) {
    const [, v] = entry
    const bucket: Candidate['bucket'] =
      v.placeHits >= 1 && v.placeHits >= v.personHits
        ? 'place'
        : v.personHits >= 1
          ? 'person'
          : undefined
    if (!bucket) continue
    // Только-начала реплик/предложений без середины: не кандидат (кроме place с локативом).
    if (bucket === 'person' && v.inner < 1 && v.personHits < 1) continue
    cands.push(entry)
  }

  // Лемма-группировка (O(n)): индекс лемма→поверхности, затем объединение связанных.
  const lemmaToSurfaces = new Map<string, string[]>()
  for (const [surf] of cands) {
    for (const l of reverseLemmas(surf)) {
      const arr = lemmaToSurfaces.get(l)
      if (arr) arr.push(surf)
      else lemmaToSurfaces.set(l, [surf])
    }
  }
  const parent = new Map<string, string>()
  const find = (x: string): string => {
    let r = x
    while (parent.get(r) && parent.get(r) !== r) r = parent.get(r) as string
    parent.set(x, r)
    return r
  }
  const union = (a: string, b: string) => {
    const ra = find(a)
    const rb = find(b)
    if (ra !== rb) parent.set(ra, rb)
  }
  for (const [, arr] of lemmaToSurfaces) {
    if (arr.length < 2) continue
    for (let k = 1; k < arr.length; k++) union(arr[0], arr[k])
  }
  const groups = new Map<string, { text: string; count: number; firstOffset: number; multi: boolean; surfaces: string[]; bucket: Candidate['bucket'] }>()
  for (const [norm, v] of cands) {
    const root = find(norm)
    const g = groups.get(root)
    if (g) {
      g.count += v.count
      g.multi = true
      g.surfaces.push(norm)
    } else {
      groups.set(root, { text: v.text, count: v.count, firstOffset: v.firstOffset, multi: false, surfaces: [norm], bucket: undefined })
    }
  }
  const merged: Candidate[] = []
  for (const [root, g] of groups) {
    const surfaces = g.surfaces
    let best = surfaces[0]
    for (const s of surfaces) {
      if ((acc.get(s)?.count ?? 0) > (acc.get(best)?.count ?? 0)) best = s
    }
    const rep = acc.get(best)!
    // bucket группы: по суммарным сигналам поверхностей.
    let place = 0
    let person = 0
    for (const s of surfaces) {
      place += acc.get(s)?.placeHits ?? 0
      person += acc.get(s)?.personHits ?? 0
    }
    const bucket: Candidate['bucket'] = place >= person && place > 0 ? 'place' : person > 0 ? 'person' : rep.placeHits >= 1 ? 'place' : undefined
    if (!bucket) continue
    // Лемма-именительный: поверхность в именительном (Федя/Ваня/Логика/Беляй), иначе -я/-а (Земля), иначе основа (Марс).
    const lemma = lemmaNominative(best, surfaces)
    merged.push({
      text: rep.text,
      count: g.count,
      firstOffset: Math.min(g.firstOffset, rep.firstOffset),
      lemma,
      bucket,
      surfaces: surfaces.map((s) => acc.get(s)?.text ?? s),
    })
    void root
  }
  return merged
    .filter((c) => c.count >= 2)
    .sort((a, b) => b.count - a.count || a.firstOffset - b.firstOffset)
}

const KINSHIP = ['брат', 'сестра', 'мать', 'отец', 'сын', 'дочь', 'жена', 'муж', 'дядя', 'тётя', 'дед', 'бабка']

/** Курируемый лексикон ролей/титулов/профессий/архетипов (~100 реально полезных для писателя). */
export const ROLE_LEXICON = new Set([
  'король', 'королева', 'принц', 'принцесса', 'император', 'императрица', 'князь', 'княгиня',
  'царь', 'царица', 'барон', 'баронесса', 'граф', 'графиня', 'герцог', 'герцогиня', 'маркиз',
  'виконт', 'лорд', 'леди', 'рыцарь', 'паладин', 'капитан', 'адмирал', 'генерал', 'полковник',
  'майор', 'лейтенант', 'сержант', 'офицер', 'солдат', 'командир', 'командующий', 'наёмник',
  'страж', 'стражник', 'телохранитель', 'охранник', 'воин', 'ратник', 'ополченец', 'ветеран',
  'врач', 'доктор', 'медик', 'хирург', 'фельдшер', 'санитар', 'знахарь', 'знахарка', 'травник',
  'алхимик', 'аптекарь', 'биолог', 'инженер', 'механик', 'электрик', 'пилот', 'космонавт',
  'испытатель', 'навигатор', 'штурман', 'лоцман', 'капитан', 'боцман', 'матрос', 'корсар',
  'пират', 'контрабандист', 'купец', 'торговец', 'лавочник', 'меняла', 'ростовщик', 'банкир',
  'казначей', 'сборщик', 'мытарь', 'кузнец', 'гончар', 'ткач', 'портной', 'сапожник', 'пекарь',
  'мясник', 'рыбак', 'охотник', 'лесник', 'егерь', 'пастух', 'фермер', 'крестьянин', 'пахарь',
  'садовник', 'повар', 'горничная', 'слуга', 'управляющий', 'приказчик', 'хозяин', 'хозяйка',
  'трактирщик', 'корчмарь', 'шинкарь', 'жрец', 'жрица', 'монах', 'монахиня', 'отшельник',
  'послушник', 'епископ', 'кардинал', 'патриарх', 'пророк', 'провидец', 'гадалка', 'ведьма',
  'колдун', 'чародей', 'волшебник', 'маг', 'некромант', 'инквизитор', 'палач', 'тюремщик',
  'надзиратель', 'судья', 'прокурор', 'адвокат', 'нотариус', 'следователь', 'дознаватель',
  'сыщик', 'детектив', 'шпион', 'разведчик', 'лазутчик', 'диверсант', 'вор', 'убийца',
  'разбойник', 'бандит', 'мошенник', 'авантюрист', 'картёжник', 'игрок', 'наставник',
  'учитель', 'профессор', 'учёный', 'магистр', 'студент', 'ученик', 'подмастерье', 'бард',
  'менестрель', 'летописец', 'хронист', 'писец', 'поэт', 'певец', 'музыкант', 'актёр',
  'режиссёр', 'художник', 'скульптор', 'архитектор', 'картограф', 'астролог', 'часовщик',
  'ювелир', 'оружейник', 'бронник', 'кораблестроитель', 'старейшина', 'вождь', 'шаман',
  'оракул', 'дипломат', 'посол', 'советник', 'министр', 'герой', 'героиня', 'злодей',
  'антагонист', 'протагонист', 'избранный', 'изгнанник', 'изгой', 'отступник', 'беглец',
  'пленник', 'раб', 'невольник', 'сирота', 'наследник', 'наследница', 'правитель',
  'владыка', 'повелитель', 'господин', 'госпожа', 'мастер', 'старшина', 'архонт', 'стратег',
])

/** Курируемый лексикон прилагательных внешности (~45). */
export const APPEARANCE_LEXICON = new Set([
  'рыжий', 'рыжая', 'седой', 'седая', 'русый', 'русая', 'брюнет', 'брюнетка', 'шатен', 'шатенка',
  'блондин', 'блондинка', 'лысый', 'лысая', 'бородатый', 'усатый', 'веснушчатый', 'рябой',
  'хромой', 'хромоногий', 'горбатый', 'сутулый', 'плечистый', 'широкоплечий', 'узкоплечий',
  'коренастый', 'долговязый', 'жилистый', 'мускулистый', 'тучный', 'худой', 'тощий', 'худощавый',
  'полный', 'упитанный', 'измождённый', 'изможденный', 'бледный', 'смуглый', 'загорелый',
  'румяный', 'голубоглазый', 'кареглазый', 'черноглазый', 'сероглазый', 'зеленоглазый',
  'большеглазый', 'узкоглазый', 'одноглазый', 'кривой', 'косой', 'щербатый', 'беззубый',
  'морщинистый', 'юный', 'молодой', 'старый', 'пожилой', 'древний', 'величавый',
  'представительный', 'невзрачный', 'неприметный', 'яркий', 'броский', 'эффектный',
  'импозантный', 'грозный', 'суровый', 'высокий', 'низкий', 'высокая', 'низкая', 'красивый',
  'красивая', 'некрасивый', 'статная', 'статный', 'стройный', 'стройная', 'тонкий', 'толстый',
])

/** Приведение прилагательного/роли к словарной (мужской) форме для сверки с лексиконом. */
function lexiconBase(word: string): string {
  const w = normalizeYo(word)
  if (w.endsWith('ая') || w.endsWith('яя')) return w.slice(0, -2) + (w.endsWith('яя') ? 'ий' : 'ый')
  if (w.endsWith('ой')) return w.slice(0, -2) + 'ый'
  if (w.endsWith('ая')) return w.slice(0, -2) + 'ый'
  if (w.endsWith('ый') || w.endsWith('ий')) return w
  if (w.endsWith('а') && w.length > 4) return w.slice(0, -1)
  return w
}

/** true, если слово (в любой родовой/падежной форме) входит в лексикон ролей. */
export function isRole(word: string): boolean {
  const w = normalizeYo(word)
  if (ROLE_LEXICON.has(w)) return true
  if (w.endsWith('а') && w.length > 4 && ROLE_LEXICON.has(w.slice(0, -1))) return true
  if (w.endsWith('ы') || w.endsWith('и')) {
    const a = w.slice(0, -1) + 'а'
    if (ROLE_LEXICON.has(a)) return true
  }
  if (w.endsWith('е') || w.endsWith('у')) {
    const a = w.slice(0, -1) + 'а'
    if (ROLE_LEXICON.has(a)) return true
  }
  return false
}

/** true, если слово (с родовыми/падежными формами) входит в лексикон внешности. */
export function isAppearance(word: string): boolean {
  const w = normalizeYo(word)
  if (APPEARANCE_LEXICON.has(w)) return true
  if (APPEARANCE_LEXICON.has(lexiconBase(word))) return true
  if (w.endsWith('ой') || w.endsWith('ым') || w.endsWith('ом') || w.endsWith('ого') || w.endsWith('ему') || w.endsWith('ую') || w.endsWith('ий') || w.endsWith('его')) {
    const stem = w.replace(/(ой|ым|ом|ого|ему|ую|ий|его)$/, '')
    for (const e of ['ый', 'ий', 'ой']) if (APPEARANCE_LEXICON.has(stem + e)) return true
    if (APPEARANCE_LEXICON.has(stem)) return true
  }
  return false
}

const EVENT_MARKERS = ['утром', 'вечером', 'ночью', 'на рассвете', 'через год', 'через месяц', 'на следующий день']

function snippet(text: string, start: number, end: number): string {
  const from = Math.max(0, start - 24)
  const to = Math.min(text.length, end + 24)
  return text.slice(from, to).replace(/\s+/g, ' ').trim()
}

function isCapitalized(s: string): boolean {
  return Boolean(s[0]) && s[0] === s[0].toUpperCase() && s[0] !== s[0].toLowerCase()
}

/** Подпись поля для UI (возраст/роль/внешность/родство/место/событие). */
export function fieldLabelOf(field: string): string {
  switch (field) {
    case 'age':
      return 'age'
    case 'appearance':
      return 'appearance'
    case 'role':
      return 'role'
    case 'relations':
      return 'relations'
    case 'location':
      return 'location'
    case 'timeline':
      return 'timeline'
    default:
      return field
  }
}

/**
 * Шаблоны предложений по карточке. Возвращает находки «поле → значение».
 * Чистая функция: только текст и сущности, без БД и DOM.
 * place: «в/на + Capitalized» вне начала предложения, исключая морф-формы
 * зарегистрированных персонажей/мест и служебные слова.
 */
export function extractTemplates(text: string, entities: GazEntity[]): TemplateHit[] {
  const hits: TemplateHit[] = []
  const names = new Set<string>()
  const nameToDisplay = new Map<string, string>()
  for (const e of entities) {
    for (const f of nameForms(e.name)) {
      names.add(normalizeYo(f))
      if (!nameToDisplay.has(normalizeYo(f))) nameToDisplay.set(normalizeYo(f), e.name)
    }
    for (const a of e.aliases) {
      for (const f of nameForms(a)) {
        names.add(normalizeYo(f))
        if (!nameToDisplay.has(normalizeYo(f))) nameToDisplay.set(normalizeYo(f), e.name)
      }
    }
  }
  // Леммы имён: склонённые формы, не попавшие в forwardForms (беглая гласная и пр.), тоже исключаем.
  for (const e of entities) {
    for (const b of [e.name, ...e.aliases]) {
      const nl = normalizeYo(b)
      if (!nameToDisplay.has(nl)) nameToDisplay.set(nl, e.name)
    }
  }
  const tokens = tokenize(text)
  const lower = (s: string) => normalizeYo(s)
  const nameCache = new Map<string, boolean>()
  const isNameToken = (tok: string) => {
    const nl = lower(tok)
    const cached = nameCache.get(nl)
    if (cached !== undefined) return cached
    let res = names.has(nl)
    if (!res) res = reverseLemmas(tok).some((l) => names.has(l) || nameToDisplay.has(l))
    nameCache.set(nl, res)
    return res
  }
  const targetCache = new Map<string, string>()
  const targetOf = (tok: string) => {
    const nl = lower(tok)
    const cached = targetCache.get(nl)
    if (cached !== undefined) return cached
    let hit = nameToDisplay.get(nl) ?? ''
    if (!hit) {
      const lem = reverseLemmas(tok).find((l) => nameToDisplay.has(l))
      hit = lem ? (nameToDisplay.get(lem) as string) : ''
    }
    targetCache.set(nl, hit)
    return hit
  }
  void isNameToken

  for (let i = 0; i < tokens.length; i++) {
    const w = lower(tokens[i].text)

    // Возраст: «N лет/года/год» — цель: ближайшее имя в пределах фразы слева
    if (/^\d{1,3}$/.test(tokens[i].text) && i + 1 < tokens.length) {
      const unit = lower(tokens[i + 1].text)
      if (unit === 'лет' || unit === 'года' || unit === 'год') {
        let targetName = ''
        for (let k = i - 1; k >= Math.max(0, i - 4); k--) {
          const t = targetOf(tokens[k].text)
          if (t) {
            targetName = t
            break
          }
        }
        hits.push({
          kind: 'age',
          field: 'age',
          value: tokens[i].text,
          targetName,
          fieldLabel: fieldLabelOf('age'),
          snippet: snippet(text, tokens[i].start, tokens[i + 1].end),
          source: '',
          offset: tokens[i].start,
        })
      }
    }

    // Родство: «брат/сестра/… + Имя»
    if (KINSHIP.includes(w) && i + 1 < tokens.length && isNameToken(tokens[i + 1].text)) {
      hits.push({
        kind: 'kinship',
        field: 'relations',
        value: tokens[i].text + ' ' + tokens[i + 1].text,
        targetName: targetOf(tokens[i + 1].text),
        fieldLabel: fieldLabelOf('relations'),
        snippet: snippet(text, tokens[i].start, tokens[i + 1].end),
        source: '',
        offset: tokens[i].start,
      })
    }

    // Место: «в/на + Capitalized» вне начала предложения; исключаем морф-формы имён и стоп-лист
    if ((w === 'в' || w === 'на') && i + 1 < tokens.length) {
      const nx = tokens[i + 1].text
      const nxLow = lower(nx)
      const okCap = isCapitalized(nx)
      const notStop = !CANDIDATE_STOP.has(nxLow) && !PLACE_STOP.has(nxLow)
      const notName = !isNameToken(nx)
      const notStart = !isSentenceStartAt(text, tokens[i].start)
      if (okCap && nx.length >= 3 && notStop && notName && notStart) {
        hits.push({
          kind: 'place',
          field: 'location',
          value: nx,
          targetName: nx,
          fieldLabel: fieldLabelOf('location'),
          snippet: snippet(text, tokens[i].start, tokens[i + 1].end),
          source: '',
          offset: tokens[i].start,
        })
      }
    }

    // Внешность: прилагательное из лексикона + имя
    if (isAppearance(w) && i + 1 < tokens.length && isNameToken(tokens[i + 1].text)) {
      hits.push({
        kind: 'appearance',
        field: 'appearance',
        value: tokens[i].text,
        targetName: targetOf(tokens[i + 1].text),
        fieldLabel: fieldLabelOf('appearance'),
        snippet: snippet(text, tokens[i].start, tokens[i + 1].end),
        source: '',
        offset: tokens[i].start,
      })
    }

    // Роль-аппозиция: «Имя, король» / «Имя — король» (роль из лексикона)
    if (isNameToken(tokens[i].text) && i + 1 < tokens.length) {
      const sep = text.slice(tokens[i].end, tokens[i + 1].start)
      const role = tokens[i + 1].text
      if (/^[,\s—-]+$/.test(sep) && role.length >= 3 && isRole(role) && !isNameToken(role)) {
        hits.push({
          kind: 'role',
          field: 'role',
          value: role,
          targetName: targetOf(tokens[i].text),
          fieldLabel: fieldLabelOf('role'),
          snippet: snippet(text, tokens[i].start, tokens[i + 1].end),
          source: '',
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
        targetName: '',
        fieldLabel: fieldLabelOf('timeline'),
        snippet: snippet(text, idx, idx + marker.length),
        source: '',
        offset: idx,
      })
      idx = low.indexOf(marker, idx + marker.length)
    }
  }
  return hits
}
