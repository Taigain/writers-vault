/**
 * Приёмочный fixture кандидатов в сущности (RU). ИСТИНА КАЧЕСТВА.
 *
 * Каждый кейс: контекст-строка (или несколько) + ожидаемый bucket для слова:
 *  - 'person'  — слово должно попасть в кандидаты-персонажи;
 *  - 'place'   — слово должно попасть в кандидаты-места (не в персонажи);
 *  - 'reject'  — слово не должно быть кандидатом вовсе (ни person, ни place);
 *  - 'none'    — слово не должно быть кандидатом НИКАК (обычно для зарегистрированных имён).
 *
 * По́рог приёмки: 100% reject-set не попадает в person; 100% person-set попадает;
 * registered-lemma исключены; lemma-кейсы зелёные.
 */

export type FixtureBucket = 'person' | 'place' | 'reject' | 'none'

export type FixtureCase = {
  /** Слово (поверхность), которое проверяем. */
  word: string
  /** Ожидаемый исход. */
  expect: FixtureBucket
  /** Текстовый контекст (RU). */
  text: string
  /** Ожидаемая лемма (для lemma-кейсов). */
  lemma?: string
  /** Зарегистрированные сущности (для registered-lemma кейсов). */
  registered?: { name: string; type: 'character' | 'location' }[]
}

/** Reject-сет П5: содержимое реплик, крики, аббревиатуры, обычные существительные → НЕ person. */
export const REJECT_REPLICA_CASES: FixtureCase[] = [
  { word: 'Сейчас', expect: 'reject', text: '— Сейчас, — сказал он. — Сейчас, — повторил он.' },
  { word: 'Рядом', expect: 'reject', text: '— Рядом, — ответили они. — Рядом, — сказал он снова.' },
  { word: 'Аaaaa', expect: 'reject', text: '— Аaaaa! — крикнул он. — Аaaaa! — снова крикнул он.' },
  { word: 'ЦУП', expect: 'reject', text: 'ЦУП подтвердил. ЦУП ответил.' },
  { word: 'Мозг', expect: 'reject', text: 'Мозг ответил. Мозг подсказал.' },
  { word: 'Шум', expect: 'reject', text: 'Шум нарастал. Шум усилился.' },
  { word: 'Логика', expect: 'reject', text: 'Логика подсказывала. Логика требовала.' },
]

/** Accept-кейсы П5: адресат-крик, субъект речи до/после глагола, звательная с императивом. */
export const ACCEPT_CONTEXT_CASES: FixtureCase[] = [
  { word: 'Федя', expect: 'person', text: '— Федя! — крикнул он. — Федя! — снова крикнул он.' },
  { word: 'Беляй', expect: 'person', text: 'Ответил Беляй. Снова ответил Беляй.' },
  { word: 'Ваня', expect: 'person', text: 'Ваня, послушай меня. Ваня, послушай ещё раз.' },
]

/** Reject-сет: только начало предложения/реплики в кавычках — НЕ person. */
export const REJECT_CASES: FixtureCase[] = [
  { word: 'Вскоре', expect: 'reject', text: 'Вскоре всё стихло. Вскоре он вернулся.' },
  { word: 'Добро', expect: 'reject', text: 'Добро пожаловать. Добро тут не в чести.' },
  { word: 'Будто', expect: 'reject', text: 'Будто он знал. Будто было тихо.' },
  { word: 'Пошли', expect: 'reject', text: 'Пошли домой. Пошли скорее.' },
  { word: 'Погляжу', expect: 'reject', text: 'Погляжу ещё. Погляжу потом.' },
  { word: 'Где-то', expect: 'reject', text: 'Где-то далеко. Где-то рядом.' },
  { word: 'Большой', expect: 'reject', text: 'Большой дом стоял. Большой был тот двор.' },
  { word: 'Люди', expect: 'reject', text: 'Люди шумели. Люди ждали.' },
  { word: 'Дегустация', expect: 'reject', text: 'Дегустация прошла. Дегустация удалась.' },
]

