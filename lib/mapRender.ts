/**
 * Слоистый рендер карты v2 (canvas 2D). Чистые функции отрисовки слоёв:
 * море (акварельный градиент+шум+волны), суша (пергамент+зерно), берег (контур+свечение),
 * озёра, реки (тейпер), гребни (штампы), деревья (кластеры в лесных биомах), снег на кромках.
 * Координаты генератора (width×height рабочей сетки) масштабируются в размер холста.
 */
import type { GeneratedMap } from './mapgen.ts'
import { BIOME_FOREST, BIOME_SNOW, BIOME_TUNDRA, BIOME_DESERT, BIOME_GRASS } from './mapgen.ts'
import { biomeFill, MAP_PALETTES, type MapPalette } from './mapPalettes.ts'
import { pickStamp, stampJitter, type StampId, type StampImage } from './mapStamps.ts'

export type RenderStats = {
  ridgeStamps: number
  treeStamps: number
  riverMaxWidth: number
  coastInk: string | null
  settlementIcons?: number
  roadStrokePresent?: boolean
  groundPattern?: 'png' | 'procedural'
  /** Размеры штампов в px (28*scale): среднее и максимум для audit порогов. */
  treeSizeSum?: number
  treeMaxSize?: number
  ridgeSizeSum?: number
  ridgeMaxSize?: number
  settlementSize?: number
  /** Максимальный |rotation| гор, в градусах (вертикальные горы + jitter ±8° → ≤10°). */
  ridgeRotationMax?: number
  /** №140: нет белого halo у поселений, макс ширина дорог, ширина и alpha берега. */
  settlementHalo?: boolean
  roadMaxWidth?: number
  coastLineWidth?: number
  coastAlpha?: number
}

export type RoadType = 'track' | 'paved'
export type Road = { from: { x: number; y: number }; to: { x: number; y: number }; type: RoadType }

export type RenderAssets = {
  palette: MapPalette
  stamps: Map<StampId, StampImage>
  parchment: CanvasImageSource | null
  sea: CanvasImageSource | null
  grain: CanvasImageSource | null
  roadTrack?: CanvasImageSource | null
  roadPaved?: CanvasImageSource | null
  seed: number
  stats?: RenderStats
}

export const EMPTY_ASSETS: RenderAssets = {
  palette: MAP_PALETTES.default,
  stamps: new Map(),
  parchment: null,
  sea: null,
  grain: null,
  roadTrack: null,
  roadPaved: null,
  seed: 1,
}

function tilePattern(ctx: CanvasRenderingContext2D, img: CanvasImageSource | null): CanvasPattern | null {
  if (!img) return null
  try {
    return ctx.createPattern(img, 'repeat')
  } catch {
    return null
  }
}

/** Размеры растрового ассета (для seam-check); null, если недоступны. */
function imageSize(img: CanvasImageSource | null): { w: number; h: number } | null {
  if (!img) return null
  const src = img as unknown as { naturalWidth?: number; naturalHeight?: number; width?: number; height?: number }
  const w = src.naturalWidth ?? src.width ?? 0
  const h = src.naturalHeight ?? src.height ?? 0
  return w > 0 && h > 0 ? { w, h } : null
}

/**
 * Проверка бесшовности текстуры (диагностика): визуально PNG 1024×1024 рассчитаны на repeat;
 * при отсутствии DOM-канваса возвращаем null (нет данных), в браузере можно прогнать
 * getImageData-сравнение краёв. Возвращает 'seamless' | 'seamed' | null.
 */
