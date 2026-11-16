export type RepeatFinding = {
  kind: 'word' | 'tag' | 'start' | 'double'
  form: string
  lemma?: string
  count: number
  windowHint: number
  window?: 100 | 35
  occurrences: { from: number; to: number; snippet: string }[]
}

const TOKEN_HEADS = [
  '[sc:',
  '[/sc]',
  '[hl=',
  '[/hl]',
  '[fn:',
  '[@',
  '[#',
  '[~',
  '[lng]',
  '[/lng]',
  '[lang:',
  '[/lang]',
  '[size=',
  '[/size]',
  '[center]',
  '[right]',
  '[left]',
]

function headAt(text: string, i: number): string | null {
  for (const h of TOKEN_HEADS) {
    if (text.startsWith(h, i)) return h
  }
  return null
}

export function maskForAnalysis(text: string): string {
  const out: string[] = []
  let i = 0
  while (i < text.length) {
    const h = headAt(text, i)
    if (h) {
      let end = text.indexOf(']', i + h.length - 1)
      if (end < 0) end = text.length - 1
      const width = end - i + 1
      out.push(' '.repeat(width))
      i += width
      continue
    }
    out.push(text[i])
    i += 1
  }
  return out.join('')
}

const WORD_CHARS = (ch: string): boolean => {
  if (ch === 'ё' || ch === 'Ё') return true
  const lower = ch.toLowerCase()
  return lower.length === 1 && lower !== ch.toUpperCase()
}

export function tokenize(text: string): { word: string; from: number; to: number }[] {
  const out: { word: string; from: number; to: number }[] = []
  let i = 0
  while (i < text.length) {
    if (WORD_CHARS(text[i])) {
      const from = i
      while (i < text.length && (WORD_CHARS(text[i]) || text[i] === '-')) i += 1
      out.push({ word: text.slice(from, i), from, to: i })
      continue
    }
    i += 1
  }
  return out
}


export const STOP_WORDS = new Set<string>([
  'и', 'в', 'во', 'не', 'что', 'он', 'на', 'я', 'с', 'со', 'как', 'а', 'то', 'все', 'она', 'так',
  'его', 'но', 'да', 'ты', 'к', 'у', 'же', 'вы', 'за', 'бы', 'по', 'только', 'ее', 'мне', 'было',
  'вот', 'от', 'меня', 'еще', 'нет', 'о', 'из', 'ему', 'теперь', 'когда', 'даже', 'ну', 'вдруг',
  'ли', 'если', 'уже', 'или', 'ни', 'быть', 'был', 'него', 'до', 'вас', 'опять', 'уж', 'вам',
  'ведь', 'там', 'потом', 'себя', 'ничего', 'ей', 'может', 'они', 'тут', 'где', 'есть', 'надо',
  'ней', 'для', 'мы', 'тебя', 'их', 'чем', 'была', 'сам', 'чтоб', 'без', 'будто', 'чего', 'раз',
  'тоже', 'себе', 'под', 'будет', 'ж', 'тогда', 'кто', 'этот', 'того', 'потому', 'этого', 'какой',
  'совсем', 'ним', 'здесь', 'этом', 'один', 'почти', 'мой', 'тем', 'чтобы', 'нее', 'сейчас',
  'были', 'куда', 'зачем', 'всех', 'никогда', 'можно', 'при', 'два', 'об', 'другой', 'хоть',
  'после', 'над', 'больше', 'тот', 'через', 'эти', 'нас', 'про', 'всего', 'них', 'какая', 'много',
  'разве', 'три', 'эту', 'моя', 'свою', 'этой', 'перед', 'иногда', 'лучше', 'чуть', 'том', 'им',
  'более', 'всегда', 'конечно', 'всю', 'между', 'возле', 'около', 'против', 'вместо', 'кроме',
])
export const DIALOGUE_LEMMAS: Record<string, string> = (() => {


  const map: Record<string, string> = {}
  const add = (lemma: string, forms: string[]) => {
    for (const f of forms) map[f] = lemma
  }
  add('сказать', [
    'сказал', 'сказала', 'сказало', 'сказали', 'скажу', 'скажешь', 'скажет', 'скажем', 'скажете',
    'скажут', 'скажи', 'скажите', 'сказать', 'говорит', 'говорю', 'говорил', 'говорила', 'говорили',
    'говорить',
  ])
  add('спросить', [
    'спросил', 'спросила', 'спросило', 'спросили', 'спрошу', 'спросишь', 'спросит', 'спросим',
    'спросите', 'спросят', 'спроси', 'спросить', 'спрашивает', 'спрашивал', 'спрашивала',
    'спрашивали', 'спрашивать',
  ])
  add('ответить', [
    'ответил', 'ответила', 'ответило', 'ответили', 'отвечу', 'ответишь', 'ответит', 'ответим',
    'ответите', 'ответят', 'ответь', 'ответить', 'отвечает', 'отвечал', 'отвечала', 'отвечали',
    'отвечать',
  ])
  add('прошептать', [
    'прошептал', 'прошептала', 'прошептали', 'прошепчет', 'прошепчешь', 'прошепчи', 'прошептать',
    'шептал', 'шептала', 'шептали', 'шепчет', 'шепчут', 'шептать',
  ])
  add('пробормотать', [
    'пробормотал', 'пробормотала', 'пробормотали', 'пробормочет', 'пробормочи', 'пробормотать',
    'бормотал', 'бормотала', 'бормочет', 'бормотали', 'бормотать',
  ])
  add('крикнуть', [
    'крикнул', 'крикнула', 'крикнули', 'крикнет', 'крикни', 'крикнуть', 'кричал', 'кричала',
    'кричали', 'кричит', 'кричат', 'кричать',
  ])
  add('произнести', [
    'произнёс', 'произнес', 'произнесла', 'произнесли', 'произнесёт', 'произнеси', 'произнести',
    'произносил', 'произносила', 'произносили', 'произносить',
  ])
  add('добавить', ['добавил', 'добавила', 'добавили', 'добавит', 'добавь', 'добавить'])
  add('возразить', ['возразил', 'возразила', 'возразили', 'возразит', 'возрази', 'возразить'])
  add('воскликнуть', [
    'воскликнул', 'воскликнула', 'воскликнули', 'воскликнет', 'воскликни', 'воскликнуть',
  ])
  return map
})()


