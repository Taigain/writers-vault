'use client'

import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { X, UserRound, ChevronDown, ChevronRight, Copy, Check, Link2, Quote, Clapperboard, FileText, Search } from 'lucide-react'
import { useLang } from '@/lib/useLang'
import { roleLabel } from '@/lib/roles'
import { portraitSrc } from '@/lib/portrait'
import {
  getCharacterAnalytics,
  getCharacterRelations,
  getCustomFieldValues,
  type CustomFieldRow,
} from '@/lib/actions'
import { buildPaneSections, type PaneAnalytics, type PaneRelation } from '@/lib/characterPane'
import type { StrKey } from '@/lib/i18n'
import type { CharRow } from './characterTypes'
import CharacterModal from './CharacterModal'
import { usePremium } from './LicenseProvider'
import { useSplitLift } from './SplitViewContext'

/**
 * Контекст-карточка персонажа для правой панели split view:
 * досье (непустые поля), связи, упоминания, сцены, кастомные поля (Pro).
 * Без модальных ширин: width:100%, min-width:0, overflow-y:auto; полная анкета — по кнопке.
 */
export default function CharacterPane({
  bookId,
  character,
  allCharacters,
  onClose,
}: {
  bookId: string
  character: CharRow | null
  allCharacters: CharRow[]
  onClose: () => void
}) {
  const { t, lang } = useLang()
  const router = useRouter()
  const lift = useSplitLift()
  const { unlocked: customUnlocked } = usePremium('customFields')
  const [fullOpen, setFullOpen] = useState(false)
  const [fullOpenMentions, setFullOpenMentions] = useState(false)
  const [copiedKey, setCopiedKey] = useState<string | null>(null)
  const [collapsed, setCollapsed] = useState({ relations: false, mentions: false, scenes: false, custom: false })
  const [relations, setRelations] = useState<PaneRelation[]>([])
  const [analytics, setAnalytics] = useState<PaneAnalytics>({ mentions: [], scenes: [], withScenes: 0 })
  const [customValues, setCustomValues] = useState<CustomFieldRow[]>([])

  useEffect(() => {
    if (!character) return
    let cancelled = false
    ;(async () => {
      try {
        const [rels, a, cf] = await Promise.all([
          getCharacterRelations(bookId),
          getCharacterAnalytics(character.id),
          customUnlocked ? getCustomFieldValues(character.id) : Promise.resolve([] as CustomFieldRow[]),
        ])
        if (cancelled) return
        setRelations((rels as PaneRelation[]) ?? [])
        setAnalytics({
          mentions: (a.mentions ?? []).map((m) => ({
            id: m.id,
            chapterId: m.chapterId,
            chapterTitle: m.chapterTitle,
            snippet: m.snippet ?? '',
          })),
          scenes: (a.scenes ?? []).map((s) => ({
            id: s.id,
            title: s.title,
            chapterId: s.chapterId,
            chapterTitle: s.chapterTitle,
          })),
          withScenes: a.withScenes ?? 0,
        })
        setCustomValues((cf as CustomFieldRow[]) ?? [])
      } catch {
        /* ignore */
      }
    })()
    return () => {
      cancelled = true
    }
  }, [bookId, character, customUnlocked])

  const sections = useMemo(() => {
    if (!character) return null
    return buildPaneSections(
      character,
      relations,
      allCharacters.map((c) => ({ id: c.id, name: c.name })),
      analytics,
      customValues,
      customUnlocked,
    )
  }, [character, relations, allCharacters, analytics, customValues, customUnlocked])

  const aliases = useMemo(
    () =>
      (character?.aliases ?? '')
        .split(',')
        .map((a) => a.trim())
        .filter(Boolean),
    [character?.aliases],
  )

  if (!character || !sections) {
    return (
      <div className="p-4 text-xs" style={{ color: 'var(--soft)' }} data-char-pane="1" data-char-missing="1">
        {t('crNotFound')}
      </div>
    )
  }

  const meta: string[] = []
  if (character.gender) meta.push(character.gender === 'female' ? 'Ж' : character.gender === 'male' ? 'М' : character.gender)
  if (character.age) meta.push(character.age)

  const copyValue = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value)
      setCopiedKey(key)
      window.setTimeout(() => setCopiedKey((k) => (k === key ? null : k)), 1200)
    } catch {
      /* ignore */
    }
  }

  const toggle = (k: keyof typeof collapsed) => setCollapsed((c) => ({ ...c, [k]: !c[k] }))

  const sectionHead = (id: string, label: string, count: number, key: keyof typeof collapsed, icon: React.ReactNode) => (
    <button
      type="button"
      onClick={() => toggle(key)}
      aria-expanded={!collapsed[key]}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 6,
        width: '100%',
        background: 'none',
        border: 'none',
        padding: 0,
        color: 'inherit',
        cursor: 'pointer',
        fontWeight: 700,
        fontSize: 12,
      }}
      data-char-pane-section={id}
    >
      {collapsed[key] ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
      {icon}
      <span>{label}</span>
      <span className="chip" style={{ fontSize: 10 }}>{count}</span>
    </button>
  )

  const rowStyle: React.CSSProperties = {
    display: 'flex',
    flexDirection: 'column',
    gap: 2,
    padding: '4px 6px',
    borderRadius: 6,
    border: '1px solid var(--line)',
    background: 'none',
    color: 'inherit',
    cursor: 'pointer',
    textAlign: 'left',
  }

  return (
    <div
      data-char-pane="1"
      style={{ width: '100%', minWidth: 0, overflowY: 'auto', padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, minWidth: 0 }}>
        <div
          style={{
            width: 56,
            height: 72,
            borderRadius: 8,
            overflow: 'hidden',
            flex: '0 0 auto',
            background: 'var(--soft-bg)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {character.portraitBase64 ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={portraitSrc(character)} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
          ) : (
            <span style={{ fontSize: 22, fontWeight: 700 }}>{character.name.charAt(0).toUpperCase()}</span>
          )}
        </div>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
            <span style={{ fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {character.name}
            </span>
            <button type="button" className="mini-btn" title={t('charPaneClose')} aria-label={t('charPaneClose')} onClick={onClose} data-char-pane-close="1">
              <X size={14} />
            </button>
          </div>
          <div className="text-xs" style={{ color: 'var(--soft)' }}>
            {roleLabel(character.role, lang)}
            {meta.length > 0 ? ' · ' + meta.join(' · ') : ''}
          </div>
          {aliases.length > 0 && (
            <div className="text-xs" style={{ color: 'var(--soft)', marginTop: 4, display: 'flex', flexWrap: 'wrap', gap: 4 }}>
              {aliases.slice(0, 6).map((a) => (
                <span key={a} className="chip">{a}</span>
              ))}
            </div>
          )}
        </div>
      </div>

      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => setFullOpen(true)} data-char-pane-open="1">
          <UserRound size={13} /> {t('charPaneOpen')}
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => {
            setFullOpenMentions(true)
            setFullOpen(true)
          }}
          data-char-find-mentions="1"
        >
          <Search size={13} /> {t('charFindMentions')}
        </button>
      </div>

      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }} className="text-xs">
        <a className="chip" href="#cp-dossier" onClick={(e) => { e.preventDefault(); scrollToId('cp-dossier') }} data-char-pane-count="dossier">
          {t('charPaneDossier')}: {sections.dossier.reduce((n, g) => n + g.fields.length, 0)}
        </a>
        <a className="chip" href="#cp-relations" onClick={(e) => { e.preventDefault(); scrollToId('cp-relations') }} data-char-pane-count="relations">
          {t('charPaneRelations')}: {sections.relations.length}
        </a>
        <a className="chip" href="#cp-mentions" onClick={(e) => { e.preventDefault(); scrollToId('cp-mentions') }} data-char-pane-count="mentions">
          {t('charPaneMentions')}: {sections.mentions.length}
        </a>
        <a className="chip" href="#cp-scenes" onClick={(e) => { e.preventDefault(); scrollToId('cp-scenes') }} data-char-pane-count="scenes">
          {t('charPaneScenes')}: {sections.scenes.length}
        </a>
      </div>

      <div id="cp-dossier" style={{ display: 'flex', flexDirection: 'column', gap: 8 }} data-char-pane-dossier="1">
        <div className="text-xs font-bold">{t('charPaneDossier')}</div>
        {sections.dossier.map((g) => (
          <div key={g.key} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {g.fields.map((f) => (
              <div key={f.key} data-char-pane-field={f.key} style={{ minWidth: 0 }}>
                <div className="text-xs" style={{ color: 'var(--soft)' }}>{t(f.labelKey as StrKey)}</div>
                <div className="text-xs" style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', display: 'flex', gap: 4, alignItems: 'flex-start' }}>
                  <span style={{ flex: 1, minWidth: 0 }}>{f.value}</span>
                  {f.long && (
                    <button
                      type="button"
                      className="mini-btn"
                      title={copiedKey === f.key ? t('charPaneCopied') : t('charPaneCopy')}
                      aria-label={copiedKey === f.key ? t('charPaneCopied') : t('charPaneCopy')}
                      onClick={() => copyValue(f.key, f.value)}
                      data-char-pane-copy={f.key}
                    >
                      {copiedKey === f.key ? <Check size={12} /> : <Copy size={12} />}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        ))}
      </div>
      <div id="cp-relations" style={{ display: 'flex', flexDirection: 'column', gap: 4 }} data-char-pane-relations="1">
        {sectionHead('relations', t('charPaneRelations'), sections.relations.length, 'relations', <Link2 size={12} />)}
        {!collapsed.relations &&
          (sections.relations.length === 0 ? (
            <div className="text-xs" style={{ color: 'var(--soft)' }}>{t('charPaneEmptyRelations')}</div>
          ) : (
            sections.relations.map((r) => (
              <button
                key={r.id}
                type="button"
                className="text-xs"
                style={rowStyle}
                onClick={() => lift.setRight({ kind: 'character', id: r.relatedId })}
                data-char-pane-rel={r.relatedId}
              >
                <span style={{ fontWeight: 600 }}>{r.name}</span>
                <span style={{ color: 'var(--soft)' }}>
                  {t(r.kindLabel)}
                  {r.note && !r.note.startsWith('oneway') ? ' — ' + r.note : ''}
                </span>
              </button>
            ))
          ))}
      </div>

      <div id="cp-mentions" style={{ display: 'flex', flexDirection: 'column', gap: 4 }} data-char-pane-mentions="1">
        {sectionHead('mentions', t('charPaneMentions'), sections.mentions.length, 'mentions', <Quote size={12} />)}
        {!collapsed.mentions &&
          (sections.mentions.length === 0 ? (
            <div className="text-xs" style={{ color: 'var(--soft)' }}>{t('charPaneEmptyMentions')}</div>
          ) : (
            sections.mentions.map((m) => (
              <button
                key={m.id}
                type="button"
                className="text-xs"
                style={rowStyle}
                onClick={() => router.push(`/book/${bookId}?tab=chapters&ch=${m.chapterId}`)}
                data-char-pane-men={m.chapterId}
              >
                <span style={{ color: 'var(--soft)' }}>{m.chapterTitle}</span>
                {m.snippet && <span style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{m.snippet}</span>}
              </button>
            ))
          ))}
      </div>

      <div id="cp-scenes" style={{ display: 'flex', flexDirection: 'column', gap: 4 }} data-char-pane-scenes="1">
        {sectionHead('scenes', t('charPaneScenes'), sections.scenes.length, 'scenes', <Clapperboard size={12} />)}
        {!collapsed.scenes &&
          (sections.scenes.length === 0 ? (
            <div className="text-xs" style={{ color: 'var(--soft)' }}>{t('charPaneEmptyScenes')}</div>
          ) : (
            sections.scenes.map((s) => (
              <button
                key={s.id}
                type="button"
                className="text-xs"
                style={rowStyle}
                onClick={() => router.push(`/book/${bookId}?tab=chapters&ch=${s.chapterId}`)}
                data-char-pane-scene={s.chapterId}
              >
                <span style={{ fontWeight: 600 }}>{s.title}</span>
                <span style={{ color: 'var(--soft)' }}>{s.chapterTitle}</span>
              </button>
            ))
          ))}
      </div>

      <div id="cp-custom" style={{ display: 'flex', flexDirection: 'column', gap: 4 }} data-char-pane-custom="1">
        {sectionHead('custom', t('charPaneCustom'), sections.custom.length, 'custom', <FileText size={12} />)}
        {!collapsed.custom &&
          (sections.customLocked ? (
            <div className="text-xs" style={{ color: 'var(--soft)' }}>{t('charPaneCustomUpsell')}</div>
          ) : sections.custom.length === 0 ? (
            <div className="text-xs" style={{ color: 'var(--soft)' }}>—</div>
          ) : (
            sections.custom.map((c) => (
              <div key={c.fieldId} className="text-xs" style={{ minWidth: 0 }}>
                <div style={{ color: 'var(--soft)' }}>{c.label}</div>
                <div style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{c.value}</div>
              </div>
            ))
          ))}
      </div>

      {fullOpen && (
        <CharacterModal
          bookId={bookId}
          character={character}
          allCharacters={allCharacters}
          onClose={() => {
            setFullOpen(false)
            setFullOpenMentions(false)
          }}
          initialTab={fullOpenMentions ? 'mentions' : undefined}
        />
      )}
    </div>
  )
}

function scrollToId(id: string) {
  const el = document.getElementById(id)
  if (el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'start', behavior: 'smooth' })
}


