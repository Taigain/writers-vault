'use client'

import { useMemo, useState } from 'react'
import { Plus } from 'lucide-react'
import { useLang } from '@/lib/useLang'
import type { KinChar, KinRelation } from '@/lib/actions'

export type KinLayout = {
  generations: string[][]
  cycle: string[]
  brokenEdge: string | null
}

export function layoutKin(characters: KinChar[], relations: KinRelation[]): KinLayout {
  const names = new Map(characters.map((c) => [c.id, c.name]))
  const gen = new Map<string, number>()
  const edges = relations.map((r) => ({ ...r }))
  let cycle: string[] = []
  let brokenEdge: string | null = null

  const assign = (id: string, value: number): boolean => {
    const cur = gen.get(id)
    if (cur === undefined) {
      gen.set(id, value)
      return true
    }
    if (cur === value) return true
    const keep = Math.min(cur, value)
    gen.set(id, keep)
    return false
  }

  for (let pass = 0; pass < relations.length + 2; pass++) {
    let changed = false
    for (const e of edges) {
      const a = gen.get(e.charAId) ?? 0
      const b = gen.get(e.charBId) ?? 0
      if (e.kinType === 'ancestor') {
        const d = e.kinDegree ?? 1
        if (!gen.has(e.charAId)) {
          gen.set(e.charAId, a)
          changed = true
        }
        if (!gen.has(e.charBId)) {
          gen.set(e.charBId, (gen.get(e.charAId) as number) + d)
          changed = true
        } else if (b <= (gen.get(e.charAId) as number)) {
          cycle = [e.charAId, e.charBId]
          brokenEdge = e.id
          gen.set(e.charBId, (gen.get(e.charAId) as number) + d)
          changed = true
        }
      } else {
        const base = Math.max(a, b)
        if (!assign(e.charAId, base)) changed = true
        if (!assign(e.charBId, base)) changed = true
      }
    }
    if (!changed) break
  }

  const byGen = new Map<number, string[]>()
  for (const c of characters) {
    const g = gen.get(c.id) ?? 0
    const arr = byGen.get(g) ?? []
    arr.push(c.id)
    byGen.set(g, arr)
  }
  const keys = [...byGen.keys()].sort((x, y) => x - y)
  const min = keys.length ? keys[0] : 0
  const generations = keys.map((k) => {
    const ids = byGen.get(k) as string[]
    return ids
      .slice()
      .sort((x, y) => (names.get(x) ?? '').localeCompare(names.get(y) ?? '', 'ru'))
      .map((id) => id)
      .concat([])
  })
  void min
  void cycle
  return { generations, cycle, brokenEdge }
}

const NODE_W = 150
const NODE_H = 64
const GAP_X = 30
const GAP_Y = 110

