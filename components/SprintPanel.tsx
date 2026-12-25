'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useRouter } from 'next/navigation'
import { Timer, RotateCcw, Volume2, VolumeX, X } from 'lucide-react'
import { useLang } from '@/lib/useLang'
import { finishSprint, getBookSprints, getBookChapterTitles } from '@/lib/actions'
import type { SprintRow } from '@/lib/actions'
import {
  SPRINT_PRESETS,
  SPRINT_MIN,
  SPRINT_MAX,
  validateMinutes,
  sprintWordDelta,
  paceWpm,
  goalMet,
  formatMmSs,
} from '@/lib/sprints'
import { minutesToAngle } from '@/lib/sprintDial'
import SprintDial from './SprintDial'

const GOALS = [250, 500, 750] as const
const MUTE_KEY = 'wv-sprint-muted'

type Phase = 'setup' | 'run' | 'summary'

type Props = {
  bookId: string
  /** Текущий счётчик слов книги (снапшот на старте). */
  currentWords: number
}

type AudioOsc = { type: string; frequency: { value: number }; connect: (n: unknown) => void; start: (t?: number) => void; stop: (t?: number) => void }
type AudioGain = { gain: { value: number }; connect: (n: unknown) => void }
type AudioCtxLike = {
  currentTime: number
  resume: () => Promise<void>
  createOscillator: () => AudioOsc
  createGain: () => AudioGain
  destination: unknown
}

function getAudioContext(): AudioCtxLike | null {
  try {
    const w = window as unknown as { AudioContext?: new () => AudioCtxLike; webkitAudioContext?: new () => AudioCtxLike }
    const Ctor = w.AudioContext ?? w.webkitAudioContext
    return Ctor ? new Ctor() : null
  } catch {
    return null
  }
}

/** Тик таймера раз в секунду через WebAudio (без аудио-ассетов). */
function playTick(ctx: AudioCtxLike | null) {
  if (!ctx) return
  try {
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.value = 960
    gain.gain.value = 0.04
    osc.connect(gain)
    gain.connect(ctx.destination)
    const t0 = ctx.currentTime
    osc.start(t0)
    osc.stop(t0 + 0.035)
  } catch {
    /* звук недоступен — не критично */
  }
}

