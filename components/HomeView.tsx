'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  Archive,
  GraduationCap,
  Image as ImageIcon,
  LayoutGrid,
  Library,
  Lightbulb,
  PenLine,
  Plus,
  Sparkles,
  X,
} from 'lucide-react'
import { useLang } from '@/lib/useLang'
import type { StrKey } from '@/lib/i18n'
import ImportDocxButton from './ImportDocxButton'
import ImportProjectButton from './ImportProjectButton'
import { dispatchOnboardStart } from '@/lib/onboarding'
import { sweepOnce } from './OnboardSweep'

export type ShelfBook = {
  id: string
  title: string
  status: string
  series: string | null
  sheets: number
  words: number
  genre: string
  spineColor: string
  spineStyle: string
  createdAt: number
}

type SeriesOpt = { id: string; name: string }

const STATUS_COLOR: Record<string, string> = {
  idea: '#6b6257',
  active: '#8c3a2b',
  archive: '#4a4438',
}

const GENRES = [
  'sfic',
  'fant',
  'thriller',
  'det',
  'romance',
  'litrpg',
  'pop',
  'horror',
  'adventure',
  'historical',
  'drama',
  'prose',
  'poetry',
  'other',
]

const SWATCHES: { key: string; hex: string }[] = [
  { key: 'cLeather', hex: '#8B4513' },
  { key: 'cMidnight', hex: '#22384A' },
  { key: 'cForest', hex: '#2F5D46' },
  { key: 'cBordeaux', hex: '#7A2733' },
  { key: 'cParchment', hex: '#E8DCC0' },
  { key: 'cGrimoire', hex: '#33302B' },
  { key: 'cRoyal', hex: '#5B2A63' },
  { key: 'cDesert', hex: '#B98A3E' },
]

const isDark = (hex: string) => {
  const m = hex.replace('#', '')
  if (m.length < 6) return true
  const r = parseInt(m.slice(0, 2), 16)
  const g = parseInt(m.slice(2, 4), 16)
  const b = parseInt(m.slice(4, 6), 16)
  return 0.299 * r + 0.587 * g + 0.114 * b < 140
}

/** Детерминированный наклон корешка по id в диапазоне ±1.2 deg (hash id → -1.20..1.20). */
function hashTilt(id: string): number {
  let h = 2166136261
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  const u = ((h >>> 0) % 2401) / 1000 - 1.2
  return Number(u.toFixed(2))
}

/** Линейное смешение hex-цвета с целью (#ffffff для света / #000000 для тени) — для торцов и блика. */
function mixHex(hex: string, target: string, amount: number): string {
  const clean = hex.replace('#', '')
  if (clean.length < 6) return target
  const r = parseInt(clean.slice(0, 2), 16)
  const g = parseInt(clean.slice(2, 4), 16)
  const b = parseInt(clean.slice(4, 6), 16)
  const tr = parseInt(target.slice(1, 3), 16)
  const tg = parseInt(target.slice(3, 5), 16)
  const tb = parseInt(target.slice(5, 7), 16)
  const c = (a: number, t: number) => Math.round(a + (t - a) * amount).toString(16).padStart(2, '0')
  return `#${c(r, tr)}${c(g, tg)}${c(b, tb)}`
}

const SHELF_ROW_SIZE = 8

type ShelfMaterial = 'cloth' | 'leather' | 'paper'

const StatusIcon = ({ status, size }: { status: string; size: number }) =>
  status === 'active' ? (
    <PenLine size={size} />
  ) : status === 'archive' ? (
    <Archive size={size} />
  ) : (
    <Lightbulb size={size} />
  )

