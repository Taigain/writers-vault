import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Save, Plus, MapPin, Globe2, BookOpen, Feather, Users, Type, ChevronRight } from 'lucide-react'
import WorldSection from '@/components/WorldSection'
import TimelineSection from '@/components/TimelineSection'
import GraphCloud from '@/components/GraphCloud'
import BookPassport from '@/components/BookPassport'
import ChapterEditor from '@/components/ChapterEditor'
import TextAnalysisPanel from '@/components/TextAnalysisPanel'
import SplitViewHost from '@/components/SplitViewHost'
import { SplitViewProvider } from '@/components/SplitViewContext'
import DeleteButton from '@/components/DeleteButton'
import ExportButton from '@/components/ExportButton'
import ExportMdButton from '@/components/ExportMdButton'
import ExportFb2Button from '@/components/ExportFb2Button'
import ChapterSearch from '@/components/ChapterSearch'
import ActBar from '@/components/ActBar'
import ZoomImage from '@/components/ZoomImage'
import ImageAttach from '@/components/ImageAttach'
import NotesSection from '@/components/NotesSection'
import StorylineSection from '@/components/StorylineSection'
import DictSection from '@/components/DictSection'
import SceneSection from '@/components/SceneSection'
import ImportDocxButton from '@/components/ImportDocxButton'
import ImportFb2Button from '@/components/ImportFb2Button'
import ReadMode from '@/components/ReadMode'
import { ROLES } from '@/lib/roles'
import { getLang } from '@/lib/lang-server'
import { tr, type StrKey } from '@/lib/i18n'
import { buildDictMap } from '@/lib/dict'
import BookStats from '@/components/BookStats'
import GoalsCard from '@/components/GoalsCard'
import {
  getBook,
  getSeriesList,
  getChapters,
  createChapter,
  getCharacters,
  createCharacter,
  getLocations,
  getWorldMap,
  saveLocation,
  createLocation,
  removeLocationImage,
  deleteLocation,
  deleteBook,
  getTimeline,
  getLoreEntries,
  getGraphData,
  getBookBlocks,
  getNotes,
  getStorylines,
  getBookBeats,
  getDict,
  getDictUsage,
  importChaptersFromDocx,
  importChaptersFromFb2,
  getScenes,
  getAnalysisIgnored,
  getDismissedSuggestions,
  readImageField,
} from '@/lib/actions'
import CharactersRegistry from '@/components/CharactersRegistry'
import { getCharacterRelations } from '@/lib/actions'
import SnapshotsButton from '@/components/SnapshotsButton'
import SprintPanel from '@/components/SprintPanel'
import SprintAutoOpen from '@/components/SprintAutoOpen'
import SprintTriggerButton from '@/components/SprintTriggerButton'
import CloudUploadButton from '@/components/CloudUploadButton'

const words = (t: string) => (t.trim() ? t.trim().split(/\s+/).length : 0)
const VIEWS = ['chapters', 'characters', 'world', 'locations', 'timeline', 'graph', 'notes', 'plot', 'dict', 'scenes']
const VIEW_LABEL_KEY: Record<string, StrKey> = {
  chapters: 'secChapters',
  characters: 'secCharacters',
  world: 'secWorld',
  locations: 'secLocations',
  timeline: 'secTimeline',
  graph: 'secGraph',
  notes: 'secNotes',
  plot: 'secPlot',
  dict: 'secDict',
  scenes: 'secScenes',
}

