export type WmPoint = { x: number; y: number }
export type WmRegion = { id: string; name: string; color: string; points: WmPoint[] }
export type WmLabel = { id: string; x: number; y: number; name: string; locationId: string | null }
export type WmRoad = { id: string; from: string; to: string; dashed: boolean }
export type WmLayers = {
  regions: boolean
  roads: boolean
  labels: boolean
  grid: boolean
  names: boolean
  terrain: boolean
}
export type WmGen = { seed: number; sea: number; mount: number; island: number; rivers: number }

export type WorldMapData = {
  regions: WmRegion[]
  labels: WmLabel[]
  roads: WmRoad[]
  view: { zoom: number; panX: number; panY: number }
  layers: WmLayers
  terrain: string
  gen?: WmGen
  elev?: string
  moist?: string
  rivers?: number[][]
}

export type TerrainResult = { cells: string; elev: string; moist: string; rivers: number[][] }

export const WM_W = 2000
export const WM_H = 1400

export const WM_PALETTE = ['#4c3d8f', '#a9812f', '#2f6f4c', '#8f3d5f', '#3d6f8f', '#6f4c8f', '#8c5a2b', '#3f6f6f']

export type LocationOpt = { id: string; name: string }

export const TERRAIN_COLS = 40
export const TERRAIN_ROWS = 28

export const HEX_W = 50
export const HEX_R = HEX_W / Math.sqrt(3)
export const HEX_VERT = 1.5 * HEX_R

export function hexCenter(col: number, row: number): { x: number; y: number } {
  return {
    x: col * HEX_W + (row % 2 ? HEX_W / 2 : 0) + HEX_W / 2,
    y: row * HEX_VERT + HEX_R,
  }
}

export function hexPoints(cx: number, cy: number): string {
  const pts: string[] = []
  for (let i = 0; i < 6; i += 1) {
    const ang = (Math.PI / 180) * (60 * i - 90)
    pts.push(`${(cx + HEX_R * Math.cos(ang)).toFixed(2)},${(cy + HEX_R * Math.sin(ang)).toFixed(2)}`)
  }
  return pts.join(' ')
}

export function offsetToCube(col: number, row: number): { x: number; y: number; z: number } {
  const x = col - (row - (row & 1)) / 2
  const z = row
  const y = -x - z
  return { x, y, z }
}

export function hexDistance(
  a: { col: number; row: number },
  b: { col: number; row: number },
): number {
  const ca = offsetToCube(a.col, a.row)
  const cb = offsetToCube(b.col, b.row)
  return Math.max(Math.abs(ca.x - cb.x), Math.abs(ca.y - cb.y), Math.abs(ca.z - cb.z))
}

export function hexAtPoint(px: number, py: number): { col: number; row: number } {
  const rowGuess = Math.round(py / HEX_VERT)
  let best = { col: 0, row: 0 }
  let bestD = Infinity
  for (let row = rowGuess - 2; row <= rowGuess + 2; row += 1) {
    if (row < 0 || row >= TERRAIN_ROWS) continue
    const colGuess = Math.round((px - (row % 2 ? HEX_W / 2 : 0) - HEX_W / 2) / HEX_W)
    for (let col = colGuess - 2; col <= colGuess + 2; col += 1) {
      if (col < 0 || col >= TERRAIN_COLS) continue
      const c = hexCenter(col, row)
      const d = (c.x - px) ** 2 + (c.y - py) ** 2
      if (d < bestD) {
        bestD = d
        best = { col, row }
      }
    }
  }
  return best
}

export type TerrainPattern = 'waves' | 'trees' | 'peaks' | 'dots' | 'dashes' | 'snow' | 'reeds' | null