const DIALOGUE_SYNONYMS: Record<string, string[]> = {
  сказать: [
    'спросил',
    'ответил',
    'прошептал',
    'пробормотал',
    'произнёс',
    'добавил',
    'возразил',
    'усмехнулся',
    'кивнул',
    'пожал плечами',
    'обернулся',
    'улыбнулся',
  ],
  спросить: ['уточнил', 'поинтересовался', 'осведомился', 'переспросил'],
  ответить: ['отозвался', 'пояснил', 'объяснил', 'возразил', 'бросил'],
  прошептать: ['сказал тихо', 'пробормотал', 'выдохнул', 'произнёс шёпотом', 'пробурчал'],
  пробормотать: ['прошептал', 'пробурчал', 'буркнул', 'сказал невнятно'],
  крикнуть: ['воскликнул', 'рявкнул', 'выкрикнул', 'позвал', 'гаркнул'],
  произнести: ['сказал', 'проговорил', 'выговорил', 'озвучил', 'отчеканил'],
  добавить: ['заметил', 'вставил', 'уточнил', 'прибавил', 'заключил'],
  возразить: ['отпарировал', 'не согласился', 'возмутился', 'заспорил'],
  воскликнуть: ['крикнул', 'выпалил', 'ахнул', 'вскричал', 'выдохнул'],
}

export const SYN_PACKS: Record<string, string[]> = {
  ...DIALOGUE_SYNONYMS,
  очень: ['весьма', 'крайне', 'чрезвычайно', 'сильно', 'особенно'],
  посмотрел: ['взглянул', 'глянул', 'уставился', 'покосился', 'оглядел', 'окинул взглядом'],
  пошёл: ['направился', 'двинулся', 'зашагал', 'потопал', 'отправился', 'побрел'],
  взял: ['схватил', 'подхватил', 'ухватил', 'принял', 'захватил', 'поднял'],
  увидел: ['заметил', 'разглядел', 'приметил', 'обнаружил', 'различил'],
  почувствовал: ['ощутил', 'уловил', 'испытал', 'осознал', 'понял', 'почуял'],
  подумал: ['сообразил', 'прикинул', 'решил', 'предположил', 'догадался'],
  большой: ['огромный', 'крупный', 'громадный', 'масштабный', 'необъятный'],
  маленький: ['крошечный', 'небольшой', 'миниатюрный', 'мелкий', 'незначительный'],
  хороший: ['отличный', 'славный', 'прекрасный', 'добротный', 'ладный', 'стоящий'],
  плохой: ['скверный', 'дурной', 'негодный', 'неудачный', 'никудышный', 'паршивый'],
  вдруг: ['внезапно', 'неожиданно', 'разом', 'мгновенно'],
  потом: ['затем', 'после', 'далее', 'позже', 'следом'],
  снова: ['опять', 'вновь', 'ещё раз', 'повторно', 'сызнова'],
  быстро: ['стремительно', 'мигом', 'мгновенно', 'резво', 'поспешно', 'торопливо'],
  тихо: ['негромко', 'шёпотом', 'приглушённо', 'беззвучно', 'еле слышно'],
  громко: ['звучно', 'зычно', 'оглушительно', 'раскатисто'],
  холодно: ['ледяно', 'неприветливо', 'сухо', 'отстранённо'],
}


