'use client'

import { useEffect, useState } from 'react'
import { ChevronRight, ChevronDown, MapPin } from 'lucide-react'
import { useLang } from '@/lib/useLang'
import { buildTree, filterTreeByName, LOCATION_TYPE_I18N_KEY, parseLocationType, type LocationTreeNode } from '@/lib/locationTypes'

type TreeItem = { id: string; name: string; parentLocationId?: string | null; type?: string }

function renderNodes<T extends TreeItem>(
  nodes: readonly LocationTreeNode<T>[],
  depth: number,
  collapsed: Record<string, boolean>,
  forceExpand: boolean,
  onToggle: (id: string) => void,
  onSelect: (id: string) => void,
  typeLabel: (type: string) => string,
  labels: { expand: string; collapse: string },
): React.ReactNode[] {
  const out: React.ReactNode[] = []
  for (const n of nodes) {
    const id = n.node.id
    const hasChildren = n.children.length > 0
    const isOpen = forceExpand || !collapsed[id]
    out.push(
      <div key={id} className="location-tree-row" style={{ paddingLeft: depth * 22 }} data-location-node={id}>
        <div className="flex items-center gap-1 py-1 px-2 rounded hover:bg-black/5">
          {hasChildren ? (
            <button
              type="button"
              className="mini-btn"
              onClick={() => onToggle(id)}
              data-location-expand="1"
              aria-expanded={isOpen}
              aria-label={isOpen ? labels.collapse : labels.expand}
            >
              {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            </button>
          ) : (
            <span className="inline-block" style={{ width: 22 }} />
          )}
          <button
            type="button"
            className="flex items-center gap-2 flex-1 text-left bg-transparent border-0 py-1 cursor-pointer min-w-0"
            onClick={() => onSelect(id)}
            data-location-tree-item={id}
          >
            <MapPin size={14} style={{ color: '#7a5c22', flex: 'none' }} />
            <span className="truncate text-sm font-medium">{n.node.name || '—'}</span>
            <span className="chip text-[10px]" data-location-type={parseLocationType(n.node.type)}>
              {typeLabel(parseLocationType(n.node.type))}
            </span>
          </button>
        </div>
      </div>,
    )
    if (hasChildren && isOpen) {
      out.push(...renderNodes(n.children, depth + 1, collapsed, forceExpand, onToggle, onSelect, typeLabel, labels))
    }
  }
  return out
}

export default function LocationTree({
  bookId,
  locations,
  onSelect,
}: {
  bookId: string
  locations: readonly TreeItem[]
  onSelect: (id: string) => void
}) {
  const { t } = useLang()
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({})
  const [query, setQuery] = useState('')

  // Разворачивание/сворачивание персистится per-book в localStorage.
  useEffect(() => {
    queueMicrotask(() => {
      try {
        const raw = localStorage.getItem('wv-loc-collapsed-' + bookId)
        if (raw) setCollapsed(JSON.parse(raw) as Record<string, boolean>)
      } catch {
        /* ignore */
      }
    })
  }, [bookId])

  const toggle = (id: string) => {
    setCollapsed((prev) => {
      const next = { ...prev, [id]: !prev[id] }
      try {
        localStorage.setItem('wv-loc-collapsed-' + bookId, JSON.stringify(next))
      } catch {
        /* ignore */
      }
      return next
    })
  }

  const tree = buildTree(locations)
  const filtered = filterTreeByName(tree, query)
  const typeLabel = (type: string): string =>
    t(LOCATION_TYPE_I18N_KEY[parseLocationType(type)] as Parameters<typeof t>[0])

  return (
    <div className="card p-3 flex flex-col gap-2" data-location-tree="1">
      <input
        className="input text-xs"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={t('locationTreeSearchPh')}
        data-location-tree-search="1"
      />
      {locations.length === 0 || filtered.nodes.length === 0 ? (
        <div className="text-xs text-center py-8" style={{ color: 'var(--soft)' }} data-location-tree-empty="1">
          {t('locationTreeEmpty')}
        </div>
      ) : (
        <div>
          {renderNodes(filtered.nodes, 0, collapsed, query.trim().length > 0, toggle, onSelect, typeLabel, {
            expand: t('locationExpand'),
            collapse: t('locationCollapse'),
          })}
        </div>
      )}
    </div>
  )
}
