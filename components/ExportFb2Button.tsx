'use client'

import { FileDown } from 'lucide-react'
import { useLang } from '@/lib/useLang'

export default function ExportFb2Button({ bookId }: { bookId: string }) {
  const { t } = useLang()
  return (
    <button
      type="button"
      className="btn btn-ghost btn-sm"
      onClick={() => {
        window.location.href = `/api/export-fb2/${bookId}`
      }}
    >
      <FileDown size={14} /> {t('exFb2')}
    </button>
  )
}
