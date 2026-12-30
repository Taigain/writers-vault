'use client'

import { useState } from 'react'
import { createPortal } from 'react-dom'
import { useRouter } from 'next/navigation'
import { PawPrint, Plus, Save, Search, Sparkles, X } from 'lucide-react'
import { useLang } from '@/lib/useLang'
import type { StrKey } from '@/lib/i18n'
import ImageAttach from './ImageAttach'
import { RenameEntityButton } from './RenameTool'
import { createCreature, saveCreature, getCreatureMentions, type CreatureRow } from '@/lib/actions'
import { CREATURE_KINDS, CREATURE_KIND_I18N_KEY, parseCreatureKind } from '@/lib/creatureTypes'
import { generateDeclensions, mergeForms, parseFormsList } from '@/lib/characterForms'

type FormsState = { aliases: string[]; nameForms: string[]; nicknames: string[] }

function CreatureFormsEditor({
  initialAliases,
  initialNameForms,
  initialNicknames,
  nameValue,
}: {
  initialAliases: string
  initialNameForms: string
  initialNicknames: string
  nameValue: string
}) {
  const { t } = useLang()
  const [lists, setLists] = useState<FormsState>(() => ({
    aliases: parseFormsList(initialAliases),
    nameForms: parseFormsList(initialNameForms),
    nicknames: parseFormsList(initialNicknames),
  }))
  const [drafts, setDrafts] = useState<{ aliases: string; nameForms: string; nicknames: string }>({
    aliases: '',
    nameForms: '',
    nicknames: '',
  })

  const groups: { key: keyof FormsState; label: StrKey }[] = [
    { key: 'aliases', label: 'creatureAliasesLabel' },
    { key: 'nameForms', label: 'creatureDeclLabel' },
    { key: 'nicknames', label: 'creatureNickLabel' },
  ]

  const addOne = (key: keyof FormsState) => {
    const raw = drafts[key].trim()
    if (!raw) return
    setLists((prev) =>
      prev[key].some((x) => x.toLowerCase() === raw.toLowerCase())
        ? prev
        : { ...prev, [key]: [...prev[key], raw] },
    )
    setDrafts((d) => ({ ...d, [key]: '' }))
  }

  return (
    <div className="space-y-3 border-t pt-3" style={{ borderColor: 'var(--line)' }} data-creature-forms="1">
      <input type="hidden" name="aliases" value={lists.aliases.join(', ')} />
      <input type="hidden" name="nameForms" value={lists.nameForms.join(', ')} />
      <input type="hidden" name="nicknames" value={lists.nicknames.join(', ')} />
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="font-semibold text-sm">{t('creatureFormsTitle')}</div>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() =>
            setLists((prev) => ({
              ...prev,
              nameForms: mergeForms(
                prev.nameForms.join(','),
                generateDeclensions({
                  name: nameValue,
                  aliases: prev.aliases.join(','),
                  nicknames: prev.nicknames.join(','),
                }),
              ),
            }))
          }
          data-creature-gen-decl="1"
        >
          <Sparkles size={13} /> {t('creatureGenDecl')}
        </button>
      </div>
      {groups.map((g) => (
        <div key={g.key} className="space-y-1.5" data-creature-form-group={g.key}>
          <div className="text-xs font-medium" style={{ color: 'var(--soft)' }}>{t(g.label)}</div>
          <div className="flex flex-wrap gap-1.5 items-center">
            {lists[g.key].map((item) => (
              <span key={item} className="chip text-xs flex items-center gap-1">
                <span>{item}</span>
                <button
                  type="button"
                  className="hover:text-red-600"
                  aria-label="×"
                  onClick={() => setLists((prev) => ({ ...prev, [g.key]: prev[g.key].filter((x) => x !== item) }))}
                >
                  ×
                </button>
              </span>
            ))}
            <div className="flex items-center gap-1">
              <input
                type="text"
                className="input text-xs"
                style={{ width: 140, height: 28, padding: '0 6px' }}
                placeholder={t('creatureFormAddPh')}
                value={drafts[g.key]}
                onChange={(e) => setDrafts((d) => ({ ...d, [g.key]: e.target.value }))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    addOne(g.key)
                  }
                }}
              />
              <button type="button" className="mini-btn" onClick={() => addOne(g.key)} aria-label="+">
                <Plus size={12} />
              </button>
            </div>
          </div>
        </div>
      ))}
    </div>
  )
}
type MentionRow = { id: string; chapterId: string; chapterTitle: string; pos: number; len: number; form: string; snippet: string }

