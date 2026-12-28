'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { X, Save, Plus, ChevronRight, ArrowUp, ArrowDown, Search } from 'lucide-react'
import { useLang } from '@/lib/useLang'
import {
  saveCharacter,
  createCharacterMinimal,
  addCharacterRelation,
  removeCharacterRelation,
  getCharacterAnalytics,
  getCharacterEgo,
  setCharacterPortrait,
  getCharSectionsOrder,
  setCharSectionsOrder,
} from '@/lib/actions'
import { ROLES, roleLabel } from '@/lib/roles'
import CharacterTabs, { type MentionRow, type SceneRowLite, type HeatRow } from './CharacterTabs'
import type { EgoData } from './CharacterEgo'
import ImageAttach from './ImageAttach'
import type { CharRow } from './characterTypes'
import type { StrKey } from '@/lib/i18n'
import { createPortal } from 'react-dom'
import { usePremium } from './LicenseProvider'
import { generateDeclensions, mergeForms, parseFormsList } from '@/lib/characterForms'
import CustomFieldsSection from './CustomFieldsSection'
import { CHAR_SECTION_KEYS } from '@/lib/charSections'
import SoulBlock from './SoulBlock'
import { RenameEntityButton } from './RenameTool'

const DEMO: { key: string; label: StrKey }[] = [
  { key: 'birth', label: 'cdBirth' },
  { key: 'race', label: 'cdRace' },
  { key: 'country', label: 'cdCountry' },
  { key: 'language', label: 'cdLanguage' },
]
const PERSON: { key: string; label: StrKey }[] = [
  { key: 'archetype', label: 'cdArchetype' },
  { key: 'goal', label: 'cdGoal' },
  { key: 'conflict', label: 'cdConflict' },
  { key: 'trauma', label: 'cdTrauma' },
  { key: 'obsession', label: 'cdObsession' },
  { key: 'strengths', label: 'cdStrengths' },
  { key: 'weaknesses', label: 'cdWeaknesses' },
]
const LOOK: { key: string; label: StrKey }[] = [
  { key: 'height', label: 'cdHeight' },
  { key: 'weight', label: 'cdWeight' },
  { key: 'build', label: 'cdBuild' },
  { key: 'eyes', label: 'cdEyes' },
  { key: 'hair', label: 'cdHair' },
  { key: 'clothing', label: 'cdClothing' },
  { key: 'posture', label: 'cdPosture' },
  { key: 'voice', label: 'cdVoice' },
]

/**
 * Секция «Формы имени и прозвища»: три группы чипов (Варианты / Склонения / Прозвища)
 * с добавлением/удалением, кнопка «Сгенерировать склонения» (generateDeclensions).
 * Значения уходят в форму скрытыми input'ами (aliases / nameForms / nicknames) — сохранение штатное.
 */
