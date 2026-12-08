'use client'

import { useEffect, useState } from 'react'
import { ChevronDown, ChevronRight, Sparkles } from 'lucide-react'
import { CHANGELOG } from '@/lib/changelog'
import { useLang } from '@/lib/useLang'

const KEY = 'wv-seen-version'

function readSeen(): string | null {
  try {
    const ls = localStorage.getItem(KEY)
    if (ls) return ls
    const m = document.cookie.match(/(?:^|; )wv-seen-version=([^;]+)/)
    return m ? decodeURIComponent(m[1]) : null
  } catch {
    return null
  }
}

function writeSeen(v: string) {
  try {
    localStorage.setItem(KEY, v)
    document.cookie = `${KEY}=${encodeURIComponent(v)}; path=/; max-age=315360000; SameSite=Lax`
  } catch {
    /* ignore */
  }
}

export default function WhatsNewModal({ current }: { current: string }) {
  const { t, lang } = useLang()
  const [open, setOpen] = useState(false)
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const withNotes = CHANGELOG.filter((c) => (lang === 'ru' ? c.ru : c.en).length > 0)
  const entry = withNotes.find((c) => c.version === current) ?? withNotes[0] ?? null
  useEffect(() => {
    if (!entry) return
    if (readSeen() !== current) setOpen(true)
  }, [current, entry])
  if (!open || !entry) return null
  const notes = lang === 'ru' ? entry.ru : entry.en
  const older = withNotes.filter((c) => c.version !== entry.version)
  return (
    <div
      className="fixed inset-0 flex items-center justify-center p-6"
      style={{ background: 'rgba(20, 17, 14, 0.45)', zIndex: 380 }}
    >
      <div
        className="card p-6 w-full max-w-lg flex flex-col"
        style={{ maxHeight: '86vh' }}
      >
        <div className="flex items-center gap-2 flex-none">
          <Sparkles size={18} style={{ color: 'var(--gold)' }} />
          <span className="font-bold text-lg">{t('wnTitle', { v: entry.version })}</span>
        </div>
        <div
          className="mt-4 text-sm flex-1"
          style={{ minHeight: 0, overflowY: 'auto' }}
        >
          <ul className="space-y-2 list-disc pl-5">
            {notes.map((n, i) => (
              <li key={i}>{n}</li>
            ))}
          </ul>
          {older.length > 0 && (
            <div className="mt-5 pt-3" style={{ borderTop: '1px solid var(--line)' }}>
              {older.map((c) => {
                const isOpen = Boolean(expanded[c.version])
                const lines = lang === 'ru' ? c.ru : c.en
                return (
                  <div key={c.version} className="mb-1">
                    <button
                      type="button"
                      className="w-full flex items-center gap-2 py-1 text-left"
                      onClick={() => setExpanded((s) => ({ ...s, [c.version]: !s[c.version] }))}
                      aria-expanded={isOpen}
                      data-whatsnew-toggle={c.version}
                    >
                      {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                      <span className="font-bold" style={{ color: 'var(--gold)' }}>v{c.version}</span>
                      <span className="text-xs" style={{ color: 'var(--soft)' }}>{c.date}</span>
                    </button>
                    {isOpen && (
                      <ul className="list-disc pl-7 space-y-1 text-sm mb-2">
                        {lines.map((line, i) => (
                          <li key={i}>{line}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>
        <div className="flex justify-end flex-none" style={{ marginTop: 16 }}>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => {
              writeSeen(current)
              setOpen(false)
            }}
          >
            {t('wnOk')}
          </button>
        </div>
      </div>
    </div>
  )
}