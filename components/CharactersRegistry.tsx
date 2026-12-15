'use client'

import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useRouter } from 'next/navigation'
import { Users, LayoutGrid, Network, GitBranch, PanelRight, Search, Plus, X, Settings2 } from 'lucide-react'
import { useLang } from '@/lib/useLang'
import { addCharacterRelation, getSeriesCast, getKinTree, setKinLink, clearKinLink, getCustomFieldDefs } from '@/lib/actions'
import type { SeriesCast, KinRelation, KinChar } from '@/lib/actions'
import { usePremium } from './LicenseProvider'
import CharacterTile from './CharacterTile'
import CharacterBoard from './CharacterBoard'
import CharacterModal from './CharacterModal'
import RelateDialog from './RelateDialog'
import SeriesCastDialog from './SeriesCastDialog'
import FamilyTree from './FamilyTree'
import CustomFieldsDialog from './CustomFieldsDialog'
import type { CharRow, CharRelation } from './characterTypes'
import { useSplitHere } from './SplitViewContext'

export default function CharactersRegistry({
  bookId,
  characters,
  relations,
  boardHeight,
}: {
  bookId: string
  characters: CharRow[]
  relations: CharRelation[]
  boardHeight: number | null
}) {
  const { t } = useLang()
  const router = useRouter()
  const splitHere = useSplitHere()
  const [view, setView] = useState<'grid' | 'board' | 'tree'>('grid')
  const [q, setQ] = useState('')
  const [openId, setOpenId] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [relatePair, setRelatePair] = useState<{ a: string; b: string } | null>(null)
  const { unlocked: castUnlocked } = usePremium('seriesRelations')
  const { unlocked: treeUnlocked } = usePremium('familyTree')
  const { unlocked: customUnlocked } = usePremium('customFields')
  const [cfOpen, setCfOpen] = useState(false)
  const [cfDefs, setCfDefs] = useState<{ id: string; label: string; kind: string }[]>([])
  const [kin, setKin] = useState<{ relations: KinRelation[]; characters: KinChar[] }>({
    relations: [],
    characters: [],
  })
  const [kinOpen, setKinOpen] = useState(false)
  const [kinErr, setKinErr] = useState<string | null>(null)
  const [kinSaving, setKinSaving] = useState(false)
  const reloadKin = async () => setKin(await getKinTree(bookId))
  useEffect(() => {
    if (!(view === 'tree' && treeUnlocked)) return
    let alive = true
    void getKinTree(bookId).then((data) => {
      if (alive) setKin(data)
    })
    return () => {
      alive = false
    }
  }, [bookId, view, treeUnlocked])
  const [cast, setCast] = useState<SeriesCast | null>(null)
  const [castOpen, setCastOpen] = useState(false)
  useEffect(() => {
    if (castUnlocked) void getSeriesCast(bookId).then(setCast)
  }, [bookId, castUnlocked])
  const s = q.trim().toLowerCase()
  const filtered = s
    ? characters.filter((c) =>
        (c.name + ' ' + c.role + ' ' + c.bio + ' ' + c.aliases).toLowerCase().includes(s),
      )
    : characters
  const openChar = characters.find((c) => c.id === openId) ?? null
  return (
    <div>
      <div className="cr-toolbar">
        <div className="cr-search">
          <Search size={14} style={{ color: 'var(--soft)' }} />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t('crSearch')}
            className="cr-search-input"
          />
          {q && (
            <button type="button" onClick={() => setQ('')}>
              <X size={12} />
            </button>
          )}
        </div>
        <div className="cr-views">
          <button
            type="button"
            className={`cr-view-btn ${view === 'grid' ? 'cr-view-active' : ''}`}
            onClick={() => setView('grid')}
          >
            <LayoutGrid size={13} /> {t('crViewGrid')}
          </button>
          <button
            type="button"
            className={`cr-view-btn ${view === 'board' ? 'cr-view-active' : ''}`}
            onClick={() => setView('board')}
          >
            <Network size={13} /> {t('crViewBoard')}
          </button>
          {treeUnlocked && (
            <button
              type="button"
              className={`cr-view-btn ${view === 'tree' ? 'cr-view-active' : ''}`}
              onClick={() => setView('tree')}
            >
              <GitBranch size={13} /> {t('ftTree')}
            </button>
          )}
        </div>
        {castUnlocked && cast && cast.souls.length > 0 && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setCastOpen(true)}>
            <Users size={13} /> {t('scCastTitle')}
          </button>
        )}
        {customUnlocked && (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            data-custom-fields="1"
            onClick={async () => {
              const defs = await getCustomFieldDefs(bookId)
              setCfDefs(defs)
              setCfOpen(true)
            }}
          >
            <Settings2 size={13} /> {t('cfManage')}
          </button>
        )}
      </div>
      {view === 'grid' ? (
        <div className="cr-grid">
          <button type="button" className="cr-tile cr-tile-new" onClick={() => setCreating(true)}>
            <Plus size={22} />
            <span>{t('crNew')}</span>
          </button>
          {filtered.map((c) => (
            <div key={c.id} className="cr-tile-wrap" style={{ position: 'relative' }}>
              <CharacterTile character={c} onOpen={() => setOpenId(c.id)} />
              <button
                type="button"
                className="mini-btn"
                style={{ position: 'absolute', top: 4, right: 4, zIndex: 2 }}
                title={t('splitHere')}
                aria-label={t('splitHere')}
                onClick={() => splitHere('character', c.id)}
                data-split-here="1"
              >
                <PanelRight size={13} />
              </button>
            </div>
          ))}
          {filtered.length === 0 && characters.length > 0 && (
            <div className="cr-empty">{t('crNotFound')}</div>
          )}
        </div>
      ) : view === 'board' ? (
        <CharacterBoard
          bookId={bookId}
          characters={filtered}
          relations={relations}
          boardHeight={boardHeight}
          onOpen={(id) => setOpenId(id)}
          onNew={() => setCreating(true)}
          onRelate={(a, b) => setRelatePair({ a, b })}
        />
      ) : (
        <FamilyTree
          characters={kin.characters}
          relations={kin.relations}
          onAdd={() => {
            setKinErr(null)
            setKinOpen(true)
          }}
          onRemove={async (a, b) => {
            await clearKinLink(bookId, a, b)
            await reloadKin()
          }}
          onOpenChar={(id) => setOpenId(id)}
        />
      )}
      {kinOpen && (
        <KinDialog
          characters={characters.map((c) => ({ id: c.id, name: c.name }))}
          unlocked={treeUnlocked}
          busy={kinSaving}
          error={kinErr}
          onClose={() => setKinOpen(false)}
          onSubmit={async (a, b, type, degree, comment) => {
            setKinSaving(true)
            setKinErr(null)
            const res = await setKinLink(bookId, a, b, type, degree, comment)
            setKinSaving(false)
            if (!res.ok) {
              setKinErr(
                res.error === 'duplicate'
                  ? t('ftDuplicate')
                  : res.error === 'bad_degree'
                    ? t('ftDegreeHint')
                    : res.error === 'no_premium'
                      ? t('licProRequired')
                      : t('ftCycleWarn'),
              )
              return
            }
            setKinOpen(false)
            await reloadKin()
          }}
        />
      )}
      {characters.length === 0 && (
        <div className="cr-empty-hero">
          <Users size={28} style={{ color: 'var(--soft)' }} />
          <div className="cr-empty-title">{t('crEmpty')}</div>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setCreating(true)}>
            <Plus size={13} /> {t('crNew')}
          </button>
        </div>
      )}
      {(openChar || creating) && (
        <CharacterModal
          bookId={bookId}
          character={openChar}
          allCharacters={characters}
          onClose={() => {
            setOpenId(null)
            setCreating(false)
          }}
          onCreate={(nid) => {
            setCreating(false)
            setOpenId(nid)
          }}
        />
      )}
      {relatePair && (
        <RelateDialog
          aName={characters.find((c) => c.id === relatePair.a)?.name ?? ''}
          bName={characters.find((c) => c.id === relatePair.b)?.name ?? ''}
          onClose={() => setRelatePair(null)}
          onSave={async (kind, note) => {
            await addCharacterRelation(relatePair.a, relatePair.b, note, kind)
            setRelatePair(null)
            router.refresh()
          }}
        />
      )}
      {castOpen && cast && (
        <SeriesCastDialog
          bookId={bookId}
          souls={cast.souls}
          onClose={() => setCastOpen(false)}
          onDone={async () => {
            setCastOpen(false)
            setCast(await getSeriesCast(bookId))
            router.refresh()
          }}
        />
      )}
      {cfOpen && (
        <CustomFieldsDialog
          bookId={bookId}
          initial={cfDefs}
          onClose={() => setCfOpen(false)}
          onApplied={() => router.refresh()}
        />
      )}
    </div>
  )
}