/** Финиш-чайм (три ноты) через WebAudio. */
function playFinishChime(ctx: AudioCtxLike | null) {
  if (!ctx) return
  try {
    const notes = [523.25, 659.25, 783.99]
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'triangle'
      osc.frequency.value = freq
      gain.gain.value = 0.09
      osc.connect(gain)
      gain.connect(ctx.destination)
      const t0 = ctx.currentTime + idx * 0.15
      osc.start(t0)
      osc.stop(t0 + 0.26)
    })
  } catch {
    /* ignore */
  }
}
export default function SprintPanel({ bookId, currentWords }: Props) {
  const { t } = useLang()
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [phase, setPhase] = useState<Phase>('setup')
  const [minutes, setMinutes] = useState<number>(25)
  const [customMin, setCustomMin] = useState<string>('')
  const [goal, setGoal] = useState<number>(500)
  const [customGoal, setCustomGoal] = useState<string>('')
  const [startedAt, setStartedAt] = useState<number>(0)
  const [startWords, setStartWords] = useState<number>(0)
  const [now, setNow] = useState<number>(() => Date.now())
  const [summary, setSummary] = useState<{ words: number; goal: number; wpm: number; minutes: number; met: boolean } | null>(null)
  const [busy, setBusy] = useState(false)
  const [muted, setMuted] = useState<boolean>(() => {
    try {
      return typeof window !== 'undefined' && localStorage.getItem(MUTE_KEY) === '1'
    } catch {
      return false
    }
  })
  const [workingChapterId, setWorkingChapterId] = useState<string>('')
  const [chapters, setChapters] = useState<{ id: string; title: string }[]>([])
  const [recent, setRecent] = useState<SprintRow[]>([])
  const tickRef = useRef<number | null>(null)
  const audioRef = useRef<AudioCtxLike | null>(null)
  const mutedRef = useRef(muted)
  const lastTickSecRef = useRef<number>(-1)
  useEffect(() => {
    mutedRef.current = muted
  }, [muted])

  const effectiveMinutes = useMemo(() => {
    if (customMin.trim()) {
      const m = validateMinutes(Number(customMin))
      return m ?? minutes
    }
    return minutes
  }, [customMin, minutes])

  const effectiveGoal = useMemo(() => {
    if (customGoal.trim()) {
      const g = Math.round(Number(customGoal))
      return Number.isFinite(g) && g > 0 ? g : goal
    }
    return goal
  }, [customGoal, goal])

  const toggleMute = useCallback(() => {
    setMuted((m) => {
      const next = !m
      try {
        localStorage.setItem(MUTE_KEY, next ? '1' : '0')
      } catch {
        /* ignore */
      }
      return next
    })
  }, [])

  // История спринтов и главы книги — грузим асинхронно при открытии панели и смене фаз.
  useEffect(() => {
    if (!open) return
    let cancelled = false
    Promise.all([getBookSprints(bookId, 5), getBookChapterTitles(bookId)])
      .then(([sprints, chs]) => {
        if (cancelled) return
        setRecent(sprints)
        setChapters(chs)
      })
      .catch(() => {})
    queueMicrotask(() => {
      try {
        const saved = localStorage.getItem('wv-sprint-chapter-' + bookId)
        if (saved && !cancelled) setWorkingChapterId(saved)
      } catch {
        /* ignore */
      }
    })
    return () => {
      cancelled = true
    }
  }, [open, bookId, phase])

  useEffect(() => {
    if (phase !== 'run') return
    tickRef.current = window.setInterval(() => setNow(Date.now()), 250)
    return () => {
      if (tickRef.current) window.clearInterval(tickRef.current)
      tickRef.current = null
    }
  }, [phase])

  const elapsedMs = phase === 'run' ? Math.max(0, now - startedAt) : 0
  const totalMs = effectiveMinutes * 60000
  const remainingMs = Math.max(0, totalMs - elapsedMs)

  useEffect(() => {
    if (phase !== 'run' || muted || remainingMs <= 0) return
    const sec = Math.ceil(remainingMs / 1000)
    if (lastTickSecRef.current === -1) {
      lastTickSecRef.current = sec
      return
    }
    if (sec !== lastTickSecRef.current) {
      lastTickSecRef.current = sec
      playTick(audioRef.current)
    }
  }, [phase, muted, remainingMs])

  const sprintWords = phase === 'run' ? sprintWordDelta(startWords, currentWords) : 0
  const wpm = paceWpm(sprintWords, elapsedMs)

  const begin = useCallback(() => {
    const t0 = Date.now()
    lastTickSecRef.current = -1
    if (!mutedRef.current) {
      try {
        if (!audioRef.current) audioRef.current = getAudioContext()
        void audioRef.current?.resume().catch(() => {})
      } catch {
        /* ignore */
      }
    }
    setStartedAt(t0)
    setNow(t0)
    setStartWords(currentWords)
    setSummary(null)
    setPhase('run')
    // Спринт-epoch для восстановления рабочего места после обновления/перезапуска.
    try {
      localStorage.setItem('wv-sprint-epoch', String(t0))
      localStorage.setItem('wv-sprint-min', String(effectiveMinutes))
      localStorage.setItem('wv-sprint-goal', String(effectiveGoal))
    } catch {
      /* ignore */
    }
  }, [currentWords, effectiveMinutes, effectiveGoal])

  const clearSprintEpoch = useCallback(() => {
    try {
      localStorage.removeItem('wv-sprint-epoch')
      localStorage.removeItem('wv-sprint-min')
      localStorage.removeItem('wv-sprint-goal')
    } catch {
      /* ignore */
    }
  }, [])

  const finalize = useCallback(
    async (saveHistory: boolean, chime = false) => {
      const endNow = Date.now()
      const words = sprintWordDelta(startWords, currentWords)
      const ms = Math.max(0, endNow - startedAt)
      const met = goalMet(words, effectiveGoal)
      const wpmVal = paceWpm(words, ms)
      clearSprintEpoch()
      if (saveHistory && chime && !mutedRef.current) {
        try {
          if (!audioRef.current) audioRef.current = getAudioContext()
          void audioRef.current?.resume().catch(() => {})
          playFinishChime(audioRef.current)
        } catch {
          /* ignore */
        }
      }
      if (saveHistory) {
        setBusy(true)
        try {
          await finishSprint({
            bookId,
            startedAt: new Date(startedAt).toISOString(),
            minutes: effectiveMinutes,
            goalWords: effectiveGoal,
            words,
            met,
          })
          router.refresh()
        } finally {
          setBusy(false)
        }
        setSummary({ words, goal: effectiveGoal, wpm: wpmVal, minutes: effectiveMinutes, met })
        setPhase('summary')
      } else {
        setPhase('setup')
        setSummary(null)
      }
    },
    [bookId, startedAt, startWords, currentWords, effectiveGoal, effectiveMinutes, router, clearSprintEpoch],
  )

  // Автозавершение по нулю таймера: пишем историю + финиш-чайм (в микрозадаче).
  useEffect(() => {
    if (phase !== 'run') return
    if (remainingMs > 0) return
    queueMicrotask(() => void finalize(true, true))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, remainingMs])

  // Панель монтируется один раз (остров книги) и открывается по событию от кнопок-триггеров.
  useEffect(() => {
    const onOpen = () => setOpen(true)
    window.addEventListener('wv-sprint-open', onOpen)
    queueMicrotask(() => {
      try {
        const epoch = Number(localStorage.getItem('wv-sprint-epoch') || '')
        const mins = Number(localStorage.getItem('wv-sprint-min') || '')
        const goalW = Number(localStorage.getItem('wv-sprint-goal') || '')
        if (!Number.isFinite(epoch) || epoch <= 0 || !Number.isFinite(mins) || mins <= 0) return
        const nowMs = Date.now()
        const totalMs = mins * 60000
        const elapsed = nowMs - epoch
        if (elapsed < totalMs) {
          setStartedAt(epoch)
          setNow(nowMs)
          setStartWords(currentWords)
          setMinutes(mins)
          setCustomMin('')
          setGoal(goalW > 0 ? goalW : 500)
          setCustomGoal('')
          setPhase('run')
          setOpen(true)
        } else {
          clearSprintEpoch()
          setMinutes(mins)
          setGoal(goalW > 0 ? goalW : 500)
          setSummary({ words: 0, goal: goalW > 0 ? goalW : 0, wpm: 0, minutes: mins, met: false })
          setPhase('summary')
          setOpen(true)
        }
      } catch {
        /* ignore */
      }
    })
    return () => window.removeEventListener('wv-sprint-open', onOpen)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Esc закрывает панель (во время спринта — отмена без истории).
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (phase === 'run') void finalize(false)
        setOpen(false)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, phase, finalize])

  const pct = effectiveGoal > 0 ? Math.min(100, Math.round((sprintWords / effectiveGoal) * 100)) : 0
  const selectedChapterTitle = chapters.find((c) => c.id === workingChapterId)?.title ?? ''

  const resetSetup = () => {
    setMinutes(25)
    setCustomMin('')
    setGoal(500)
    setCustomGoal('')
  }

  // Постоянная обёртка несёт data-sprint-dial в SSR; портал рисуется только когда панель открыта.
  return (
    <div data-sprint-dial="1" data-sprint-phase={phase} style={{ display: 'contents' }}>
      {open &&
        createPortal(
          <div data-sprint-panel="1">
            <div className="fixed inset-0" style={{ background: 'rgba(20,17,14,.55)', zIndex: 600 }} onClick={() => setOpen(false)} />
            <div
              className="card p-5 flex flex-col gap-3 overflow-auto"
              style={{ position: 'fixed', top: '50%', left: '50%', transform: 'translate(-50%, -50%)', width: 680, maxWidth: '94vw', maxHeight: '90vh', zIndex: 601 }}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="font-bold flex items-center gap-2">
                  <Timer size={16} /> {t('sprintTitle')}
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    className="mini-btn"
                    onClick={toggleMute}
                    title={muted ? t('sprintMuteOff') : t('sprintMuteOn')}
                    aria-label={muted ? t('sprintMuteOff') : t('sprintMuteOn')}
                    aria-pressed={!muted}
                    data-sprint-mute={muted ? '0' : '1'}
                  >
                    {muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
                  </button>
                  <button type="button" className="mini-btn" onClick={() => setOpen(false)} aria-label={t('sprintCancel')}>
                    <X size={14} />
                  </button>
                </div>
              </div>

              {phase === 'setup' && (
                <div className="flex flex-wrap items-start justify-center gap-5" data-sprint-setup="1">
                  <SprintDial
                    minutes={effectiveMinutes}
                    angleDeg={minutesToAngle(Math.min(60, effectiveMinutes))}
                    interactive
                    onChange={(m) => {
                      setMinutes(m)
                      setCustomMin('')
                    }}
                    size={196}
                  />
                  <div className="sprint-paper-card flex-1" style={{ minWidth: 250, maxWidth: 390 }} data-sprint-paper-card="1">
                    <span className="notes-tape sprint-tape" aria-hidden="true" />
                    <div className="sprint-paper-title">{t('sprintDialPaperTitle')}</div>
                    <div className="text-4xl font-bold tabular-nums my-2" data-sprint-setup-mmss="1">{formatMmSs(effectiveMinutes * 60)}</div>
                    <div className="flex gap-1.5 flex-wrap items-center mb-2.5">
                      {SPRINT_PRESETS.map((p) => (
                        <button
                          key={p}
                          type="button"
                          className={`btn btn-ghost btn-sm ${effectiveMinutes === p && !customMin.trim() ? 'chip-btn-active' : ''}`}
                          onClick={() => { setMinutes(p); setCustomMin('') }}
                          data-sprint-preset={p}
                        >
                          {p}
                        </button>
                      ))}
                      <input
                        className="input"
                        style={{ width: 86, height: 30 }}
                        placeholder={`${SPRINT_MIN}–${SPRINT_MAX}`}
                        value={customMin}
                        onChange={(e) => setCustomMin(e.target.value)}
                        title={`${t('sprintCustom')} (${SPRINT_MIN}–${SPRINT_MAX})`}
                        data-sprint-custom="1"
                      />
                    </div>
                    <label className="flex flex-col gap-1 text-xs mb-2.5" style={{ color: '#4a3e30' }}>
                      <span className="font-semibold">{t('sprintDialWorkingOn')}</span>
                      <select
                        className="input text-xs"
                        value={workingChapterId}
                        onChange={(e) => {
                          const v = e.target.value
                          setWorkingChapterId(v)
                          try { localStorage.setItem('wv-sprint-chapter-' + bookId, v) } catch { /* ignore */ }
                        }}
                        data-sprint-working-on="1"
                      >
                        <option value="">{t('sprintDialWholeBook')}</option>
                        {chapters.map((c) => (
                          <option key={c.id} value={c.id}>{c.title || t('chUntitled')}</option>
                        ))}
                      </select>
                    </label>
                    <div className="text-[11px] font-semibold mb-1" style={{ color: '#4a3e30' }}>{t('sprintGoal')}</div>
                    <div className="flex gap-1.5 flex-wrap items-center mb-3">
                      {GOALS.map((g) => (
                        <button
                          key={g}
                          type="button"
                          className={`btn btn-ghost btn-sm ${effectiveGoal === g && !customGoal.trim() ? 'chip-btn-active' : ''}`}
                          onClick={() => { setGoal(g); setCustomGoal('') }}
                          data-sprint-goal={g}
                        >
                          {g}
                        </button>
                      ))}
                      <input className="input" style={{ width: 80, height: 28 }} value={customGoal} onChange={(e) => setCustomGoal(e.target.value)} placeholder={t('sprintGoal')} data-sprint-custom-goal="1" />
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <button type="button" className="btn btn-primary btn-sm flex-1" onClick={begin} data-sprint-start="1">
                        <Timer size={13} /> {t('sprintStart')}
                      </button>
                      <button type="button" className="mini-btn" onClick={resetSetup} title={t('sprintDialReset')} aria-label={t('sprintDialReset')} data-sprint-reset="1">
                        <RotateCcw size={14} />
                      </button>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(false)}>{t('sprintCancel')}</button>
                    </div>
                    <div className="mt-3 pt-2 border-t" style={{ borderColor: 'rgba(80,60,30,.15)' }} data-sprint-recent="1">
                      <div className="text-[11px] font-bold mb-1" style={{ color: '#4a3e30' }}>{t('sprintDialRecentSessions')}</div>
                      {recent.length === 0 ? (
                        <div className="text-[11px]" style={{ color: '#6b5e4e' }}>{t('sprintHistoryEmpty')}</div>
                      ) : (
                        <ul className="text-[11px] space-y-0.5" style={{ color: '#4a3e30', maxHeight: 86, overflowY: 'auto' }}>
                          {recent.map((r) => (
                            <li key={r.id} className="flex items-center justify-between gap-2">
                              <span>{formatMmSs(r.minutes * 60)} · {r.words} {t('sprintWords').toLowerCase()}</span>
                              <span style={{ color: r.met ? '#2f6d4f' : '#8a7a66' }}>{r.met ? '✓' : '—'}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                </div>
              )}
              {phase === 'run' && (
                <div className="flex flex-wrap items-center justify-center gap-5" data-sprint-run-dial="1">
                  <SprintDial minutes={Math.ceil(remainingMs / 60000)} angleDeg={(remainingMs / 60000) * 6} interactive={false} size={184} />
                  <div className="flex-1 flex flex-col gap-2.5" style={{ minWidth: 220 }}>
                    {workingChapterId && selectedChapterTitle && (
                      <div className="text-xs text-center" style={{ color: 'var(--soft)' }}>
                        {t('sprintDialWorkingOn')}: <b>{selectedChapterTitle}</b>
                      </div>
                    )}
                    <div className="text-3xl font-bold text-center tabular-nums" data-sprint-countdown="1">
                      {formatMmSs(remainingMs / 1000)}
                    </div>
                    <div className="text-sm text-center" data-sprint-words="1">
                      {t('sprintWords')}: <b>{sprintWords}</b> · {t('sprintWpm')}: <b>{wpm}</b>
                    </div>
                    {effectiveGoal > 0 && (
                      <>
                        <div style={{ height: 8, background: 'var(--soft-bg)', borderRadius: 6, overflow: 'hidden' }}>
                          <div style={{ width: pct + '%', height: '100%', background: 'var(--gold)' }} data-sprint-progress={pct} />
                        </div>
                        <div className="text-xs text-center" style={{ color: 'var(--soft)' }}>{sprintWords} / {effectiveGoal}</div>
                      </>
                    )}
                    <div className="flex justify-end gap-2 mt-1">
                      <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => void finalize(false)} data-sprint-cancel="1">
                        {t('sprintCancel')}
                      </button>
                      <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => void finalize(true, true)} data-sprint-finish="1">
                        {t('sprintFinish')}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {phase === 'summary' && summary && (
                <>
                  <div className="font-bold" data-sprint-summary="1">{t('sprintSummary')}</div>
                  <div className="text-sm">
                    {t('sprintWords')}: <b>{summary.words}</b> · {t('sprintGoal')}: <b>{summary.goal}</b>
                  </div>
                  <div className="text-sm">
                    {t('sprintWpm')}: <b>{summary.wpm}</b> · {formatMmSs(summary.minutes * 60)}
                  </div>
                  <div className="text-sm font-bold" style={{ color: summary.met ? 'var(--gold)' : 'var(--soft)' }} data-sprint-met={summary.met ? '1' : '0'}>
                    {summary.met ? t('sprintMet') : t('sprintNotMet')}
                  </div>
                  <div className="flex justify-end">
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => setOpen(false)}>{t('sprintCancel')}</button>
                  </div>
                </>
              )}
            </div>
          </div>,
          document.body,
        )}
    </div>
  )
}

