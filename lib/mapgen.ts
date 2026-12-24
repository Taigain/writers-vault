/**
 * Карта v2, фаза A: процедурный движок (чистый TS, детерминированный по seed).
 *
 * Сигналы/шаги: simplex noise + domain warping → heightmap; лёгкая thermal-эрозия;
 * seaLevel → маска суши; moisture noise → биомы (snow/tundra/forest/grass/desert);
 * flow accumulation (D8) по heightmap → реки (полилинии, ширина по стоку);
 * впадины ниже порога → озёра; marching squares → замкнутые полигоны берега;
 * ridge-детекция → гребни для векторных штампов гор.
 *
 * Без DOM/сети/ИИ. Детерминизм: одинаковый seed+params → бит-в-бит одинаковый результат.
 */

export type MapParams = {
  /** Уровень моря 0..1 (доля высоты, ниже — вода). */
  seaLevel: number
  /** Горы 0..1 (амплитуда/частотность горных гребней). */
  mountains: number
  /** Леса 0..1 (порог влажности → лес). */
  forests: number
  /** Реки 0..1 (порог стока → река, плотность). */
  rivers: number
  /** Эрозия 0..1 (число thermal-итераций). */
  erosion: number
  /** Пресет генерации. */
  preset: MapPreset
}

export type MapPreset = 'continent' | 'archipelago' | 'pangaea'

export type Biome = 0 | 1 | 2 | 3 | 4 // snow | tundra | forest | grass | desert
export const BIOME_SNOW = 0 as const
export const BIOME_TUNDRA = 1 as const
export const BIOME_FOREST = 2 as const
export const BIOME_GRASS = 3 as const
export const BIOME_DESERT = 4 as const

export const BIOME_NAMES: Record<Biome, string> = {
  0: 'snow',
  1: 'tundra',
  2: 'forest',
  3: 'grass',
  4: 'desert',
}

export type MapPoint = { x: number; y: number }

export type MapRiver = {
  /** Полилиния в координатах сетки [0..w]x[0..h]. */
  points: MapPoint[]
  /** Средняя ширина (0..1) по стоку. */
  width: number
  /** Суммарный сток (условные единицы). */
  flow: number
}

export type MapLake = { x: number; y: number; r: number; level: number }

export type MapRidge = { x: number; y: number; dir: number; strength: number }

export type MapCoastPolygon = { points: MapPoint[]; land: boolean }

export type GeneratedMap = {
  width: number
  height: number
  /** Нормализованная высота 0..1 (после эрозии). */
  elevation: Float32Array
  /** Битовая маска биомов на ячейку (0 — вода, 1..5 — Biome+1). */
  biome: Uint8Array
  /** Полигоны берега (замкнутые контуры суши). */
  coast: MapCoastPolygon[]
  rivers: MapRiver[]
  lakes: MapLake[]
  ridges: MapRidge[]
  /** Доля суши 0..1. */
  landRatio: number
}

export const DEFAULT_MAP_PARAMS: MapParams = {
  seaLevel: 0.42,
  mountains: 0.55,
  forests: 0.5,
  rivers: 0.45,
  erosion: 0.3,
  preset: 'continent',
}

export const MAP_PRESETS: MapPreset[] = ['continent', 'archipelago', 'pangaea']

/** Пресет → базовые параметры (слайдеры могут дальше уточнять). */
export function presetParams(preset: MapPreset): MapParams {
  if (preset === 'archipelago') {
    return { seaLevel: 0.42, mountains: 0.5, forests: 0.55, rivers: 0.45, erosion: 0.2, preset }
  }
  if (preset === 'pangaea') {
    return { seaLevel: 0.42, mountains: 0.65, forests: 0.5, rivers: 0.55, erosion: 0.4, preset }
  }
  return { seaLevel: 0.42, mountains: 0.55, forests: 0.5, rivers: 0.45, erosion: 0.3, preset }
}

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v)

/* ---------- детерминированный PRNG ---------- */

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

/* ---------- 2D simplex noise (детерминированный по seed) ---------- */

const F2 = 0.5 * (Math.sqrt(3) - 1)
const G2 = (3 - Math.sqrt(3)) / 6
const GRAD2: number[][] = [
  [1, 1], [-1, 1], [1, -1], [-1, -1],
  [1, 0], [-1, 0], [0, 1], [0, -1],
]