function KinDialog({
  characters,
  unlocked,
  busy,
  error,
  onClose,
  onSubmit,
}: {
  characters: { id: string; name: string }[]
  unlocked: boolean
  busy: boolean
  error: string | null
  onClose: () => void
  onSubmit: (a: string, b: string, type: string, degree: number | null, comment: string) => void
}) {
  const { t } = useLang()
  const [a, setA] = useState(characters[0]?.id ?? '')
  const [b, setB] = useState(characters[1]?.id ?? '')
  const [type, setType] = useState<'ancestor' | 'sibling' | 'spouse'>('ancestor')
  const [degree, setDegree] = useState(1)
  const [comment, setComment] = useState('')
  const canSubmit = unlocked && a && b && a !== b && !busy
  return createPortal(
    <div
      className="fixed inset-0 flex items-center justify-center p-6"
      style={{ background: 'rgba(20, 17, 14, 0.45)', zIndex: 320 }}
      onClick={onClose}
    >
      <div className="card p-5 w-full max-w-md space-y-3" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <span className="font-bold text-lg">{t('ftAdd')}</span>
          <button type="button" className="mini-btn" onClick={onClose}>
            <X size={14} />
          </button>
        </div>
        <div>
          <div className="field-label">{t('ftCharA')}</div>
          <select className="input w-full" value={a} onChange={(e) => setA(e.target.value)}>
            {characters.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </div>
        <div>
          <div className="field-label">{t('ftCharB')}</div>
          <select className="input w-full" value={b} onChange={(e) => setB(e.target.value)}>
            {characters.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </div>
        <div>
          <div className="field-label">{t('ftType')}</div>
          <select
            className="input w-full"
            value={type}
            onChange={(e) => setType(e.target.value as 'ancestor' | 'sibling' | 'spouse')}
          >
            <option value="ancestor">{t('ftTypeAncestor')}</option>
            <option value="sibling">{t('ftTypeSibling')}</option>
            <option value="spouse">{t('ftTypeSpouse')}</option>
          </select>
        </div>
        {type === 'ancestor' && (
          <div>
            <div className="field-label">{t('ftDegree')}</div>
            <select className="input w-full" value={degree} onChange={(e) => setDegree(Number(e.target.value))}>
              {[1, 2, 3, 4, 5].map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
            <div className="text-xs mt-1" style={{ color: 'var(--soft)' }}>{t('ftDegreeHint')}</div>
          </div>
        )}
        <div>
          <div className="field-label">{t('ftComment')}</div>
          <input className="input w-full" value={comment} onChange={(e) => setComment(e.target.value)} />
        </div>
        {error && <div className="text-xs" style={{ color: '#8c3a2b' }}>{error}</div>}
        {!unlocked && (
          <div className="text-xs" style={{ color: 'var(--soft)' }}>{t('licProRequired')}</div>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
            {t('rlCancel')}
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={!canSubmit}
            onClick={() => onSubmit(a, b, type, type === 'ancestor' ? degree : null, comment)}
          >
            {t('ftCreate')}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}