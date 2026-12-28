'use client'

import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { useRouter } from 'next/navigation'
import { Save, X } from 'lucide-react'
import ImageAttach from './ImageAttach'
import { RenameEntityButton } from './RenameTool'
import { useLang } from '@/lib/useLang'
import { saveLocation } from '@/lib/actions'
import {
  LOCATION_TYPES,
  LOCATION_TYPE_I18N_KEY,
  buildTree,
  canBeParentOf,
  type LocationType,
} from '@/lib/locationTypes'

export type LocationModalItem = {
  id: string
  name: string
  desc?: string
  imageBase64?: string | null
  type?: string
  parentLocationId?: string | null
}

/**
 * Пара селектов «тип локации» + «родительская локация» (uncontrolled: defaultValue из currentType/currentParentLocationId).
 * Родителем нельзя назначить саму локацию или её потомков (проверка canBeParentOf / isDescendant).
 */
export function LocationTypeParentSelects({
  locations,
  excludeId,
  currentType,
  currentParentLocationId,
}: {
  locations: readonly LocationModalItem[]
  excludeId?: string | null
  currentType?: string
  currentParentLocationId?: string | null
}) {
  const { t } = useLang()
  const safeType: LocationType = LOCATION_TYPES.includes((currentType ?? '') as LocationType)
    ? (currentType as LocationType)
    : 'city'
  const candidates: LocationModalItem[] = locations.map((l) => ({ id: l.id, name: l.name, parentLocationId: l.parentLocationId }))
  const allowedIds = new Set(
    candidates.filter((l) => canBeParentOf(excludeId ?? '__new__', l.id, candidates)).map((l) => l.id),
  )
  const ordered: { id: string; name: string; depth: number }[] = []
  const walk = (nodes: readonly { node: LocationModalItem; children: readonly unknown[] }[], depth: number) => {
    for (const n of nodes) {
      if (allowedIds.has(n.node.id)) ordered.push({ id: n.node.id, name: n.node.name, depth })
      walk(n.children as typeof nodes, depth + 1)
    }
  }
  walk(buildTree(locations), 0)
  const parentValue = currentParentLocationId && allowedIds.has(currentParentLocationId) ? currentParentLocationId : ''

  return (
    <div className="flex flex-wrap items-center gap-2">
      <label className="flex items-center gap-1.5 text-xs" style={{ color: 'var(--soft)' }}>
        <span>{t('locationTypeLabel')}</span>
        <select name="type" defaultValue={safeType} className="input text-xs" style={{ width: 'auto' }} data-location-type-select="1">
          {LOCATION_TYPES.map((tp) => (
            <option key={tp} value={tp}>{t(LOCATION_TYPE_I18N_KEY[tp] as Parameters<typeof t>[0])}</option>
          ))}
        </select>
      </label>
      <label className="flex items-center gap-1.5 text-xs" style={{ color: 'var(--soft)' }}>
        <span>{t('locationParentLabel')}</span>
        <select
          name="parentLocationId"
          defaultValue={parentValue}
          className="input text-xs"
          style={{ width: 'auto', maxWidth: '100%' }}
          data-location-parent-select="1"
        >
          <option value="">{t('locationNoParent')}</option>
          {ordered.map((o) => (
            <option key={o.id} value={o.id}>{' '.repeat(o.depth * 3) + (o.name || t('pgLocNamePh'))}</option>
          ))}
        </select>
      </label>
    </div>
  )
}
/** Модальная карточка локации: тип, родитель, описание и изображение (сохранение в БД). */
export default function LocationModal({
  location,
  locations,
  onClose,
}: {
  location: LocationModalItem
  locations: readonly LocationModalItem[]
  onClose: () => void
}) {
  const { t } = useLang()
  const router = useRouter()

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return createPortal(
    <div
      className="fixed inset-0 flex items-center justify-center p-4"
      style={{ zIndex: 800, background: 'rgba(20,16,12,.55)' }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="card p-5 w-full max-w-lg overflow-auto space-y-3" style={{ maxHeight: '88vh' }} data-location-modal="1">
        <div className="flex items-center justify-between gap-2">
          <div className="font-bold">{location.name || t('pgLocNamePh')}</div>
          <button type="button" className="mini-btn" onClick={onClose} aria-label={t('ntClose')}>
            <X size={15} />
          </button>
        </div>
        <form
          className="space-y-3"
          action={async (fd: FormData) => {
            await saveLocation(location.id, fd)
            router.refresh()
            onClose()
          }}
        >
          <input name="name" defaultValue={location.name} className="input font-semibold" placeholder={t('pgLocNamePh')} />
          <LocationTypeParentSelects
            key={`${location.id}|${location.type ?? 'city'}|${location.parentLocationId ?? ''}`}
            locations={locations}
            excludeId={location.id}
            currentType={location.type}
            currentParentLocationId={location.parentLocationId}
          />
          <textarea name="desc" defaultValue={location.desc ?? ''} rows={4} className="textarea text-sm" placeholder={t('pgLocDescPh')} />
          <ImageAttach
            name="image"
            value={location.imageBase64 ?? null}
            maxDim={1400}
            labelAttach={t('pgLocImgAttach')}
            labelReplace={t('pgLocImgReplace')}
            labelRemove={t('pgLocImgRemove')}
            showPreview={false}
          />
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <RenameEntityButton kind="location" entityId={location.id} />
            <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>{t('ntClose')}</button>
            <button type="submit" className="btn btn-primary btn-sm">
              <Save size={13} /> {t('pgLocSave')}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  )
}
