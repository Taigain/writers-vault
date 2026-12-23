/**
 * Слоистый рендер карты v2 (canvas 2D). Чистые функции отрисовки слоёв:
 * море (акварельный градиент+шум+волны), суша (пергамент+зерно), берег (контур+свечение),
 * озёра, реки (тейпер), гребни (штампы), деревья (кластеры в лесных биомах), снег на кромках.
 * Координаты генератора (width×height рабочей сетки) масштабируются в размер холста.
 */
import type { GeneratedMap } from './mapgen'
import { BIOME_FOREST, BIOME_SNOW, BIOME_TUNDRA, BIOME_GRASS } from './mapgen'

const BIOME_COLORS: Record<number, string> = {
  [BIOME_GRASS]: '#d8c89a',
  [BIOME_FOREST]: '#b7c08a',
  [BIOME_TUNDRA]: '#c9c2ac',
  4: '#e6d29a', // desert
  [BIOME_SNOW]: '#efece4',
}

/** Слой 1: море — акварельный градиент + шум + лёгкие волны. */
export function drawSea(ctx: CanvasRenderingContext2D, w: number, h: number, seaLevel: number): void {
  const g = ctx.createLinearGradient(0, 0, 0, h)
  const deep = Math.round(60 + seaLevel * 30)
  g.addColorStop(0, `rgb(${deep + 20}, ${deep + 60}, ${deep + 95})`)
  g.addColorStop(0.5, `rgb(${deep + 10}, ${deep + 55}, ${deep + 90})`)
  g.addColorStop(1, `rgb(${deep}, ${deep + 45}, ${deep + 80})`)
  ctx.fillStyle = g
  ctx.fillRect(0, 0, w, h)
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
export function drawLand(ctx: CanvasRenderingContext2D, map: GeneratedMap, w: number, h: number): void {
  const gw = map.width
  const gh = map.height
  const cellW = w / gw
  const cellH = h / gh
  for (let y = 0; y < gh; y++) {
    for (let x = 0; x < gw; x++) {
      const b = map.biome[y * gw + x]
      if (b === 0) continue
      const col = BIOME_COLORS[b - 1] ?? BIOME_COLORS[BIOME_GRASS]
      ctx.fillStyle = col
      ctx.fillRect(x * cellW, y * cellH, cellW + 1, cellH + 1)
    }
  }
  ctx.save()
  ctx.globalAlpha = 0.05
  ctx.fillStyle = '#3a2f20'
  for (let i = 0; i < (w * h) / 260; i++) {
    const px = (i * 1973 + 101) % w
    const py = (i * 7919 + 53) % h
    ctx.fillRect(px, py, 1.5, 1.5)
  }
  ctx.restore()
}

/** Слой 3: берег — тёмный контур + внутреннее свечение (по полигонам coast). */
export function drawCoast(ctx: CanvasRenderingContext2D, map: GeneratedMap, w: number, h: number): void {
  const sx = w / map.width
  const sy = h / map.height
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
    ctx.shadowColor = 'rgba(255, 250, 235, 0.55)'
    ctx.shadowBlur = 8
    ctx.lineWidth = 2
    ctx.strokeStyle = 'rgba(60, 45, 30, 0.85)'
    ctx.stroke()
  }
  ctx.restore()
}

/** Слой 4: озёра. */
export function drawLakes(ctx: CanvasRenderingContext2D, map: GeneratedMap, w: number, h: number): void {
  const sx = w / map.width
  const sy = h / map.height
  ctx.save()
  for (const l of map.lakes) {
    const cx = l.x * sx
    const cy = l.y * sy
    const rx = l.r * sx * 1.4
    const ry = l.r * sy * 1.1
    ctx.beginPath()
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(70, 120, 160, 0.85)'
    ctx.fill()
    ctx.strokeStyle = 'rgba(40, 70, 100, 0.5)'
    ctx.lineWidth = 1
    ctx.stroke()
  }
  ctx.restore()
}

/** Слой 5: реки — тейпер по стоку (ширина линии растёт с width). */
export function drawRivers(ctx: CanvasRenderingContext2D, map: GeneratedMap, w: number, h: number): void {
  const sx = w / map.width
  const sy = h / map.height
  ctx.save()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (const r of map.rivers) {
    if (r.points.length < 2) continue
    const baseW = 0.6 + r.width * 2.8
    for (let i = 1; i < r.points.length; i++) {
      const t = i / r.points.length
      ctx.beginPath()
      ctx.moveTo(r.points[i - 1].x * sx, r.points[i - 1].y * sy)
      ctx.lineTo(r.points[i].x * sx, r.points[i].y * sy)
      ctx.lineWidth = baseW * (0.4 + t * 0.8)
      ctx.strokeStyle = 'rgba(60, 110, 150, 0.85)'
      ctx.stroke()
    }
  }
  ctx.restore()
}

/** Слой 6: гребни — векторные штампы гор по ridge-детекции. */
export function drawRidges(ctx: CanvasRenderingContext2D, map: GeneratedMap, w: number, h: number): void {
  const sx = w / map.width
  const sy = h / map.height
  ctx.save()
  ctx.lineJoin = 'round'
  for (const rg of map.ridges) {
    const x = rg.x * sx
    const y = rg.y * sy
    const s = Math.max(2, (2.2 + rg.strength * 4.5) * (sx / 6))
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
  ctx.restore()
}

/** Слой 7: деревья — кластеры в лесных биомах (детерминированный узор). */
export function drawTrees(ctx: CanvasRenderingContext2D, map: GeneratedMap, w: number, h: number): void {
  const gw = map.width
  const gh = map.height
  const cellW = w / gw
  const cellH = h / gh
  ctx.save()
  for (let y = 0; y < gh; y++) {
    for (let x = 0; x < gw; x++) {
      if (map.biome[y * gw + x] !== BIOME_FOREST + 1) continue
      const seedv = (x * 73856093) ^ (y * 19349663)
      if ((seedv & 3) !== 0) continue
      const cx = (x + 0.5) * cellW + ((seedv & 7) - 3) * 0.2
      const cy = (y + 0.5) * cellH + (((seedv >> 3) & 7) - 3) * 0.2
      const r = Math.max(1.2, cellW * 0.42)
      ctx.beginPath()
      ctx.arc(cx, cy, r, 0, Math.PI * 2)
      ctx.fillStyle = 'rgba(70, 105, 60, 0.78)'
      ctx.fill()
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

/** Полный рендер всех слоёв в порядке наложения. */
export function renderMapLayers(ctx: CanvasRenderingContext2D, map: GeneratedMap, w: number, h: number, seaLevel: number): void {
  ctx.clearRect(0, 0, w, h)
  drawSea(ctx, w, h, seaLevel)
  drawLand(ctx, map, w, h)
  drawCoast(ctx, map, w, h)
  drawLakes(ctx, map, w, h)
  drawRivers(ctx, map, w, h)
  drawRidges(ctx, map, w, h)
  drawTrees(ctx, map, w, h)
  drawSnow(ctx, map, w, h)
}
