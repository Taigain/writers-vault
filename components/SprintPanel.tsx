'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useRouter } from 'next/navigation'
import { Timer, X } from 'lucide-react'
import { useLang } from '@/lib/useLang'
import { finishSprint } from '@/lib/actions'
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

const GOALS = [250, 500, 750] as const

type Phase = 'setup' | 'run' | 'summary'

type Props = {
  bookId: string
  /** Текущий счётчик слов книги (снапшот на старте). */
  currentWords: number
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
  const tickRef = useRef<number | null>(null)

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

  // Тик каждые 500 мс во время спринта.
  useEffect(() => {
    if (phase !== 'run') return
    tickRef.current = window.setInterval(() => setNow(Date.now()), 500)
    return () => {
      if (tickRef.current) window.clearInterval(tickRef.current)
      tickRef.current = null
    }
  }, [phase])

  const elapsedMs = phase === 'run' ? Math.max(0, now - startedAt) : 0
  const totalMs = effectiveMinutes * 60000
  const remainingMs = Math.max(0, totalMs - elapsedMs)
  const sprintWords = phase === 'run' ? sprintWordDelta(startWords, currentWords) : 0
  const wpm = paceWpm(sprintWords, elapsedMs)

  const begin = useCallback(() => {
    const t0 = Date.now()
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
    async (saveHistory: boolean) => {
      const endNow = Date.now()
      const words = sprintWordDelta(startWords, currentWords)
      const ms = Math.max(0, endNow - startedAt)
      const met = goalMet(words, effectiveGoal)
      const wpmVal = paceWpm(words, ms)
      clearSprintEpoch()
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

  // Автозавершение по нулю таймера: пишем историю (в микрозадаче, без setState в теле эффекта).
  useEffect(() => {
    if (phase !== 'run') return
    if (remainingMs > 0) return
    queueMicrotask(() => void finalize(true))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, remainingMs])

  // Панель монтируется один раз (остров книги) и открывается по событию от кнопок-триггеров
  // (тулбар редактора, тулбар глав, автозапуск из профиля через ?sprint=1).
  useEffect(() => {
    const onOpen = () => setOpen(true)
    window.addEventListener('wv-sprint-open', onOpen)
    // Восстановление идущего спринта (epoch в localStorage, пишет begin): после обновления/перезапуска
    // панель открывается и отсчёт продолжается; истёкший спринт показываем как сводку.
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

  if (!open) return null

  return (
    <>
      {createPortal(
        <div data-sprint-panel="1">
            <div className="fixed inset-0" style={{ background: 'rgba(20,17,14,.55)', zIndex: 600 }} onClick={() => setOpen(false)} />
            <div
              className="card p-5 flex flex-col gap-3"
              style={{
                position: 'fixed',
                top: '50%',
                left: '50%',
                transform: 'translate(-50%, -50%)',
                width: 380,
                maxWidth: '92vw',
                zIndex: 601,
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="font-bold flex items-center gap-2">
                  <Timer size={16} /> {t('sprintTitle')}
                </div>
                <button type="button" className="mini-btn" onClick={() => setOpen(false)} aria-label="close">
                  <X size={14} />
                </button>
              </div>

              {phase === 'setup' && (
                <>
                  <div>
                    <div className="text-xs font-bold mb-1">{t('sprintPresets')}</div>
                    <div className="flex gap-2 flex-wrap">
                      {SPRINT_PRESETS.map((p) => (
                        <button
                          key={p}
                          type="button"
                          className={`btn btn-ghost btn-sm ${effectiveMinutes === p && !customMin.trim() ? 'chip-btn-active' : ''}`}
                          onClick={() => {
                            setMinutes(p)
                            setCustomMin('')
                          }}
                          data-sprint-preset={p}
                        >
                          {p}
                        </button>
                      ))}
                      <input
                        className="input"
                        style={{ width: 90, height: 30 }}
                        placeholder={`${SPRINT_MIN}–${SPRINT_MAX}`}
                        value={customMin}
                        onChange={(e) => setCustomMin(e.target.value)}
                        title={t('sprintCustom')}
                        data-sprint-custom="1"
                      />
                    </div>
                  </div>
                  <div>
                    <div className="text-xs font-bold mb-1">{t('sprintGoal')}</div>
                    <div className="flex gap-2 flex-wrap">
                      {GOALS.map((g) => (
                        <button
                          key={g}
                          type="button"
                          className={`btn btn-ghost btn-sm ${effectiveGoal === g && !customGoal.trim() ? 'chip-btn-active' : ''}`}
                          onClick={() => {
                            setGoal(g)
                            setCustomGoal('')
                          }}
                          data-sprint-goal={g}
                        >
                          {g}
                        </button>
                      ))}
                      <input
                        className="input"
                        style={{ width: 90, height: 30 }}
                        placeholder={t('sprintGoal')}
                        value={customGoal}
                        onChange={(e) => setCustomGoal(e.target.value)}
                        data-sprint-custom-goal="1"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end gap-2">
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(false)}>
                      {t('sprintCancel')}
                    </button>
                    <button type="button" className="btn btn-primary btn-sm" onClick={begin} data-sprint-start="1">
                      {t('sprintStart')}
                    </button>
                  </div>
                </>
              )}

              {phase === 'run' && (
                <>
                  <div className="text-3xl font-bold text-center" data-sprint-countdown="1">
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
                      <div className="text-xs text-center" style={{ color: 'var(--soft)' }}>
                        {sprintWords} / {effectiveGoal}
                      </div>
                    </>
                  )}
                  <div className="flex justify-end gap-2">
                    <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => void finalize(false)} data-sprint-cancel="1">
                      {t('sprintCancel')}
                    </button>
                    <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => void finalize(true)} data-sprint-finish="1">
                      {t('sprintFinish')}
                    </button>
                  </div>
                </>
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
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => setOpen(false)}>
                      {t('sprintCancel')}
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>,
          document.body,
        )}
    </>
  )
}