function snip(text: string, from: number, to: number): string {
  const a = Math.max(0, from - 24)
  const b = Math.min(text.length, to + 24)
  const body = text.slice(a, b).replace(/\[[^\]]*\]/g, ' ').replace(/\s+/g, ' ').trim()
  return (a > 0 ? '…' : '') + body + (b < text.length ? '…' : '')
}

const FORM_WORD = /^[а-яё]+(?:-[а-яё]+)*$/i
const WINDOW_WORDS = 100
const WINDOW_STEP = 25

const isDialogueForm = (w: string): boolean => Boolean(DIALOGUE_LEMMAS[w])

function collectHits(
  tokens: { word: string; from: number; to: number }[],
  minCount: number,
  pred: (w: string) => boolean,
): Map<string, number[]> {
  const map = new Map<string, number[]>()
  for (let start = 0; start < tokens.length; start += WINDOW_STEP) {
    const slice = tokens.slice(start, start + WINDOW_WORDS)
    const local = new Map<string, number[]>()
    for (const t of slice) {
      const w = t.word.toLowerCase()
      if (!FORM_WORD.test(w) || STOP_WORDS.has(w) || !pred(w)) continue
      const arr = local.get(w) ?? []
      arr.push(t.from)
      local.set(w, arr)
    }
    for (const [w, idxs] of local) {
      if (idxs.length < minCount) continue
      const acc = map.get(w) ?? []
      for (const i of idxs) if (!acc.includes(i)) acc.push(i)
      map.set(w, acc)
    }
  }
  return map
}