export const TERRAIN_DEFS: { color: string; pattern: TerrainPattern; nameKey: string }[] = [
  { color: '', pattern: null, nameKey: '' },
  { color: '#a8b878', pattern: null, nameKey: 'wmTerrLand' },
  { color: '#7fa8c9', pattern: 'waves', nameKey: 'wmTerrWater' },
  { color: '#6f9a6d', pattern: 'trees', nameKey: 'wmTerrForest' },
  { color: '#d9c08a', pattern: 'dots', nameKey: 'wmTerrSand' },
  { color: '#c9b458', pattern: 'dashes', nameKey: 'wmTerrSteppe' },
  { color: '#9a8f85', pattern: 'peaks', nameKey: 'wmTerrMount' },
  { color: '#e8e6e0', pattern: 'snow', nameKey: 'wmTerrSnow' },
  { color: '#8a9a7a', pattern: 'reeds', nameKey: 'wmTerrSwamp' },
]

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function sampleNoise(grid: number[][], gx: number, gy: number): number {
  const rows = grid.length
  const cols = grid[0].length
  const x = Math.min(Math.max(gx, 0), cols - 1.001)
  const y = Math.min(Math.max(gy, 0), rows - 1.001)
  const x0 = Math.floor(x)
  const y0 = Math.floor(y)
  const tx = x - x0
  const ty = y - y0
  const a = grid[y0][x0]
  const b = grid[y0][x0 + 1] ?? a
  const c = grid[y0 + 1]?.[x0] ?? a
  const d = grid[y0 + 1]?.[x0 + 1] ?? a
  const top = a + (b - a) * tx
  const bot = c + (d - c) * tx
  return top + (bot - top) * ty
}
function makeGrid(rand: () => number, step: number): number[][] {
  // Возвращает 2D-решётку значений шума с шагом step (в пикселях мира).
  const gw = Math.ceil(WM_W / step) + 2
  const gh = Math.ceil(WM_H / step) + 2
  const g: number[][] = []
  for (let gy = 0; gy < gh; gy += 1) {
    const row: number[] = []
    for (let gx = 0; gx < gw; gx += 1) row.push(rand())
    g.push(row)
  }
  return g
}

function fbm(grids: number[][][], px: number, py: number): number {
  let sum = 0
  let amp = 1
  let norm = 0
  for (let o = 0; o < grids.length; o += 1) {
    const scale = 8 / 2 ** o
    sum += sampleNoise(grids[o], px / scale, py / scale) * amp
    norm += amp
    amp *= 0.5
  }
  return sum / (norm || 1)
}

const idxOf = (col: number, row: number) => row * TERRAIN_COLS + col

export function neighborsOf(col: number, row: number): { col: number; row: number }[] {
  const even = row % 2 === 0
  const deltas = even
    ? [
        { col: 1, row: 0 },
        { col: -1, row: 0 },
        { col: 0, row: 1 },
        { col: -1, row: 1 },
        { col: 0, row: -1 },
        { col: -1, row: -1 },
      ]
    : [
        { col: 1, row: 0 },
        { col: -1, row: 0 },
        { col: 1, row: 1 },
        { col: 0, row: 1 },
        { col: 1, row: -1 },
        { col: 0, row: -1 },
      ]
  const out: { col: number; row: number }[] = []
  for (const d of deltas) {
    const c = col + d.col
    const r = row + d.row
    if (c < 0 || r < 0 || c >= TERRAIN_COLS || r >= TERRAIN_ROWS) continue
    out.push({ col: c, row: r })
  }
  return out
}



