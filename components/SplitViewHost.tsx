'use client'

import SplitView from './SplitView'
import type { PaneRef } from '@/lib/splitView'

type Props = {
  bookId: string
  scenes: { id: string; name: string }[]
  notes: { id: string; name: string }[]
  characters: { id: string; name: string }[]
  scenesContent: React.ReactNode
  notesContent: React.ReactNode
}

/**
 * Хост split view в рабочей области книги: связывает SplitView с готовыми секциями
 * сцен и заметок. Карточка персонажа в v1 не рендерится в панели (нужен полный CharRow).
 */
export default function SplitViewHost({ bookId, scenes, notes, characters, scenesContent, notesContent }: Props) {
  const renderPane = (ref: PaneRef): React.ReactNode => {
    if (ref.kind === 'scene') return scenesContent
    if (ref.kind === 'note') return notesContent
    return null
  }
  return (
    <SplitView
      bookId={bookId}
      renderPane={renderPane}
      picker={{ scenes, notes, characters }}
    />
  )
}
