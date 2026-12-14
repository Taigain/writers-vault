'use client'

import { useState } from 'react'
import { Columns2 } from 'lucide-react'
import SplitView from './SplitView'
import CharacterModal from './CharacterModal'
import { useLang } from '@/lib/useLang'
import type { PaneRef } from '@/lib/splitView'
import type { CharRow } from './characterTypes'

type Props = {
  bookId: string
  scenes: { id: string; name: string }[]
  notes: { id: string; name: string }[]
  characters: { id: string; name: string }[]
  fullCharacters: CharRow[]
  scenesContent: React.ReactNode
  notesContent: React.ReactNode
}

export default function SplitViewHost({
  bookId,
  scenes,
  notes,
  characters,
  fullCharacters,
  scenesContent,
  notesContent,
}: Props) {
  const { t } = useLang()
  const [pickerOpen, setPickerOpen] = useState(false)

  const renderPane = (ref: PaneRef): React.ReactNode => {
    if (ref.kind === 'scene') return scenesContent
    if (ref.kind === 'note') return notesContent
    const ch = fullCharacters.find((c) => c.id === ref.id) ?? null
    return (
      <CharacterModal bookId={bookId} character={ch} allCharacters={fullCharacters} onClose={() => {}} embedded />
    )
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <button type="button" className="btn btn-ghost btn-sm" title={t('splitOpen')} onClick={() => setPickerOpen((v) => !v)} data-split-open="1">
          <Columns2 size={14} /> {t('splitOpen')}
        </button>
      </div>
      <SplitView
        bookId={bookId}
        renderPane={renderPane}
        picker={{ scenes, notes, characters }}
        pickerOpen={pickerOpen}
        onPickerOpenChange={setPickerOpen}
      />
    </div>
  )
}