export function generateTerrain(gen: WmGen): TerrainResult {
  const { seed, sea, mount, island } = gen
  const elevArr = new Float64Array(TERRAIN_COLS * TERRAIN_ROWS)
  const moistArr = new Float64Array(TERRAIN_COLS * TERRAIN_ROWS)
  const warpA = [makeGrid(mulberry32((seed * 7 + 3) >>> 0), 8), makeGrid(mulberry32((seed * 7 + 31) >>> 0), 4)]
  const warpB = [makeGrid(mulberry32((seed * 13 + 11) >>> 0), 8), makeGrid(mulberry32((seed * 13 + 37) >>> 0), 4)]
  const elevGrids = [
    makeGrid(mulberry32(seed >>> 0), 8),
    makeGrid(mulberry32((seed + 1) >>> 0), 4),
    makeGrid(mulberry32((seed + 2) >>> 0), 2),
    makeGrid(mulberry32((seed + 3) >>> 0), 2),
  ]
  const moistGrids = [
    makeGrid(mulberry32((seed + 7) >>> 0), 8),
    makeGrid(mulberry32((seed + 8) >>> 0), 4),
    makeGrid(mulberry32((seed + 9) >>> 0), 2),
    makeGrid(mulberry32((seed + 10) >>> 0), 2),
  ]

  let minE = Infinity
  let maxE = -Infinity
  for (let row = 0; row < TERRAIN_ROWS; row += 1) {
    for (let col = 0; col < TERRAIN_COLS; col += 1) {
      const c = hexCenter(col, row)
      const wa = fbm(warpA, c.x, c.y) - 0.5
      const wb = fbm(warpB, c.x, c.y) - 0.5
      const px = c.x + wa * 220
      const py = c.y + wb * 220
      let e = fbm(elevGrids, px, py)
      const nx = c.x / WM_W - 0.5
      const ny = c.y / WM_H - 0.5
      const dist = Math.min(1, Math.sqrt(nx * nx + ny * ny) / 0.72)
      // островность: радиальная маска режет высоту к краям мира сильнее, чем к центру
      const mask = 1 - dist * dist
      e = e * (1 - island) + e * mask * island * 0.85
      const idx = idxOf(col, row)
      elevArr[idx] = e
      if (e < minE) minE = e
      if (e > maxE) maxE = e
    }
  }
  const span = maxE - minE || 1
  for (let i = 0; i < elevArr.length; i += 1) elevArr[i] = (elevArr[i] - minE) / span

  let minM = Infinity
  let maxM = -Infinity
  const rawM = new Float64Array(TERRAIN_COLS * TERRAIN_ROWS)
  for (let row = 0; row < TERRAIN_ROWS; row += 1) {
    for (let col = 0; col < TERRAIN_COLS; col += 1) {
      const c = hexCenter(col, row)
      const wa = fbm(warpB, c.x, c.y) - 0.5
      const wb = fbm(warpA, c.x, c.y) - 0.5
      const m = fbm(moistGrids, c.x + wa * 160, c.y + wb * 160)
      rawM[idxOf(col, row)] = m
      if (m < minM) minM = m
      if (m > maxM) maxM = m
    }
  }
  const mspan = maxM - minM || 1
  for (let row = 0; row < TERRAIN_ROWS; row += 1) {
    for (let col = 0; col < TERRAIN_COLS; col += 1) {
      const idx = idxOf(col, row)
      let m = (rawM[idx] - minM) / mspan
      const e = elevArr[idx]
      let nearWater = false
      for (const nb of neighborsOf(col, row)) {
        if (elevArr[idxOf(nb.col, nb.row)] < sea) {
          nearWater = true
          break
        }
      }
      if (!nearWater) {
        for (const nb of neighborsOf(col, row)) {
          for (const nb2 of neighborsOf(nb.col, nb.row)) {
            if (elevArr[idxOf(nb2.col, nb2.row)] < sea) {
              nearWater = true
              break
            }
          }
          if (nearWater) break
        }
      }
      if (nearWater) m = m * 0.8 + 0.2
      moistArr[idx] = Math.max(0, Math.min(1, m))
      void e
    }
  }

  const cells = new Array<string>(TERRAIN_COLS * TERRAIN_ROWS)
  for (let row = 0; row < TERRAIN_ROWS; row += 1) {
    for (let col = 0; col < TERRAIN_COLS; col += 1) {
      const idx = idxOf(col, row)
      const e = elevArr[idx]
      const m = moistArr[idx]
      const temp = 1 - (Math.abs(row - TERRAIN_ROWS / 2) / (TERRAIN_ROWS / 2)) * 0.9 - e * 0.35
      let code = 1
      if (e < sea) code = 2
      else if (e < sea + 0.03) code = 4
      else if (e > mount) code = 6
      else if (temp < 0.25 || e > 0.9) code = 7
      else if (m > 0.6) code = 3
      else if (m < 0.35) code = 5
      else if (e < sea + 0.12 && m > 0.5) code = 8
      cells[idx] = String(code)
    }
  }

  const rivers: number[][] = []
  const count = Math.max(0, Math.min(4, Math.round(gen.rivers)))
  if (count > 0) {
    const land: number[] = []
    for (let i = 0; i < cells.length; i += 1) if (Number(cells[i]) !== 2) land.push(i)
    land.sort((a, b) => elevArr[b] - elevArr[a])
    const used = new Set<number>()
    const targets = Math.min(count, land.length)
    for (let k = 0; k < targets; k += 1) {
      const start = land[Math.min(land.length - 1, Math.floor(((k + 0.5) * land.length) / targets))]
      if (used.has(start)) continue
      used.add(start)
      const path: number[] = [start]
      const seen = new Set<number>([start])
      let cur = start
      for (let step = 0; step < 200; step += 1) {
        if (Number(cells[cur]) === 2) break
        const col = cur % TERRAIN_COLS
        const row = Math.floor(cur / TERRAIN_COLS)
        let best = -1
        let bestE = elevArr[cur]
        for (const nb of neighborsOf(col, row)) {
          const ni = idxOf(nb.col, nb.row)
          if (seen.has(ni)) continue
          if (elevArr[ni] < bestE) {
            bestE = elevArr[ni]
            best = ni
          }
        }
        if (best < 0) break
        path.push(best)
        seen.add(best)
        used.add(best)
        cur = best
      }
      if (path.length > 1) rivers.push(path)
    }
  }

  const enc = (arr: Float64Array): string => {
    let s = ''
    for (let i = 0; i < arr.length; i += 1) s += String.fromCharCode(32 + Math.round(arr[i] * 94))
    return s
  }

  return { cells: cells.join(''), elev: enc(elevArr), moist: enc(moistArr), rivers }
}