function SpineDeco({ st, fg }: { st: string; fg: string }) {
  if (st === 'plain') return null
  const inner =
    st === 'tome' ? (
      <g>
        <line x1="6" y1="3" x2="34" y2="3" stroke="currentColor" strokeWidth="1" />
        <line x1="6" y1="13" x2="34" y2="13" stroke="currentColor" strokeWidth="1" />
        <path d="M20 5.5 L23.2 8 L20 10.5 L16.8 8 Z" fill="currentColor" />
      </g>
    ) : (
      <g>
        <line x1="6" y1="5" x2="34" y2="5" stroke="currentColor" strokeWidth="1" />
        <line x1="6" y1="11" x2="34" y2="11" stroke="currentColor" strokeWidth="1" />
      </g>
    )
  return (
    <>
      <svg
        className="spine-deco spine-deco-top"
        viewBox="0 0 40 16"
        preserveAspectRatio="none"
        style={{ color: fg }}
        aria-hidden="true"
      >
        {inner}
      </svg>
      <svg
        className="spine-deco spine-deco-bottom"
        viewBox="0 0 40 16"
        preserveAspectRatio="none"
        style={{ color: fg }}
        aria-hidden="true"
      >
        {inner}
      </svg>
    </>
  )
}

export default function HomeView({
  books,
  tiles,
  createAction,
  onImport,
  series,
}: {
  books: ShelfBook[]
  tiles: React.ReactNode
  createAction: (fd: FormData) => Promise<unknown>
  onImport: React.ComponentProps<typeof ImportDocxButton>['onFile']
  series: SeriesOpt[]
}) {
  const { t } = useLang()
  const router = useRouter()
  // Полка — начальный вид для SSR главной; выбор пользователя из localStorage применяется на клиенте.
  const [view, setView] = useState<'shelf' | 'tiles'>('shelf')
  const [sort, setSort] = useState<'status' | 'genre' | 'series' | 'date'>('status')
  const [material, setMaterial] = useState<ShelfMaterial>('cloth')
  const [addOpen, setAddOpen] = useState(false)

  useEffect(() => {
    try {
      const v = localStorage.getItem('wv-home-view')
      if (v === 'shelf' || v === 'tiles') setView(v)
    } catch {
      /* ignore */
    }
  }, [])

  // Sweep остаточной демо-книги онбординга при открытии главной, если тур не активен.
  useEffect(() => {
    void sweepOnce()
  }, [])

  useEffect(() => {
    queueMicrotask(() => {
      try {
        const m = localStorage.getItem('wv-shelf-material')
        if (m === 'cloth' || m === 'leather' || m === 'paper') setMaterial(m)
      } catch {
        /* ignore */
      }
    })
  }, [])

  const switchMaterial = (m: ShelfMaterial) => {
    setMaterial(m)
    try {
      localStorage.setItem('wv-shelf-material', m)
    } catch {
      /* ignore */
    }
  }

  const switchView = (v: 'shelf' | 'tiles') => {
    setView(v)
    try {
      localStorage.setItem('wv-home-view', v)
    } catch {
      /* ignore */
    }
  }

  const sorted = useMemo(() => {
    const arr = books.slice()
    if (sort === 'genre') {
      arr.sort(
        (a, b) => (a.genre || 'zzz').localeCompare(b.genre || 'zzz') || a.title.localeCompare(b.title),
      )
    } else if (sort === 'series') {
      arr.sort(
        (a, b) => (a.series || 'zzz').localeCompare(b.series || 'zzz') || a.title.localeCompare(b.title),
      )
    } else if (sort === 'date') {
      arr.sort((a, b) => a.createdAt - b.createdAt)
    }
    return arr
  }, [books, sort])

  // Ряды-полки по 8 корешков (+ слот «+» на последнем); для пустого списка — одна пустая полка со слотом «+».
  const shelfRows = useMemo(() => {
    const rows: ShelfBook[][] = []
    for (let i = 0; i < sorted.length; i += SHELF_ROW_SIZE) rows.push(sorted.slice(i, i + SHELF_ROW_SIZE))
    return rows.length > 0 ? rows : [[]]
  }, [sorted])

  const genreLabel = (g: string) => (g ? t(('g_' + g) as StrKey) : '')

  return (
    <div className="space-y-4">
      {books.length === 0 && (
        <div className="card p-6 flex flex-col gap-3" data-onb-empty="1">
          <div className="text-lg font-bold">{t('onbEmptyTitle')}</div>
          <div className="text-sm" style={{ color: 'var(--soft)' }}>{t('onbEmptyText')}</div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setAddOpen(true)} data-onb-empty-create="1">
              <Plus size={14} /> {t('hvAdd')}
            </button>
            <ImportProjectButton label={t('onbImport')} />
            <Link href="/features" className="btn btn-ghost btn-sm" data-onb-empty-features="1">
              <Sparkles size={13} /> {t('onbFeatures')}
            </Link>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => dispatchOnboardStart()}
              title={t('onbRestart')}
              aria-label={t('onbRestart')}
              data-onb-empty-restart="1"
            >
              <GraduationCap size={13} /> {t('onbRestart')}
            </button>
          </div>
        </div>
      )}
      <div className="flex justify-end items-center gap-2 flex-wrap">
          <label className="flex items-center gap-1.5 text-xs" style={{ color: 'var(--soft)' }}>
            <span>{t('shelfMaterial')}</span>
            <select
              className="input"
              style={{ width: 148, height: 34, fontSize: 13, padding: '0 8px', boxSizing: 'border-box' }}
              value={material}
              onChange={(e) => switchMaterial(e.target.value as ShelfMaterial)}
              data-shelf-material-select="1"
            >
              <option value="cloth">{t('shelfMatCloth')}</option>
              <option value="leather">{t('shelfMatLeather')}</option>
              <option value="paper">{t('shelfMatPaper')}</option>
            </select>
          </label>
          <select
            className="input"
            style={{ width: 260, height: 34, fontSize: 13, padding: '0 10px', boxSizing: 'border-box' }}
            value={sort}
            title={t('cbSort')}
            onChange={(e) => setSort(e.target.value as 'status' | 'genre' | 'series' | 'date')}
          >
          <option value="status">{t('cbSortStatus')}</option>
          <option value="genre">{t('cbSortGenre')}</option>
          <option value="series">{t('cbSortSeries')}</option>
          <option value="date">{t('cbSortDate')}</option>
        </select>
        <button
          type="button"
          className={`mini-btn ${view === 'shelf' ? 'chip-btn-active' : ''}`}
          title={t('hvShelf')}
          onClick={() => switchView('shelf')}
        >
          <Library size={15} />
        </button>
        <button
          type="button"
          className={`mini-btn ${view === 'tiles' ? 'chip-btn-active' : ''}`}
          title={t('hvTiles')}
          onClick={() => switchView('tiles')}
        >
          <LayoutGrid size={15} />
        </button>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => setAddOpen(true)} data-onb-create="1">
          <Plus size={14} /> {t('hvAdd')}
        </button>
        <button
          type="button"
          className="mini-btn"
          onClick={() => dispatchOnboardStart()}
          title={t('onbRestart')}
          aria-label={t('onbRestart')}
          data-onb-restart="1"
        >
          <GraduationCap size={15} />
        </button>
        </div>

      {view === 'tiles' ? (
        tiles
      ) : (
        <div className="shelf-rows" data-shelf-rows={shelfRows.length} data-shelf-material={material}>
          {shelfRows.map((row, ri) => {
            const isLastRow = ri === shelfRows.length - 1
            return (
              <section className="shelf-row" key={`shelf-row-${ri}`} data-shelf-row={ri + 1}>
                <div className="shelf">
                  {row.map((b) => {
                    const w = Math.max(46, Math.min(132, 46 + Math.round(26 * Math.sqrt(b.sheets))))
                    const tilt = hashTilt(b.id)
                    const bg = b.spineColor || STATUS_COLOR[b.status] || '#6b6257'
                    // Тона блика/тени материала: cloth -10%/+6% (мягко и широко), leather -16%/+8% (узкий блик).
                    const lightBg =
                      material === 'leather'
                        ? mixHex(bg, '#ffffff', 0.08)
                        : material === 'paper'
                          ? mixHex(bg, '#ffffff', 0.08)
                          : mixHex(bg, '#ffffff', 0.06)
                    const shadeBg =
                      material === 'leather'
                        ? mixHex(bg, '#000000', 0.16)
                        : material === 'paper'
                          ? mixHex(bg, '#000000', 0.06)
                          : mixHex(bg, '#000000', 0.1)
                    const baseBg = material === 'paper' ? mixHex(bg, '#ffffff', 0.14) : bg
                    const fg = isDark(baseBg) ? '#f3ede4' : '#201c17'
                    const tip =
                      b.title +
                      (genreLabel(b.genre) ? ' · ' + genreLabel(b.genre) : '') +
                      ` · ${t('hvSheets', { n: b.sheets.toFixed(1) })} · ${b.words.toLocaleString('ru-RU')} ${t('bsWords')}`
                    return (
                      <button
                        key={b.id}
                        type="button"
                        className="spine book-spine"
                        data-book-spine="1"
                        style={
                          {
                            width: w,
                            '--book-bg': bg,
                            '--spine-base': baseBg,
                            '--spine-light': lightBg,
                            '--spine-shade': shadeBg,
                            '--tilt': `${tilt}deg`,
                          } as React.CSSProperties
                        }
                        title={tip}
                        onClick={() => router.push(`/book/${b.id}`)}
                      >
                        {material !== 'paper' && <SpineDeco st={b.spineStyle || 'tome'} fg={fg} />}
                        <span className="spine-mark" style={{ color: fg, borderColor: fg }}>
                          <StatusIcon status={b.status} size={15} />
                        </span>
                        <span className="spine-title" style={{ color: fg }}>
                          {b.title}
                        </span>
                      </button>
                    )
                  })}
                  {(isLastRow || row.length < SHELF_ROW_SIZE) && (
                    <button
                      type="button"
                      className="spine-add"
                      title={t('hvAdd')}
                      onClick={() => setAddOpen(true)}
                    >
                      <Plus size={22} />
                    </button>
                  )}
                </div>
                <div className="shelf-plank" data-shelf-plank="1" />
              </section>
            )
          })}
        </div>
      )}

      {addOpen && (
        <CreateBookModal
          series={series}
          createAction={createAction}
          onImport={onImport}
          onClose={() => setAddOpen(false)}
        />
      )}
    </div>
  )
}

