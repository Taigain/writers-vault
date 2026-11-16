'use client'

import { useState } from 'react'
import { createPortal } from 'react-dom'
import { ArrowDown, ArrowUp, Plus, Trash2, X } from 'lucide-react'
import { useLang } from '@/lib/useLang'
import { setCustomFieldDefs } from '@/lib/actions'

type Draft = { id: string | null; label: string; kind: string }

export default function CustomFieldsDialog({
  bookId,
  initial,
  presetEmptyRow,
  onClose,
  onApplied,
}: {
  bookId: string
  initial: { id: string; label: string; kind: string }[]
  presetEmptyRow?: boolean
  onClose: () => void
  onApplied: () => void
}) {
  const { t } = useLang()
  const [rows, setRows] = useState<Draft[]>(() => [
    ...initial.map((d) => ({ id: d.id, label: d.label, kind: d.kind })),
    ...(presetEmptyRow ? [{ id: null, label: '', kind: 'text' } as Draft] : []),
  ])
  const [busy, setBusy] = useState(false)

  const move = (i: number, dir: -1 | 1) => {
    const to = i + dir
    if (to < 0 || to >= rows.length) return
    setRows((prev) => {
      const next = [...prev]
      const [cur] = next.splice(i, 1)
      next.splice(to, 0, cur)
      return next
    })
  }

  const save = async () => {
    setBusy(true)
    const res = await setCustomFieldDefs(bookId, rows.map((r) => ({ id: r.id, label: r.label, kind: r.kind })))
    setBusy(false)
    if (res.ok) {
      onApplied()
      onClose()
    }
  }

  return createPortal(
    <div
      className="fixed inset-0 flex items-center justify-center p-6"
      style={{ background: 'rgba(20, 17, 14, 0.45)', zIndex: 360 }}
      onClick={onClose}
    >
      <div
        className="card p-5 w-full max-w-xl space-y-3"
        style={{ maxHeight: '86vh', overflowY: 'auto' }}
        onClick={(e) => e.stopPropagation()}
        data-custom-fields-dialog="1"
      >
        <div className="flex items-center justify-between">
          <span className="font-bold text-lg">{t('cfManage')}</span>
          <button type="button" className="mini-btn" onClick={onClose}>
            <X size={14} />
          </button>
        </div>
        <div className="space-y-2">
          {rows.map((r, i) => (
            <div key={`${r.id ?? 'new'}-${i}`} className="flex flex-wrap items-center gap-1.5">
              <input
                className="input flex-1 min-w-[10rem]"
                value={r.label}
                placeholder={t('cfLabel')}
                autoFocus={Boolean(presetEmptyRow) && !r.id && !r.label}
                onChange={(e) => setRows((prev) => prev.map((x, k) => (k === i ? { ...x, label: e.target.value } : x)))}
              />
              <select
                className="input w-auto"
                value={r.kind}
                onChange={(e) => setRows((prev) => prev.map((x, k) => (k === i ? { ...x, kind: e.target.value } : x)))}
              >
                <option value="text">{t('cfKindText')}</option>
                <option value="area">{t('cfKindArea')}</option>
                <option value="number">{t('cfKindNum')}</option>
              </select>
              <button type="button" className="mini-btn" title={t('cfUp')} onClick={() => move(i, -1)}>
                <ArrowUp size={13} />
              </button>
              <button type="button" className="mini-btn" title={t('cfDown')} onClick={() => move(i, 1)}>
                <ArrowDown size={13} />
              </button>
              <button
                type="button"
                className="mini-btn"
                title={t('cfDel')}
                onClick={() => setRows((prev) => prev.filter((_, k) => k !== i))}
              >
                <Trash2 size={13} />
              </button>
            </div>
          ))}
        </div>
        <div className="text-xs" style={{ color: 'var(--soft)' }}>{t('cfDelWarn')}</div>
        <div className="flex flex-wrap justify-between gap-2">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => setRows((prev) => [...prev, { id: null, label: '', kind: 'text' }])}
          >
            <Plus size={13} /> {t('cfAdd')}
          </button>
          <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={save}>
            {t('cfSave')}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