export function findRepeats(text: string): RepeatFinding[] {
  const masked = maskForAnalysis(text)
  const tokens = tokenize(masked)
  const byFrom = new Map(tokens.map((t) => [t.from, t]))
  const findings: RepeatFinding[] = []

  const tagHits = collectHits(tokens, 3, isDialogueForm)
  const lemmaGroups = new Map<string, { forms: Set<string>; idxs: number[] }>()
  for (const [w, idxs] of tagHits) {
    const lemma = DIALOGUE_LEMMAS[w]
    const g = lemmaGroups.get(lemma) ?? { forms: new Set<string>(), idxs: [] }
    g.forms.add(w)
    for (const i of idxs) if (!g.idxs.includes(i)) g.idxs.push(i)
    lemmaGroups.set(lemma, g)
  }
  const tagForms = new Set<string>()
  for (const [lemma, g] of lemmaGroups) {
    const idxs = [...g.idxs].sort((a, b) => a - b)
    if (idxs.length < 3) continue
    for (const f of g.forms) tagForms.add(f)
    findings.push({
      kind: 'tag',
      form: [...g.forms].join(' / '),
      lemma,
      count: idxs.length,
      windowHint: WINDOW_WORDS,
      window: 100,
      occurrences: idxs.map((from) => {
        const t = byFrom.get(from)!
        return { from, to: t.to, snippet: snip(text, from, t.to) }
      }),
    })
  }

  const wordHits = collectHits(tokens, 4, (w) => !isDialogueForm(w))
  for (const [w, idxs] of wordHits) {
    if (tagForms.has(w)) continue
    const sorted = [...idxs].sort((a, b) => a - b)
    findings.push({
      kind: 'word',
      form: w,
      count: sorted.length,
      windowHint: WINDOW_WORDS,
      window: 100,
      occurrences: sorted.map((from) => {
        const t = byFrom.get(from)!
        return { from, to: t.to, snippet: snip(text, from, t.to) }
      }),
    })
  }

  const sentences: { start: number; first: string; from: number; to: number }[] = []
  let sentStart = 0
  let seenLetter = false
  for (let i = 0; i < masked.length; i += 1) {
    const ch = masked[i]
    if ('.!?…'.includes(ch)) {
      const tk = tokenize(masked.slice(sentStart, i + 1))
      if (tk.length > 0 && seenLetter) {
        sentences.push({ start: sentStart, first: tk[0].word.toLowerCase(), from: sentStart + tk[0].from, to: sentStart + tk[0].to })
      }
      sentStart = i + 1
      seenLetter = false
      continue
    }
    if (WORD_CHARS(ch)) seenLetter = true
  }
  const tailTk = tokenize(masked.slice(sentStart))
  if (tailTk.length > 0 && seenLetter) {
    sentences.push({ start: sentStart, first: tailTk[0].word.toLowerCase(), from: sentStart + tailTk[0].from, to: sentStart + tailTk[0].to })
  }

  let runStart = 0
  for (let i = 1; i <= sentences.length; i += 1) {
    const same = i < sentences.length && sentences[i].first === sentences[runStart].first
    if (same) continue
    const first = sentences[runStart].first
    if (i - runStart >= 3 && !STOP_WORDS.has(first) && FORM_WORD.test(first)) {
      const occ = sentences.slice(runStart, i).map((s) => ({
        from: s.from,
        to: s.to,
        snippet: snip(text, s.from, s.to),
      }))
      findings.push({ kind: 'start', form: first, count: occ.length, windowHint: 0, occurrences: occ })
    }
    runStart = i
  }

  const wideForms = new Set(findings.filter((f) => f.window === 100).flatMap((f) => f.form.split(' / ')))
  const wideLemmas = new Set(findings.filter((f) => f.kind === 'tag' && f.lemma).map((f) => f.lemma!))

  const NARROW_WORDS = 35
  const NARROW_STEP = 10
  const collectNarrow = (minCount: number, pred: (w: string) => boolean): Map<string, number[]> => {
    const map = new Map<string, number[]>()
    for (let start = 0; start < tokens.length; start += NARROW_STEP) {
      const slice = tokens.slice(start, start + NARROW_WORDS)
      const local = new Map<string, number[]>()
      for (const t of slice) {
        const raw = t.word
        if (!/^[а-яё][а-яё-]*$/i.test(raw)) continue
        if (raw[0] !== raw[0].toLowerCase()) continue
        const w = raw.toLowerCase()
        if (STOP_WORDS.has(w) || !pred(w)) continue
        const arr = local.get(w) ?? []
        arr.push(t.from)
        local.set(w, arr)
      }
      for (const [w, idxs] of local) {
        if (idxs.length < minCount) continue
        const acc = map.get(w) ?? []
        for (const i of idxs) if (!acc.includes(i)) acc.push(i)
        map.set(w, acc)
      }
    }
    return map
  }

  const doubleForms = new Set<string>()
  for (let k = 0; k < tokens.length - 1; k += 1) {
    const cur = tokens[k]
    if (!FORM_WORD.test(cur.word) || cur.word.length < 3) continue
    if (tokens[k + 1].word.toLowerCase() === cur.word.toLowerCase()) doubleForms.add(cur.word.toLowerCase())
  }

  const closeWords = collectNarrow(2, (w) => !isDialogueForm(w) && w.length >= 4)
  for (const [w, idxs] of closeWords) {
    if (wideForms.has(w) || doubleForms.has(w)) continue
    const sorted = [...idxs].sort((a, b) => a - b)
    findings.push({
      kind: 'word',
      form: w,
      count: sorted.length,
      windowHint: NARROW_WORDS,
      window: 35,
      occurrences: sorted.map((from) => {
        const t = byFrom.get(from)!
        return { from, to: t.to, snippet: snip(text, from, t.to) }
      }),
    })
  }

  const closeTags = collectNarrow(2, isDialogueForm)
  const closeLemma = new Map<string, { forms: Set<string>; idxs: number[] }>()
  for (const [w, idxs] of closeTags) {
    const lemma = DIALOGUE_LEMMAS[w]
    if (wideLemmas.has(lemma)) continue
    const g = closeLemma.get(lemma) ?? { forms: new Set<string>(), idxs: [] }
    g.forms.add(w)
    for (const i of idxs) if (!g.idxs.includes(i)) g.idxs.push(i)
    closeLemma.set(lemma, g)
  }
  for (const [lemma, g] of closeLemma) {
    const idxs = [...g.idxs].sort((a, b) => a - b)
    if (idxs.length < 2) continue
    findings.push({
      kind: 'tag',
      form: [...g.forms].join(' / '),
      lemma,
      count: idxs.length,
      windowHint: NARROW_WORDS,
      window: 35,
      occurrences: idxs.map((from) => {
        const t = byFrom.get(from)!
        return { from, to: t.to, snippet: snip(text, from, t.to) }
      }),
    })
  }

  for (let k = 0; k < tokens.length; k += 1) {
    const cur = tokens[k]
    if (!FORM_WORD.test(cur.word) || cur.word.length < 3) continue
    let end = k
    while (end + 1 < tokens.length && tokens[end + 1].word.toLowerCase() === cur.word.toLowerCase()) end += 1
    if (end === k) continue
    const chain = tokens.slice(k, end + 1)
    findings.push({
      kind: 'double',
      form: cur.word,
      count: chain.length,
      windowHint: 0,
      occurrences: chain.map((t) => ({ from: t.from, to: t.to, snippet: snip(text, t.from, t.to) })),
    })
    k = end
  }

  findings.sort((a, b) => (a.occurrences[0]?.from ?? 0) - (b.occurrences[0]?.from ?? 0))
  return findings
}

export function synonymsFor(f: RepeatFinding): string[] {
  if (f.kind === 'start') return []
  if (f.lemma && SYN_PACKS[f.lemma]) return SYN_PACKS[f.lemma]
  return SYN_PACKS[f.form.toLowerCase()] ?? []
}
