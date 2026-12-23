'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { usePremium } from './LicenseProvider'
import { useLang } from '@/lib/useLang'
import LoreSection from './LoreSection'
import WorldMap from './WorldMap'
import WorldMapV2 from './WorldMapV2'
import { MAP_V2_ENABLED } from '@/lib/flags'
import type { WorldMapData, LocationOpt } from '@/lib/worldmap'

export default function WorldSection({
  bookId,
  bookName,
  entries,
  locations,
  mapData,
  onOpenLocation,
}: {
  bookId: string
  bookName: string
  entries: React.ComponentProps<typeof LoreSection>['entries']
  locations: LocationOpt[]
  mapData: WorldMapData
  onOpenLocation?: (locationId: string) => void
}) {
  const { t } = useLang()
  const { unlocked } = usePremium('worldMap')
  const router = useRouter()
  const [mode, setMode] = useState<'list' | 'map'>('list')

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(`wv-worldmode-${bookId}`)
      // persisted-режим применяется после монтирования: SSR и первый клиентский рендер идентичны
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (saved === 'map' || saved === 'list') setMode(saved)
    } catch {
      /* localStorage недоступен — остаёмся в режиме «Список» */
    }
  }, [bookId])

  useEffect(() => {
    const hash = window.location.hash
    if (!hash.startsWith('#loc-')) return
    const id = hash.slice(1)
    const t0 = window.setTimeout(() => {
      const el = document.getElementById(id) as HTMLDetailsElement | null
      if (!el) return
      el.open = true
      el.scrollIntoView({ block: 'center', behavior: 'smooth' })
    }, 250)
    return () => window.clearTimeout(t0)
  }, [])

  const pick = (next: 'list' | 'map') => {
    setMode(next)
    try {
      window.localStorage.setItem(`wv-worldmode-${bookId}`, next)
    } catch {
      /* не критично */
    }
  }

  const openLocation = (locationId: string) => {
    if (onOpenLocation) {
      onOpenLocation(locationId)
      return
    }
    router.push(`/book/${bookId}?tab=locations&loc=${locationId}#loc-${locationId}`)
  }

  return (
    <div className="space-y-3">
      {unlocked && (
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            className={`chip-btn ${mode === 'list' ? 'chip-btn-active' : ''}`}
            onClick={() => pick('list')}
          >
            {t('wmList')}
          </button>
          <button
            type="button"
            className={`chip-btn ${mode === 'map' ? 'chip-btn-active' : ''}`}
            onClick={() => pick('map')}
            data-world-map-tab="1"
          >
            {t('wmTab')}
          </button>
        </div>
      )}
      {unlocked && mode === 'map' ? (
        MAP_V2_ENABLED ? (
          <WorldMapV2 bookId={bookId} bookName={bookName} />
        ) : (
          <WorldMap bookId={bookId} bookName={bookName} initial={mapData} locations={locations} onOpenLocation={openLocation} />
        )
      ) : (
        <LoreSection bookId={bookId} entries={entries} />
      )}
    </div>
  )
}
