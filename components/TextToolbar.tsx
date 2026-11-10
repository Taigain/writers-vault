'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  Bold,
  Italic,
  AtSign,
  Hash,
  Superscript,
  Languages,
  Earth,
  ChevronDown,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Eraser,
  Image as ImageIcon,
} from 'lucide-react'
import { useLang } from '@/lib/useLang'
import { usePremium } from './LicenseProvider'
import { HL_COLORS } from '@/lib/scenes'
import {
  alignLines,
  clearFormat,
  eventWrap,
  sizeWrap,
  toggleWrap,
  wrapPair,
  type EditResult,
} from '@/lib/texttools'
import { findZoneAt, rezoneText, zoneOpenMarker, zoneCloseMarker, zoneSpan, type ZoneKind } from '@/lib/zones'
import { createFootnote, getDictGroups, type DictGroupRow } from '@/lib/actions'
import ZoneMenu from './ZoneMenu'
import InsertImageDialog from './InsertImageDialog'

const SIZES = [14, 16, 18, 20, 24, 28]

export default function TextToolbar({
  taRef,
  getValue,
  setValue,
  chapterId,
  bookId,
  caret = 0,
}: {
  taRef: React.RefObject<HTMLTextAreaElement | null>
  getValue: () => string
  setValue: (next: string, selFrom: number, selTo: number) => void
  chapterId: string
  bookId: string
  caret?: number
}) {
  const { t } = useLang()
  const router = useRouter()
  const { unlocked: zonesUnlocked } = usePremium('dictGroups')
  const { unlocked: imgsUnlocked } = usePremium('inlineImages')
  const [zoneGroups, setZoneGroups] = useState<DictGroupRow[]>([])
  const [zoneMenu, setZoneMenu] = useState(false)
  const [imgOpen, setImgOpen] = useState(false)

  const apply = (fn: (text: string, s: number, e: number) => EditResult) => {
    const ta = taRef.current
    const text = getValue()
    const s = ta?.selectionStart ?? text.length
    const e = ta?.selectionEnd ?? s
    const r = fn(text, s, e)
    setValue(r.next, r.selFrom, r.selTo)
  }

  const applyZonePick = (p: ZoneKind) => {
    setZoneMenu(false)
    const ta = taRef.current
    if (!ta) return
    apply((text, from, to) => {
      const span = zoneSpan(text, from) ?? (to > from ? zoneSpan(text, to) : null)
      if (span) {
        const next = rezoneText(text, span, p)
        const d = zoneOpenMarker(p).length - span.openLen
        return { next, selFrom: from + d, selTo: to + d }
      }
      if (to > from) {
        const next =
          text.slice(0, from) + zoneOpenMarker(p) + text.slice(from, to) + zoneCloseMarker(p) + text.slice(to)
        return { next, selFrom: from + zoneOpenMarker(p).length, selTo: to + zoneOpenMarker(p).length }
      }
      const next = text.slice(0, from) + zoneOpenMarker(p) + zoneCloseMarker(p) + text.slice(from)
      return { next, selFrom: from + zoneOpenMarker(p).length, selTo: from + zoneOpenMarker(p).length }
    })
  }

  const commonZoneToggle = () => {
    const ta = taRef.current
    if (!ta) return
    const s = ta.selectionStart ?? 0
    const e = ta.selectionEnd ?? s
    const span = zoneSpan(getValue(), s) ?? (e > s ? zoneSpan(getValue(), e) : null)
    if (span && span.kind.type === 'common') {
      apply((text) => ({
        next:
          text.slice(0, span.openAt) +
          text.slice(span.openAt + span.openLen, span.closeAt) +
          text.slice(span.closeAt + span.closeLen),
        selFrom: Math.max(0, s - span.openLen),
        selTo: Math.max(0, e - span.openLen),
      }))
      return
    }
    if (span && span.kind.type === 'named') {
      applyZonePick({ type: 'common' })
      return
    }
    apply((text, a, b) => wrapPair(text, a, b, '[lng]', '[/lng]'))
  }

  const insertFootnote = async () => {
    const id = await createFootnote(chapterId)
    if (!id) return
    const token = '[fn:' + id + ']'
    const ta = taRef.current
    const text = getValue()
    const rawEnd = ta?.selectionEnd ?? text.length
    const sel = ta ? text.slice(ta.selectionStart ?? 0, rawEnd) : ''
    const pos = rawEnd - (sel.length - sel.trimEnd().length)
    setValue(text.slice(0, pos) + token + text.slice(pos), pos + token.length, pos + token.length)
  }

  const toggleZoneMenu = async () => {
    if (!zonesUnlocked) return
    const groups = await getDictGroups(bookId)
    setZoneGroups(groups)
    setZoneMenu((v) => !v)
  }

  const zoneAt = findZoneAt(getValue(), caret)
  const zoneSlug = zoneAt && zoneAt.kind.type === 'named' ? zoneAt.kind.slug : null
  const zoneGroup = zoneSlug ? (zoneGroups.find((x) => x.slug === zoneSlug) ?? null) : null

  return (
    <div className="tb">
      <button type="button" title={t('chTbBold')} onClick={() => apply((x, a, b) => toggleWrap(x, a, b, '**', '**'))}>
        <Bold size={15} />
      </button>
      <button type="button" title={t('chTbItalic')} onClick={() => apply((x, a, b) => toggleWrap(x, a, b, '*', '*'))}>
        <Italic size={15} />
      </button>
      <span className="tb-sep" />
      <button type="button" title={t('chTbMention')} onClick={() => apply((x, a, b) => toggleWrap(x, a, b, '[@', ']'))}>
        <AtSign size={15} />
      </button>
      <button type="button" title={t('chTbEvent')} onClick={() => apply((x, a, b) => eventWrap(x, a, b))}>
        <Hash size={15} />
      </button>
      <button type="button" title={t('fnAdd')} onClick={() => void insertFootnote()}>
        <Superscript size={15} />
      </button>
      <span className="zm-wrap">
        {zoneAt && (
          <button
            type="button"
            className="zm-chip"
            title={zonesUnlocked ? t('zmChange') : zoneGroup?.name ?? t('zmCommon')}
            style={zonesUnlocked ? undefined : { cursor: 'default' }}
            onClick={() => {
              if (zonesUnlocked) void toggleZoneMenu()
            }}
          >
            <span className="zm-dot" style={{ background: zoneGroup?.color || 'var(--soft)' }} />
            {zoneGroup?.name ?? t('zmCommon')}
          </button>
        )}
        <button type="button" title={t('chTbZoneCommon')} onClick={commonZoneToggle}>
          <Languages size={15} />
        </button>
        {zonesUnlocked && (
          <button
            type="button"
            title={t('chTbZonePick')}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}
            onClick={() => void toggleZoneMenu()}
          >
            <Earth size={15} />
            <ChevronDown size={11} />
          </button>
        )}
        {zoneMenu && (
          <ZoneMenu
            groups={zoneGroups}
            unlocked={zonesUnlocked}
            current={zoneAt ? zoneAt.kind : null}
            onPick={applyZonePick}
            onManage={() => {
              setZoneMenu(false)
              router.push(`/book/${bookId}?tab=dict`)
            }}
            onClose={() => setZoneMenu(false)}
          />
        )}
      </span>
      <span className="flex items-center gap-1">
        {HL_COLORS.map((hc, hi) => (
          <button
            key={hi}
            type="button"
            title={t('chTbHl')}
            style={{ width: 14, height: 14, borderRadius: 7, background: hc, border: '1px solid var(--line)' }}
            onClick={() => apply((x, a, b) => toggleWrap(x, a, b, `[hl=${hi + 1}]`, '[/hl]'))}
          />
        ))}
      </span>
      <span className="tb-sep" />
      <button type="button" title={t('chTbLeft')} onClick={() => apply((x, a, b) => alignLines(x, a, b, 'left'))}>
        <AlignLeft size={15} />
      </button>
      <button type="button" title={t('chTbCenter')} onClick={() => apply((x, a, b) => alignLines(x, a, b, 'center'))}>
        <AlignCenter size={15} />
      </button>
      <button type="button" title={t('chTbRight')} onClick={() => apply((x, a, b) => alignLines(x, a, b, 'right'))}>
        <AlignRight size={15} />
      </button>
      <span className="tb-sep" />
      <select
        title={t('chTbSize')}
        defaultValue=""
        onChange={(e) => {
          const v = e.target.value
          if (v) apply((x, a, b) => sizeWrap(x, a, b, parseInt(v, 10)))
          e.target.value = ''
        }}
      >
        <option value="" disabled>{t('chTbSizePh')}</option>
        {SIZES.map((s) => (
          <option key={s} value={s}>{s}</option>
        ))}
      </select>
      <span className="tb-sep" />
      <button type="button" title={t('chTbClear')} onClick={() => apply((x, a, b) => clearFormat(x, a, b))}>
        <Eraser size={15} />
      </button>
      {imgsUnlocked && (
        <>
          <span className="tb-sep" />
          <button type="button" title={t('siTb')} onClick={() => setImgOpen(true)}>
            <ImageIcon size={15} />
          </button>
        </>
      )}
      {imgOpen && (
        <InsertImageDialog
          chapterId={chapterId}
          onClose={() => setImgOpen(false)}
          onInsert={(marker) => {
            const ta = taRef.current
            const text = getValue()
            const s = ta?.selectionStart ?? text.length
            setValue(text.slice(0, s) + marker + text.slice(s), s + marker.length, s + marker.length)
            setImgOpen(false)
          }}
        />
      )}
    </div>
  )
}