export type Noise2D = (x: number, y: number) => number

/** Simplex noise в диапазоне примерно [-1, 1]. */
export function makeNoise2D(seed: number): Noise2D {
  const rnd = mulberry32(seed)
  const p = new Uint8Array(256)
  for (let i = 0; i < 256; i++) p[i] = i
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1))
    const t = p[i]
    p[i] = p[j]
    p[j] = t
  }
  const perm = new Uint8Array(512)
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255]
  const permMod8 = new Uint8Array(512)
  for (let i = 0; i < 512; i++) permMod8[i] = perm[i] & 7

  return (xin: number, yin: number): number => {
    const s = (xin + yin) * F2
    const i = Math.floor(xin + s)
    const j = Math.floor(yin + s)
    const t = (i + j) * G2
    const X0 = i - t
    const Y0 = j - t
    const x0 = xin - X0
    const y0 = yin - Y0
    let i1: number, j1: number
    if (x0 > y0) {
      i1 = 1
      j1 = 0
    } else {
      i1 = 0
      j1 = 1
    }
    const x1 = x0 - i1 + G2
    const y1 = y0 - j1 + G2
    const x2 = x0 - 1 + 2 * G2
    const y2 = y0 - 1 + 2 * G2
    const ii = i & 255
    const jj = j & 255
    let n0 = 0
    let n1 = 0
    let n2 = 0
    const t0 = 0.5 - x0 * x0 - y0 * y0
    if (t0 > 0) {
      const g = GRAD2[permMod8[ii + perm[jj]]]
      n0 = t0 * t0 * t0 * t0 * (g[0] * x0 + g[1] * y0)
    }
    const t1 = 0.5 - x1 * x1 - y1 * y1
    if (t1 > 0) {
      const g = GRAD2[permMod8[ii + i1 + perm[jj + j1]]]
      n1 = t1 * t1 * t1 * t1 * (g[0] * x1 + g[1] * y1)
    }
    const t2 = 0.5 - x2 * x2 - y2 * y2
    if (t2 > 0) {
      const g = GRAD2[permMod8[ii + 1 + perm[jj + 1]]]
      n2 = t2 * t2 * t2 * t2 * (g[0] * x2 + g[1] * y2)
    }
    return 70 * (n0 + n1 + n2)
  }
}

/** Фрактальный шум (октавы): сумма simplex с уменьшением амплитуды. */
export function fbm(noise: Noise2D, x: number, y: number, octaves: number, lacunarity = 2, gain = 0.5): number {
  let amp = 1
  let freq = 1
  let sum = 0
  let norm = 0
  for (let o = 0; o < octaves; o++) {
    sum += amp * noise(x * freq, y * freq)
    norm += amp
    amp *= gain
    freq *= lacunarity
  }
  return norm > 0 ? sum / norm : 0
}

/* ---------- heightmap: domain warping + радиальная маска формы мира ---------- */

/** Форма мира по пресету: 0..1 (1 — центр, 0 — край). */
function shapeMask(preset: MapPreset, nx: number, ny: number): number {
  // nx, ny в [-1..1] (центр 0).
  const d = Math.sqrt(nx * nx + ny * ny)
  if (preset === 'archipelago') {
    // Много мелких островов: мягче спад, но много «рваных» островов за счёт высокочастотного шума.
    return clamp01(1 - Math.pow(d, 1.5) * 0.78)
  }
  if (preset === 'pangaea') {
    // Один крупный континент: мягкий широкий купол.
    return clamp01(1 - Math.pow(d, 2.4) * 0.85)
  }
  return clamp01(1 - Math.pow(d, 1.8) * 0.92)
}

