/** Типы и валидация существ бестиария — чистый TS для сервера, клиента и unit-тестов. */

export const CREATURE_KINDS = [
  'beast',
  'undead',
  'spirit',
  'dragon',
  'construct',
  'fae',
  'aberration',
  'elemental',
  'other',
] as const

export type CreatureKind = (typeof CREATURE_KINDS)[number]

export const CREATURE_KIND_I18N_KEY: Record<CreatureKind, string> = {
  beast: 'creatureKindBeast',
  undead: 'creatureKindUndead',
  spirit: 'creatureKindSpirit',
  dragon: 'creatureKindDragon',
  construct: 'creatureKindConstruct',
  fae: 'creatureKindFae',
  aberration: 'creatureKindAberration',
  elemental: 'creatureKindElemental',
  other: 'creatureKindOther',
}

export const CREATURE_DANGER_MIN = 1
export const CREATURE_DANGER_MAX = 5

export function isCreatureKind(value: unknown): value is CreatureKind {
  return typeof value === 'string' && (CREATURE_KINDS as readonly string[]).includes(value)
}

export function parseCreatureKind(value: unknown, fallback: CreatureKind = 'beast'): CreatureKind {
  return isCreatureKind(value) ? value : fallback
}

export function isCreatureDanger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= CREATURE_DANGER_MIN && value <= CREATURE_DANGER_MAX
}

export function parseCreatureDanger(value: unknown, fallback = CREATURE_DANGER_MIN): number {
  const n = typeof value === 'number' ? value : Number(String(value ?? '').trim())
  if (!Number.isFinite(n)) return fallback
  const i = Math.round(n)
  return i < CREATURE_DANGER_MIN ? CREATURE_DANGER_MIN : i > CREATURE_DANGER_MAX ? CREATURE_DANGER_MAX : i
}

export type CreaturePackRow = {
  id: string
  name: string
  kind: string
  danger: number
  habitatName: string | null
  habitatLocationId: string | null
  desc: string
  abilities: string
  weaknesses: string
  imageBase64: string | null
  aliases: string
  nameForms: string
  nicknames: string
}

/** Сериализация существ для архива .wvproj (сохраняем исходный id и имя локации ареала для сопоставления). */
export function packCreaturesToRows(
  rows: readonly {
    id: string
    name: string
    kind: string
    danger: number
    habitatLocationId: string | null
    habitat?: { name: string | null } | null
    habitatName?: string | null
    desc: string
    abilities: string
    weaknesses: string
    imageBase64: string | null
    aliases: string
    nameForms: string
    nicknames: string
  }[],
): CreaturePackRow[] {
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    kind: parseCreatureKind(r.kind),
    danger: parseCreatureDanger(r.danger),
    habitatName: r.habitat?.name ?? r.habitatName ?? null,
    habitatLocationId: r.habitatLocationId ?? null,
    desc: r.desc ?? '',
    abilities: r.abilities ?? '',
    weaknesses: r.weaknesses ?? '',
    imageBase64: r.imageBase64 ?? null,
    aliases: r.aliases ?? '',
    nameForms: r.nameForms ?? '',
    nicknames: r.nicknames ?? '',
  }))
}

/**
 * Сборка data-полей для импорта существа из .wvproj:
 * - id не копируется (Prisma генерирует новый cuid при create — гарантированно новые id);
 * - habitat сопоставляется по ИМЕНИ локации в новой книге (locNewIdByName: нормализованное имя → новый id),
 *   с запасным сопоставлением через старый id карты локаций, иначе null (без битых внешних ключей).
 */
export function buildImportedCreatureData(
  raw: Record<string, unknown>,
  locNewIdByName: Map<string, string>,
  locNewIdByOldId?: Map<string, string>,
): {
  name: string
  kind: string
  danger: number
  habitatLocationId: string | null
  desc: string
  abilities: string
  weaknesses: string
  imageBase64: string | null
  aliases: string
  nameForms: string
  nicknames: string
} {
  const oldHabId = typeof raw.habitatLocationId === 'string' ? raw.habitatLocationId : ''
  const habitatObj = raw.habitat as { name?: unknown } | null | undefined
  const directName =
    typeof raw.habitatName === 'string'
      ? raw.habitatName
      : habitatObj && typeof habitatObj.name === 'string'
        ? habitatObj.name
        : ''
  const byName = directName.trim()
    ? locNewIdByName.get(directName.trim().toLowerCase()) ?? null
    : null
  const byOldId = oldHabId && locNewIdByOldId ? locNewIdByOldId.get(oldHabId) ?? null : null
  return {
    name: String(raw.name ?? '').trim() || '—',
    kind: parseCreatureKind(raw.kind),
    danger: parseCreatureDanger(raw.danger),
    habitatLocationId: byName ?? byOldId ?? null,
    desc: String(raw.desc ?? ''),
    abilities: String(raw.abilities ?? ''),
    weaknesses: String(raw.weaknesses ?? ''),
    imageBase64: typeof raw.imageBase64 === 'string' ? raw.imageBase64 : null,
    aliases: String(raw.aliases ?? ''),
    nameForms: String(raw.nameForms ?? ''),
    nicknames: String(raw.nicknames ?? ''),
  }
}
