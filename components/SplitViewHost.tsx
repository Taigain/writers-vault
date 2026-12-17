'use client'

import { useEffect, useState } from 'react'
import SplitView from './SplitView'
import CharacterPane from './CharacterPane'
import ChapterEditor from './ChapterEditor'
import { ScenePane } from './SceneSection'
import { NotePane } from './NotesSection'
import type { PaneRef } from '@/lib/splitView'
import type { SplitLift } from './SplitViewContext'
import { useSplitLift } from './SplitViewContext'
import type { CharRow } from './characterTypes'
import type { SceneRow, NoteRow } from '@/lib/actions'
import type { DictMap } from '@/lib/dict'

type Props = {
  bookId: string
  /** Текущий контент активной вкладки (левая колонка; сжимается при активном сплите). */
  children: React.ReactNode
  /** Заголовок левой колонки (имя вкладки) — для компактных табов. */
  leftLabel?: string
  chapters: { id: string; name: string }[]
  scenes: { id: string; name: string }[]
  notes: { id: string; name: string }[]
  characters: { id: string; name: string }[]
  fullCharacters: CharRow[]
  fullChapters: { id: string; title: string; content: string }[]
  fullScenes: SceneRow[]
  fullNotes: NoteRow[]
  actNames: string[]
  dict?: DictMap
  analysisEntities?: { id: string; type: 'character' | 'location'; name: string; aliases: string[] }[]
  characterOptions: { id: string; name: string }[]
}

export default function SplitViewHost({
  bookId,
  children,
  leftLabel,
  chapters,
  scenes,
  notes,
  characters,
  fullCharacters,
  fullChapters,
  fullScenes,
  fullNotes,
  actNames,
  dict,
  analysisEntities,
  characterOptions,
}: Props) {
  const lift: SplitLift = useSplitLift()
  const [pickerOpen, setPickerOpen] = useState(false)

  // Кнопка сплита в тулбаре редактора диспатчит событие — тогглит active (открытие → right=null, колонка «+»).
  useEffect(() => {
    const onOpen = () => lift.toggleSplit()
    window.addEventListener('wv-split-open', onOpen)
    return () => window.removeEventListener('wv-split-open', onOpen)
  }, [lift])

  const renderPane = (ref: PaneRef): React.ReactNode => {
    if (ref.kind === 'chapter') {
      const ch = fullChapters.find((c) => c.id === ref.id)
      if (!ch) return null
      return (
        <ChapterEditor
          key={'split-ch-' + ch.id}
          id={ch.id}
          title={ch.title}
          content={ch.content}
          autoOpen
          actNames={actNames}
          actName={null}
          bookId={bookId}
          dict={dict}
          analysisEntities={analysisEntities}
          paneMode
        />
      )
    }
    if (ref.kind === 'scene') {
      const sc = fullScenes.find((s) => s.id === ref.id)
      if (!sc) return null
      return <ScenePane key={'split-sc-' + sc.id} bookId={bookId} scene={sc} characters={characterOptions} dict={dict} />
    }
    if (ref.kind === 'note') {
      const n = fullNotes.find((x) => x.id === ref.id)
      if (!n) return null
      return (
        <div key={'split-nt-' + n.id} className="p-3">
          <NotePane note={n} />
        </div>
      )
    }
    const ch = fullCharacters.find((c) => c.id === ref.id) ?? null
    return (
      <CharacterPane
        key={'split-chr-' + ref.id}
        bookId={bookId}
        character={ch}
        allCharacters={fullCharacters}
        onClose={() => lift.toggleSplit()}
      />
    )
  }

  return (
    <SplitView
      bookId={bookId}
      leftLabel={leftLabel}
      renderPane={renderPane}
      picker={{ chapters, scenes, notes, characters }}
      pickerOpen={pickerOpen}
      onPickerOpenChange={setPickerOpen}
      activeProp={lift.active}
      onActiveChange={lift.setActive}
      right={lift.right}
      onRightChange={lift.setRight}
    >
      {children}
    </SplitView>
  )
}