export function buildHeightmap(w: number, h: number, seed: number, params: MapParams): Float32Array {
  const nBase = makeNoise2D(seed)
  const nWarp = makeNoise2D(seed ^ 0x9e3779b9)
  const nWarp2 = makeNoise2D(seed ^ 0x85ebca6b)
  const nFine = makeNoise2D(seed ^ 0xc2b2ae35)
  const out = new Float32Array(w * h)
  const freq = params.preset === 'archipelago' ? 4.4 : 2.2
  const mountFreq = 2.6 + params.mountains * 3.4
  const warpAmp = 0.18 + params.mountains * 0.12
  const fineAmp = params.preset === 'archipelago' ? 0.5 : 0.12
  for (let y = 0; y < h; y++) {
    const ny = (y / (h - 1)) * 2 - 1
    for (let x = 0; x < w; x++) {
      const nx = (x / (w - 1)) * 2 - 1
      // domain warping: сдвигаем координаты шумом
      const wx = fbm(nWarp, nx * 1.7 + 13.1, ny * 1.7 - 4.7, 3) * warpAmp
      const wy = fbm(nWarp2, nx * 1.7 - 9.3, ny * 1.7 + 7.9, 3) * warpAmp
      const ux = nx * freq + wx * freq
      const uy = ny * freq + wy * freq
      const base = fbm(nBase, ux + 31.7, uy - 17.3, 5, 2.05, 0.5) * 0.5 + 0.5
      // горные гребни: ridged noise (1 - |noise|)
      const rn = nBase(ux * mountFreq + 5.3, uy * mountFreq - 2.1)
      const ridge = 1 - Math.abs(rn)
      const ridged = Math.pow(ridge, 2.2) * params.mountains
      // мелкий шум: в архипелаге сильнее — рваные острова
      const fine = nFine(nx * 11.3 + 2.1, ny * 11.3 - 6.7)
      const shape = shapeMask(params.preset, nx, ny)
      let hgt = base * (0.55 + 0.45 * shape) + ridged * 0.35 * shape + fine * fineAmp * shape
      hgt = clamp01(hgt * (0.72 + 0.28 * shape))
      out[y * w + x] = hgt
    }
  }
  return out
}

/* ---------- лёгкая thermal-эрозия ---------- */

/** Тепловая эрозия: перенос излишка высоты к более низким соседям (талус). */
export function thermalErosion(hm: Float32Array, w: number, h: number, iterations: number, talus = 0.012): void {
  if (iterations <= 0) return
  const tmp = new Float32Array(hm.length)
  for (let it = 0; it < iterations; it++) {
    tmp.set(hm)
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x
        const cur = tmp[i]
        // 4 соседа
        let lowest = cur
        let li = -1
        for (let d = 0; d < 4; d++) {
          const j = d === 0 ? i - 1 : d === 1 ? i + 1 : d === 2 ? i - w : i + w
          const v = tmp[j]
          if (v < lowest) {
            lowest = v
            li = j
          }
        }
        if (li >= 0) {
          const diff = cur - lowest
          if (diff > talus) {
            const move = (diff - talus) * 0.25
            hm[i] -= move
            hm[li] += move
          }
        }
      }
    }
  }
}

/* ---------- биомы (Whittaker-lite) ---------- */

export function biomeAt(elev: number, moisture: number, seaLevel: number): Biome {
  if (elev <= seaLevel) return BIOME_GRASS // не используется для воды (вызывается только для суши)
  const rel = (elev - seaLevel) / Math.max(1e-6, 1 - seaLevel) // 0..1 над водой
  if (rel > 0.72) return BIOME_SNOW
  if (rel > 0.52) return BIOME_TUNDRA
  if (moisture > 0.62) return BIOME_FOREST
  if (moisture < 0.3) return BIOME_DESERT
  return BIOME_GRASS
}

export function buildBiome(hm: Float32Array, w: number, h: number, seed: number, params: MapParams): { biome: Uint8Array; landRatio: number } {
  const nM = makeNoise2D(seed ^ 0x1b873593)
  const biome = new Uint8Array(w * h)
  let land = 0
  const forestTh = 0.62 - (params.forests - 0.5) * 0.3 // больше лесов → ниже порог
  for (let y = 0; y < h; y++) {
    const ny = (y / (h - 1)) * 2 - 1
    for (let x = 0; x < w; x++) {
      const nx = (x / (w - 1)) * 2 - 1
      const i = y * w + x
      const elev = hm[i]
      if (elev <= params.seaLevel) {
        biome[i] = 0
        continue
      }
      land++
      const moisture = clamp01(fbm(nM, nx * 2.4 + 3.1, ny * 2.4 - 8.7, 4, 2, 0.5) * 0.5 + 0.5)
      const rel = (elev - params.seaLevel) / Math.max(1e-6, 1 - params.seaLevel)
      let b: Biome
      if (rel > 0.72) b = BIOME_SNOW
      else if (rel > 0.52) b = BIOME_TUNDRA
      else if (moisture > forestTh) b = BIOME_FOREST
      else if (moisture < 0.3) b = BIOME_DESERT
      else b = BIOME_GRASS
      biome[i] = b + 1
    }
  }
  return { biome, landRatio: hm.length > 0 ? land / hm.length : 0 }
}