export const DEFAULT_GEN: WmGen = { seed: 42, sea: 0.42, mount: 0.78, island: 0.15, rivers: 2 }

export type CoastEdge = { a: number; b: number; land: number }

export function coastEdges(cells: string): CoastEdge[] {
  const out: CoastEdge[] = []
  const total = TERRAIN_COLS * TERRAIN_ROWS
  if (!cells || cells.length !== total) return out
  for (let idx = 0; idx < total; idx += 1) {
    const code = Number(cells[idx])
    if (code <= 0) continue
    const col = idx % TERRAIN_COLS
    const row = Math.floor(idx / TERRAIN_COLS)
    for (const nb of neighborsOf(col, row)) {
      const other = idxOf(nb.col, nb.row)
      if (other <= idx) continue
      const oc = Number(cells[other])
      if (oc <= 0) continue
      const aWater = code === 2
      const bWater = oc === 2
      if (aWater === bWater) continue
      out.push({ a: idx, b: other, land: aWater ? other : idx })
    }
  }
  return out
}

export function collectRenderKeys(data: WorldMapData): string[] {
  const keys: string[] = []
  const cells = data.terrain && data.terrain.length === TERRAIN_COLS * TERRAIN_ROWS ? data.terrain : ''
  for (let idx = 0; idx < TERRAIN_COLS * TERRAIN_ROWS; idx += 1) {
    if (Number(cells[idx] ?? 0) <= 0) continue
    keys.push(`wm-tf-${idx}`)
    keys.push(`wm-tg-${idx}`)
  }
  for (const e of coastEdges(cells)) {
    keys.push(`wm-cs-${e.a}-${e.b}`)
    keys.push(`wm-cw-${e.a}-${e.b}`)
  }
  ;(data.rivers ?? []).forEach((path, ri) => {
    for (let si = 0; si < Math.max(0, path.length - 1); si += 1) keys.push(`wm-rv-${ri}-${si}`)
  })
  for (const r of data.regions) keys.push(`wm-rg-${r.id}`)
  for (const r of data.roads) keys.push(`wm-rd-${r.id}`)
  for (const l of data.labels) keys.push(`wm-lb-${l.id}`)
  return keys
}


const MID_FIELD = 'O'.repeat(TERRAIN_COLS * TERRAIN_ROWS)

export function emptyWorldMap(): WorldMapData {
  return {
    regions: [],
    labels: [],
    roads: [],
    view: { zoom: 1, panX: 0, panY: 0 },
    layers: { regions: true, roads: true, labels: true, grid: true, names: true, terrain: true },
    terrain: '',
    gen: { ...DEFAULT_GEN },
    elev: MID_FIELD,
    moist: MID_FIELD,
    rivers: [],
  }
}

