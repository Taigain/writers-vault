'use client'

import { ChevronRight, Plus, Save, Trash2, ArrowUp, ArrowDown, GitBranch, Link2, Link2Off, LayoutTemplate, Lock } from 'lucide-react'
import { useLang } from '@/lib/useLang'
import { getStorylines } from '@/lib/actions'
import { useRouter } from 'next/navigation'
import { usePremium } from './LicenseProvider'
import PlotTemplateDialog from './PlotTemplateDialog'
import TimelineGrid from './TimelineGrid'
import {
  createStoryline,
  saveStoryline,
  deleteStoryline,
  moveStoryline,
  createBeat,
  saveBeat,
  deleteBeat,
  moveBeat,
  unlinkBeat,
  linkBeat,
} from '@/lib/actions'
import type { StorylineRow } from '@/lib/actions'
import { useState } from 'react'
import PlotCanvas from './PlotCanvas'

export type ChapterOpt = { id: string; title: string; order: number }
const PALETTE = ['#4c3d8f', '#a9812f', '#2f6f4c', '#8f3d5f', '#3d6f8f', '#6f4c8f']
export type EventOpt = { id: string; label: string; bookYear: number | null; bookDay: number | null }

export default function StorylineSection({
  bookId,
  lines,
  chapters,
  events,
  characters,
  allBeats,
}: {
  bookId: string
  lines: StorylineRow[]
  chapters: ChapterOpt[]
  events: EventOpt[]
  characters: { id: string; name: string }[]
  allBeats: { id: string; title: string }[]
}) {
  const { t } = useLang()
  const router = useRouter()
  const { shown: tplShown, unlocked: tplUnlocked, open: openLicense } = usePremium('plotTemplates')
  const [tplOpen, setTplOpen] = useState(false)
  const [tplMsg, setTplMsg] = useState<string | null>(null)
  const linkedIds = new Set(lines.flatMap((l) => l.beats.map((b) => b.id)))
  const orphans = allBeats.filter((b) => !linkedIds.has(b.id))
  const [view, setView] = useState<'list' | 'canvas'>('list')
  function CharChips({ characters, initial }: { characters: { id: string; name: string }[]; initial: string[] }) {
    const [on, setOn] = useState<Record<string, boolean>>(() => {
      const m: Record<string, boolean> = {}
      for (const id of initial) m[id] = true
      return m
    })
    return (
      <div className="flex flex-wrap gap-1.5 pt-1">
        {characters.map((ch) => (
          <label
            key={ch.id}
            className="chip cursor-pointer select-none"
            style={on[ch.id] ? { background: '#4c3d8f', color: '#fff', borderColor: '#4c3d8f' } : undefined}
          >
            <input
              type="checkbox"
              name="charIds"
              value={ch.id}
              checked={!!on[ch.id]}
              onChange={(e) => setOn((c) => ({ ...c, [ch.id]: e.target.checked }))}
              className="hidden"
            />
            {ch.name}
          </label>
        ))}
      </div>
    )
  }
  return (
    <div>
      <div className="flex flex-wrap gap-1.5 mb-4">
        <button
          type="button"
          className={`chip-btn ${view === 'list' ? 'chip-btn-active' : ''}`}
          onClick={() => setView('list')}
        >
          {t('slViewList')}
        </button>
        <button
          type="button"
          className={`chip-btn ${view === 'canvas' ? 'chip-btn-active' : ''}`}
          onClick={() => setView('canvas')}
        >
          {t('slViewCanvas')}
        </button>
      </div>
      {view === 'canvas' ? (
        <PlotCanvas bookId={bookId} chapters={chapters} characters={characters} />
      ) : (
        <>
          <form className="flex flex-wrap gap-2 mb-4" action={async (fd) => { await createStoryline(bookId, fd) }}>
            <input name="name" required className="input" style={{ width: '16rem' }} placeholder={t('slNamePh')} />
            <button className="btn btn-primary btn-sm">
              <Plus size={14} /> {t('slAdd')}
            </button>
            {/* Единый гейт usePremium('plotTemplates'): unlocked → открыть модалку; free+shown → locked апсейл; state1 → скрыто */}
            {tplShown &&
              (tplUnlocked ? (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setTplOpen(true)}
                  data-plot-templates="1"
                >
                  <LayoutTemplate size={14} /> {t('ptTemplates')}
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => openLicense()}
                  data-plot-templates-locked="1"
                >
                  <Lock size={13} /> {t('ptTemplates')} <span className="chip text-[10px]">Pro</span>
                </button>
              ))}
          </form>
          {tplMsg && (
            <div className="text-xs mb-3" style={{ color: 'var(--soft)' }} data-plot-template-msg="1">{tplMsg}</div>
          )}
          {tplShown && tplOpen && (
            <PlotTemplateDialog
              bookId={bookId}
              onClose={() => setTplOpen(false)}
              onApplied={async (name) => {
                setTplMsg(t('ptApplied', { name }))
                void getStorylines(bookId).then(() => router.refresh())
              }}
            />
          )}
      {orphans.length > 0 && (
        <details className="acc mb-4" open>
          <summary className="acc-head">
            <ChevronRight size={18} className="acc-chev" />
            <span className="acc-title">{t('slOrphans')}</span>
            <span className="chip">{orphans.length}</span>
          </summary>
          <div className="acc-body space-y-2 pt-3">
            {orphans.map((b) => (
              <div key={b.id} className="flex flex-wrap items-center gap-2 text-sm">
                <span className="font-semibold">{b.title || t('slUntitledBeat')}</span>
                <form
                  className="flex flex-wrap gap-2 ml-auto"
                  action={async (fd) => {
                    const lineId = (fd.get('lineId') as string) || ''
                    if (!lineId) return
                    const f2 = new FormData()
                    f2.set('beatId', b.id)
                    await linkBeat(lineId, f2)
                  }}
                >
                  <select name="lineId" defaultValue="" className="input w-auto">
                    <option value="" disabled>{t('slLinkPh')}</option>
                    {lines.map((l) => (
                      <option key={l.id} value={l.id}>{l.name}</option>
                    ))}
                  </select>
                  <button className="btn btn-ghost btn-sm">
                    <Link2 size={13} /> {t('slLink')}
                  </button>
                </form>
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={async () => {
                    if (window.confirm(t('pcDeleteConfirm', { name: b.title || t('slUntitledBeat') })))
                      await deleteBeat(b.id)
                  }}
                >
                  <Trash2 size={13} /> {t('pcDelete')}
                </button>
              </div>
            ))}
          </div>
        </details>
      )}
          {lines.length === 0 && (
            <div className="card p-10 text-center text-sm" style={{ color: 'var(--soft)' }}>
              {t('slEmpty')}
            </div>
          )}
          <div className="space-y-4">
            {lines.map((ln, li) => (
              <details key={ln.id} className="acc">
                <summary className="acc-head">
                  <ChevronRight size={18} className="acc-chev" />
                  <span className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      className="mini-btn"
                      disabled={li <= 0}
                      onClick={async () => { await moveStoryline(ln.id, -1) }}
                    >
                      <ArrowUp size={14} />
                    </button>
                    <button
                      type="button"
                      className="mini-btn"
                      disabled={li >= lines.length - 1}
                      onClick={async () => { await moveStoryline(ln.id, 1) }}
                    >
                      <ArrowDown size={14} />
                    </button>
                  </span>
                  <GitBranch size={15} style={{ color: 'var(--gold)' }} />
                  <span className="acc-title">{ln.name}</span>
                  <span className="chip">{ln.beats.length} {t('slBeats')}</span>
                </summary>
                <div className="acc-body">
                  <div className="space-y-3 pt-4">
                    <form className="flex flex-wrap gap-2" action={async (fd) => { await saveStoryline(ln.id, fd) }}>
                      <input name="name" defaultValue={ln.name} className="input font-semibold flex-1 min-w-[200px]" />
                      <button type="submit" className="btn btn-primary btn-sm">
                        <Save size={13} /> {t('slSave')}
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        onClick={async () => {
                          if (window.confirm(t('slDeleteConfirm', { name: ln.name }))) await deleteStoryline(ln.id)
                        }}
                      >
                        <Trash2 size={13} /> {t('slDelete')}
                      </button>
                    </form>
                    <TimelineGrid
                      key={ln.beats.map((b) => b.id).join(',')}
                      line={ln}
                      color={PALETTE[li % PALETTE.length]}
                      onOpenBeat={(beatId) => {
                        const el = document.querySelector(`[data-beat-row="${beatId}"]`) as HTMLDetailsElement | null
                        if (el) {
                          el.open = true
                          el.scrollIntoView({ block: 'center', behavior: 'smooth' })
                        }
                      }}
                    />
                    {ln.beats.map((b, bi) => {
                      const ev = events.find((e) => e.id === b.eventId) ?? null
                      return (
                        <details key={b.id} className="acc" data-beat-row={b.id}>
                          <summary className="acc-head">
                            <ChevronRight size={16} className="acc-chev" />
                            <span className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                              <button
                                type="button"
                                className="mini-btn"
                                disabled={bi <= 0}
                                onClick={async () => { await moveBeat(ln.id, b.id, -1) }}
                              >
                                <ArrowUp size={13} />
                              </button>
                              <button
                                type="button"
                                className="mini-btn"
                                disabled={bi >= ln.beats.length - 1}
                                onClick={async () => { await moveBeat(ln.id, b.id, 1) }}
                              >
                                <ArrowDown size={13} />
                              </button>
                            </span>
                            <span className="acc-title">{b.title || t('slUntitledBeat')}</span>
                            {b.lines.length > 1 && (
                              <span className="chip">
                                {t('slAlsoIn', {
                                  names: b.lines.filter((x) => x.id !== ln.id).map((x) => x.name).join(', '),
                                })}
                              </span>
                            )}
                            {b.chapterOrder != null && <span className="chip">{t('slChipCh', { n: b.chapterOrder })}</span>}
                            {ev && (
                              <span className="chip">
                                {ev.bookYear != null
                                  ? t('slChipBookTime', { y: String(ev.bookYear), d: String(ev.bookDay ?? '—') })
                                  : t('slChipEvent', { label: ev.label })}
                              </span>
                            )}
                          </summary>
                          <div className="acc-body">
                            <form className="space-y-3 pt-3" action={async (fd) => { await saveBeat(b.id, fd) }}>
                              <input name="title" defaultValue={b.title} className="input font-semibold" placeholder={t('slBeatTitlePh')} />
                              <textarea
                                name="summary"
                                defaultValue={b.summary}
                                rows={3}
                                className="textarea text-sm"
                                placeholder={t('slBeatSummaryPh')}
                              />
                              <div className="flex flex-wrap gap-2">
                                <select name="chapterId" defaultValue={b.chapterId ?? ''} className="input" style={{ width: 'auto' }}>
                                  <option value="">{t('slNoChapter')}</option>
                                  {chapters.map((c) => (
                                    <option key={c.id} value={c.id}>
                                      {c.order}. {c.title}
                                    </option>
                                  ))}
                                </select>
                                <select name="eventId" defaultValue={b.eventId ?? ''} className="input" style={{ width: 'auto' }}>
                                  <option value="">{t('slNoEvent')}</option>
                                  {events.map((e) => (
                                    <option key={e.id} value={e.id}>
                                      {e.label}
                                    </option>
                                  ))}
                                </select>
                                <div className="field-label">{t('slBeatChars')}</div>
                                <CharChips characters={characters} initial={b.characters.map((x) => x.id)} />
                              </div>
                              <div className="flex justify-end gap-2">
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  onClick={async () => {
                                    if (window.confirm(t('slUnlinkConfirm'))) await unlinkBeat(ln.id, b.id)
                                  }}
                                >
                                  <Link2Off size={13} /> {t('slUnlink')}
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-danger btn-sm"
                                  onClick={async () => {
                                    if (window.confirm(t('slDeleteBeatConfirm'))) await deleteBeat(b.id)
                                  }}
                                >
                                  <Trash2 size={13} /> {t('slDeleteBeat')}
                                </button>
                                <button type="submit" className="btn btn-primary btn-sm">
                                  <Save size={13} /> {t('slSave')}
                                </button>
                              </div>
                            </form>
                          </div>
                        </details>
                      )
                    })}
                    <form className="flex flex-wrap gap-2" action={async (fd) => { await createBeat(ln.id, fd) }}>
                      <input name="title" className="input flex-1 min-w-[200px]" placeholder={t('slBeatTitlePh')} />
                      <button className="btn btn-ghost btn-sm">
                        <Plus size={13} /> {t('slAddBeat')}
                      </button>
                    </form>
                    <form className="flex flex-wrap gap-2" action={async (fd) => { await linkBeat(ln.id, fd) }}>
                      <select name="beatId" defaultValue="" className="input" style={{ width: 'auto' }}>
                        <option value="" disabled>{t('slLinkPh')}</option>
                        {allBeats
                          .filter((x) => !ln.beats.some((bb) => bb.id === x.id))
                          .map((x) => (
                            <option key={x.id} value={x.id}>{x.title || t('slUntitledBeat')}</option>
                          ))}
                      </select>
                      <button className="btn btn-ghost btn-sm">
                        <Link2 size={13} /> {t('slLink')}
                      </button>
                    </form>
                  </div>
                </div>
              </details>
            ))}
          </div>
        </>
      )}
    </div>
  )
}