export default function FamilyTree({
  characters,
  relations,
  onAdd,
  onRemove,
  onOpenChar,
}: {
  characters: KinChar[]
  relations: KinRelation[]
  onAdd: () => void
  onRemove: (charAId: string, charBId: string) => void
  onOpenChar: (id: string) => void
}) {
  const { t } = useLang()
  const [hover, setHover] = useState<string | null>(null)
  const layout = useMemo(() => layoutKin(characters, relations), [characters, relations])
  const byId = useMemo(() => new Map(characters.map((c) => [c.id, c])), [characters])

  const pos = new Map<string, { x: number; y: number }>()
  let rowsMax = 0
  layout.generations.forEach((row, gi) => {
    rowsMax = Math.max(rowsMax, row.length)
    row.forEach((id, i) => {
      pos.set(id, { x: 20 + i * (NODE_W + GAP_X), y: 20 + gi * GAP_Y })
    })
  })
  const width = Math.max(320, 40 + rowsMax * (NODE_W + GAP_X))
  const height = Math.max(140, 40 + layout.generations.length * GAP_Y)
  const drawn = relations.filter((r) => r.id !== layout.brokenEdge)

  return (
    <div>
      <div className="cr-connect-bar">
        <button type="button" className="btn btn-primary btn-sm" onClick={onAdd}>
          <Plus size={13} /> {t('ftAdd')}
        </button>
        <span className="text-xs" style={{ color: 'var(--soft)' }}>{t('ftTree')}</span>
      </div>
      {layout.cycle.length > 0 && (
        <div
          className="text-xs mb-3"
          style={{ background: '#fdf3d0', border: '1px solid #e0c56a', color: '#7a5b12', borderRadius: 8, padding: '8px 12px' }}
        >
          {t('ftCycleWarn')}
          {': ' + layout.cycle.map((id) => byId.get(id)?.name ?? '?').join(' → ')}
        </div>
      )}
      {characters.length === 0 && (
        <div className="card p-8 text-center text-sm" style={{ color: 'var(--soft)' }}>{t('ftEmpty')}</div>
      )}

      {characters.length > 0 && (
        <div style={{ overflow: 'auto', background: 'var(--board-bg)', borderRadius: 10, border: '1px solid var(--board-frame)' }}>
          <svg width={width} height={height}>
            {drawn.map((r) => {
              const a = pos.get(r.charAId)
              const b = pos.get(r.charBId)
              if (!a || !b) return null
              const ax = a.x + NODE_W / 2
              const ay = a.y + NODE_H
              const bx = b.x + NODE_W / 2
              const by = b.y
              const showX = hover === r.id
              if (r.kinType === 'ancestor') {
                const my = (ay + by) / 2
                return (
                  <g key={r.id} onMouseEnter={() => setHover(r.id)} onMouseLeave={() => setHover(null)}>
                    <path d={`M ${ax} ${ay} L ${ax} ${my} L ${bx} ${my} L ${bx} ${by}`} stroke="var(--accent)" strokeWidth={2} fill="none" />
                    <text x={(ax + bx) / 2} y={my - 6} fontSize={11} fill="var(--soft)" textAnchor="middle">
                      {r.kinDegree ?? 1}
                    </text>
                    {showX && (
                      <g style={{ cursor: 'pointer' }} onClick={() => onRemove(r.charAId, r.charBId)} transform={`translate(${(ax + bx) / 2}, ${my + 12})`}>
                        <circle r={9} fill="var(--card)" stroke="var(--line)" />
                        <path d="M -3 -3 L 3 3 M 3 -3 L -3 3" stroke="var(--soft)" strokeWidth={1.6} />
                      </g>
                    )}
                  </g>
                )
              }
              const sameRow = a.y === b.y
              const y = sameRow ? a.y + NODE_H / 2 : (a.y + b.y) / 2
              const x1 = sameRow ? Math.min(a.x, b.x) + (a.x < b.x ? NODE_W : 0) : ax
              const x2 = sameRow ? Math.max(a.x, b.x) + (a.x < b.x ? 0 : NODE_W) : bx
              return (
                <g key={r.id} onMouseEnter={() => setHover(r.id)} onMouseLeave={() => setHover(null)}>
                  {r.kinType === 'spouse' ? (
                    <>
                      <path d={`M ${x1} ${y - 3} L ${x2} ${y - 3}`} stroke="var(--accent)" strokeWidth={1.6} />
                      <path d={`M ${x1} ${y + 3} L ${x2} ${y + 3}`} stroke="var(--accent)" strokeWidth={1.6} />
                    </>
                  ) : (
                    <path d={`M ${x1} ${y} Q ${(x1 + x2) / 2} ${y - 34} ${x2} ${y}`} stroke="var(--accent)" strokeWidth={1.6} fill="none" />
                  )}
                  {showX && (
                    <g style={{ cursor: 'pointer' }} onClick={() => onRemove(r.charAId, r.charBId)} transform={`translate(${(x1 + x2) / 2}, ${y - 22})`}>
                      <circle r={9} fill="var(--card)" stroke="var(--line)" />
                      <path d="M -3 -3 L 3 3 M 3 -3 L -3 3" stroke="var(--soft)" strokeWidth={1.6} />
                    </g>
                  )}
                </g>
              )
            })}
            {[...pos.entries()].map(([id, p]) => {
              const c = byId.get(id)
              if (!c) return null
              return (
                <g key={id} style={{ cursor: 'pointer' }} onClick={() => onOpenChar(id)}>
                  <rect x={p.x} y={p.y} width={NODE_W} height={NODE_H} rx={10} fill="var(--card)" stroke="var(--line)" />
                  {c.portraitBase64 ? (
                    <image
                      href={c.portraitBase64}
                      x={p.x + 6}
                      y={p.y + NODE_H / 2 - 20}
                      width={40}
                      height={40}
                      preserveAspectRatio="xMidYMid slice"
                      clipPath={`inset(0 round 20px)`}
                    />
                  ) : (
                    <circle cx={p.x + 26} cy={p.y + NODE_H / 2} r={20} fill="var(--soft-bg)" stroke="var(--line)" />
                  )}
                  <text x={p.x + 54} y={p.y + NODE_H / 2 + 4} fontSize={13} fill="var(--ink)">
                    {c.name.length > 14 ? c.name.slice(0, 13) + '…' : c.name}
                  </text>
                </g>
              )
            })}
          </svg>
        </div>
      )}
    </div>
  )
}