export function parseWorldMap(raw: string | null | undefined): WorldMapData {
  if (!raw) return emptyWorldMap()
  try {
    const v = JSON.parse(raw) as Partial<WorldMapData>
    const base = emptyWorldMap()
    const gen = v.gen && typeof v.gen.seed === 'number' ? { ...DEFAULT_GEN, ...v.gen } : undefined
    const terrain = typeof v.terrain === 'string' ? v.terrain : ''
    let elev = typeof v.elev === 'string' && v.elev.length === TERRAIN_COLS * TERRAIN_ROWS ? v.elev : undefined
    let moist = typeof v.moist === 'string' && v.moist.length === TERRAIN_COLS * TERRAIN_ROWS ? v.moist : undefined
    let rivers = Array.isArray(v.rivers) ? (v.rivers as number[][]) : undefined
    if ((!elev || !moist) && gen) {
      // legacy-книга: пересчитываем только поля высот/влажности и реки, коды биомов не трогаем
      const computed = generateTerrain(gen)
      elev = elev ?? computed.elev
      moist = moist ?? computed.moist
      rivers = rivers ?? computed.rivers
    }
    return {
      regions: Array.isArray(v.regions) ? v.regions : base.regions,
      labels: Array.isArray(v.labels) ? v.labels : base.labels,
      roads: Array.isArray(v.roads) ? v.roads : base.roads,
      view: v.view && typeof v.view.zoom === 'number' ? v.view : base.view,
      layers: v.layers ? { ...base.layers, ...v.layers } : base.layers,
      terrain,
      gen: gen ?? { ...DEFAULT_GEN },
      elev: elev ?? base.elev!,
      moist: moist ?? base.moist!,
      rivers: rivers ?? [],
    }
  } catch {
    return emptyWorldMap()
  }
}

export function validateWorldMap(data: WorldMapData): string | null {
  if (!data || !Array.isArray(data.regions) || !Array.isArray(data.labels) || !Array.isArray(data.roads)) {
    return 'bad_shape'
  }
  for (const r of data.regions) {
    if (!r || typeof r.id !== 'string' || !Array.isArray(r.points) || r.points.length < 3) return 'bad_region'
  }
  for (const l of data.labels) {
    if (!l || typeof l.id !== 'string') return 'bad_label'
    if (!Number.isFinite(l.x) || !Number.isFinite(l.y)) return 'bad_label'
    if (l.x < 0 || l.x > WM_W || l.y < 0 || l.y > WM_H) return 'bad_label'
  }
  const ids = new Set(data.labels.map((l) => l.id))
  for (const r of data.roads) {
    if (!r || !ids.has(r.from) || !ids.has(r.to)) return 'bad_road'
  }
  const t = data.terrain ?? ''
  if (t !== '') {
    if (t.length !== TERRAIN_COLS * TERRAIN_ROWS) return 'bad_terrain'
    for (const ch of t) {
      if (ch < '0' || ch > '8') return 'bad_terrain'
    }
  }
  const total = TERRAIN_COLS * TERRAIN_ROWS
  for (const field of [data.elev, data.moist]) {
    if (field === undefined) continue
    if (typeof field !== 'string' || field.length !== total) return 'bad_field'
    for (const ch of field) {
      const code = ch.charCodeAt(0) - 32
      if (code < 0 || code > 94) return 'bad_field'
    }
  }
  if (data.rivers !== undefined) {
    if (!Array.isArray(data.rivers)) return 'bad_rivers'
    for (const path of data.rivers) {
      if (!Array.isArray(path) || path.length === 0) return 'bad_rivers'
      for (const i of path) {
        if (!Number.isInteger(i) || i < 0 || i >= total) return 'bad_rivers'
      }
    }
  }
  if (data.gen !== undefined) {
    const g = data.gen
    if (!Number.isFinite(g.seed)) return 'bad_gen'
    if (!Number.isFinite(g.sea) || g.sea < 0 || g.sea > 1) return 'bad_gen'
    if (!Number.isFinite(g.mount) || g.mount < 0 || g.mount > 1) return 'bad_gen'
    if (!Number.isFinite(g.island) || g.island < 0 || g.island > 1) return 'bad_gen'
    if (!Number.isFinite(g.rivers) || g.rivers < 0 || g.rivers > 4) return 'bad_gen'
  }
  return null
}
