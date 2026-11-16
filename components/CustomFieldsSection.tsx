'use client'

import { useEffect, useState } from 'react'
import { Plus } from 'lucide-react'
import { useLang } from '@/lib/useLang'
import { getCustomFieldDefs, getCustomFieldValues, saveCustomFieldValues, type CustomFieldRow } from '@/lib/actions'
import CustomFieldsDialog from './CustomFieldsDialog'

export default function CustomFieldsSection({
  characterId,
  bookId,
  open,
}: {
  characterId: string
  bookId: string
  open: boolean
}) {
  const { t } = useLang()
  const [rows, setRows] = useState<CustomFieldRow[]>([])
  const [saved, setSaved] = useState(false)
  const [busy, setBusy] = useState(false)
  const [dialog, setDialog] = useState(false)
  const [defs, setDefs] = useState<{ id: string; label: string; kind: string }[] | null>(null)

  const reload = async () => {
    const [v, d] = await Promise.all([getCustomFieldValues(characterId), getCustomFieldDefs(bookId)])
    setRows(v)
    setDefs(d.map((x) => ({ id: x.id, label: x.label, kind: x.kind })))
    return d
  }

  useEffect(() => {
    let alive = true
    void Promise.all([getCustomFieldValues(characterId), getCustomFieldDefs(bookId)]).then(([v, d]) => {
      if (!alive) return
      setRows(v)
      setDefs(d.map((x) => ({ id: x.id, label: x.label, kind: x.kind })))
    })
    return () => {
      alive = false
    }
  }, [characterId, bookId])

  const save = async () => {
    setBusy(true)
    const res = await saveCustomFieldValues(
      characterId,
      rows.map((r) => ({ fieldId: r.fieldId, value: r.value })),
    )
    setBusy(false)
    setSaved(res.ok || res.error === 'not_found')
  }

  if (!open) return null

  return (
    <div data-custom-fields-section="1">
      {rows.length === 0 && (
        <div className="text-sm mb-3" style={{ color: 'var(--soft)' }}>{t('cfEmpty')}</div>
      )}
      {rows.length > 0 && (
        <div className="space-y-3">
          {rows.map((r, i) => (
            <div className="charpage-field" key={r.fieldId}>
              <label>{r.label}</label>
              {r.kind === 'area' ? (
                <textarea
                  className="textarea text-sm"
                  rows={3}
                  value={r.value}
                  onChange={(e) => setRows((prev) => prev.map((x, k) => (k === i ? { ...x, value: e.target.value } : x)))}
                />
              ) : (
                <input
                  className="input"
                  type={r.kind === 'number' ? 'number' : 'text'}
                  value={r.value}
                  onChange={(e) => setRows((prev) => prev.map((x, k) => (k === i ? { ...x, value: e.target.value } : x)))}
                />
              )}
            </div>
          ))}
          <div className="flex items-center gap-2">
            <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={save}>
              {t('cfSave')}
            </button>
            {saved && <span className="text-xs" style={{ color: 'var(--soft)' }}>{t('cfSave')} ✓</span>}
          </div>
        </div>
      )}
      <button
        type="button"
        className="cr-tile cr-tile-new mt-3"
        data-cf-add-field="1"
        disabled={defs === null}
        style={defs === null ? { opacity: 0.5, cursor: 'default' } : undefined}
        onClick={() => {
          if (defs === null) return
          setDialog(true)
        }}
      >
        <Plus size={22} /> {t('cfAddField')}
      </button>
      {dialog && (
        <CustomFieldsDialog
          bookId={bookId}
          initial={defs ?? []}
          presetEmptyRow
          onClose={() => setDialog(false)}
          onApplied={async () => {
            await reload()
          }}
        />
      )}
    </div>
  )
}