export default async function BookPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ tab?: string; ch?: string; q?: string; pos?: string; scene?: string; sprint?: string }>
}) {
  const { id } = await params
  const { tab, ch: chParam, q, pos, scene, sprint } = await searchParams
  const view = tab && VIEWS.includes(tab) ? tab : 'passport'
  const lang = await getLang()
  const book = await getBook(id)
  if (!book) notFound()
  const seriesList = await getSeriesList()
  const [chapters, characters, locations, timeline, lore, graph] = await Promise.all([
    getChapters(id),
    getCharacters(id),
    getLocations(id),
    getTimeline(id),
    getLoreEntries(id),
    getGraphData(id),
  ])
  const notes = await getNotes(id)
  const worldMapData = await getWorldMap(id)
  const lines = await getStorylines(id)
  const allBeats = await getBookBeats(id)
  const dictRows = await getDict(id)
  const dictUsage = await getDictUsage(id)
  const scenes = await getScenes(id)
  const analysisIgnored = await getAnalysisIgnored(id)
  const analysisDismissed = await getDismissedSuggestions(id)
  const splitForms = (raw: unknown): string[] =>
    raw ? String(raw).split(',').map((a) => a.trim()).filter(Boolean) : []
  const analysisEntities = [
    ...characters.map((c) => {
      const cf = c as { aliases?: string; nameForms?: string; nicknames?: string }
      return {
        id: c.id,
        type: 'character' as const,
        name: c.name,
        aliases: [...splitForms(cf.aliases), ...splitForms(cf.nameForms), ...splitForms(cf.nicknames)],
      }
    }),
    ...locations.map((l) => ({ id: l.id, type: 'location' as const, name: l.name, aliases: [] as string[] })),
  ]
  const dictMap = buildDictMap(dictRows)
  const chapterOptions = chapters.map((c) => ({ id: c.id, title: c.title }))
  const characterOptions = characters.map((c) => ({ id: c.id, name: c.name }))
  const totalWords = chapters.reduce((s, c) => s + words(c.title) + words(c.content), 0)
  const totalChars = chapters.reduce((s, c) => s + c.title.length + c.content.length, 0)
  const actNames: string[] = []
  for (const c of chapters) {
    if (c.actName && !actNames.includes(c.actName)) actNames.push(c.actName)
  }
  const blocks = await getBookBlocks(id)

  const importChaptersAction = async (fd: FormData) => {
    'use server'
    return importChaptersFromDocx(id, fd)
  }

  const importFb2Action = async (fd: FormData) => {
    'use server'
    return importChaptersFromFb2(id, fd)
  }

  /* ---------- ГЛАВЫ ---------- */
  const chaptersSection = (
    <div className="space-y-6">
      <ChapterSearch bookId={id} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          <span className="chip">
            <Feather size={12} /> {tr(lang, 'pgTotalsWords')}: {totalWords.toLocaleString('ru-RU')}
          </span>
          <span className="chip">
            <Type size={12} /> {tr(lang, 'pgTotalsChars')}: {totalChars.toLocaleString('ru-RU')}
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          <ReadMode bookId={id} bookTitle={book.title} dict={dictMap} />
          <span data-onb-export="1" className="contents">
            <ExportButton bookId={id} baseName={book.title} />
          </span>
          <ExportMdButton bookId={id} />
          <ExportFb2Button bookId={id} />
          <SnapshotsButton bookId={id} />
          <span className="contents" data-sprint-trigger="chapters">
            <SprintTriggerButton label={tr(lang, 'sprintOpen')} />
          </span>
          <ImportDocxButton label={tr(lang, 'chImportDocx')} onFile={importChaptersAction} />
          <ImportFb2Button label={tr(lang, 'imFb2')} onFile={importFb2Action} />
          <form
            action={async () => {
              'use server'
              await createChapter(id, chapters.length + 1)
            }}
          >
            <button className="btn btn-primary btn-sm">
              <Plus size={14} /> {tr(lang, 'pgAddChapter')}
            </button>
          </form>
        </div>
      </div>
      <TextAnalysisPanel
        bookId={id}
        content={chapters.map((c) => c.content).join('\n\n')}
        entities={analysisEntities}
        ignored={analysisIgnored}
        dismissed={analysisDismissed}
        characters={characters.map((c) => ({ id: c.id, name: c.name }))}
      />
      {chapters.length === 0 && (
        <div className="card p-10 text-center text-sm" style={{ color: 'var(--soft)' }}>
          {tr(lang, 'pgChaptersEmpty')}
        </div>
      )}
      <div className="space-y-6">
        {blocks.map((b, bi) =>
          b.kind === 'chapter' ? (
            <div key={'c' + b.ch.id}>
              <ChapterEditor
                id={b.ch.id}
                title={b.ch.title}
                content={b.ch.content}
                autoOpen={chParam === b.ch.id}
                highlight={chParam === b.ch.id ? q : undefined}
                focusPos={chParam === b.ch.id && pos !== undefined ? Number(pos) : undefined}
                actNames={actNames}
                actName={b.ch.actName}
                bookId={id}
                blockIndex={bi}
                blockTotal={blocks.length}
                dict={dictMap}
                analysisEntities={analysisEntities}
              />
            </div>
          ) : (
            <section key={'a' + b.name}>
              <ActBar bookId={id} name={b.name} blockIndex={bi} blockTotal={blocks.length} />
              <div className="space-y-4 mt-3">
                {b.chs.map((ch, ci) => (
                  <ChapterEditor
                    key={ch.id}
                    id={ch.id}
                    title={ch.title}
                    content={ch.content}
                    autoOpen={chParam === ch.id}
                    highlight={chParam === ch.id ? q : undefined}
                    focusPos={chParam === ch.id && pos !== undefined ? Number(pos) : undefined}
                    actNames={actNames}
                    actName={ch.actName}
                    bookId={id}
                    actIndex={ci}
                    actTotal={b.chs.length}
                    dict={dictMap}
                  />
                ))}
              </div>
            </section>
          ),
        )}
      </div>
      <form
        action={async () => {
          'use server'
          await createChapter(id, chapters.length + 1)
        }}
        className="flex justify-center pt-2"
      >
        <button className="btn btn-ghost btn-sm">
          <Plus size={14} /> {tr(lang, 'pgAddChapter')}
        </button>
      </form>
    </div>
  )

  /* ---------- ПЕРСОНАЖИ ---------- */
const charactersSection = (
  <CharactersRegistry
    bookId={id}
    characters={characters}
    relations={await getCharacterRelations(id)}
    boardHeight={book.boardH}
  />
)

  /* ---------- МИР ---------- */
  const worldSection = (
    <section>
      <WorldSection
        bookId={id}
        bookName={book?.title ?? ''}
        entries={lore}
        locations={locations}
        mapData={worldMapData}
      />
    </section>
  )

  /* ---------- ЛОКАЦИИ ---------- */
  const locationsSection = (
    <div>
      <form
        action={async (fd: FormData) => {
          'use server'
          await createLocation(id, fd.get('name') as string)
        }}
        className="card p-4 mb-5 create-row-2"
      >
        <input name="name" required placeholder={tr(lang, 'pgLocNamePh')} className="input" />
        <button className="btn btn-primary btn-sm">
          <Plus size={14} /> {tr(lang, 'pgAdd')}
        </button>
      </form>
      {locations.length === 0 && (
        <div className="card p-10 text-center text-sm" style={{ color: 'var(--soft)' }}>
          {tr(lang, 'pgLocsEmpty')}
        </div>
      )}
        <div className="masonry">
        {locations.map((loc) => (
          <details key={loc.id} className="acc" id={`loc-${loc.id}`}>
            <summary className="acc-head">
              <ChevronRight size={18} className="acc-chev" />
              <span className="w-8 h-8 rounded-lg bg-[#f1e9db] text-[#7a5c22] flex items-center justify-center shrink-0">
                <MapPin size={16} />
              </span>
              <span className="acc-title">{loc.name}</span>
            </summary>
            <div className="acc-body">
              {loc.imageBase64 && (
                <div className="loc-img mt-4 mb-3">
                  <ZoomImage src={loc.imageBase64} name={loc.name} />
                </div>
              )}
              <form
                action={async (fd: FormData) => {
                  'use server'
                  await saveLocation(loc.id, fd)
                }}
                className="space-y-3 pt-2"
              >
                <input name="name" defaultValue={loc.name} className="input font-semibold" />
                <textarea
                  name="desc"
                  defaultValue={loc.desc}
                  rows={3}
                  className="textarea text-sm"
                  placeholder={tr(lang, 'pgLocDescPh')}
                />
                {loc.mentions.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {loc.mentions.map((m) => (
                      <span key={m.id} className="chip chip-mention">{m.chapter.title}</span>
                    ))}
                  </div>
                )}
                <ImageAttach
                  name="image"
                  value={loc.imageBase64}
                  maxDim={1400}
                  labelAttach={tr(lang, 'pgLocImgAttach')}
                  labelReplace={tr(lang, 'pgLocImgReplace')}
                  labelRemove={tr(lang, 'pgLocImgRemove')}
                  showPreview={false}
                />
                <div className="flex justify-end">
                  <button type="submit" className="btn btn-primary btn-sm">
                    <Save size={13} /> {tr(lang, 'pgLocSave')}
                  </button>
                </div>
              </form>
              <div className="flex flex-wrap justify-between gap-2 mt-2">
                <DeleteButton
                  onConfirm={async () => {
                    'use server'
                    await deleteLocation(loc.id)
                  }}
                  label={tr(lang, 'pgLocDelete')}
                  confirmText={tr(lang, 'pgLocDeleteConfirm', { name: loc.name })}
                />
              </div>
            </div>
          </details>
        ))}
      </div>
    </div>
  )

  /* ---------- ТАЙМЛАЙН ---------- */
  const timelineSection = (
    <TimelineSection bookId={id} events={timeline} chapters={chapterOptions} characters={characterOptions} />
  )

  /* ---------- СВЯЗИ ---------- */
  const graphSection = <GraphCloud data={graph} />

  /* ---------- ЗАМЕТКИ ---------- */
  const notesSection = <NotesSection bookId={id} notes={notes} />

  /* ---------- СЮЖЕТ ---------- */
  const plotSection = (
    <StorylineSection
      bookId={id}
      lines={lines}
      chapters={chapters.map((c) => ({ id: c.id, title: c.title, order: c.order }))}
      events={timeline.map((ev) => ({
        id: ev.id,
        label: ev.description,
        bookYear: ev.bookYear,
        bookDay: ev.bookDay,
      }))}
      characters={characters.map((c) => ({ id: c.id, name: c.name }))}
      allBeats={allBeats}
    />
  )

  /* ---------- СЛОВАРЬ ---------- */
  const dictSection = <DictSection bookId={id} entries={dictRows} usage={dictUsage} />

  /* ---------- СЦЕНЫ ---------- */
  const scenesSection = (
    <SceneSection bookId={id} scenes={scenes} characters={characterOptions} focusScene={scene ?? null} dict={dictMap} />
  )

  /* ---------- СБОРКА ---------- */
  return (
    <div className="page-wrap mx-auto px-8 py-8 anim-fade">
      {view === 'passport' ? (
        <>
          <Link
            href="/"
            className="text-xs hover:underline inline-block mb-3"
            style={{ color: 'var(--soft)' }}
          >
            {tr(lang, 'pgBack')}
          </Link>
          <BookPassport
            id={book.id}
            title={book.title}
            coverBase64={book.coverBase64}
            annotation={book.annotation}
            synopsis={book.synopsis}
            series={seriesList}
            seriesId={book.seriesId}
            status={book.status}
            exportTitle={book.exportTitle}
            exportAnnotation={book.exportAnnotation}
            exportSynopsis={book.exportSynopsis}
            authorName={book.authorName}
            exportAuthor={book.exportAuthor}
          />
          <BookStats
            chapters={chapters.map((c) => ({ id: c.id, title: c.title, content: c.content }))}
            characters={characters.map((c) => ({ id: c.id, name: c.name }))}
            locations={locations.map((l) => ({ id: l.id, name: l.name }))}
            lore={lore.map((l) => ({ id: l.id, text: l.text }))}
            totalWords={totalWords}
            totalChars={totalChars}
          />
          <GoalsCard bookId={id} />
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            <DeleteButton
              onConfirm={async () => {
                'use server'
                await deleteBook(book.id)
              }}
              label={tr(lang, 'pgDeleteBook')}
              confirmText={tr(lang, 'pgDeleteBookConfirm')}
              thenGo="/"
            />
            <div className="flex flex-wrap items-center gap-2">
              <CloudUploadButton bookId={id} cloudBackup={!!book.cloudBackup} />
              <ExportButton bookId={id} baseName={book.title} primary />
            </div>
          </div>
        </>
      ) : (
        <>
          <div
            className="flex items-center justify-between gap-2 flex-wrap mb-4"
            data-book-header="1"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-bold text-lg truncate" data-book-header-title="1">{book.title}</span>
              <span className="chip" data-book-header-words="1">
                <Feather size={12} /> {totalWords.toLocaleString('ru-RU')}
              </span>
            </div>
            <span className="contents" data-sprint-trigger="book-header">
              <SprintTriggerButton label={tr(lang, 'sprintOpen')} />
            </span>
          </div>
          <SplitViewProvider currentChapterId={chParam ?? null}>
            <SplitViewHost
              bookId={id}
              leftLabel={tr(lang, VIEW_LABEL_KEY[view] ?? 'secChapters')}
              chapters={chapterOptions.map((c) => ({ id: c.id, name: c.title }))}
              scenes={scenes.map((s) => ({ id: s.id, name: s.title }))}
              notes={notes.map((n) => ({ id: n.id, name: n.title }))}
              characters={characterOptions}
              fullCharacters={characters}
              fullChapters={chapters.map((c) => ({ id: c.id, title: c.title, content: c.content }))}
              fullScenes={scenes}
              fullNotes={notes}
              actNames={actNames}
              dict={dictMap}
              analysisEntities={analysisEntities}
              characterOptions={characterOptions}
            >
              {view === 'chapters' && chaptersSection}
              {view === 'characters' && charactersSection}
              {view === 'world' && worldSection}
              {view === 'locations' && locationsSection}
              {view === 'timeline' && timelineSection}
              {view === 'graph' && graphSection}
              {view === 'notes' && notesSection}
              {view === 'plot' && plotSection}
              {view === 'dict' && dictSection}
              {view === 'scenes' && scenesSection}
            </SplitViewHost>
          </SplitViewProvider>
        </>
      )}
      {/* Панель спринта — один экземпляр на книгу (остров), открывается по событию wv-sprint-open. */}
      <SprintPanel bookId={id} currentWords={totalWords} />
      {sprint === '1' && <SprintAutoOpen />}
    </div>
  )
}