/* ---------- сток (D8 flow accumulation) → реки ---------- */

const D8: [number, number][] = [
  [1, 0], [-1, 0], [0, 1], [0, -1],
  [1, 1], [-1, 1], [1, -1], [-1, -1],
]

/**
 * Накопление стока по D8: каждая суша-ячейка направляет воду в самого низкого соседа
 * (или в море). Возвращает массив стока (в единицах ячеек) и карту next (куда течёт).
 */
export function flowAccumulation(hm: Float32Array, w: number, h: number, seaLevel: number): { flow: Float32Array; next: Int32Array } {
  const n = w * h
  const flow = new Float32Array(n)
  const next = new Int32Array(n).fill(-1)
  const order: number[] = []
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x
      if (hm[i] <= seaLevel) continue
      let lowest = hm[i]
      let li = -1
      for (const [dx, dy] of D8) {
        const nx2 = x + dx
        const ny2 = y + dy
        if (nx2 < 0 || ny2 < 0 || nx2 >= w || ny2 >= h) continue
        const j = ny2 * w + nx2
        const v = hm[j]
        if (v < lowest) {
          lowest = v
          li = j
        }
      }
      next[i] = li
      order.push(i)
      flow[i] = 1
    }
  }
  // сортировка по убыванию высоты (сверху вниз) — вода стекает вниз
  order.sort((a, b) => hm[b] - hm[a])
  for (const i of order) {
    const to = next[i]
    if (to >= 0) flow[to] += flow[i]
  }
  return { flow, next }
}

/** Извлечение рек: идём вверх от устьев (ячейки с большим стоком) по обратным связям next. */
export function extractRivers(
  hm: Float32Array,
  w: number,
  h: number,
  seaLevel: number,
  riverParam: number,
): { rivers: MapRiver[]; lakes: MapLake[] } {
  const { flow, next } = flowAccumulation(hm, w, h, seaLevel)
  const flowThreshold = Math.max(6, 48 - Math.round(riverParam * 40))
  const rev: number[][] = Array.from({ length: w * h }, () => [])
  for (let i = 0; i < w * h; i++) {
    const t = next[i]
    if (t >= 0) rev[t].push(i)
  }
  const used = new Uint8Array(w * h)
  const rivers: MapRiver[] = []
  for (let i = 0; i < w * h; i++) {
    if (hm[i] <= seaLevel) continue
    const t = next[i]
    if (t < 0 || hm[t] <= seaLevel) {
      if (flow[i] < flowThreshold) continue
      const pts: MapPoint[] = []
      let cur = i
      let guard = 0
      const maxLen = 600
      while (cur >= 0 && guard++ < maxLen) {
        if (hm[cur] <= seaLevel) break
        if (used[cur]) break
        used[cur] = 1
        pts.push({ x: cur % w, y: Math.floor(cur / w) })
        let best = -1
        let bestFlow = 0
        for (const r of rev[cur]) {
          if (used[r]) continue
          if (flow[r] > bestFlow) {
            bestFlow = flow[r]
            best = r
          }
        }
        if (best < 0) break
        cur = best
      }
      if (pts.length >= 3) {
        pts.reverse()
        const totalFlow = flow[i]
        rivers.push({
          points: pts,
          width: clamp01(Math.sqrt(totalFlow / Math.max(1, w * 2))),
          flow: totalFlow,
        })
      }
    }
  }
  rivers.sort((a, b) => b.flow - a.flow)

  const lakes: MapLake[] = []
  const lakeMinFlow = Math.max(7, 30 - Math.round(riverParam * 14))
  const lakeSeen = new Uint8Array(w * h)
  for (let y = 2; y < h - 2; y++) {
    for (let x = 2; x < w - 2; x++) {
      const i = y * w + x
      if (hm[i] <= seaLevel) continue
      if (lakeSeen[i]) continue
      if (next[i] >= 0) continue
      let isPit = true
      for (const [dx, dy] of D8) {
        const v = hm[(y + dy) * w + (x + dx)]
        if (v < hm[i]) {
          isPit = false
          break
        }
      }
      if (!isPit) continue
      if (flow[i] < lakeMinFlow) continue
      const r = 0.78 + Math.min(1.65, flow[i] / 55)
      lakes.push({ x, y, r, level: hm[i] })
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const j = (y + dy) * w + (x + dx)
          if (j >= 0 && j < w * h) lakeSeen[j] = 1
        }
      }
    }
  }
  return { rivers, lakes }
}

