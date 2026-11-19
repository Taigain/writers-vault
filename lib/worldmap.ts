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
export type WorldMapData = {
  regions: WmRegion[]
  labels: WmLabel[]
  roads: WmRoad[]
  view: { zoom: number; panX: number; panY: number }
  layers: WmLayers
  terrain: string
}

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

function mulberry32(seed: number): () => number {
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

export function generateTerrain(seed: number, sea = 0.42, mount = 0.78): string {
  const rand = mulberry32(seed)
  const gw = Math.ceil(WM_W / 8) + 2
  const gh = Math.ceil(WM_H / 8) + 2
  const gridA: number[][] = []
  for (let gy = 0; gy < gh; gy += 1) {
    const row: number[] = []
    for (let gx = 0; gx < gw; gx += 1) row.push(rand())
    gridA.push(row)
  }
  const gridB: number[][] = []
  for (let gy = 0; gy < gh; gy += 1) {
    const row: number[] = []
    for (let gx = 0; gx < gw; gx += 1) row.push(rand())
    gridB.push(row)
  }
  const moistRand = mulberry32((seed + 1) >>> 0)
  const gridM: number[][] = []
  for (let gy = 0; gy < gh; gy += 1) {
    const row: number[] = []
    for (let gx = 0; gx < gw; gx += 1) row.push(moistRand())
    gridM.push(row)
  }

  const cells: { col: number; row: number; e: number; m: number }[] = []
  let minE = Infinity
  let maxE = -Infinity
  let minM = Infinity
  let maxM = -Infinity
  for (let row = 0; row < TERRAIN_ROWS; row += 1) {
    for (let col = 0; col < TERRAIN_COLS; col += 1) {
      const c = hexCenter(col, row)
      const e = sampleNoise(gridA, c.x / 8, c.y / 8) + 0.5 * sampleNoise(gridB, c.x / 4, c.y / 4)
      const m = sampleNoise(gridM, c.x / 6, c.y / 6)
      if (e < minE) minE = e
      if (e > maxE) maxE = e
      if (m < minM) minM = m
      if (m > maxM) maxM = m
      cells.push({ col, row, e, m })
    }
  }
  const span = maxE - minE || 1
  const mspan = maxM - minM || 1

  const out = new Array<string>(TERRAIN_COLS * TERRAIN_ROWS)
  for (const cell of cells) {
    const e = (cell.e - minE) / span
    const m = (cell.m - minM) / mspan
    let code = 1
    if (e < sea) code = 2
    else if (e > mount) code = 6
    else if (cell.row < 3 || cell.row > TERRAIN_ROWS - 4) code = 7
    else if (m > 0.62) code = 3
    else if (m < 0.3) code = e < sea + 0.12 ? 4 : 5
    else if (m < 0.42 && e < sea + 0.2) code = 8
    out[cell.row * TERRAIN_COLS + cell.col] = String(code)
  }
  return out.join('')
}


export function emptyWorldMap(): WorldMapData {
  return {
    regions: [],
    labels: [],
    roads: [],
    view: { zoom: 1, panX: 0, panY: 0 },
    layers: { regions: true, roads: true, labels: true, grid: true, names: true, terrain: true },
    terrain: '',
  }
}

export function parseWorldMap(raw: string | null | undefined): WorldMapData {
  if (!raw) return emptyWorldMap()
  try {
    const v = JSON.parse(raw) as Partial<WorldMapData>
    const base = emptyWorldMap()
    return {
      regions: Array.isArray(v.regions) ? v.regions : base.regions,
      labels: Array.isArray(v.labels) ? v.labels : base.labels,
      roads: Array.isArray(v.roads) ? v.roads : base.roads,
      view: v.view && typeof v.view.zoom === 'number' ? v.view : base.view,
      layers: v.layers ? { ...base.layers, ...v.layers } : base.layers,
      terrain: typeof v.terrain === 'string' ? v.terrain : '',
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
  return null
}