export function checkTextureSeam(img: CanvasImageSource | null): 'seamless' | 'seamed' | null {
  if (!img || typeof document === 'undefined') return null
  const size = imageSize(img)
  if (!size) return null
  try {
    const c = document.createElement('canvas')
    c.width = size.w
    c.height = size.h
    const x = c.getContext('2d')
    if (!x) return null
    x.drawImage(img, 0, 0)
    const data = x.getImageData(0, 0, size.w, size.h).data
    let diff = 0
    let n = 0
    for (let y = 0; y < size.h; y += Math.max(1, Math.floor(size.h / 32))) {
      const a = (y * size.w) * 4
      const b = (y * size.w + (size.w - 1)) * 4
      diff += Math.abs(data[a] - data[b]) + Math.abs(data[a + 1] - data[b + 1]) + Math.abs(data[a + 2] - data[b + 2])
      n++
    }
    for (let xr = 0; xr < size.w; xr += Math.max(1, Math.floor(size.w / 32))) {
      const a = xr * 4
      const b = ((size.h - 1) * size.w + xr) * 4
      diff += Math.abs(data[a] - data[b]) + Math.abs(data[a + 1] - data[b + 1]) + Math.abs(data[a + 2] - data[b + 2])
      n++
    }
    const avg = n > 0 ? diff / (n * 3) : 0
    return avg < 40 ? 'seamless' : 'seamed'
  } catch {
    return null
  }
}

function drawStamp(
  ctx: CanvasRenderingContext2D,
  assets: RenderAssets,
  id: StampId,
  x: number,
  y: number,
  scale: number,
  rotation: number,
  group: 'ridge' | 'tree' | 'settlement',
  fallback: () => void,
): void {
  const stamp = assets.stamps.get(id)
  if (!stamp) {
    fallback()
    return
  }
  const size = 28 * scale
  const st = assets.stats
  if (st) {
    if (group === 'ridge') {
      st.ridgeStamps += 1
      st.ridgeSizeSum = (st.ridgeSizeSum ?? 0) + size
      st.ridgeMaxSize = Math.max(st.ridgeMaxSize ?? 0, size)
    } else if (group === 'tree') {
      st.treeStamps += 1
      st.treeSizeSum = (st.treeSizeSum ?? 0) + size
      st.treeMaxSize = Math.max(st.treeMaxSize ?? 0, size)
    } else {
      st.settlementIcons = (st.settlementIcons ?? 0) + 1
      st.settlementSize = Math.max(st.settlementSize ?? 0, size)
    }
  }
  ctx.save()
  // PNG-ассеты с запечёнными цветами не тонируем; SVG-wash — с палитровым alpha.
  ctx.globalAlpha = stamp.format === 'png' ? 1 : Math.max(0.45, Math.min(0.92, 0.58 + scale * 0.18))
  ctx.translate(x, y)
  ctx.rotate(rotation)
  ctx.drawImage(stamp.image, -size * 0.5, -size * 0.94, size, size)
  ctx.restore()
}