/* ---------- marching squares: полигоны берега ---------- */

type EdgeSeg = { ax: number; ay: number; bx: number; by: number }

/** Марш-склейка отрезков изолинии в замкнутые полигоны (общая для coast). */
export function assemblePolylines(segs: EdgeSeg[]): MapPoint[][] {
  const key = (x: number, y: number): string => Math.round(x * 1000) + ':' + Math.round(y * 1000)
  const map = new Map<string, number[]>()
  segs.forEach((s, idx) => {
    const ka = key(s.ax, s.ay)
    const kb = key(s.bx, s.by)
    if (!map.has(ka)) map.set(ka, [])
    if (!map.has(kb)) map.set(kb, [])
    map.get(ka)!.push(idx)
    map.get(kb)!.push(idx)
  })
  const usedSeg = new Uint8Array(segs.length)
  const polys: MapPoint[][] = []
  for (let i = 0; i < segs.length; i++) {
    if (usedSeg[i]) continue
    const pts: MapPoint[] = []
    let curIdx = i
    let curX = segs[i].ax
    let curY = segs[i].ay
    let guard = 0
    const startKey = key(curX, curY)
    while (curIdx >= 0 && guard++ < segs.length + 5) {
      usedSeg[curIdx] = 1
      const s = segs[curIdx]
      const endX = curX === s.ax && curY === s.ay ? s.bx : s.ax
      const endY = curX === s.ax && curY === s.ay ? s.by : s.ay
      // точку начала добавляем один раз; конец добавится в следующей итерации
      if (pts.length === 0 || pts[pts.length - 1].x !== curX || pts[pts.length - 1].y !== curY) {
        pts.push({ x: curX, y: curY })
      }
      curX = endX
      curY = endY
      const nk = key(curX, curY)
      if (nk === startKey) {
        pts.push({ x: curX, y: curY })
        break
      }
      const cand = map.get(nk) ?? []
      let found = -1
      for (const c of cand) {
        if (usedSeg[c]) continue
        found = c
        break
      }
      curIdx = found
    }
    if (pts.length >= 4) polys.push(pts)
  }
  return polys
}

/**
 * Marching squares по полю «суша/вода»: строит отрезки изолинии уровня seaLevel,
 * затем склеивает их в замкнутые полигоны суши. Шаг выборки step (≥1) снижает стоимость.
 */