/** Reject-сет в кавычках-репликах: «— Вскоре …» / ««Вскоре …»» — начало реплики → НЕ person. */
export const REJECT_QUOTE_CASES: FixtureCase[] = [
  { word: 'Вскоре', expect: 'reject', text: 'Он сказал: «Вскоре всё стихло». Она ответила: «Вскоре он вернётся».' },
  { word: 'Добро', expect: 'reject', text: '— Добро пожаловать, — сказал он. — Добро пожаловать снова.' },
  { word: 'Будто', expect: 'reject', text: '«Будто он знал», — прошептал он. «Будто было тихо», — кивнула она.' },
  { word: 'Большой', expect: 'reject', text: '— Большой дом, — заметил он. — Большой был тот двор.' },
]

/** Не-имя-подобные (place или reject, но НЕ person). */
export const NOT_PERSON_CASES: FixtureCase[] = [
  { word: 'Зенит', expect: 'reject', text: 'Зенит был высоко. Зенит сиял.' },
  { word: 'ЦУП', expect: 'place', text: 'Он работал в ЦУП. Потом вернулся в ЦУП.' },
  { word: 'Солнце', expect: 'reject', text: 'Солнце встало. Солнце село.' },
  { word: 'Марса', expect: 'reject', text: 'Марса небо красное. Марса пыль везде.', lemma: 'марс' },
  { word: 'Мирская', expect: 'reject', text: 'Мирская суета. Мирская жизнь.' },
  { word: 'Земле', expect: 'place', text: 'Он жил на Земле. Потом вернулся на Земле.', lemma: 'земля' },
  { word: 'Земли', expect: 'place', text: 'Он шёл по Земли. Потом по Земли снова.', lemma: 'земля' },
]

/** Person-сет: mid-sentence или адресация («— Федя!», «посмотрел на Федю», «Федя сказал»). */
export const PERSON_CASES: FixtureCase[] = [
  { word: 'Федя', expect: 'person', text: '— Федя! — позвал он. Федя сказал, что придет. Он посмотрел на Федю.' },
  { word: 'Староста', expect: 'person', text: 'Староста сказал слово. Он позвал старосту. Староста, подойди!' },
  { word: 'Беляй', expect: 'person', text: 'Беляй кивнул. Он позвал Беляя. Беляй, ко мне!' },
  { word: 'Ваня', expect: 'person', text: 'Ваня сказал правду. Он посмотрел на Ваню. — Ваня, ты где?' },
  { word: 'Коли', expect: 'person', text: 'Он позвал Коли. Коли кивнул. — Коли, сюда!' },
]

/** Registered-lemma: склонённые формы зарегистрированного имени — НЕ кандидаты вовсе. */
export const REGISTERED_CASES: FixtureCase[] = [
  {
    word: 'Петра',
    expect: 'none',
    text: 'Пришёл Пётр. Видел Петра. Петра позвали. Снова Петра.',
    registered: [{ name: 'Пётр', type: 'character' }],
  },
  {
    word: 'Петру',
    expect: 'none',
    text: 'Пётр кивнул. Сказал Петру. Снова Петру.',
    registered: [{ name: 'Пётр', type: 'character' }],
  },
]

/** Lemma-кейсы: лемма склонённой формы. */
export const LEMMA_CASES: FixtureCase[] = [
  { word: 'Марса', expect: 'reject', text: 'Марса небо красное. Марса пыль.', lemma: 'марс' },
  { word: 'Земле', expect: 'place', text: 'На Земле жили. На Земле росли.', lemma: 'земля' },
]

export const ALL_FIXTURE_CASES: FixtureCase[] = [
  ...REJECT_CASES,
  ...REJECT_QUOTE_CASES,
  ...REJECT_REPLICA_CASES,
  ...ACCEPT_CONTEXT_CASES,
  ...NOT_PERSON_CASES,
  ...PERSON_CASES,
  ...REGISTERED_CASES,
]
