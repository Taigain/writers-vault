'use client'

import Link from 'next/link'
import { XCircle } from 'lucide-react'
import { useLang } from '@/lib/useLang'

export default function PaymentFailPage() {
  const { t } = useLang()
  return (
    <div className="page-wrap mx-auto px-8 py-16 max-w-xl">
      <div className="card p-8 space-y-4 text-center" data-payment-fail="1">
        <XCircle size={28} className="mx-auto" style={{ color: '#8c3a2b' }} />
        <div className="font-semibold">{t('payFailTitle')}</div>
        <div className="text-sm" style={{ color: 'var(--soft)' }}>{t('payFailHint')}</div>
        <div className="flex flex-wrap justify-center gap-2">
          <Link className="btn btn-primary btn-sm inline-flex" href="/settings">
            {t('payRetry')}
          </Link>
          <Link className="btn btn-ghost btn-sm inline-flex" href="/offer">
            {t('licOfferLink')}
          </Link>
        </div>
      </div>
    </div>
  )
}
