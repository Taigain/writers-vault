'use client'

import { useEffect, useState } from 'react'
import { Target, ChevronDown, ChevronUp } from 'lucide-react'
import { useLang } from '@/lib/useLang'
import { usePremium } from './LicenseProvider'
import { getWritingStats, setBookGoals } from '@/lib/actions'

type Stat = { day: string; words: number; chars: number; chapters: number }
type Data = {
  stats: Stat[]
  goals: { metric: string; daily: number; weekly: number; monthly: number }
  progress: { day: number; week: number; month: number }
}

const WEEKS = 26
const CELL = 16
const GAP = 3

export const HM_LEVELS = [
  'var(--hm-empty)',
  'rgba(201,162,79,0.30)',
  'rgba(201,162,79,0.50)',
  'rgba(201,162,79,0.75)',
  'rgba(201,162,79,0.95)',
]

const isoDay = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

const metricOf = (metric: string, s: Stat): number =>
  metric === 'chars' ? s.chars : metric === 'chapters' ? s.chapters : s.words

function heatLevel(value: number, daily: number, max: number): 0 | 1 | 2 | 3 | 4 {
  if (!Number.isFinite(value) || value <= 0) return 0
  if (daily > 0) {
    const r = value / daily
    if (r >= 1.5) return 4
    if (r >= 1) return 3
    if (r >= 0.5) return 2
    return 1
  }
  if (!Number.isFinite(max) || max <= 0) return 0
  const q = value / max
  if (q >= 0.75) return 4
  if (q >= 0.5) return 3
  if (q >= 0.25) return 2
  return 1
}

