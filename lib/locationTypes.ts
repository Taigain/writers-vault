/** Типы локаций и иерархия (дерево/проверка циклов) — чистый TS для сервера, клиента и unit-тестов. */

export const LOCATION_TYPES = [
  'world',
  'continent',
  'country',
  'state',
  'region',
  'city',
  'town',
  'village',
  'district',
  'landmark',
  'building',
  'room',
  'other',
] as const

export type LocationType = (typeof LOCATION_TYPES)[number]

export const LOCATION_TYPE_I18N_KEY: Record<LocationType, string> = {
  world: 'locationTypeWorld',
  continent: 'locationTypeContinent',
  country: 'locationTypeCountry',
  state: 'locationTypeState',
  region: 'locationTypeRegion',
  city: 'locationTypeCity',
  town: 'locationTypeTown',
  village: 'locationTypeVillage',
  district: 'locationTypeDistrict',
  landmark: 'locationTypeLandmark',
  building: 'locationTypeBuilding',
  room: 'locationTypeRoom',
  other: 'locationTypeOther',
}

/** Валидность типа локации (используется при create/update). */
export function isLocationType(value: unknown): value is LocationType {
  return typeof value === 'string' && (LOCATION_TYPES as readonly string[]).includes(value)
}

/** Безопасная нормализация типа: пустой/невалидный → fallback ('city' по умолчанию). */
export function parseLocationType(value: unknown, fallback: LocationType = 'city'): LocationType {
  return isLocationType(value) ? value : fallback
}

export type LocationTreeNodeInput = {
  id: string
  name?: string
  parentLocationId?: string | null
  type?: string
}

export type LocationTreeNode<T extends LocationTreeNodeInput = LocationTreeNodeInput> = {
  node: T
  children: LocationTreeNode<T>[]
}

/**
 * Строгая проверка потомка: true, если candidateId — потомок ancestorId в иерархии
 * (ancestorId → ... → candidateId по parentLocationId). Итеративно, с защитой от циклов в данных.
 */
export function isDescendant(
  ancestorId: string,
  candidateId: string,
  locations: readonly LocationTreeNodeInput[],
): boolean {
  if (!ancestorId || !candidateId || ancestorId === candidateId) return false
  const parentOf = new Map<string, string | null | undefined>()
  for (const l of locations) parentOf.set(l.id, l.parentLocationId)
  let cur: string | null | undefined = parentOf.get(candidateId)
  const visited = new Set<string>([candidateId])
  let guard = 0
  while (cur && guard++ < locations.length + 5) {
    if (cur === ancestorId) return true
    if (visited.has(cur)) return false
    visited.add(cur)
    cur = parentOf.get(cur)
  }
  return false
}

/** Разрешён ли такой родитель для локации id (не сама себя, не потомок; null — снять родителя). */
export function canBeParentOf(
  id: string,
  candidateParentId: string | null | undefined,
  locations: readonly LocationTreeNodeInput[],
): boolean {
  if (!candidateParentId) return true
  if (candidateParentId === id) return false
  if (!locations.some((l) => l.id === candidateParentId)) return false
  return !isDescendant(id, candidateParentId, locations)
}

/**
 * Дерево локаций: корни (parentLocationId=null или родитель вне списка) и дочерние узлы.
 * Возвращает корневые узлы; структура обёрток гарантированно ациклична.
 */
export function buildTree<T extends LocationTreeNodeInput>(
  locations: readonly T[],
): LocationTreeNode<T>[] {
  const byId = new Map<string, LocationTreeNode<T>>()
  for (const l of locations) byId.set(l.id, { node: l, children: [] })
  const roots: LocationTreeNode<T>[] = []
  for (const l of locations) {
    const wrapped = byId.get(l.id)!
    const pid = l.parentLocationId ?? null
    if (pid && pid !== l.id && byId.has(pid)) {
      byId.get(pid)!.children.push(wrapped)
    } else {
      roots.push(wrapped)
    }
  }
  return roots
}

/**
 * Фильтр дерева по запросу: оставляет совпадения по имени и их предков (чтобы контекст не терялся).
 * matchedIds — id совпавших узлов (для авто-разворачивания ветвей при поиске).
 */
export function filterTreeByName<T extends LocationTreeNodeInput>(
  nodes: readonly LocationTreeNode<T>[],
  query: string,
): { nodes: LocationTreeNode<T>[]; matchedIds: Set<string> } {
  const q = query.trim().toLowerCase()
  const matchedIds = new Set<string>()
  if (!q) return { nodes: [...nodes], matchedIds }
  const walk = (list: readonly LocationTreeNode<T>[]): LocationTreeNode<T>[] => {
    const out: LocationTreeNode<T>[] = []
    for (const n of list) {
      const own = String(n.node.name ?? '').toLowerCase().includes(q)
      if (own) matchedIds.add(n.node.id)
      const childMatches = walk(n.children)
      if (own || childMatches.length > 0) out.push({ node: n.node, children: childMatches })
    }
    return out
  }
  return { nodes: walk(nodes), matchedIds }
}

/** Карта глубины уровня (0 — корень) для отступов и селекта родителя. */
export function nodeDepthMap<T extends LocationTreeNodeInput>(
  roots: readonly LocationTreeNode<T>[],
): Map<string, number> {
  const map = new Map<string, number>()
  const walk = (list: readonly LocationTreeNode<T>[], depth: number) => {
    for (const n of list) {
      if (!map.has(n.node.id)) {
        map.set(n.node.id, depth)
        walk(n.children, depth + 1)
      }
    }
  }
  walk(roots, 0)
  return map
}