function CreateBookModal({
  series,
  createAction,
  onImport,
  onClose,
}: {
  series: SeriesOpt[]
  createAction: (fd: FormData) => Promise<unknown>
  onImport: React.ComponentProps<typeof ImportDocxButton>['onFile']
  onClose: () => void
}) {
  const { t } = useLang()
  const router = useRouter()
  const [title, setTitle] = useState('')
  const [genre, setGenre] = useState('')
  const [color, setColor] = useState(SWATCHES[0].hex)
  const [spineStyle, setSpineStyle] = useState<'tome' | 'classic' | 'plain'>('tome')
  const [seriesId, setSeriesId] = useState('')
  const [newMode, setNewMode] = useState(false)
  const [seriesNew, setSeriesNew] = useState('')
  const [coverUrl, setCoverUrl] = useState<string | null>(null)
  const [tab, setTab] = useState<'spine' | 'cover'>('spine')
  const fg = isDark(color) ? '#f3ede4' : '#201c17'

  return (
    <div
      className="fixed inset-0 flex items-center justify-center p-6"
      style={{ background: 'rgba(20, 17, 14, 0.45)', zIndex: 200 }}
      onClick={onClose}
    >
      <div className="card p-5 w-full max-w-3xl space-y-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <span className="font-bold text-lg">{t('hvAdd')}</span>
          <button type="button" className="mini-btn" onClick={onClose}>
            <X size={14} />
          </button>
        </div>
        <form
          className="create-win"
          action={async (fd) => {
            await createAction(fd)
            onClose()
            router.refresh()
          }}
        >
          <div className="space-y-3">
            <div className="flex justify-center gap-1">
              <button
                type="button"
                className={`chip-btn ${tab === 'spine' ? 'chip-btn-active' : ''}`}
                onClick={() => setTab('spine')}
              >
                {t('cbPreviewSpine')}
              </button>
              <button
                type="button"
                className={`chip-btn ${tab === 'cover' ? 'chip-btn-active' : ''}`}
                onClick={() => setTab('cover')}
              >
                {t('cbPreviewCover')}
              </button>
            </div>
            <div className="flex justify-center" style={{ minHeight: 320 }}>
              {tab === 'spine' ? (
                <div className="spine spine-preview" style={{ background: color, width: 74 }}>
                  <SpineDeco st={spineStyle} fg={fg} />
                  <span className="spine-mark" style={{ color: fg, borderColor: fg }}>
                    <Lightbulb size={15} />
                  </span>
                  <span className="spine-title" style={{ color: fg }}>
                    {title || t('cbUntitled')}
                  </span>
                </div>
              ) : coverUrl ? (
                <img
                  src={coverUrl}
                  alt=""
                  className="rounded"
                  style={{ width: 220, height: 300, objectFit: 'cover' }}
                />
              ) : (
                <div
                  className="rounded flex items-center justify-center text-4xl font-write"
                  style={{ width: 220, height: 300, background: 'var(--soft-bg)', color: 'var(--soft)' }}
                >
                  {(title || ' ').charAt(0).toUpperCase()}
                </div>
              )}
            </div>
            <label className="btn btn-ghost btn-sm cursor-pointer mx-auto flex">
              <ImageIcon size={14} /> {t('homeCover')}
              <input
                type="file"
                name="cover"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  if (f) setCoverUrl(URL.createObjectURL(f))
                }}
              />
            </label>
          </div>

          <div className="space-y-4">
            <div>
              <div className="field-label">{t('homeTitleField')}</div>
              <input
                name="title"
                required
                autoFocus
                className="input"
                placeholder={t('homePh')}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>
            <div>
              <div className="field-label">{t('cbGenre')}</div>
              <div className="flex flex-wrap gap-1.5">
                {GENRES.map((g) => (
                  <button
                    key={g}
                    type="button"
                    className={`chip-btn ${genre === g ? 'chip-btn-active' : ''}`}
                    onClick={() => setGenre(genre === g ? '' : g)}
                  >
                    {t(('g_' + g) as StrKey)}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <div className="field-label">{t('cbSeries')}</div>
              <select
                className="input"
                value={newMode ? '__new' : seriesId}
                onChange={(e) => {
                  const v = e.target.value
                  if (v === '__new') {
                    setNewMode(true)
                  } else {
                    setNewMode(false)
                    setSeriesId(v)
                  }
                }}
              >
                <option value="">{t('cbSeriesNone')}</option>
                {series.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
                <option value="__new">{t('cbSeriesNew')}</option>
              </select>
              {newMode && (
                <input
                  className="input mt-2"
                  placeholder={t('cbSeriesNewPh')}
                  value={seriesNew}
                  onChange={(e) => setSeriesNew(e.target.value)}
                />
              )}
            </div>
            <div>
              <div className="field-label">{t('cbColor')}</div>
              <div className="flex flex-wrap gap-2">
                {SWATCHES.map((s) => (
                  <button
                    key={s.hex}
                    type="button"
                    className={`swatch ${color === s.hex ? 'swatch-active' : ''}`}
                    style={{ background: s.hex }}
                    title={t(s.key as StrKey)}
                    onClick={() => setColor(s.hex)}
                  />
                ))}
                <label className="swatch swatch-custom" title={t('cbCustom')}>
                  <input type="color" value={color} onChange={(e) => setColor(e.target.value)} />
                </label>
              </div>
            </div>
            <div>
              <div className="field-label">{t('cbStyle')}</div>
              <div className="flex gap-2">
                {(['tome', 'classic', 'plain'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    className={`style-pick ${spineStyle === st ? 'style-pick-active' : ''}`}
                    onClick={() => setSpineStyle(st)}
                  >
                    <span className="style-mini" style={{ background: color }}>
                      <SpineDeco st={st} fg={fg} />
                    </span>
                    <span className="text-xs">{t(('st_' + st) as StrKey)}</span>
                  </button>
                ))}
              </div>
            </div>
            <input type="hidden" name="genre" value={genre} />
            <input type="hidden" name="spineColor" value={color} />
            <input type="hidden" name="spineStyle" value={spineStyle} />
            <input type="hidden" name="seriesId" value={newMode ? '' : seriesId} />
            <input type="hidden" name="seriesNew" value={newMode ? seriesNew : ''} />
            <div className="flex flex-wrap gap-2 justify-end">
              <ImportDocxButton label={t('homeImportDocx')} onFile={onImport} />
              <button type="submit" className="btn btn-primary btn-sm">
                <Plus size={14} /> {t('homeCreate')}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  )
}