export default function GoalsCard({ bookId }: { bookId: string }) {
  const { t } = useLang()
  const { unlocked } = usePremium('goals')
  const [open, setOpen] = useState(true)
  const [data, setData] = useState<Data | null>(null)
  const [metric, setMetric] = useState('words')
  const [period, setPeriod] = useState<'day' | 'week' | 'month'>('day')
  const [value, setValue] = useState(0)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!unlocked) return
    void getWritingStats(bookId).then((d) => {
      setData(d)
      setMetric(d.goals.metric)
      setValue(d.goals.daily)
    })
  }, [bookId, unlocked])

  if (!unlocked) return null

  const reload = async () => {
    const d = await getWritingStats(bookId)
    setData(d)
    setMetric(d.goals.metric)
    setValue(period === 'day' ? d.goals.daily : period === 'week' ? d.goals.weekly : d.goals.monthly)
  }

  const switchPeriod = (p: 'day' | 'week' | 'month') => {
    setPeriod(p)
    setValue(p === 'day' ? data?.goals.daily ?? 0 : p === 'week' ? data?.goals.weekly ?? 0 : data?.goals.monthly ?? 0)
  }

  const save = async () => {
    setBusy(true)
    const daily = period === 'day' ? value : data?.goals.daily ?? 0
    const weekly = period === 'week' ? value : data?.goals.weekly ?? 0
    const monthly = period === 'month' ? value : data?.goals.monthly ?? 0
    await setBookGoals(bookId, metric, daily, weekly, monthly)
    await reload()
    setBusy(false)
  }

  const today = new Date()
  const monday = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7))
  const start = new Date(monday)
  start.setDate(start.getDate() - (WEEKS - 1) * 7)
  const byDay = new Map((data?.stats ?? []).map((s) => [s.day, s]))
  const maxValue = (data?.stats ?? []).reduce((a, s) => Math.max(a, metricOf(metric, s)), 0)
  const heatGoal = metric === data?.goals.metric ? data?.goals.daily ?? 0 : 0

  const cells: { day: string; value: number }[] = []
  for (let w = 0; w < WEEKS; w++) {
    for (let d = 0; d < 7; d++) {
      const date = new Date(start)
      date.setDate(start.getDate() + w * 7 + d)
      const key = isoDay(date)
      const row = byDay.get(key)
      cells.push({ day: key, value: row ? metricOf(metric, row) : 0 })
    }
  }
  const columns: typeof cells[] = []
  for (let w = 0; w < WEEKS; w++) columns.push(cells.slice(w * 7, w * 7 + 7))

  const tiles: { label: string; done: number; goal: number }[] = [
    { label: t('glToday'), done: data?.progress.day ?? 0, goal: data?.goals.daily ?? 0 },
    { label: t('glWeek'), done: data?.progress.week ?? 0, goal: data?.goals.weekly ?? 0 },
    { label: t('glMonth'), done: data?.progress.month ?? 0, goal: data?.goals.monthly ?? 0 },
  ]
  const todayChip = tiles[0]


  return (
    <div className="card p-4 mt-4" data-goals-card="1">
      <button
        type="button"
        className="flex items-center gap-2 w-full text-left"
        onClick={() => setOpen(!open)}
      >
        <Target size={16} style={{ color: 'var(--gold)' }} />
        <span className="font-semibold">{t('glTitle')}</span>
        <span className="flex-1" />
        <span className="chip">
          {t('glToday')} {todayChip.done} / {todayChip.goal > 0 ? todayChip.goal : '—'}
        </span>
        {open ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
      </button>
      {open && (
        <div className="goals-grid">
          <div className="space-y-2">
            <div className="text-xs" style={{ color: 'var(--soft)' }}>{t('glHeatHint')}</div>
            <div className="flex" style={{ gap: GAP }}>
              {columns.map((col, ci) => (
                <div key={ci} className="flex flex-col" style={{ gap: GAP }}>
                  {col.map((c) => {
                    const lvl = heatLevel(c.value, heatGoal, maxValue)
                    return (
                      <div
                        key={c.day}
                        title={c.day + ': ' + c.value}
                        style={{ width: CELL, height: CELL, borderRadius: 3, background: HM_LEVELS[lvl] }}
                      />
                    )
                  })}
                </div>
              ))}
            </div>
            <div className="flex items-center gap-1 text-xs" style={{ color: 'var(--soft)' }}>
              <span>—</span>
              {HM_LEVELS.slice(1).map((bg) => (
                <span key={bg} style={{ width: 10, height: 10, borderRadius: 2, background: bg }} />
              ))}
              <span>+</span>
            </div>
            {metric === 'chapters' && (
              <div className="text-xs" style={{ color: 'var(--soft)' }}>{t('glChaptersHint')}</div>
            )}
          </div>
          <div className="space-y-3">
            <div className="goals-tiles">
              {tiles.map((tile) => {
                const pct = tile.goal > 0 ? Math.min(100, Math.round((tile.done / tile.goal) * 100)) : 0
                return (
                  <div key={tile.label} className="card p-2" style={{ background: 'var(--soft-bg)' }}>
                    <div className="font-bold" style={{ fontSize: 16 }}>
                      {tile.done} / {tile.goal > 0 ? tile.goal : '—'}
                    </div>
                    <div className="text-xs mb-1" style={{ color: 'var(--soft)' }}>{tile.label}</div>
                    <div style={{ background: 'var(--line)', borderRadius: 4, height: 4 }}>
                      <div style={{ width: pct + '%', height: 4, borderRadius: 4, background: 'var(--gold)' }} />
                    </div>
                  </div>
                )
              })}
            </div>
            <div className="flex flex-wrap items-end gap-2">
              <label className="flex flex-col gap-1 text-xs" style={{ color: 'var(--soft)' }}>
                {t('glMetric')}
                <select className="input w-auto" value={metric} onChange={(e) => setMetric(e.target.value)}>
                  <option value="words">{t('glWords')}</option>
                  <option value="chars">{t('glChars')}</option>
                  <option value="chapters">{t('glChapters')}</option>
                </select>
              </label>
              <label className="flex flex-col gap-1 text-xs" style={{ color: 'var(--soft)' }}>
                {t('glPeriod')}
                <select
                  className="input w-auto"
                  value={period}
                  onChange={(e) => switchPeriod(e.target.value as 'day' | 'week' | 'month')}
                >
                  <option value="day">{t('glToday')}</option>
                  <option value="week">{t('glWeek')}</option>
                  <option value="month">{t('glMonth')}</option>
                </select>
              </label>
              <label className="flex flex-col gap-1 text-xs" style={{ color: 'var(--soft)' }}>
                {t('glValue')}
                <input
                  className="input w-auto"
                  type="number"
                  min={0}
                  max={1000000}
                  value={value}
                  onChange={(e) => setValue(Number(e.target.value))}
                />
              </label>
              <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => void save()}>
                {t('glSave')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

