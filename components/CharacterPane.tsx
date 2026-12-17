'use client'

import { useEffect, useMemo, useState } from 'react'
import { X, UserRound, ChevronDown, ChevronRight } from 'lucide-react'
import { useLang } from '@/lib/useLang'
import { roleLabel } from '@/lib/roles'
import { portraitSrc } from '@/lib/portrait'
import { getCharacterAnalytics, getCharacterRelations } from '@/lib/actions'
import type { CharRow, CharRelation } from './characterTypes'
import CharacterModal from './CharacterModal'

/**
 * Компактная карточка персонажа для правой панели split view.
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
  const [bioOpen, setBioOpen] = useState(false)
  const [fullOpen, setFullOpen] = useState(false)
  const [counts, setCounts] = useState<{ relations: number; mentions: number; scenes: number }>({
    relations: 0,
    mentions: 0,
    scenes: 0,
  })

  useEffect(() => {
    if (!character) return
    let cancelled = false
    ;(async () => {
      try {
        const [rels, a] = await Promise.all([getCharacterRelations(bookId), getCharacterAnalytics(character.id)])
        if (cancelled) return
        const relCount = (rels as CharRelation[]).filter(
          (r) => r.characterId === character.id || r.relatedId === character.id,
        ).length
        setCounts({ relations: relCount, mentions: a.mentions.length, scenes: a.withScenes })
      } catch {
        /* ignore */
      }
    })()
    return () => {
      cancelled = true
    }
  }, [bookId, character])

  const aliases = useMemo(
    () =>
      (character?.aliases ?? '')
        .split(',')
        .map((a) => a.trim())
        .filter(Boolean),
    [character?.aliases],
  )

  if (!character) {
    return (
      <div className="p-4 text-xs" style={{ color: 'var(--soft)' }} data-char-pane="1" data-char-missing="1">
        {t('crNotFound')}
      </div>
    )
  }

  const bio = (character.bio || '').trim()
  const meta: string[] = []
  if (character.gender) meta.push(character.gender === 'female' ? 'Ж' : character.gender === 'male' ? 'М' : character.gender)
  if (character.age) meta.push(character.age)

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
      </div>

      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }} className="text-xs">
        <span className="chip" data-char-pane-count="relations">{t('charPaneRelations')}: {counts.relations}</span>
        <span className="chip" data-char-pane-count="mentions">{t('charPaneMentions')}: {counts.mentions}</span>
        <span className="chip" data-char-pane-count="scenes">{t('charPaneScenes')}: {counts.scenes}</span>
      </div>

      {bio && (
        <div style={{ minWidth: 0 }}>
          <button
            type="button"
            className="text-xs font-bold"
            style={{ display: 'flex', alignItems: 'center', gap: 4, background: 'none', border: 'none', padding: 0, color: 'inherit', cursor: 'pointer' }}
            onClick={() => setBioOpen((v) => !v)}
            data-char-pane-bio-toggle="1"
          >
            {bioOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />} {t('charPaneBio')}
          </button>
          <div
            className="text-xs"
            style={{
              color: 'var(--soft)',
              marginTop: 4,
              overflow: 'hidden',
              display: '-webkit-box',
              WebkitLineClamp: bioOpen ? undefined : 4,
              WebkitBoxOrient: 'vertical',
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-word',
            }}
            data-char-pane-bio="1"
          >
            {bio}
          </div>
        </div>
      )}

      {fullOpen && (
        <CharacterModal
          bookId={bookId}
          character={character}
          allCharacters={allCharacters}
          onClose={() => setFullOpen(false)}
        />
      )}
    </div>
  )
}
