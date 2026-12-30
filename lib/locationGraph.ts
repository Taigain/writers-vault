/**
 * Лейаут схемы локаций (tech-tree): чистый TS без DOM/Prisma.
 * Вертикальное ветвление: y = depth * LEVEL_GAP_Y (140), листья — последовательные x-слоты (шаг 190),
 * родитель — среднее x своих видимых детей; пост-проход по уровням гарантирует отсутствие пересечений карточек.
 * Орфаны (родитель отсутствует в списке) и узлы с циклом в данных становятся корнями (уровень 0).
 */
import { isDescendant, parseLocationType } from './locationTypes.ts'

export const GRAPH_NODE_W = 160
export const GRAPH_NODE_H = 84
export const GRAPH_LEVEL_Y = 140
export const GRAPH_SLOT_X = 190

export interface LocationGraphInput {
  id: string
  name?: string | null
  type?: string | null
  parentLocationId?: string | null
}

export interface LocationGraphNode {
  id: string
  name: string
  type: string
  depth: number
  x: number
  y: number
  childrenCount: number
}

export interface LocationGraphEdge {
  from: string
  to: string
}

export interface LocationGraphLayout {
  nodes: LocationGraphNode[]
  edges: LocationGraphEdge[]
  width: number
  height: number
}

/**
 * Tidy-tree вертикальный лейаут (алиас layoutLocationGraph).
 * Сортировка соседей детерминирована по (name.toLowerCase(), id). collapsedIds скрывает потомков узла,
 * но сохраняет его настоящий childrenCount (число прямых детей в полной иерархии).
 */
export function tidyTreeLayout(
  locations: readonly LocationGraphInput[],
  collapsedIds: Iterable<string> = [],
): LocationGraphLayout {
  const collapsed = new Set(collapsedIds)
  const items = new Map<string, LocationGraphInput>()
  for (const l of locations ?? []) if (l && l.id && !items.has(l.id)) items.set(l.id, l)
  if (items.size === 0) return { nodes: [], edges: [], width: 0, height: 0 }

  // Родитель: только существующий в списке и не образующий цикл; иначе — корень (орфан → depth 0).
  const parentOf = new Map<string, string | null>()
  const allInputs = [...items.values()].map((l) => ({ id: l.id, name: l.name ?? undefined }))
  for (const l of items.values()) {
    const pid = l.parentLocationId ?? null
    if (pid && pid !== l.id && items.has(pid) && !isDescendant(l.id, pid, allInputs)) {
      parentOf.set(l.id, pid)
    } else {
      parentOf.set(l.id, null)
    }
  }

  // Полное множество прямых детей (для childrenCount) и упорядоченный список детей для обхода.
  const fullChildren = new Map<string, string[]>()
  const sortIds = (ids: string[]) =>
    ids.sort((a, b) => {
      const na = (items.get(a)?.name ?? '').toLowerCase()
      const nb = (items.get(b)?.name ?? '').toLowerCase()
      return na !== nb ? (na < nb ? -1 : 1) : a < b ? -1 : a > b ? 1 : 0
    })
  for (const id of items.keys()) fullChildren.set(id, [])
  for (const [id, pid] of parentOf.entries()) if (pid) fullChildren.get(pid)!.push(id)
  for (const ids of fullChildren.values()) sortIds(ids)

  // Видимые дети с учётом свёрнутых поддеревьев.
  const visibleChildren = new Map<string, string[]>()
  for (const [id, ids] of fullChildren.entries()) visibleChildren.set(id, collapsed.has(id) ? [] : ids.slice())

  // Порядок корней: по (name, id) среди parentOf === null.
  const rootIds: string[] = []
  for (const [id, pid] of parentOf.entries()) if (pid === null) rootIds.push(id)
  sortIds(rootIds)

  // Обход дерева (защита от циклов/повторов через visited).
  const nodes: LocationGraphNode[] = []
  const nodeIndex = new Map<string, LocationGraphNode>()
  const edges: LocationGraphEdge[] = []
  let leafSlot = 0

  const visit = (id: string, depth: number): number => {
    if (nodeIndex.has(id)) return nodeIndex.get(id)!.x
    const src = items.get(id)!
    const kids = visibleChildren.get(id) ?? []
    const node: LocationGraphNode = {
      id,
      name: src.name ?? '',
      type: parseLocationType(src.type),
      depth,
      x: 0,
      y: depth * GRAPH_LEVEL_Y,
      childrenCount: (fullChildren.get(id) ?? []).length,
    }
    nodeIndex.set(id, node)
    nodes.push(node)
    if (kids.length === 0) {
      node.x = leafSlot * GRAPH_SLOT_X
      leafSlot += 1
    } else {
      let sum = 0
      for (const kid of kids) {
        const kx = visit(kid, depth + 1)
        edges.push({ from: id, to: kid })
        sum += kx
      }
      node.x = sum / kids.length
    }
    return node.x
  }

  // Узлы, достижимые по ПОЛНОЙ иерархии от корней (свёрнутые потомки сюда входят и НЕ выводятся отдельно).
  const reachableByTree = new Set<string>()
  const markReachable = (id: string) => {
    if (reachableByTree.has(id)) return
    reachableByTree.add(id)
    for (const kid of fullChildren.get(id) ?? []) markReachable(kid)
  }
  for (const r of rootIds) markReachable(r)

  for (const r of rootIds) visit(r, 0)
  // Страховка только для циклических узлов (недостижимых от корней даже по полной иерархии).
  for (const id of items.keys()) {
    if (!reachableByTree.has(id) && !nodeIndex.has(id)) {
      visit(id, 0)
    }
  }

  // Гарантия отсутствия пересечений: в пределах одного уровня depth (один y) x соседей разнесены минимум на GRAPH_SLOT_X.
  const byDepth = new Map<number, LocationGraphNode[]>()
  for (const n of nodes) {
    const arr = byDepth.get(n.depth) ?? []
    arr.push(n)
    byDepth.set(n.depth, arr)
  }
  for (const arr of byDepth.values()) {
    arr.sort((a, b) => a.x - b.x)
    for (let i = 1; i < arr.length; i++) {
      if (arr[i].x - arr[i - 1].x < GRAPH_SLOT_X) arr[i].x = arr[i - 1].x + GRAPH_SLOT_X
    }
  }

  const maxX = Math.max(0, ...nodes.map((n) => n.x))
  const maxY = Math.max(0, ...nodes.map((n) => n.y))
  return { nodes, edges, width: maxX + GRAPH_NODE_W, height: maxY + GRAPH_NODE_H + 40 }
}

