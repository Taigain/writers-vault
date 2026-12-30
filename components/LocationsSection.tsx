'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Plus, List, FolderTree, ChevronRight, MapPin, Lock, Layers } from 'lucide-react'
import { usePremium } from './LicenseProvider'
import DeleteButton from './DeleteButton'
import ImageAttach from './ImageAttach'
import ZoomImage from './ZoomImage'
import LocationModal, { LocationTypeParentSelects } from './LocationModal'
import { RenameEntityButton } from './RenameTool'
import LocationTree from './LocationTree'
import LocationGraph from './LocationGraph'
import { useLang } from '@/lib/useLang'
import { createLocation, deleteLocation, saveLocation } from '@/lib/actions'
import { LOCATION_TYPE_I18N_KEY, parseLocationType } from '@/lib/locationTypes'

export type LocationItem = {
  id: string
  name: string
  desc?: string
  imageBase64?: string | null
  type?: string
  parentLocationId?: string | null
  mentions?: { id: string; chapter: { title: string } }[]
}

/**
 * Раздел «Локации»: переключатель Список | Дерево (персист per-book в localStorage),
 * создание с типом/родителем, список с бейджем типа и ссылкой на родителя, дерево и модальная карточка.
 */
export default function LocationsSection({
  bookId,
  locations,
}: {
  bookId: string
  locations: LocationItem[]
}) {
  const { t } = useLang()
  const router = useRouter()
  const { shown: treeShown, unlocked: treeUnlocked, open: openLicense } = usePremium('locationTree')
  const [view, setView] = useState<'list' | 'tree' | 'scheme'>('scheme')
  const [modalId, setModalId] = useState<string | null>(null)
  const [createKey, setCreateKey] = useState(0)
  const [creating, setCreating] = useState(false)

  useEffect(() => {
    queueMicrotask(() => {
      try {
        const v = localStorage.getItem('wv-locations-view-' + bookId)
        if (v === 'list' || v === 'tree' || v === 'scheme') setView(v)
      } catch {
        /* ignore */
      }
    })
  }, [bookId])

  const switchView = (v: 'list' | 'tree' | 'scheme') => {
    setView(v)
    try {
      localStorage.setItem('wv-locations-view-' + bookId, v)
    } catch {
      /* ignore */
    }
  }

  const byId = new Map(locations.map((l) => [l.id, l]))
  const parentName = (loc: LocationItem): string | null => {
    const p = loc.parentLocationId ? byId.get(loc.parentLocationId) : null
    return p ? p.name : null
  }
  const typeLabel = (type?: string) =>
    t(LOCATION_TYPE_I18N_KEY[parseLocationType(type)] as Parameters<typeof t>[0])
  const openModal = (id: string) => setModalId(id)
  const modalNoteLoc = modalId ? byId.get(modalId) ?? null : null
  // Дерево и Схема — Pro (locationTree): при недоступном Pro список base всегда активен.
  const effectiveView: 'list' | 'tree' | 'scheme' = treeShown && treeUnlocked ? view : 'list'

  return (
    <div data-locations-section="1">
      {/* Переключатель Список | Дерево | Схема. При treeShown=false (state1) — только список base, без панели. */}
      {treeShown && (
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          {treeUnlocked ? (
            <div
              className="flex flex-wrap items-center gap-1.5"
              data-location-view-switch="1"
              data-location-tree-toggle="1"
              data-locations-view={effectiveView}
            >
              <button type="button" className={`chip-btn ${effectiveView === 'list' ? 'chip-btn-active' : ''}`} onClick={() => switchView('list')} data-location-view-btn="list">
                <List size={13} /> {t('locationList')}
              </button>
              <button type="button" className={`chip-btn ${effectiveView === 'tree' ? 'chip-btn-active' : ''}`} onClick={() => switchView('tree')} data-location-view-btn="tree">
                <FolderTree size={13} /> {t('locationTreeView')}
              </button>
              <button type="button" className={`chip-btn ${effectiveView === 'scheme' ? 'chip-btn-active' : ''}`} onClick={() => switchView('scheme')} data-location-view-btn="scheme">
                <Layers size={13} /> {t('locationGraph')}
              </button>
            </div>
          ) : (
            /* free + shown: Список активен (base), Дерево и Схема — locked-чипы с апсейлом в LicenseDialog. */
            <div className="flex flex-wrap items-center gap-1.5" data-location-view-switch="1" data-location-tree-toggle="1" data-locations-view="list">
              <button type="button" className="chip-btn chip-btn-active" onClick={() => switchView('list')} data-location-view-btn="list">
                <List size={13} /> {t('locationList')}
              </button>
              <button type="button" className="chip-btn" onClick={() => openLicense()} title={t('locationTreeUpsell')} data-location-tree-locked="1">
                <Lock size={13} />
                <span>{t('locationTreeView')}</span>
                <span className="chip text-[10px]" data-location-tree-pro-badge="1">Pro</span>
              </button>
              <button type="button" className="chip-btn" onClick={() => openLicense()} title={t('locationTreeUpsell')} data-location-scheme-locked="1" data-location-scheme-view-btn="locked">
                <Lock size={13} />
                <span>{t('locationGraph')}</span>
                <span className="chip text-[10px]">Pro</span>
              </button>
            </div>
          )}
        </div>
      )}

      <form
        key={createKey}
        className="card p-4 mb-5 flex flex-col gap-3"
        onSubmit={async (e) => {
          e.preventDefault()
          const fd = new FormData(e.currentTarget)
          const name = String(fd.get('name') ?? '').trim()
          if (!name) return
          setCreating(true)
          try {
            await createLocation(bookId, name, {
              type: String(fd.get('type') ?? 'city'),
              parentLocationId: String(fd.get('parentLocationId') ?? '') || null,
            })
            setCreateKey((k) => k + 1)
            router.refresh()
          } finally {
            setCreating(false)
          }
        }}
        data-location-create-form="1"
      >
        <div className="flex flex-wrap items-center gap-2">
          <input name="name" required placeholder={t('pgLocNamePh')} className="input flex-1" style={{ minWidth: 200 }} />
          <button type="submit" className="btn btn-primary btn-sm" disabled={creating}>
            <Plus size={14} /> {t('pgAdd')}
          </button>
        </div>
        <LocationTypeParentSelects locations={locations} currentType="city" currentParentLocationId="" />
      </form>

      {effectiveView === 'scheme' ? (
        <LocationGraph bookId={bookId} locations={locations} />
      ) : effectiveView === 'tree' ? (
        <LocationTree bookId={bookId} locations={locations} onSelect={openModal} />
      ) : (
        <>
          {locations.length === 0 && (
            <div className="card p-10 text-center text-sm" style={{ color: 'var(--soft)' }}>{t('pgLocsEmpty')}</div>
          )}
          <div className="masonry">
            {locations.map((loc) => {
              const pName = parentName(loc)
              return (
                <details key={loc.id} className="acc" id={`loc-${loc.id}`}>
                  <summary className="acc-head">
                    <ChevronRight size={18} className="acc-chev" />
                    <span className="w-8 h-8 rounded-lg bg-[#f1e9db] text-[#7a5c22] flex items-center justify-center shrink-0">
                      <MapPin size={16} />
                    </span>
                    <span className="acc-title">{loc.name}</span>
                    <span className="chip text-[10px]" data-location-type={parseLocationType(loc.type)}>
                      {typeLabel(loc.type)}
                    </span>
                    {pName && (
                      <button
                        type="button"
                        className="chip text-[10px] cursor-pointer"
                        title={t('locationOpenParent')}
                        onClick={(e) => {
                          e.preventDefault()
                          e.stopPropagation()
                          if (loc.parentLocationId) openModal(loc.parentLocationId)
                        }}
                        data-location-parent-link={loc.parentLocationId ?? undefined}
                      >
                        ↳ {pName}
                      </button>
                    )}
                    <span className="ml-auto" onClick={(e) => e.preventDefault()}>
                      <RenameEntityButton bookId={bookId} kind="location" entityId={loc.id} />
                    </span>
                  </summary>
                  <div className="acc-body">
                    {loc.imageBase64 && (
                      <div className="loc-img mt-4 mb-3">
                        <ZoomImage src={loc.imageBase64} name={loc.name} />
                      </div>
                    )}
                    <form
                      action={async (fd: FormData) => {
                        await saveLocation(loc.id, fd)
                        router.refresh()
                      }}
                      className="space-y-3 pt-2"
                    >
                      <input name="name" defaultValue={loc.name} className="input font-semibold" />
                      <LocationTypeParentSelects
                        key={`${loc.id}|${loc.type ?? 'city'}|${loc.parentLocationId ?? ''}`}
                        locations={locations}
                        excludeId={loc.id}
                        currentType={loc.type}
                        currentParentLocationId={loc.parentLocationId}
                      />
                      <textarea
                        name="desc"
                        defaultValue={loc.desc ?? ''}
                        rows={3}
                        className="textarea text-sm"
                        placeholder={t('pgLocDescPh')}
                      />
                      {(loc.mentions?.length ?? 0) > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {loc.mentions!.map((m) => (
                            <span key={m.id} className="chip chip-mention">{m.chapter.title}</span>
                          ))}
                        </div>
                      )}
                      <ImageAttach
                        name="image"
                        value={loc.imageBase64 ?? null}
                        maxDim={1400}
                        labelAttach={t('pgLocImgAttach')}
                        labelReplace={t('pgLocImgReplace')}
                        labelRemove={t('pgLocImgRemove')}
                        showPreview={false}
                      />
                      <div className="flex justify-end">
                        <button type="submit" className="btn btn-primary btn-sm">{t('pgLocSave')}</button>
                      </div>
                    </form>
                    <div className="flex flex-wrap justify-between gap-2 mt-2">
                      <DeleteButton
                        onConfirm={async () => {
                          await deleteLocation(loc.id)
                          router.refresh()
                        }}
                        label={t('pgLocDelete')}
                        confirmText={t('pgLocDeleteConfirm', { name: loc.name })}
                      />
                    </div>
                  </div>
                </details>
              )
            })}
          </div>
        </>
      )}

      {modalNoteLoc && (
        <LocationModal location={modalNoteLoc} locations={locations} onClose={() => setModalId(null)} />
      )}
    </div>
  )
}