function NameFormsEditor({
  aliases,
  nameForms,
  nicknames,
  name,
}: {
  aliases: string
  nameForms: string
  nicknames: string
  name: string
}) {
  const { t } = useLang()
  const [aliasList, setAliasList] = useState<string[]>(() => parseFormsList(aliases))
  const [declList, setDeclList] = useState<string[]>(() => parseFormsList(nameForms))
  const [nickList, setNickList] = useState<string[]>(() => parseFormsList(nicknames))
  const [draft, setDraft] = useState<{ group: 'alias' | 'decl' | 'nick'; value: string } | null>(null)

  const groups: { key: 'alias' | 'decl' | 'nick'; label: StrKey; list: string[]; set: (v: string[]) => void; inputName: string }[] = [
    { key: 'alias', label: 'charFormsAliases', list: aliasList, set: setAliasList, inputName: 'aliases' },
    { key: 'decl', label: 'charFormsDecl', list: declList, set: setDeclList, inputName: 'nameForms' },
    { key: 'nick', label: 'charNicknames', list: nickList, set: setNickList, inputName: 'nicknames' },
  ]

  const addChip = (key: 'alias' | 'decl' | 'nick') => {
    const raw = (draft && draft.group === key ? draft.value : '').trim()
    if (!raw) return
    const g = groups.find((x) => x.key === key)
    if (!g) return
    const low = raw.toLowerCase()
    if (!g.list.some((x) => x.toLowerCase() === low)) g.set([...g.list, raw])
    setDraft(null)
  }

  const removeChip = (key: 'alias' | 'decl' | 'nick', value: string) => {
    const g = groups.find((x) => x.key === key)
    if (!g) return
    g.set(g.list.filter((x) => x !== value))
  }

  const gen = () => {
    const merged = mergeForms(
      declList.join(', '),
      generateDeclensions({ name, aliases: aliasList.join(', '), nameForms: declList.join(', '), nicknames: nickList.join(', ') }),
    )
    setDeclList(merged)
  }

  return (
    <div className="charpage-field mb-4" data-char-forms="1">
      <label>{t('charFormsTitle')}</label>
      <div className="text-xs mb-2" style={{ color: 'var(--soft)' }}>{t('charFormsHint')}</div>
      {groups.map((g) => (
        <div key={g.key} className="mb-3" data-char-forms-group={g.key}>
          <input type="hidden" name={g.inputName} value={g.list.join(', ')} />
          <div className="text-xs font-bold mb-1">{t(g.label)}</div>
          <div className="flex flex-wrap items-center gap-1.5">
            {g.list.map((v) => (
              <span key={v} className="chip flex items-center gap-1" data-char-forms-chip={g.key}>
                {v}
                <button
                  type="button"
                  className="mini-btn"
                  style={{ padding: 0, width: 16, height: 16 }}
                  aria-label={t('cmCancel')}
                  onClick={() => removeChip(g.key, v)}
                >
                  <X size={10} />
                </button>
              </span>
            ))}
            <input
              className="input text-xs"
              style={{ width: 140 }}
              placeholder={t('charFormsAddPh')}
              value={draft && draft.group === g.key ? draft.value : ''}
              onChange={(e) => setDraft({ group: g.key, value: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  addChip(g.key)
                }
              }}
              data-char-forms-input={g.key}
            />
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => addChip(g.key)}
              data-char-forms-add={g.key}
            >
              <Plus size={12} /> {t('charFormsAdd')}
            </button>
          </div>
        </div>
      ))}
      <button type="button" className="btn btn-ghost btn-sm" onClick={gen} data-char-gen-forms="1">
        {t('charGenForms')}
      </button>
    </div>
  )
}

