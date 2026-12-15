export type Rect = { left: number; top: number; width: number; height: number }
export type Size = { width: number; height: number }
export type Viewport = { width: number; height: number }
export type Side = 'right' | 'left' | 'above' | 'below'

export const HIGHLIGHT_PAD = 4
export const HIGHLIGHT_MIN = 8
export const CARD_MARGIN = 12
export const CARD_GAP = 12

/** Прямоугольник подсветки: pad 4, клампится к viewport, min размер 8px. */
export function highlightRect(target: Rect, viewport: Viewport): Rect {
  let left = target.left - HIGHLIGHT_PAD
  let top = target.top - HIGHLIGHT_PAD
  let width = target.width + HIGHLIGHT_PAD * 2
  let height = target.height + HIGHLIGHT_PAD * 2
  if (left < 0) {
    width += left
    left = 0
  }
  if (top < 0) {
    height += top
    top = 0
  }
  if (left + width > viewport.width) width = viewport.width - left
  if (top + height > viewport.height) height = viewport.height - top
  width = Math.max(HIGHLIGHT_MIN, width)
  height = Math.max(HIGHLIGHT_MIN, height)
  return { left, top, width, height }
}

function overlaps(a: Rect, b: Rect): boolean {
  return a.left < b.left + b.width && b.left < a.left + a.width && a.top < b.top + b.height && b.top < a.top + a.height
}

function overlapArea(a: Rect, b: Rect): number {
  const w = Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left)
  const h = Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top)
  return w > 0 && h > 0 ? w * h : 0
}

function clampCard(x: number, y: number, card: Size, vp: Viewport): { left: number; top: number } {
  const maxX = Math.max(CARD_MARGIN, vp.width - card.width - CARD_MARGIN)
  const maxY = Math.max(CARD_MARGIN, vp.height - card.height - CARD_MARGIN)
  return {
    left: Math.max(CARD_MARGIN, Math.min(maxX, x)),
    top: Math.max(CARD_MARGIN, Math.min(maxY, y)),
  }
}

/**
 * Размещение карточки относительно подсветки: выбираем сторону с максимальным свободным местом,
 * позиция клампится в viewport с margin 12, пересечение с подсветкой запрещено; если все стороны
 * пересекают (малый viewport) — сторона с минимальным перекрытием и сдвиг по свободной оси.
 */
export function cardPlacement(
  hl: Rect,
  card: Size,
  vp: Viewport,
  gap: number = CARD_GAP,
): { left: number; top: number; side: Side } {
  const spaces: Record<Side, number> = {
    right: vp.width - (hl.left + hl.width) - gap - CARD_MARGIN,
    left: hl.left - gap - CARD_MARGIN,
    above: hl.top - gap - CARD_MARGIN,
    below: vp.height - (hl.top + hl.height) - gap - CARD_MARGIN,
  }
  const order: Side[] = (['right', 'left', 'below', 'above'] as Side[]).sort((a, b) => spaces[b] - spaces[a])

  const cand = (side: Side): { left: number; top: number } => {
    if (side === 'right') return clampCard(hl.left + hl.width + gap, hl.top, card, vp)
    if (side === 'left') return clampCard(hl.left - gap - card.width, hl.top, card, vp)
    if (side === 'above') return clampCard(hl.left, hl.top - gap - card.height, card, vp)
    return clampCard(hl.left, hl.top + hl.height + gap, card, vp)
  }

  for (const side of order) {
    const p = cand(side)
    const r: Rect = { left: p.left, top: p.top, width: card.width, height: card.height }
    if (!overlaps(r, hl)) return { ...p, side }
  }

  // Малый viewport: минимальное перекрытие и сдвиг по свободной оси.
  let best = order[0]
  let bestArea = Number.POSITIVE_INFINITY
  for (const side of order) {
    const p = cand(side)
    const r: Rect = { left: p.left, top: p.top, width: card.width, height: card.height }
    const area = overlapArea(r, hl)
    if (area < bestArea) {
      bestArea = area
      best = side
    }
  }
  const p = cand(best)
  // Сдвиг по свободной оси: если горизонтально есть место справа/слева — уводим за пределы подсветки.
  const rightX = hl.left + hl.width + gap
  const leftX = hl.left - gap - card.width
  if (rightX + card.width + CARD_MARGIN <= vp.width) {
    return { left: rightX, top: p.top, side: 'right' }
  }
  if (leftX >= CARD_MARGIN) {
    return { left: leftX, top: p.top, side: 'left' }
  }
  const belowY = hl.top + hl.height + gap
  const aboveY = hl.top - gap - card.height
  if (belowY + card.height + CARD_MARGIN <= vp.height) {
    return { left: p.left, top: belowY, side: 'below' }
  }
  if (aboveY >= CARD_MARGIN) {
    return { left: p.left, top: aboveY, side: 'above' }
  }
  return { ...p, side: best }
}

/** Нужно ли проскроллить цель: её rect вне вьюпорта или нулевой. */
export function needsScroll(rect: Rect, viewport: Viewport): boolean {
  if (rect.width <= 0 || rect.height <= 0) return true
  return rect.top < 0 || rect.left < 0 || rect.top + rect.height > viewport.height || rect.left + rect.width > viewport.width
}
