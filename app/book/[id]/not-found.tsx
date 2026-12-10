import Link from 'next/link'
import { BookX, ArrowLeft } from 'lucide-react'
import { getLang } from '@/lib/lang-server'
import { tr } from '@/lib/i18n'

/** Дружелюбный экран для отсутствующей книги вместо технической 404 Next. */
export default async function BookNotFound() {
  const lang = await getLang()
  return (
    <div className="flex items-center justify-center p-8" style={{ minHeight: '60vh' }} data-book-missing="1">
      <div className="card p-10 text-center flex flex-col items-center gap-4" style={{ maxWidth: 460 }}>
        <div
          className="flex items-center justify-center rounded-full"
          style={{ width: 56, height: 56, background: 'var(--soft-bg)', color: 'var(--soft)' }}
        >
          <BookX size={26} />
        </div>
        <div className="text-lg font-bold">{tr(lang, 'bookMissingTitle')}</div>
        <div className="text-sm" style={{ color: 'var(--soft)' }}>{tr(lang, 'bookMissingText')}</div>
        <Link href="/" className="btn btn-primary btn-sm" data-book-missing-back="1">
          <ArrowLeft size={14} /> {tr(lang, 'bookMissingBack')}
        </Link>
      </div>
    </div>
  )
}