export default function CharacterModal({
  bookId,
  character,
  allCharacters,
  onClose,
  onCreate,
  embedded,
  initialTab,
}: {
  bookId: string
  character: CharRow | null
  allCharacters: CharRow[]
  onClose: () => void
  onCreate?: (id: string) => void
  /** Встроенный режим (в split-панели): без портала и кнопки закрытия. */
  embedded?: boolean
  /** Начальная вкладка (например 'mentions' из «Найти упоминания» в контекст-карточке). */
  initialTab?: 'profile' | 'relations' | 'mentions' | 'scenes' | 'cloud'
}) {
  const { t, lang } = useLang()
  const { unlocked: soulUnlocked } = usePremium('seriesRelations')
  const { unlocked: customUnlocked } = usePremium('customFields')
  const router = useRouter()
  const [local, setLocal] = useState<CharRow | null>(character)
  const [genderDraft, setGenderDraft] = useState<string | null>(null)
  const [relations, setRelations] = useState<any[]>((character as any)?.relations ?? [])
  const [mentions, setMentions] = useState<MentionRow[]>([])
  const [scenes, setScenes] = useState<SceneRowLite[]>([])
  const [heat, setHeat] = useState<HeatRow[]>([])
  const [ego, setEgo] = useState<EgoData>({ center: null, nodes: [], edges: [] })
  const [chaptersTotal, setChaptersTotal] = useState(0)
  const [chaptersWithMentions, setChaptersWithMentions] = useState(0)
  const [totalScenes, setTotalScenes] = useState(0)
  const [withScenes, setWithScenes] = useState(0)
  const [secOrder, setSecOrder] = useState<string[]>([...CHAR_SECTION_KEYS])
  const [secOpen, setSecOpen] = useState<Record<string, boolean>>({})
  const [mentionsOpen, setMentionsOpen] = useState(false)
  const [mentionsTab, setMentionsTab] = useState(0)

  useEffect(() => {
    let alive = true
    void getCharSectionsOrder(bookId).then((o) => {
      if (alive) setSecOrder(o)
    })
    return () => {
      alive = false
    }
  }, [bookId])

  useEffect(() => {
    setLocal(character)
    setGenderDraft(null)
    setRelations((character as any)?.relationsAll ?? (character as any)?.relations ?? [])
  }, [character])

  useEffect(() => {
    if (!local) return
    const id = local.id
    let cancelled = false
    ;(async () => {
      const [a, e] = await Promise.all([getCharacterAnalytics(id), getCharacterEgo(id)])
      if (cancelled) return
      setMentions(a.mentions)
      setScenes(a.scenes)
      setHeat(a.heat)
      setChaptersTotal(a.chaptersTotal)
      setChaptersWithMentions(a.chaptersWithMentions)
      setTotalScenes(a.totalScenes)
      setWithScenes(a.withScenes)
      setEgo(e)
    })()
    return () => {
      cancelled = true
    }
  }, [local?.id])

  const effectiveGender = genderDraft ?? local?.gender ?? ''
  const portraitSrc = (): string =>
    local?.portraitBase64 ??
    (effectiveGender === 'female'
      ? '/portraits/female.png'
      : effectiveGender === 'male'
        ? '/portraits/male.png'
        : '/portraits/neutral.png')

  const [mounted, setMounted] = useState(false)
  useEffect(() => {
    setMounted(true)
  }, [])

  const field = (key: string, label: StrKey) => (
    <div className="charpage-field" key={key}>
      <label>{t(label)}</label>
      <input name={key} defaultValue={(local as any)[key] ?? ''} className="input" />
    </div>
  )

  const others = allCharacters.filter((c) => c.id !== local?.id)

  const nonEmpty = (keys: { key: string }[]): boolean =>
    Boolean(local) && keys.some((f) => String((local as unknown as Record<string, unknown>)?.[f.key] ?? '').trim().length > 0)

  const sectionDefault = (key: string): boolean => {
    if (key === 'demographics') return nonEmpty(DEMO) || String(local?.age ?? '').trim().length > 0
    if (key === 'personality') return nonEmpty(PERSON)
    if (key === 'appearance') return nonEmpty(LOOK) || String(local?.appearance ?? '').trim().length > 0
    if (key === 'custom') return true
    return true
  }
  const isOpen = (key: string): boolean => secOpen[key] ?? sectionDefault(key)
  const toggleSec = (key: string) => setSecOpen((prev) => ({ ...prev, [key]: !isOpen(key) }))

  const moveSection = (key: string, dir: -1 | 1) => {
    if (key === 'main') return
    const idx = secOrder.indexOf(key)
    const to = idx + dir
    if (idx < 0 || to < 0 || to >= secOrder.length) return
    const next = [...secOrder]
    const [cur] = next.splice(idx, 1)
    next.splice(to, 0, cur)
    setSecOrder(next)
    void setCharSectionsOrder(bookId, next)
  }

  const secHead = (key: string, label: StrKey, collapsible: boolean) => (
    <div className="charpage-section-title flex items-center gap-1.5">
      {collapsible ? (
        <button type="button" className="mini-btn" title={t('cfSecToggle')} onClick={() => toggleSec(key)}>
          <ChevronRight size={15} className={isOpen(key) ? 'acc-chev-open' : ''} />
        </button>
      ) : null}
      <span className="flex-1">{t(label)}</span>
      {collapsible && (
        <span className="flex gap-1">
          <button type="button" className="mini-btn" title={t('cfUp')} onClick={() => moveSection(key, -1)}>
            <ArrowUp size={13} />
          </button>
          <button type="button" className="mini-btn" title={t('cfDown')} onClick={() => moveSection(key, 1)}>
            <ArrowDown size={13} />
          </button>
        </span>
      )}
    </div>
  )

  const profile = local ? (
    <form
      id="charpage-form"
      style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}
      action={async (fd: FormData) => {
        await saveCharacter(local.id, {
          name: (fd.get('name') as string) || local.name,
          role: (fd.get('role') as string) || local.role,
          aliases: (fd.get('aliases') as string) ?? '',
          nameForms: (fd.get('nameForms') as string) ?? '',
          nicknames: (fd.get('nicknames') as string) ?? '',
          bio: (fd.get('bio') as string) ?? '',
          appearance: (fd.get('appearance') as string) ?? '',
          personality: (fd.get('personality') as string) ?? '',
          decisions: (fd.get('decisions') as string) ?? '',
          arc: (fd.get('arc') as string) ?? '',
          age: (fd.get('age') as string) ?? '',
          birth: (fd.get('birth') as string) ?? '',
          race: (fd.get('race') as string) ?? '',
          country: (fd.get('country') as string) ?? '',
          language: (fd.get('language') as string) ?? '',
          archetype: (fd.get('archetype') as string) ?? '',
          goal: (fd.get('goal') as string) ?? '',
          conflict: (fd.get('conflict') as string) ?? '',
          trauma: (fd.get('trauma') as string) ?? '',
          obsession: (fd.get('obsession') as string) ?? '',
          strengths: (fd.get('strengths') as string) ?? '',
          weaknesses: (fd.get('weaknesses') as string) ?? '',
          height: (fd.get('height') as string) ?? '',
          weight: (fd.get('weight') as string) ?? '',
          build: (fd.get('build') as string) ?? '',
          eyes: (fd.get('eyes') as string) ?? '',
          hair: (fd.get('hair') as string) ?? '',
          clothing: (fd.get('clothing') as string) ?? '',
          posture: (fd.get('posture') as string) ?? '',
          voice: (fd.get('voice') as string) ?? '',
        })
        router.refresh()
      }}
    >
    <SoulBlock
      charId={local.id}
      bookId={bookId}
      charName={local.name}
      seriesCharId={local.seriesCharId ?? null}
      unlocked={soulUnlocked}
    />
      <section className="charpage-section" style={{ order: secOrder.indexOf('main') }} data-sec="main">
        <div className="charpage-section-title">{t('cdMain')}</div>
        <div className="flex flex-wrap items-center gap-3 mb-4">
          <input name="name" defaultValue={local.name} className="input font-semibold max-w-xs" />
          <select name="role" defaultValue={local.role} className="input w-auto">
            {ROLES.map((r) => (
              <option key={r.key} value={r.key}>
                {lang === 'ru' ? r.ru : r.en}
              </option>
            ))}
          </select>
        </div>
        <NameFormsEditor
          key={local.id}
          aliases={local.aliases}
          nameForms={local.nameForms ?? ''}
          nicknames={local.nicknames ?? ''}
          name={local.name}
        />
        <div className="charpage-field">
          <label>{t('ccBio')}</label>
          <textarea
            name="bio"
            defaultValue={local.bio}
            rows={4}
            className="textarea text-sm"
            placeholder={t('ccBioPh')}
          />
        </div>
      </section>
      <section className="charpage-section" style={{ order: secOrder.indexOf('demographics') }} data-sec="demographics">
        {secHead('demographics', 'cdDemographics', true)}
        {isOpen('demographics') && (
          <div className="charpage-grid">
            {field('age', 'cdAge')}
            {DEMO.map((f) => field(f.key, f.label))}
          </div>
        )}
      </section>
      <section className="charpage-section" style={{ order: secOrder.indexOf('personality') }} data-sec="personality">
        {secHead('personality', 'cdPersonalityDetails', true)}
        {isOpen('personality') && (
          <>
        <div className="charpage-grid mb-4">
          {PERSON.map((f) => field(f.key, f.label))}
        </div>
        <div className="charpage-grid">
          <div className="charpage-field">
            <label>{t('ccPersonality')}</label>
            <textarea
              name="personality"
              defaultValue={local.personality}
              rows={3}
              className="textarea text-sm"
              placeholder={t('ccPersonalityPh')}
            />
          </div>
          <div className="charpage-field">
            <label>{t('ccDecisions')}</label>
            <textarea
              name="decisions"
              defaultValue={local.decisions}
              rows={3}
              className="textarea text-sm"
              placeholder={t('ccDecisionsPh')}
            />
          </div>
          <div className="charpage-field" style={{ gridColumn: '1 / -1' }}>
            <label>{t('ccArc')}</label>
            <textarea
              name="arc"
              defaultValue={local.arc}
              rows={3}
              className="textarea text-sm"
              placeholder={t('ccArcPh')}
            />
          </div>
        </div>
        </>
        )}
      </section>
      <section className="charpage-section" style={{ order: secOrder.indexOf('appearance') }} data-sec="appearance">
        {secHead('appearance', 'cdAppearanceLook', true)}
        {isOpen('appearance') && (
          <>
        <div className="charpage-grid mb-4">
          {LOOK.map((f) => field(f.key, f.label))}
        </div>
        <div className="charpage-field">
          <label>{t('ccAppearance')}</label>
          <textarea
            name="appearance"
            defaultValue={local.appearance}
            rows={3}
            className="textarea text-sm"
            placeholder={t('ccAppearancePh')}
          />
        </div>
        </>
        )}
      </section>
      {customUnlocked && (
        <section className="charpage-section" style={{ order: secOrder.indexOf('custom') }} data-sec="custom">
          {secHead('custom', 'cfSection', true)}
          <CustomFieldsSection characterId={local.id} bookId={bookId} open={isOpen('custom')} />
        </section>
      )}
    </form>
  ) : null

  const relationsBlock = local ? (
    <div className="space-y-3">
      {relations.length > 0 ? (
        <ul className="space-y-2">
          {relations.map((r: any) => (
            <li key={r.id} className="flex items-center gap-2 text-sm">
              <span className="chip">{r.otherName ?? r.related?.name ?? '?'}</span>
              <span style={{ color: 'var(--soft)' }}>{r.note}</span>
              {r.kind === 'oneway' && (
                <span className="text-xs" style={{ color: 'var(--soft)' }}>{r.dir === 'out' ? '→' : '←'}</span>
              )}
              <span className="flex-1" />
              <button
                type="button"
                className="mini-btn"
                onClick={async () => {
                  await removeCharacterRelation(r.id)
                  router.refresh()
                }}
              >
                <X size={12} />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="text-xs" style={{ color: 'var(--soft)' }}>{t('ccRelationsEmpty')}</div>
      )}
      {others.length > 0 && (
        <form
          className="flex flex-wrap gap-2 items-center"
          action={async (fd: FormData) => {
            await addCharacterRelation(local.id, fd.get('relatedId') as string, (fd.get('note') as string) ?? '')
            router.refresh()
          }}
        >
          <select name="relatedId" className="input w-auto" defaultValue="">
            <option value="" disabled>
              {t('ccRelationSelect')}
            </option>
            {others.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name} — {roleLabel(o.role, lang)}
              </option>
            ))}
          </select>
          <input name="note" placeholder={t('ccRelationPh')} className="input flex-1 min-w-[180px]" />
          <button className="btn btn-ghost btn-sm">
            <Plus size={14} /> {t('ccLink')}
          </button>
        </form>
      )}
    </div>
  ) : null

  if (!mounted) return null
  const inner = (
    <div className="charpage" data-char-embedded={embedded ? '1' : undefined}>
      <header className="charpage-head">
        {!embedded && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
            <X size={14} /> {t('cmClose')}
          </button>
        )}
        <div className="charpage-head-name">{local?.name ?? t('cmNew')}</div>
        {local && <span className="chip">{roleLabel(local.role, lang)}</span>}
        <span className="flex-1" />
        {local && <RenameEntityButton bookId={bookId} kind="character" entityId={local.id} />}
        {local && (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => {
              setMentionsOpen(true)
              setMentionsTab((n) => n + 1)
            }}
            data-char-find-mentions="1"
          >
            <Search size={13} /> {t('charFindMentions')}
          </button>
        )}
        {local && (
          <button type="submit" form="charpage-form" className="btn btn-primary btn-sm">
            <Save size={13} /> {t('cmSave')}
          </button>
        )}
      </header>
      {!local ? (
        <div className="charpage-create">
          <form
            className="card p-6 space-y-3 w-full max-w-md"
            action={async (fd: FormData) => {
              const name = (fd.get('name') as string) || ''
              const role = (fd.get('role') as string) || 'secondary'
              const c = await createCharacterMinimal(bookId, name, role)
              if (c) {
                router.refresh()
                if (onCreate) onCreate(c.id)
                else onClose()
              }
            }}
          >
            <input name="name" required className="input font-semibold" placeholder={t('cmNamePh')} />
            <select name="role" defaultValue="secondary" className="input">
              {ROLES.map((r) => (
                <option key={r.key} value={r.key}>
                  {lang === 'ru' ? r.ru : r.en}
                </option>
              ))}
            </select>
            <div className="flex justify-end gap-2">
              <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
                {t('cmCancel')}
              </button>
              <button type="submit" className="btn btn-primary btn-sm">
                <Plus size={13} /> {t('cmCreate')}
              </button>
            </div>
          </form>
        </div>
      ) : (
        <div className="charpage-body">
          <main className="min-w-0">
            <CharacterTabs
              key={(mentionsTab > 0 ? 'm' + mentionsTab : initialTab ?? 'profile')}
              initialTab={mentionsTab > 0 ? 'mentions' : initialTab}
              bookId={bookId}
              name={local.name}
              profile={profile}
              relations={relationsBlock}
              mentions={mentions}
              scenes={scenes}
              heat={heat}
              chaptersTotal={chaptersTotal}
              chaptersWithMentions={chaptersWithMentions}
              totalScenes={totalScenes}
              withScenes={withScenes}
              relationsCount={relations.length}
              ego={ego}
            />
          </main>
          <aside className="charpage-aside">
            <div className="field-label">{t('cdPortrait')}</div>
            <div className="charpage-polaroid">
              <span className="charpage-initial">{local.name.charAt(0).toUpperCase()}</span>
              <img
                className="charpage-polaroid-img"
                src={portraitSrc()}
                alt=""
                onError={(e) => {
                  e.currentTarget.style.display = 'none'
                }}
              />
            </div>
            <form
              className="space-y-2"
              action={async (fd: FormData) => {
                await setCharacterPortrait(local.id, fd)
                router.refresh()
              }}
            >
              <div className="charpage-field">
                <label>{t('cdGender')}</label>
                <select
                  name="gender"
                  defaultValue={local.gender ?? ''}
                  className="input"
                  onChange={(e) => setGenderDraft(e.target.value)}
                >
                  <option value="">{t('cdGenderX')}</option>
                  <option value="male">{t('cdGenderM')}</option>
                  <option value="female">{t('cdGenderF')}</option>
                </select>
              </div>
              <ImageAttach
                name="portrait"
                value={local.portraitBase64}
                aspect={3 / 4}
                maxDim={900}
                showPreview={false}
                labelAttach={t('ccPortraitAttach')}
                labelReplace={t('ccPortraitReplace')}
                labelRemove={t('ccPortraitRemove')}
              />
              <button type="submit" className="btn btn-ghost btn-sm w-full">
                <Save size={13} /> {t('cmSave')}
              </button>
            </form>
            {!local.portraitBase64 && effectiveGender && (
              <div className="text-xs" style={{ color: 'var(--soft)' }}>{t('cdPortraitAuto')}</div>
            )}
          </aside>
        </div>
      )}
      {mentionsOpen && local && (
        <div
          className="fixed inset-0 flex items-center justify-center p-6"
          style={{ background: 'rgba(20,17,14,.45)', zIndex: 400 }}
          onClick={() => setMentionsOpen(false)}
          data-char-mentions-modal="1"
        >
          <div
            className="card p-5 w-full max-w-lg flex flex-col gap-3"
            style={{ maxHeight: '80vh', overflowY: 'auto' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="font-bold">{t('charMentionsTitle', { name: local.name })}</div>
              <button type="button" className="mini-btn" onClick={() => setMentionsOpen(false)} aria-label={t('cmClose')}>
                <X size={14} />
              </button>
            </div>
            <div className="text-xs" style={{ color: 'var(--soft)' }}>
              {t('charMentionsCount', { n: mentions.length, ch: chaptersWithMentions })}
            </div>
            {mentions.length === 0 ? (
              <div className="text-xs" style={{ color: 'var(--soft)' }} data-char-mentions-empty="1">
                {t('charMentionsEmpty')}
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                {Array.from(
                  mentions.reduce((acc, m) => {
                    const arr = acc.get(m.chapterId) ?? { title: m.chapterTitle, items: [] as MentionRow[] }
                    arr.items.push(m)
                    acc.set(m.chapterId, arr)
                    return acc
                  }, new Map<string, { title: string; items: MentionRow[] }>()),
                ).map(([chapterId, grp]) => (
                  <div key={chapterId} className="card p-2 flex flex-col gap-1" data-char-mentions-chapter={chapterId}>
                    <button
                      type="button"
                      className="chip chip-mention self-start"
                      onClick={() => {
                        setMentionsOpen(false)
                        router.push(`/book/${bookId}?tab=chapters&ch=${chapterId}&q=${encodeURIComponent(local.name)}&pos=${grp.items[0]?.pos ?? 0}`)
                      }}
                      data-char-mentions-open={chapterId}
                    >
                      {grp.title || t('scUntitled')} · {grp.items.length}
                    </button>
                    {grp.items.slice(0, 3).map((m) => (
                      <div key={m.id} className="text-xs" style={{ color: 'var(--soft)' }}>
                        …{m.snippet}…
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
  return embedded ? inner : createPortal(inner, document.body)
}