/** Слой 1: море — акварельный градиент + шум + лёгкие волны. */
export function drawSea(ctx: CanvasRenderingContext2D, w: number, h: number, seaLevel: number, assets: RenderAssets = EMPTY_ASSETS): void {
  const g = ctx.createLinearGradient(0, 0, 0, h)
  g.addColorStop(0, assets.palette.sea0)
  g.addColorStop(1, assets.palette.sea1)
  ctx.fillStyle = g
  ctx.fillRect(0, 0, w, h)
  const pat = tilePattern(ctx, assets.sea)
  if (pat) {
    ctx.save()
    ctx.globalAlpha = 0.35 + seaLevel * 0.1
    ctx.fillStyle = pat
    ctx.fillRect(0, 0, w, h)
    ctx.restore()
  } else {
    // Fallback: процедурный mottle без текстуры.
    ctx.save()
    ctx.globalAlpha = 0.12
    for (let i = 0; i < 40; i++) {
      const x = (stampJitter(assets.seed, i, 1, 3) * w)
      const y = (stampJitter(assets.seed, i, 2, 5) * h)
      const r = 14 + stampJitter(assets.seed, i, 3, 7) * 28
      ctx.fillStyle = assets.palette.sea0
      ctx.beginPath()
      ctx.arc(x, y, r, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.restore()
    if (assets.stats) assets.stats.groundPattern = 'procedural'
  }
  ctx.save()
  ctx.globalAlpha = 0.06
  ctx.strokeStyle = '#ffffff'
  ctx.lineWidth = 1
  for (let y = 8; y < h; y += 14) {
    ctx.beginPath()
    for (let x = 0; x <= w; x += 24) {
      const yy = y + Math.sin((x + y) * 0.03) * 2.2
      if (x === 0) ctx.moveTo(x, yy)
      else ctx.lineTo(x, yy)
    }
    ctx.stroke()
  }
  ctx.restore()
}

/** Слой 2: суша — пергамент по биомам + зерно (по пикселям рабочей сетки). */
export function drawLand(ctx: CanvasRenderingContext2D, map: GeneratedMap, w: number, h: number, assets: RenderAssets = EMPTY_ASSETS): void {
  const gw = map.width
  const gh = map.height
  const cellW = w / gw
  const cellH = h / gh
  for (let y = 0; y < gh; y++) {
    for (let x = 0; x < gw; x++) {
      const b = map.biome[y * gw + x]
      if (b === 0) continue
      ctx.fillStyle = biomeFill(assets.palette, b)
      ctx.fillRect(x * cellW, y * cellH, cellW + 1, cellH + 1)
    }
  }
  const grain = tilePattern(ctx, assets.grain) ?? tilePattern(ctx, assets.parchment)
  if (grain) {
    ctx.save()
    ctx.globalAlpha = 0.15
    ctx.fillStyle = grain
    ctx.fillRect(0, 0, w, h)
    ctx.restore()
    if (assets.stats) assets.stats.groundPattern = 'png'
  } else {
    // Fallback: процедурное зерно точками.
    ctx.save()
    ctx.globalAlpha = 0.08
    ctx.fillStyle = assets.palette.ink
    for (let i = 0; i < 240; i++) {
      const x = stampJitter(assets.seed, i, 11, 13) * w
      const y = stampJitter(assets.seed, i, 12, 17) * h
      ctx.fillRect(x, y, 1, 1)
    }
    ctx.restore()
    if (assets.stats) assets.stats.groundPattern = 'procedural'
  }
}

/** Слой 3: берег — мягкий акварельный контур + лёгкое свечение (замкнутый полигон, №140). */
export function drawCoast(ctx: CanvasRenderingContext2D, map: GeneratedMap, w: number, h: number, assets: RenderAssets = EMPTY_ASSETS): void {
  const sx = w / map.width
  const sy = h / map.height
  const lineWidth = 1.2
  const alpha = 0.55
  ctx.save()
  for (const poly of map.coast) {
    if (poly.points.length < 3) continue
    ctx.beginPath()
    poly.points.forEach((p, i) => {
      const x = p.x * sx
      const y = p.y * sy
      if (i === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    })
    ctx.closePath()
    ctx.globalAlpha = alpha
    ctx.shadowColor = 'rgba(255, 250, 235, 0.32)'
    ctx.shadowBlur = 3
    ctx.lineWidth = lineWidth
    ctx.strokeStyle = assets.palette.ink
    if (assets.stats) {
      assets.stats.coastInk = assets.palette.ink
      assets.stats.coastLineWidth = lineWidth
      assets.stats.coastAlpha = alpha
    }
    ctx.stroke()
  }
  ctx.restore()
}

/** Слой 4: озёра — неправильные впадины с ink-контуром. */
export function drawLakes(ctx: CanvasRenderingContext2D, map: GeneratedMap, w: number, h: number, assets: RenderAssets = EMPTY_ASSETS): void {
  const sx = w / map.width
  const sy = h / map.height
  ctx.save()
  for (const l of map.lakes) {
    const cx = l.x * sx
    const cy = l.y * sy
    const rx = l.r * sx * 1.05
    const ry = l.r * sy * 0.82
    const points = 10
    ctx.beginPath()
    for (let i = 0; i <= points; i++) {
      const a = (i / points) * Math.PI * 2
      const wobble = 0.78 + stampJitter(assets.seed, l.x + i, l.y, 61) * 0.44
      const px = cx + Math.cos(a) * rx * wobble
      const py = cy + Math.sin(a) * ry * (0.84 + stampJitter(assets.seed, l.x, l.y + i, 67) * 0.28)
      if (i === 0) ctx.moveTo(px, py)
      else ctx.lineTo(px, py)
    }
    ctx.closePath()
    ctx.fillStyle = assets.palette.lake
    ctx.fill()
    ctx.strokeStyle = assets.palette.ink
    ctx.lineWidth = 1.35
    ctx.shadowColor = 'rgba(255, 250, 235, 0.32)'
    ctx.shadowBlur = 3
    ctx.stroke()
  }
  ctx.restore()
}

/** Слой 5: реки — тейпер по стоку (ширина линии растёт с width). */
export function drawRivers(ctx: CanvasRenderingContext2D, map: GeneratedMap, w: number, h: number, assets: RenderAssets = EMPTY_ASSETS): void {
  const sx = w / map.width
  const sy = h / map.height
  ctx.save()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (const r of map.rivers) {
    if (r.points.length < 2) continue
    const maxW = Math.max(1.2, Math.min(3, 1.2 + r.width * 3.8))
    if (assets.stats) assets.stats.riverMaxWidth = Math.max(assets.stats.riverMaxWidth, maxW)
    for (let i = 1; i < r.points.length; i++) {
      // points идут от истока к устью; постепенно расширяем русло.
      const t = i / (r.points.length - 1)
      ctx.beginPath()
      ctx.moveTo(r.points[i - 1].x * sx, r.points[i - 1].y * sy)
      ctx.lineTo(r.points[i].x * sx, r.points[i].y * sy)
      ctx.lineWidth = 1.2 + (maxW - 1.2) * t
      ctx.strokeStyle = assets.palette.river
      ctx.stroke()
    }
  }
  ctx.restore()
}

/** Слой 6: гребни — векторные штампы гор по ridge-детекции. */
function proceduralPeak(ctx: CanvasRenderingContext2D, x: number, y: number, s: number): void {
  ctx.beginPath()
  ctx.moveTo(x - s, y + s * 0.6)
  ctx.lineTo(x, y - s)
  ctx.lineTo(x + s, y + s * 0.6)
  ctx.closePath()
  ctx.fillStyle = 'rgba(110, 92, 70, 0.75)'
  ctx.fill()
  ctx.beginPath()
  ctx.moveTo(x - s * 0.35, y - s * 0.35)
  ctx.lineTo(x, y - s)
  ctx.lineTo(x + s * 0.35, y - s * 0.35)
  ctx.closePath()
  ctx.fillStyle = 'rgba(245, 242, 235, 0.85)'
  ctx.fill()
}

export function drawRidges(ctx: CanvasRenderingContext2D, map: GeneratedMap, w: number, h: number, assets: RenderAssets = EMPTY_ASSETS): void {
  const sx = w / map.width
  const sy = h / map.height
  ctx.save()
  ctx.lineJoin = 'round'
  // Сначала собираем кандидаты цепочек вдоль направления хребта (rg.dir — ТОЛЬКО для позиций),
  // затем дедуплицируем близкие точки, чтобы горы не сливались в кучу и суша/лес читались между ними.
  type Cand = { px: number; py: number; scale: number; rotation: number; strength: number; salt: number }
  const cands: Cand[] = []
  const spacing = 0.9 // шаг цепочки ~0.9 размера штампа
  for (const rg of map.ridges) {
    const x = rg.x * sx
    const y = rg.y * sy
    // Горы вертикально: rotation ≈ 0 + jitter ±8° (не rg.dir).
    const jRot = stampJitter(assets.seed, rg.x, rg.y, 11)
    const rotation = (jRot - 0.5) * 2 * ((8 * Math.PI) / 180)
    const baseScale = Math.min(26 / 28, 0.58 + rg.strength * 0.42) // size ~16–26px
    const count = Math.max(1, Math.min(4, Math.round(1.1 + rg.strength * 1.9)))
    for (let n = 0; n < count; n++) {
      const along = (n - (count - 1) / 2) * spacing * baseScale * 28
      const crossJ = stampJitter(assets.seed, rg.x + n, rg.y, 17)
      const cross = (crossJ - 0.5) * 4 // поперечный offset ±2px
      const dx = Math.cos(rg.dir)
      const dy = Math.sin(rg.dir)
      const px = x + dx * along - dy * cross
      const py = y + dy * along + dx * cross
      const scale = Math.min(26 / 28, baseScale * (0.88 + stampJitter(assets.seed, rg.x + n, rg.y, 19) * 0.24))
      cands.push({ px, py, scale, rotation, strength: rg.strength, salt: n })
    }
  }
  // Дедупликация кандидатов ближе, чем ~0.6 размера, — сохраняем более сильные, кучи не образуется.
  cands.sort((a, b) => b.strength - a.strength)
  const chosen: Cand[] = []
  const minDistBase = 0.58 * 26
  for (const c of cands) {
    if (chosen.some((p) => Math.hypot(p.px - c.px, p.py - c.py) < Math.min(minDistBase, (p.scale + c.scale) * 28 * 0.27))) continue
    chosen.push(c)
  }
  for (const c of chosen) {
    const scale = c.scale
    if (assets.stats) {
      const deg = Math.abs((c.rotation * 180) / Math.PI)
      assets.stats.ridgeRotationMax = Math.max(assets.stats.ridgeRotationMax ?? 0, deg)
    }
    const mIdx = Math.floor(stampJitter(assets.seed, Math.round(c.px), Math.round(c.py), 53) * 3) % 3
    const id = (['mountain_1', 'mountain_2', 'mountain_3'][mIdx] ?? 'mountain_1') as StampId
    drawStamp(ctx, assets, id, c.px, c.py, scale, c.rotation, 'ridge', () => {
      proceduralPeak(ctx, c.px, c.py, Math.max(2, 28 * scale * 0.35))
    })
    if (c.strength > 0.52) {
      // Вертикальная снежная шапка (не поворачивается).
      ctx.save()
      ctx.globalAlpha = 0.82
      ctx.fillStyle = '#ffffff'
      ctx.beginPath()
      const size = 28 * scale
      ctx.moveTo(c.px, c.py - size * 0.86)
      ctx.lineTo(c.px - size * 0.14, c.py - size * 0.55)
      ctx.lineTo(c.px + size * 0.14, c.py - size * 0.55)
      ctx.closePath()
      ctx.fill()
      ctx.restore()
    }
  }
  ctx.restore()
}

/** Слой 7: деревья — кластеры в лесных биомах (детерминированный узор). */
function proceduralTree(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number): void {
  ctx.beginPath()
  ctx.arc(cx, cy, r, 0, Math.PI * 2)
  ctx.fillStyle = 'rgba(70, 105, 60, 0.78)'
  ctx.fill()
}

export function drawTrees(ctx: CanvasRenderingContext2D, map: GeneratedMap, w: number, h: number, assets: RenderAssets = EMPTY_ASSETS): void {
  const gw = map.width
  const gh = map.height
  const cellW = w / gw
  const cellH = h / gh
  // Рядом с гребнями деревья не ставим: горы-доминанта не должны прятаться в лесу.
  const ridgeSkip = new Uint8Array(gw * gh)
  for (const rg of map.ridges) {
    const radiusCells = Math.max(1, Math.round(2.2 + rg.strength * 2.2))
    for (let dy = -radiusCells; dy <= radiusCells; dy++) {
      for (let dx = -radiusCells; dx <= radiusCells; dx++) {
        if (dx * dx + dy * dy > radiusCells * radiusCells) continue
        const nx = rg.x + dx
        const ny = rg.y + dy
        if (nx < 0 || ny < 0 || nx >= gw || ny >= gh) continue
        ridgeSkip[ny * gw + nx] = 1
      }
    }
  }
  ctx.save()
  // Лес рисуем пятнами с воздухом: только часть лесных ячеек (moisture-порог выше).
  for (let y = 0; y < gh; y++) {
    for (let x = 0; x < gw; x++) {
      const b = map.biome[y * gw + x]
      if (b !== BIOME_FOREST + 1) continue
      if (ridgeSkip[y * gw + x]) continue
      const j = stampJitter(assets.seed, x, y, 31)
      if (j > 0.32) continue
      ctx.globalAlpha = 0.08
      ctx.fillStyle = assets.palette.forest
      ctx.fillRect(x * cellW, y * cellH, cellW + 1, cellH + 1)
    }
  }
  for (let y = 0; y < gh; y++) {
    for (let x = 0; x < gw; x++) {
      if (ridgeSkip[y * gw + x]) continue
      const b = map.biome[y * gw + x]
      const forest = b === BIOME_FOREST + 1
      const grass = b === BIOME_GRASS + 1
      const desert = b === BIOME_DESERT + 1
      if (!forest && !grass && !desert) continue
      const j = stampJitter(assets.seed, x, y, forest ? 3 : grass ? 5 : 7)
      // Лес пятнами с воздухом: реже, чем сплошь.
      if (forest && j > 0.2) continue
      if (grass && j > 0.04) continue
      if (desert && j > 0.03) continue
      const cx = (x + 0.5) * cellW
      const cy = (y + 0.5) * cellH
      const cluster = forest ? 2 + Math.floor(stampJitter(assets.seed, x, y, 37) * 2) : 1
      for (let n = 0; n < cluster; n++) {
        const q = stampJitter(assets.seed, x + n, y, 41)
        const px = cx + (q - 0.5) * cellW * 1.2
        const py = cy + (stampJitter(assets.seed, x, y + n, 43) - 0.5) * cellH * 1.2
        const affinity = desert ? 'desert' : grass ? 'grass' : 'forest'
        const id = pickStamp(affinity, q)
        const rotation = (q - 0.5) * 0.25
        // Лес/трава мельче: ~8–12px (scale 0.3–0.45) + jitter ±20%.
        const baseScale = forest ? 0.32 + q * 0.1 : 0.26 + q * 0.08
        const scale = baseScale * (0.8 + stampJitter(assets.seed, x + n, y + n, 47) * 0.4)
        drawStamp(ctx, assets, id, px, py, scale, rotation, 'tree', () => proceduralTree(ctx, px, py, Math.max(1, cellW * 0.22)))
      }
    }
  }
  ctx.restore()
}

/** Слой 8: поселения — PNG-иконки 14–18px на суше (anchor низ-центр), мягкая тень, без белых бейджей. */
export function drawSettlements(
  ctx: CanvasRenderingContext2D,
  placements: readonly SettlementPlacement[],
  assets: RenderAssets = EMPTY_ASSETS,
): void {
  if (!placements.length) return
  ctx.save()
  for (const p of placements) {
    // Иконка 14–18px (28*scale): default 0.57 → 16px; внешний scale клампится в 14–18px.
    const sizePx = Math.min(18, Math.max(14, (p.scale ?? 0.57) * 28))
    const scale = sizePx / 28
    // Мягкая тень для читаемости (не круглая подложка).
    ctx.shadowColor = 'rgba(40, 30, 18, 0.25)'
    ctx.shadowBlur = 2.5
    drawStamp(ctx, assets, p.id, p.x, p.y, scale, 0, 'settlement', () => {
      // fallback: маленький ink-значок без PNG/SVG.
      ctx.beginPath()
      ctx.fillStyle = assets.palette.ink
      ctx.arc(p.x, p.y - 4, 2.2, 0, Math.PI * 2)
      ctx.fill()
    })
    ctx.shadowBlur = 0
    if (assets.stats) {
      assets.stats.settlementHalo = false
    }
  }
  ctx.restore()
}

/** Слой 8: снег на кромках (высокие зоны/тундра-снег) — лёгкая вуаль. */
export function drawSnow(ctx: CanvasRenderingContext2D, map: GeneratedMap, w: number, h: number): void {
  const gw = map.width
  const gh = map.height
  const cellW = w / gw
  const cellH = h / gh
  ctx.save()
  ctx.globalAlpha = 0.5
  for (let y = 0; y < gh; y++) {
    for (let x = 0; x < gw; x++) {
      const b = map.biome[y * gw + x]
      if (b !== BIOME_SNOW + 1 && b !== BIOME_TUNDRA + 1) continue
      const seedv = (x * 2654435761) ^ (y * 40503)
      if ((seedv & 7) !== 0) continue
      const cx = (x + 0.5) * cellW + ((seedv & 3) - 1) * 0.3
      const cy = (y + 0.5) * cellH + (((seedv >> 2) & 3) - 1) * 0.3
      ctx.beginPath()
      ctx.arc(cx, cy, Math.max(0.8, cellW * 0.3), 0, Math.PI * 2)
      ctx.fillStyle = 'rgba(255, 255, 255, 0.8)'
      ctx.fill()
    }
  }
  ctx.restore()
}

/**
 * Слой 9: дороги — тонкие «ручные» линии (№140), без жирного ink-контура:
 * track — тонкая dashed (setLineDash [4,3], 1.2–1.6px, sepia alpha .8) с лёгким wobble;
 * paved — тонкая solid ~2–2.2px с лёгким pattern/цветом на низкой alpha. Макс ширина ≤2.5px.
 * Экспортируется для фазы C (WorldMapV2): roads в координатах холста.
 */
export function drawRoads(
  ctx: CanvasRenderingContext2D,
  roads: readonly Road[],
  palette: MapPalette | string | undefined,
  assets: Partial<RenderAssets> = {},
): void {
  const pal = resolvePalette(palette)
  const pat = (img: CanvasImageSource | null): CanvasPattern | null => tilePattern(ctx, img)
  const pavedPat = pat(assets.roadPaved ?? null)
  const dashFn = ctx.setLineDash?.bind(ctx)
  ctx.save()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (const road of roads) {
    const { from, to, type } = road
    const mx = (from.x + to.x) / 2
    const my = (from.y + to.y) / 2
    // Лёгкий «ручной» изгиб (wobble) — дорога не прямая линейка.
    const bend = ((type === 'paved' ? 0.1 : 0.18) * (stampJitter(assets.seed ?? 1, Math.round(from.x), Math.round(to.y), 53) - 0.5)) * 2
    const nx = -(to.y - from.y) * bend
    const ny = (to.x - from.x) * bend
    const cx = mx + nx
    const cy = my + ny
    const width = type === 'paved' ? 2.1 : 1.4
    ctx.beginPath()
    ctx.moveTo(from.x, from.y)
    ctx.quadraticCurveTo(cx, cy, to.x, to.y)
    ctx.lineWidth = width
    if (type === 'paved') {
      dashFn?.([])
      ctx.globalAlpha = 0.68
      ctx.strokeStyle = pavedPat ?? '#b59d75'
    } else {
      dashFn?.([4, 3])
      ctx.globalAlpha = 0.8
      ctx.strokeStyle = pal.id === 'night' ? 'rgba(216, 208, 196, 0.8)' : 'rgba(112, 86, 56, 0.8)'
    }
    ctx.stroke()
    if (assets.stats) {
      assets.stats.roadStrokePresent = true
      assets.stats.roadMaxWidth = Math.max(assets.stats.roadMaxWidth ?? 0, width)
    }
  }
  dashFn?.([])
  ctx.restore()
}

/**
 * Порядок слоёв наложения (единый для WorldMapV2 и /dev/map-preview):
 * море → суша (пергамент+биомы+зерно) → берег → озёра → реки → деревья → гребни (поверх
 * деревьев — горы-доминанта) → поселения → дороги → снег. Зерно (grain) рисуется внутри land.
 */
export const WORLD_MAP_LAYERS = ['sea', 'land', 'coast', 'lakes', 'rivers', 'trees', 'ridges', 'settlements', 'roads', 'snow'] as const

export type WorldMapLayer = (typeof WORLD_MAP_LAYERS)[number]

export type RenderWorldOptions = {
  w: number
  h: number
  seaLevel?: number
  assets?: Partial<RenderAssets>
  layers?: readonly WorldMapLayer[]
  /** Поселения (детерминированные точки на суше) — слой `settlements`. */
  settlements?: readonly SettlementPlacement[]
  /** Дороги между поселениями — слой `roads`. */
  roads?: readonly Road[]
  /** Палитровый цвет wash для штампов (по умолчанию palette.stamp). */
  stampTint?: string
}

export type SettlementPlacement = { id: StampId; x: number; y: number; scale?: number }

/** Палитра-аргумент может быть объектом MapPalette или id-строкой — нормализуем. */
export function resolvePalette(p: MapPalette | string | undefined): MapPalette {
  if (p && typeof p === 'object' && 'sea0' in p) return p
  if (typeof p === 'string') {
    if (p in MAP_PALETTES) return MAP_PALETTES[p as keyof typeof MAP_PALETTES]
  }
  return MAP_PALETTES.default
}

function buildWorldAssets(
  palette: MapPalette | string | undefined,
  opts: RenderWorldOptions,
): RenderAssets {
  const a = opts.assets ?? {}
  const pal = resolvePalette(palette)
  const seed = typeof a.seed === 'number' ? a.seed : 1
  return {
    palette: pal,
    stamps: a.stamps ?? EMPTY_ASSETS.stamps,
    parchment: a.parchment ?? null,
    sea: a.sea ?? null,
    grain: a.grain ?? null,
    roadTrack: a.roadTrack ?? null,
    roadPaved: a.roadPaved ?? null,
    seed,
    stats: a.stats,
  }
}

/**
 * Единая точка рендера карты v2: все слои (или подмножество `layers`) по порядку,
 * с палитрой и собственными ассетами (штампы/текстуры). Используется и приложением
 * (WorldMapV2), и dev-превью (/dev/map-preview) — карта в приложении == карта в превью.
 */
export function renderWorldMap(
  ctx: CanvasRenderingContext2D,
  map: GeneratedMap,
  palette?: MapPalette | string,
  opts: RenderWorldOptions = { w: 600, h: 400 },
): void {
  const w = opts.w
  const h = opts.h
  const seaLevel = opts.seaLevel ?? 0.42
  const assets = buildWorldAssets(palette, opts)
  const layers = opts.layers ?? WORLD_MAP_LAYERS
  ctx.clearRect(0, 0, w, h)
  for (const layer of layers) {
    switch (layer) {
      case 'sea':
        drawSea(ctx, w, h, seaLevel, assets)
        break
      case 'land':
        drawLand(ctx, map, w, h, assets)
        break
      case 'coast':
        drawCoast(ctx, map, w, h, assets)
        break
      case 'lakes':
        drawLakes(ctx, map, w, h, assets)
        break
      case 'rivers':
        drawRivers(ctx, map, w, h, assets)
        break
      case 'ridges':
        drawRidges(ctx, map, w, h, assets)
        break
      case 'trees':
        drawTrees(ctx, map, w, h, assets)
        break
      case 'settlements':
        drawSettlements(ctx, opts.settlements ?? [], assets)
        break
      case 'snow':
        drawSnow(ctx, map, w, h)
        break
      case 'roads':
        drawRoads(ctx, opts.roads ?? [], assets.palette, assets)
        break
    }
  }
}

/** Совместимая обёртка: полный рендер с явным размером и ассетами (WorldMapV2 использует renderWorldMap). */
export function renderMapLayers(
  ctx: CanvasRenderingContext2D,
  map: GeneratedMap,
  w: number,
  h: number,
  seaLevel: number,
  assets: RenderAssets = EMPTY_ASSETS,
): void {
  renderWorldMap(ctx, map, assets.palette, { w, h, seaLevel, assets })
}
