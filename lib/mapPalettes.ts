/**
 * Палитры карты v2. Согласованы с бумажной темой приложения и эталоном ink+watercolor.
 */

export type MapPaletteId = 'default' | 'winter' | 'autumn' | 'desert' | 'night'

export type MapPalette = {
  id: MapPaletteId
  land: string
  forest: string
  grass: string
  desert: string
  snow: string
  tundra: string
  sea0: string
  sea1: string
  ink: string
  lake: string
  river: string
  stamp: string
}

export const MAP_PALETTE_IDS: MapPaletteId[] = ['default', 'winter', 'autumn', 'desert', 'night']

export const MAP_PALETTES: Record<MapPaletteId, MapPalette> = {
  default: {
    id: 'default',
    land: '#e8d9b0',
    forest: '#7d9b62',
    grass: '#cfc08a',
    desert: '#e0cfa0',
    snow: '#f4f2ec',
    tundra: '#b9b39a',
    sea0: '#2e8b9a',
    sea1: '#1f6f7d',
    ink: '#3a3226',
    lake: 'rgba(70, 130, 160, 0.88)',
    river: 'rgba(46, 110, 145, 0.9)',
    stamp: '#5c6b45',
  },
  winter: {
    id: 'winter',
    land: '#e7e4dc',
    forest: '#8aa08a',
    grass: '#d5d2c6',
    desert: '#e4e0d4',
    snow: '#f7f6f2',
    tundra: '#c8cdd0',
    sea0: '#4a7c8c',
    sea1: '#2c5564',
    ink: '#2e3438',
    lake: 'rgba(90, 140, 165, 0.85)',
    river: 'rgba(70, 120, 150, 0.9)',
    stamp: '#6a7a78',
  },
  autumn: {
    id: 'autumn',
    land: '#e6d0a4',
    forest: '#c47a3a',
    grass: '#d4b56a',
    desert: '#e0c090',
    snow: '#f3efe6',
    tundra: '#c4b090',
    sea0: '#3a7f86',
    sea1: '#245860',
    ink: '#3a2a1c',
    lake: 'rgba(70, 120, 140, 0.85)',
    river: 'rgba(55, 100, 130, 0.9)',
    stamp: '#8a5a32',
  },
  desert: {
    id: 'desert',
    land: '#ead8a8',
    forest: '#a89462',
    grass: '#dcc48a',
    desert: '#e8c98a',
    snow: '#f6f0e0',
    tundra: '#d4c4a0',
    sea0: '#3d8a92',
    sea1: '#246870',
    ink: '#4a3a28',
    lake: 'rgba(80, 140, 155, 0.85)',
    river: 'rgba(50, 110, 140, 0.9)',
    stamp: '#8a7048',
  },
  night: {
    id: 'night',
    land: '#3a3e48',
    forest: '#3d5540',
    grass: '#4a4e42',
    desert: '#5a5040',
    snow: '#8a9098',
    tundra: '#5a6068',
    sea0: '#1a3a48',
    sea1: '#0e242e',
    ink: '#d8d0c4',
    lake: 'rgba(40, 80, 110, 0.9)',
    river: 'rgba(50, 100, 130, 0.85)',
    stamp: '#8a9a78',
  },
}

export function paletteById(id: string | undefined): MapPalette {
  if (id && id in MAP_PALETTES) return MAP_PALETTES[id as MapPaletteId]
  return MAP_PALETTES.default
}

export function biomeFill(palette: MapPalette, biomeIndex: number): string {
  if (biomeIndex === 1) return palette.snow
  if (biomeIndex === 2) return palette.tundra
  if (biomeIndex === 3) return palette.forest
  if (biomeIndex === 4) return palette.grass
  if (biomeIndex === 5) return palette.desert
  return palette.land
}