export function marchingCoast(hm: Float32Array, w: number, h: number, level: number, step = 1): MapCoastPolygon[] {
  const segs: EdgeSeg[] = []
  const at = (x: number, y: number): number => hm[y * w + x]
  const interp = (v1: number, v2: number): number => {
    const d = v2 - v1
    return Math.abs(d) < 1e-9 ? 0.5 : clamp01((level - v1) / d)
  }
  for (let y = 0; y < h - step; y += step) {
    for (let x = 0; x < w - step; x += step) {
      const v0 = at(x, y)
      const v1 = at(x + step, y)
      const v2 = at(x + step, y + step)
      const v3 = at(x, y + step)
      const b0 = v0 > level ? 1 : 0
      const b1 = v1 > level ? 1 : 0
      const b2 = v2 > level ? 1 : 0
      const b3 = v3 > level ? 1 : 0
      const code = b0 | (b1 << 1) | (b2 << 2) | (b3 << 3)
      if (code === 0 || code === 15) continue
      const top = { x: x + interp(v0, v1) * step, y }
      const right = { x: x + step, y: y + interp(v1, v2) * step }
      const bottom = { x: x + interp(v3, v2) * step, y: y + step }
      const left = { x, y: y + interp(v0, v3) * step }
      const push = (a: MapPoint, b: MapPoint) => segs.push({ ax: a.x, ay: a.y, bx: b.x, by: b.y })
      switch (code) {
        case 1: push(left, top); break
        case 2: push(top, right); break
        case 3: push(left, right); break
        case 4: push(right, bottom); break
        case 5: push(left, top); push(right, bottom); break
        case 6: push(top, bottom); break
        case 7: push(left, bottom); break
        case 8: push(bottom, left); break
        case 9: push(top, bottom); break
        case 10: push(top, right); push(bottom, left); break
        case 11: push(right, bottom); break
        case 12: push(left, right); break
        case 13: push(top, right); break
        case 14: push(left, top); break
      }
    }
  }
  const polys = assemblePolylines(segs)
  return polys.filter((p) => p.length >= 8).map((points) => ({ points, land: true }))
}

/* ---------- гребни (ridge-детекция) ---------- */

export function detectRidges(hm: Float32Array, w: number, h: number, seaLevel: number, mountains: number): MapRidge[] {
  const out: MapRidge[] = []
  if (mountains <= 0.02) return out
  const step = Math.max(2, Math.round(Math.min(w, h) / 128))
  for (let y = step; y < h - step; y += step) {
    for (let x = step; x < w - step; x += step) {
      const i = y * w + x
      const e = hm[i]
      if (e <= seaLevel + 0.08) continue
      const l = hm[i - step]
      const r = hm[i + step]
      const u = hm[i - step * w]
      const d = hm[i + step * w]
      if (!(e > l && e > r && e > u && e > d)) continue
      const gx = (r - l) / 2
      const gy = (d - u) / 2
      const dir = Math.atan2(gy, gx) + Math.PI / 2
      const strength = clamp01((e - seaLevel) * 1.6 * mountains)
      if (strength > 0.12) out.push({ x, y, dir, strength })
    }
  }
  return out
}

/* ---------- главная функция ---------- */

export function generateMap(seed: number, params: Partial<MapParams> = {}, width = 512, height = 512): GeneratedMap {
  const base = params.preset ? presetParams(params.preset) : DEFAULT_MAP_PARAMS
  const p: MapParams = {
    seaLevel: clamp01(params.seaLevel ?? base.seaLevel),
    mountains: clamp01(params.mountains ?? base.mountains),
    forests: clamp01(params.forests ?? base.forests),
    rivers: clamp01(params.rivers ?? base.rivers),
    erosion: clamp01(params.erosion ?? base.erosion),
    preset: params.preset ?? base.preset,
  }
  const w = Math.max(8, Math.floor(width))
  const h = Math.max(8, Math.floor(height))
  // Внутреннее поле считается на «рабочем» разрешении (≤192 по длинной стороне) — быстро;
  // координаты coast/rivers/ridges/points привязаны к рабочей сетке (рендер масштабирует).
  const work = Math.min(w, h) > 192 ? 192 : Math.max(w, h)
  const gw = Math.max(8, Math.round((w / Math.max(w, h)) * work))
  const gh = Math.max(8, Math.round((h / Math.max(w, h)) * work))
  const heightMap = buildHeightmap(gw, gh, seed >>> 0, p)
  const iters = Math.round(p.erosion * 14)
  thermalErosion(heightMap, gw, gh, iters)
  const { biome, landRatio } = buildBiome(heightMap, gw, gh, seed >>> 0, p)
  const coast = marchingCoast(heightMap, gw, gh, p.seaLevel, 1)
  const { rivers, lakes } = extractRivers(heightMap, gw, gh, p.seaLevel, p.rivers)
  const ridges = detectRidges(heightMap, gw, gh, p.seaLevel, p.mountains)
  return { width: gw, height: gh, elevation: heightMap, biome, coast, rivers, lakes, ridges, landRatio }
}