/** Алиас лейаута по задаче. */
export const layoutLocationGraph = tidyTreeLayout
/**
 * Ортогональный elbow-коннектор от точки (x1, y1) к (x2, y2) через середину по вертикали со скруглёнными углами Q.
 */
export function elbowPath(x1: number, y1: number, x2: number, y2: number, radius = 12): string {
  if (Math.abs(x1 - x2) < 0.5) return `M ${round2(x1)} ${round2(y1)} L ${round2(x2)} ${round2(y2)}`
  const midY = (y1 + y2) / 2
  const r = Math.max(
    0,
    Math.min(radius, Math.abs(midY - y1), Math.abs(y2 - midY), Math.abs(x2 - x1) / 2),
  )
  const dir = x2 > x1 ? 1 : -1
  if (r < 0.5) {
    return `M ${round2(x1)} ${round2(y1)} L ${round2(x1)} ${round2(midY)} L ${round2(x2)} ${round2(midY)} L ${round2(x2)} ${round2(y2)}`
  }
  return [
    `M ${round2(x1)} ${round2(y1)}`,
    `L ${round2(x1)} ${round2(midY - r)}`,
    `Q ${round2(x1)} ${round2(midY)} ${round2(x1 + dir * r)} ${round2(midY)}`,
    `L ${round2(x2 - dir * r)} ${round2(midY)}`,
    `Q ${round2(x2)} ${round2(midY)} ${round2(x2)} ${round2(midY + r)}`,
    `L ${round2(x2)} ${round2(y2)}`,
  ].join(' ')
}

function round2(n: number): number {
  return Math.round(n * 100) / 100
}