export default function CreatureModal({
  bookId,
  creature,
  locations,
  onClose,
  onSaved,
}: {
  bookId: string
  creature: CreatureRow | null
  locations: { id: string; name: string }[]
  onClose: () => void
  onSaved?: () => void
}) {
  const { t } = useLang()
  const router = useRouter()
  const [nameDraft, setNameDraft] = useState(creature?.name ?? '')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [mentions, setMentions] = useState<{ total: number; chaptersWithMentions: number; items: MentionRow[] } | null>(null)
  const [mentionsBusy, setMentionsBusy] = useState(false)

  const findMentions = async () => {
    if (!creature) return
    setMentionsBusy(true)
    try {
      const res = await getCreatureMentions(creature.id)
      setMentions({ total: res.total, chaptersWithMentions: res.chaptersWithMentions, items: res.mentions })
    } catch {
      setErr(t('renameErrGeneric'))
    } finally {
      setMentionsBusy(false)
    }
  }

  const groupedMentions = new Map<string, { title: string; items: MentionRow[] }>()
  for (const m of mentions?.items ?? []) {
    const arr = groupedMentions.get(m.chapterId) ?? { title: m.chapterTitle, items: [] }
    arr.items.push(m)
    groupedMentions.set(m.chapterId, arr)
  }

  const openMention = (m: MentionRow) => {
    setMentions(null)
    onClose()
    router.push(
      `/book/${bookId}?tab=chapters&ch=${encodeURIComponent(m.chapterId)}&q=${encodeURIComponent(m.form)}&pos=${m.pos}`,
    )
  }

  const submit = async (fd: FormData) => {
    if (busy) return
    setBusy(true)
    setErr('')
    try {
      const res = creature
        ? await saveCreature(creature.id, fd)
        : await createCreature(bookId, fd)
      if (res.ok) {
        router.refresh()
        onSaved?.()
        onClose()
      } else {
        setErr(t('creatureSaveError'))
      }
    } catch {
      setErr(t('creatureSaveError'))
    } finally {
      setBusy(false)
    }
  }

  const kindVal = parseCreatureKind(creature?.kind)
  const dangerVal = creature?.danger ?? 1

  const body = (
    <div
      className="fixed inset-0 flex items-center justify-center p-4"
      style={{ zIndex: 850, background: 'rgba(20,16,12,.55)' }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose()
      }}
    >
      <div className="card p-5 w-full max-w-2xl space-y-3 overflow-auto" style={{ maxHeight: '90vh' }} data-creature-modal="1">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="font-bold text-base flex items-center gap-2">
            <PawPrint size={17} /> {creature ? t('creatureEditTitle') : t('creatureNew')}
          </div>
          <button type="button" className="mini-btn" onClick={onClose} aria-label={t('cmClose')}>
            <X size={15} />
          </button>
        </div>

        {creature && (
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="btn btn-ghost btn-sm" disabled={mentionsBusy} onClick={findMentions} data-creature-find-mentions="1">
              <Search size={13} /> {t('creatureFindMentions')}
            </button>
            <RenameEntityButton kind="creature" entityId={creature.id} bookId={bookId} />
          </div>
        )}

        <form
          key={creature?.id ?? 'new-creature'}
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault()
            void submit(new FormData(e.currentTarget))
          }}
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="flex flex-col gap-1 text-xs sm:col-span-2">
              <span className="font-medium">{t('cmNamePh')}</span>
              <input
                name="name"
                required
                className="input font-semibold"
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
                data-creature-name="1"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs">
              <span className="font-medium">{t('creatureKindLabel')}</span>
              <select name="kind" defaultValue={kindVal} className="input" data-creature-kind-select="1">
                {CREATURE_KINDS.map((k) => (
                  <option key={k} value={k}>{t(CREATURE_KIND_I18N_KEY[k] as StrKey)}</option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs">
              <span className="font-medium">{t('creatureDangerLabel')} (1–5)</span>
              <select name="danger" defaultValue={dangerVal} className="input" data-creature-danger-select="1">
                {[1, 2, 3, 4, 5].map((d) => (
                  <option key={d} value={d}>{d} / 5</option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs sm:col-span-2">
              <span className="font-medium">{t('creatureHabitatLabel')}</span>
              <select name="habitatLocationId" defaultValue={creature?.habitatLocationId ?? ''} className="input" data-creature-habitat-select="1">
                <option value="">{t('creatureNoHabitat')}</option>
                {locations.map((l) => (
                  <option key={l.id} value={l.id}>{l.name}</option>
                ))}
              </select>
            </label>
          </div>
          <label className="flex flex-col gap-1 text-xs">
            <span className="font-medium">{t('creatureDescLabel')}</span>
            <textarea name="desc" defaultValue={creature?.desc ?? ''} rows={3} className="textarea text-sm" placeholder={t('creatureDescPh')} data-creature-desc="1" />
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="flex flex-col gap-1 text-xs">
              <span className="font-medium">{t('creatureAbilitiesLabel')}</span>
              <textarea name="abilities" defaultValue={creature?.abilities ?? ''} rows={3} className="textarea text-sm" placeholder={t('creatureAbilitiesPh')} data-creature-abilities="1" />
            </label>
            <label className="flex flex-col gap-1 text-xs">
              <span className="font-medium">{t('creatureWeaknessesLabel')}</span>
              <textarea name="weaknesses" defaultValue={creature?.weaknesses ?? ''} rows={3} className="textarea text-sm" placeholder={t('creatureWeaknessesPh')} data-creature-weaknesses="1" />
            </label>
          </div>
          <ImageAttach
            name="image"
            value={creature?.imageBase64 ?? null}
            maxDim={1200}
            labelAttach={t('pgLocImgAttach')}
            labelReplace={t('pgLocImgReplace')}
            labelRemove={t('pgLocImgRemove')}
            showPreview={false}
          />
          <CreatureFormsEditor
            key={`forms-${creature?.id ?? 'new'}`}
            initialAliases={creature?.aliases ?? ''}
            initialNameForms={creature?.nameForms ?? ''}
            initialNicknames={creature?.nicknames ?? ''}
            nameValue={nameDraft}
          />
          {err && <div className="text-xs text-red-600" data-creature-error="1">{err}</div>}
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={onClose}>
              {t('cmCancel')}
            </button>
            <button type="submit" className="btn btn-primary btn-sm" disabled={busy} data-creature-save="1">
              <Save size={14} /> {t('pgLocSave')}
            </button>
          </div>
        </form>

        {mentions && (
          <div
            className="fixed inset-0 flex items-center justify-center p-4"
            style={{ zIndex: 960, background: 'rgba(20,16,12,.5)' }}
            onClick={(e) => {
              if (e.target === e.currentTarget) setMentions(null)
            }}
          >
            <div className="card p-4 w-full max-w-lg space-y-3 overflow-auto" style={{ maxHeight: '80vh' }} data-creature-mentions-modal="1">
              <div className="flex items-center justify-between gap-2">
                <div className="font-bold text-sm">
                  {t('creatureMentionsTitle')} · {t('creatureMentionsCount', { n: mentions.total, c: mentions.chaptersWithMentions })}
                </div>
                <button type="button" className="mini-btn" onClick={() => setMentions(null)} aria-label={t('cmClose')}>
                  <X size={14} />
                </button>
              </div>
              {mentions.items.length === 0 ? (
                <div className="text-xs" style={{ color: 'var(--soft)' }}>{t('creatureMentionsEmpty')}</div>
              ) : (
                <div className="space-y-2">
                  {[...groupedMentions.entries()].map(([chapterId, grp]) => (
                    <div key={chapterId} className="card p-2 space-y-1" data-creature-mention-chapter={chapterId}>
                      <button
                        type="button"
                        className="chip text-xs cursor-pointer"
                        onClick={() => openMention(grp.items[0])}
                        data-creature-mention-open={chapterId}
                      >
                        {grp.title || t('scUntitled')} · {grp.items.length}
                      </button>
                      {grp.items.slice(0, 4).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          className="block w-full text-left text-xs py-0.5 hover:underline"
                          style={{ color: 'var(--soft)' }}
                          onClick={() => openMention(m)}
                        >
                          …{m.snippet}…
                        </button>
                      ))}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  )

  return createPortal(body, document.body)
}
