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
  // Контекст левой панели: текущая глава; если её нет — первая доступная глава (иначе персист).
  const leftPane: PaneRef | null =
    lift.left ?? (chapters[0] ? { kind: 'chapter', id: chapters[0].id } : null)
  const [pickerOpen, setPickerOpen] = useState(false)

  // Кнопка сплита в тулбаре редактора диспатчит событие — открываем пикер правой панели.
  useEffect(() => {
    const onOpen = () => setPickerOpen(true)
    window.addEventListener('wv-split-open', onOpen)
    return () => window.removeEventListener('wv-split-open', onOpen)
  }, [])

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
        onClose={() => lift.setRight(null)}
      />
    )
  }

  return (
    <>
      <SplitView
        bookId={bookId}
        renderPane={renderPane}
        picker={{ chapters, scenes, notes, characters }}
        pickerOpen={pickerOpen}
        onPickerOpenChange={setPickerOpen}
        leftRef={leftPane}
        onLeftChange={lift.setLeft}
        right={lift.right}
        onRightChange={lift.setRight}
      />
    </>
  )
}

