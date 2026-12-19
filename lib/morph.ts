/**
 * Русская морфология для анализатора (чистый TS, без DOM/сети).
 * - normalizeYo: ё → е, нижний регистр — единая нормализация для сопоставления;
 * - forwardForms(name): падежные формы имени (мужские на согласный с беглой гласной,
 *   женские -а/-я, несклоняемые);
 * - reverseLemmas(token): обратные гипотезы леммы (для фильтра кандидатов и группировки).
 */

/** Нормализация: нижний регистр + ё → е (токены и леммы для сравнения). */
export function normalizeYo(s: string): string {
  return s.toLowerCase().replace(/ё/g, 'е')
}

const VOWELS = 'аеёиоуыэюя'
const INDECLINABLE = ['о', 'е', 'и', 'у', 'ю', 'э', 'ы']
const FEMALE_ENDINGS = ['а', 'я', 'ия', 'ья']

/**
 * Беглая гласная в основе мужского имени на согласный (по нормализованной форме, ё→е):
 * Павел → павел → павл, Пётр → петр, Огонёк → ого́нек → огонек → огонк.
 */
const FLEET_VOWELS: { re: RegExp; to: string }[] = [
  { re: /ец$/, to: '' },
  { re: /ок$/, to: 'к' },
  { re: /ек$/, to: 'к' },
  { re: /ел$/, to: 'л' },
  { re: /ер$/, to: 'р' },
  { re: /ей$/, to: 'я' },
  { re: /е$/, to: '' },
  { re: /о$/, to: '' },
]

/** Стем с беглой гласной: применяется к основе (нормализованной) на согласный. */
function fleetStem(baseNorm: string): string | null {
  if (!baseNorm) return null
  const last = baseNorm.slice(-1)
  if (VOWELS.includes(last)) return null
  for (const rule of FLEET_VOWELS) {
    if (rule.re.test(baseNorm)) {
      const stemmed = baseNorm.replace(rule.re, rule.to)
      if (stemmed.length >= 2 && stemmed !== baseNorm) return stemmed
    }
  }
  return null
}

/** Все падежные формы слова (с сохранением исходной капитализации первого вхождения). */
export function forwardForms(name: string): string[] {
  const n = name.trim()
  if (!n) return []
  const lower = normalizeYo(n)
  const out = new Set<string>([n])
  const last = lower.slice(-1)
  if (INDECLINABLE.includes(last)) return [...out]

  const isFemale = FEMALE_ENDINGS.some((e) => lower.endsWith(e))
  if (isFemale) {
    // Стем — с сохранением регистра среза исходного слова.
    const lowerStem = lower.slice(0, -1)
    const soft = lower.endsWith('я')
    const cap = n[0] === n[0].toUpperCase() && n[0] !== n[0].toLowerCase()
    const mk = (suf: string) => (cap ? lowerStem.charAt(0).toUpperCase() + lowerStem.slice(1) + suf : lowerStem + suf)
    out.add(mk(soft ? 'и' : 'ы'))
    out.add(mk('е'))
    out.add(mk('у'))
    out.add(mk(soft ? 'ей' : 'ой'))
    if (soft) out.add(mk('ю'))
    return [...out]
  }

  // Мужское на согласный: основа = всё слово (нормализованное) + вариант с беглой гласной.
  // Для каждой основы — полный набор падежных окончаний.
  const bases = [lower]
  const stem = fleetStem(lower)
  if (stem) bases.push(stem)
  const capitalized = n[0] === n[0].toUpperCase() && n[0] !== n[0].toLowerCase()
  const SOFT_SIGN_OR_Y = /[ьй]$/.test(lower)
  for (const base of bases) {
    const b = capitalized ? base.charAt(0).toUpperCase() + base.slice(1) : base
    if (SOFT_SIGN_OR_Y && base === lower) {
      // Мягкий знак / й: Василий → Василия/Василию/Василием/Василии; Костыль → Костыля/Костылю/Костылём/Костыле.
      const root = base.slice(0, -1)
      const br = capitalized ? root.charAt(0).toUpperCase() + root.slice(1) : root
      out.add(br + 'я')
      out.add(br + 'ю')
      out.add(br + 'ем')
      out.add(br + 'е')
      out.add(br + 'и')
      continue
    }
    out.add(b + 'а')
    out.add(b + 'у')
    out.add(b + 'ом')
    out.add(b + 'е')
    out.add(b + 'я')
    out.add(b + 'ю')
    out.add(b + 'ем')
  }
  return [...out]
}

const ENDINGS_CASE: { ending: string; suffixes: string[] }[] = [
  // -а/-я → base | base+а | base+я
  { ending: 'а', suffixes: ['', 'а', 'я'] },
  { ending: 'я', suffixes: ['', 'а', 'я'] },
  // -ы/-и → base+а | base+я
  { ending: 'ы', suffixes: ['а', 'я'] },
  { ending: 'и', suffixes: ['а', 'я', 'ь', ''] },
  // -е → base+а | base+я | base
  { ending: 'е', suffixes: ['а', 'я', ''] },
  // -у/-ю → base+а | base+я
  { ending: 'у', suffixes: ['а', 'я', ''] },
  { ending: 'ю', suffixes: ['а', 'я', ''] },
  // творительный: -ом/-ем/-ой/-ей → base | base+а | base+я
  { ending: 'ом', suffixes: ['', 'а', 'я'] },
  { ending: 'ем', suffixes: ['', 'а', 'я', 'ь'] },
  { ending: 'ой', suffixes: ['а', 'я', ''] },
  { ending: 'ей', suffixes: ['а', 'я', 'ь', ''] },
  // родительный мн.: -ов/-ев → base
  { ending: 'ов', suffixes: [''] },
  { ending: 'ев', suffixes: ['', 'ь'] },
]

/**
 * Обратные гипотезы леммы токена (нормализованные: нижний регистр, ё→е).
 * Пример: «Петра» → ['петр', 'петра', 'петря']; «Земле» → ['земль', 'земля', 'земле'...].
 */
const lemmaCache = new Map<string, string[]>()
export function reverseLemmas(token: string): string[] {
  const t = normalizeYo(token.trim())
  if (!t) return []
  const cached = lemmaCache.get(t)
  if (cached) return cached
  const out = new Set<string>([t])
  for (const rule of ENDINGS_CASE) {
    if (!t.endsWith(rule.ending)) continue
    const base = t.slice(0, -rule.ending.length)
    if (base.length < 2) continue
    for (const suf of rule.suffixes) out.add(base + suf)
  }
  // Беглая гласная: «петра» могло прийти от «петр» (уже есть) или «петр» ← «петр»+а;
  // для жен. «петля» → «петель» маловероятно — не добавляем.
  const res = [...out]
  lemmaCache.set(t, res)
  return res
}
