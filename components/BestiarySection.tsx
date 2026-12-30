'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Ghost, Lock, MapPin, Pencil, Plus, Search, Skull, Sparkles, Swords, PawPrint, Trash2 } from 'lucide-react'
import ConfirmDialog from './ConfirmDialog'
import LocationModal, { type LocationModalItem } from './LocationModal'
import CreatureModal from './CreatureModal'
import { useLang } from '@/lib/useLang'
import type { StrKey } from '@/lib/i18n'
import { usePremium } from './LicenseProvider'
import { deleteCreature, type CreatureRow } from '@/lib/actions'
import {
  CREATURE_KINDS,
  CREATURE_KIND_I18N_KEY,
  parseCreatureKind,
} from '@/lib/creatureTypes'

const KIND_ICON: Record<string, typeof PawPrint> = {
  beast: PawPrint,
  undead: Skull,
  spirit: Ghost,
  dragon: Swords,
  construct: Swords,
  fae: Sparkles,
  aberration: Ghost,
  elemental: Sparkles,
  other: PawPrint,
}

export default function BestiarySection({
  bookId,
  creatures,
  locations,
}: {
  bookId: string
  creatures: CreatureRow[]
  locations: LocationModalItem[]
}) {
  const { t } = useLang()
  const router = useRouter()
  const { shown, unlocked, open: openLicense } = usePremium('bestiary')
  const [query, setQuery] = useState('')
  const [kindFilter, setKindFilter] = useState<string>('all')
  // Режим модалки: null — закрыта, 'new' — создание, иначе id существа для редактирования.
  const [editState, setEditState] = useState<string | null>(null)
  const [pendingDelete, setPendingDelete] = useState<CreatureRow | null>(null)
  const [habitatModalId, setHabitatModalId] = useState<string | null>(null)

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return creatures.filter((c) => {
      if (kindFilter !== 'all' && parseCreatureKind(c.kind) !== kindFilter) return false
      if (!q) return true
      const hay = `${c.name} ${c.habitatName ?? ''} ${c.desc} ${c.abilities}`.toLowerCase()
      return hay.includes(q)
    })
  }, [creatures, kindFilter, query])

  // state1 (премиум скрыт) — раздел не рендерится.
  if (!shown) return null

  // free + shown — locked-тизер раздела с апсейлом в LicenseDialog.
  if (!unlocked) {
    return (
      <div className="card p-10 text-center space-y-4" data-bestiary="1" data-bestiary-locked="1">
        <div className="mx-auto w-14 h-14 rounded-full flex items-center justify-center" style={{ background: 'var(--soft-bg)' }}>
          <Lock size={24} style={{ color: 'var(--accent)' }} />
        </div>
        <div className="font-bold text-lg flex items-center justify-center gap-2">
          <PawPrint size={18} /> {t('bestiaryLockedTitle')}
        </div>
        <p className="text-sm max-w-xl mx-auto" style={{ color: 'var(--soft)' }}>{t('bestiaryLockedText')}</p>
        <button type="button" className="btn btn-primary" onClick={() => openLicense()} data-bestiary-unlock="1">
          {t('bestiaryUnlock')}
        </button>
      </div>
    )
  }

  const activeCreature =
    editState && editState !== 'new' ? creatures.find((c) => c.id === editState) ?? null : null
  const habitatLoc = habitatModalId ? locations.find((l) => l.id === habitatModalId) ?? null : null

  return (
    <div className="space-y-4" data-bestiary="1" data-bestiary-unlocked="1">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <label className="flex items-center gap-1.5 flex-1 min-w-[200px] max-w-md">
            <Search size={14} style={{ color: 'var(--soft)' }} />
            <input
              type="text"
              className="input"
              placeholder={t('bestiarySearchPh')}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              data-bestiary-search="1"
            />
          </label>
          <select
            className="input"
            style={{ width: 'auto' }}
            value={kindFilter}
            onChange={(e) => setKindFilter(e.target.value)}
            data-bestiary-kind-filter="1"
          >
            <option value="all">{t('bestiaryAllKinds')}</option>
            {CREATURE_KINDS.map((k) => (
              <option key={k} value={k}>{t(CREATURE_KIND_I18N_KEY[k] as StrKey)}</option>
            ))}
          </select>
        </div>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          onClick={() => setEditState('new')}
          data-bestiary-create="1"
        >
          <Plus size={14} /> {t('creatureNew')}
        </button>
      </div>

      {filtered.length === 0 ? (
        <div className="card p-10 text-center text-sm space-y-3" style={{ color: 'var(--soft)' }} data-bestiary-empty="1">
          <PawPrint size={28} className="mx-auto" style={{ color: 'var(--soft)' }} />
          <div>{creatures.length === 0 ? t('bestiaryEmpty') : t('bestiaryEmptyFiltered')}</div>
          {creatures.length === 0 && (
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setEditState('new')}>
              <Plus size={14} /> {t('creatureNew')}
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4" data-bestiary-grid="1">
          {filtered.map((c) => {
            const kind = parseCreatureKind(c.kind)
            const Icon = KIND_ICON[kind] ?? PawPrint
            return (
              <div key={c.id} className="card p-4 space-y-2.5 flex flex-col" data-creature-card={c.id} data-creature-kind={kind}>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0" style={{ background: 'var(--soft-bg)', color: 'var(--accent)' }}>
                      <Icon size={18} />
                    </span>
                    <div className="min-w-0">
                      <button
                        type="button"
                        className="font-bold text-sm text-left truncate block max-w-full hover:underline"
                        onClick={() => setEditState(c.id)}
                        title={c.name}
                        data-creature-open={c.id}
                      >
                        {c.name}
                      </button>
                      <span className="chip text-[10px] mt-0.5 inline-block">{t(CREATURE_KIND_I18N_KEY[kind] as StrKey)}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button type="button" className="mini-btn" onClick={() => setEditState(c.id)} title={t('creatureEditTitle')} aria-label={t('creatureEditTitle')}>
                      <Pencil size={13} />
                    </button>
                    <button type="button" className="mini-btn" onClick={() => setPendingDelete(c)} title={t('creatureDeleteTitle')} aria-label={t('creatureDeleteTitle')} data-creature-delete={c.id}>
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>

                {/* Шкала опасности 1..5 */}
                <div className="flex items-center gap-2 text-xs" data-creature-danger={c.danger}>
                  <span style={{ color: 'var(--soft)' }}>{t('creatureDangerLabel')}</span>
                  <span className="flex items-center gap-0.5">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <span
                        key={n}
                        style={{
                          width: 14,
                          height: 7,
                          borderRadius: 2,
                          display: 'inline-block',
                          background: n <= c.danger ? 'var(--accent)' : 'var(--soft-bg)',
                        }}
                      />
                    ))}
                  </span>
                  <span className="font-medium">{c.danger}/5</span>
                </div>

                {/* Ареал — ссылка на локацию */}
                {c.habitatLocationId && c.habitatName ? (
                  <button
                    type="button"
                    className="text-xs flex items-center gap-1 self-start link-author"
                    onClick={() => setHabitatModalId(c.habitatLocationId)}
                    title={t('creatureHabitatLabel')}
                    data-creature-habitat-link={c.habitatLocationId}
                  >
                    <MapPin size={12} /> {c.habitatName}
                  </button>
                ) : (
                  <span className="text-xs" style={{ color: 'var(--soft)' }}>{t('creatureNoHabitat')}</span>
                )}

                {c.abilities && (
                  <p className="text-xs line-clamp-2" style={{ color: 'var(--soft)' }}>
                    <strong style={{ color: 'var(--ink)' }}>{t('creatureAbilitiesLabel')}:</strong> {c.abilities}
                  </p>
                )}
                {c.weaknesses && (
                  <p className="text-xs line-clamp-2" style={{ color: 'var(--soft)' }}>
                    <strong>{t('creatureWeaknessesLabel')}:</strong> {c.weaknesses}
                  </p>
                )}
              </div>
            )
          })}
        </div>
      )}
      {editState !== null && (
        <CreatureModal
          bookId={bookId}
          creature={activeCreature}
          locations={locations}
          onClose={() => setEditState(null)}
        />
      )}
      {habitatLoc && (
        <LocationModal location={habitatLoc} locations={locations} onClose={() => setHabitatModalId(null)} />
      )}
      {pendingDelete && (
        <ConfirmDialog
          title={t('creatureDeleteTitle')}
          body={t('creatureDeleteConfirm', { name: pendingDelete.name })}
          onConfirm={() => {
            const id = pendingDelete.id
            setPendingDelete(null)
            void deleteCreature(id).then(() => router.refresh())
          }}
          onCancel={() => setPendingDelete(null)}
        />
      )}
    </div>
  )
}
