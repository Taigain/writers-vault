'use server'

import { prisma, schemaReady } from './prisma'
import { revalidatePath } from 'next/cache'
import { getLang } from './lang-server'
import { ROLES } from './roles'
import { importDocx } from './importDocx'
import { parseForms } from './dict'
import { parseScenes } from './scenes'
import type { CharRelation } from '@/components/characterTypes'
import { premiumOkServer } from './licenseActions'
import { scanCloudClients, type DetectedClient } from './cloudScan'
import { packBook } from './projectPack'
import { mdSlug } from './markdown'
import { parseFb2 } from './fb2'
import { getPlotTemplate } from './plottemplates'
import { CHAR_SECTION_KEYS } from './charSections'
import { appendSceneBlock, joinInteriors, mergeSceneBlocks, parseSceneBlocks, splitSceneBlock } from './scenetools'
import { parseWorldMap, validateWorldMap, type WorldMapData } from './worldmap'
import { buildFormSet, findFormMentions, snippetAround } from './characterForms'
import { isLocationType, parseLocationType, canBeParentOf } from './locationTypes'
import { parseCreatureKind, parseCreatureDanger } from './creatureTypes'
import { applyRenameToText, buildRenamePairs, buildFormRenamePairs, collectTypoCandidates, countFormsWithScan, listEntitySourceForms, scanBookOccurrences, scanFieldsForScope, type RenameScope, type TypoCandidateGroup } from './renameTool'
import { normalizeYo } from './morph'

const validRole = (role: string): string =>
  ROLES.some((r) => r.key === role) ? role : 'secondary'

function parseAliases(input: string): string[] {
  return (input ?? '')
    .split(/[,;\n]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 1)
}

export async function readImageField(
  fd: FormData,
  name: string,
): Promise<{ value: string | null; clear: boolean; keep: boolean }> {
  if (fd.get(name + '_clear') === '1') return { value: null, clear: true, keep: false }
  const raw = fd.get(name)
  if (typeof raw === 'string') {
    if (raw.startsWith('data:image')) return { value: raw, clear: false, keep: false }
    return { value: null, clear: false, keep: true }
  }
  if (raw instanceof File && raw.size > 0) {
    const buf = Buffer.from(await raw.arrayBuffer())
    return { value: `data:${raw.type};base64,${buf.toString('base64')}`, clear: false, keep: false }
  }
  return { value: null, clear: false, keep: true }
}

// --- BOOKS ---
export async function getBooks() {
  await schemaReady
  return prisma.book.findMany({ orderBy: { updatedAt: 'desc' } })
}

export async function createBook(fd: FormData) {
  await schemaReady
  const title = String(fd.get('title') ?? '').trim()
  if (!title) return { ok: false as const, error: 'title' }
  const img = await readImageField(fd, 'cover')
  const genre = String(fd.get('genre') ?? '')
  const spineColor = String(fd.get('spineColor') ?? '')
  let seriesId: string | null = String(fd.get('seriesId') ?? '') || null
  const spineStyle = String(fd.get('spineStyle') ?? '') || 'tome'
  const seriesNew = String(fd.get('seriesNew') ?? '').trim()
  if (seriesNew) {
    const existing = await prisma.series.findFirst({ where: { name: seriesNew } })
    seriesId = existing ? existing.id : (await prisma.series.create({ data: { name: seriesNew } })).id
  }
  const book = await prisma.book.create({
    data: {
      title,
      coverBase64: img.value ?? null,
      genre,
      spineColor,
      seriesId,
      spineStyle,
    },
  })
  return { ok: true as const, bookId: book.id }
}

export async function getBook(id: string) {
  return prisma.book.findUnique({ where: { id } })
}

export async function getBookExists(id: string): Promise<boolean> {
  const book = await prisma.book.findUnique({ where: { id }, select: { id: true } })
  return book !== null
}

export async function saveBook(id: string, fd: FormData) {
  await schemaReady
  const title = (fd.get('title') as string) || 'Без названия'
  const annotation = (fd.get('annotation') as string) ?? ''
  const synopsis = (fd.get('synopsis') as string) ?? ''

  const cover = fd.get('cover')
  let coverBase64: string | undefined
  if (cover instanceof File && cover.size > 0) {
    const buf = Buffer.from(await cover.arrayBuffer())
    coverBase64 = `data:${cover.type};base64,${buf.toString('base64')}`
  }

  await prisma.book.update({
    where: { id },
    data: {
      title,
      annotation,
      synopsis,
      ...(coverBase64 ? { coverBase64 } : {}),
    },
  })
  revalidatePath('/')
  revalidatePath(`/book/${id}`)
}

export async function removeBookCover(id: string) {
  await prisma.book.update({ where: { id }, data: { coverBase64: null } })
  revalidatePath('/')
  revalidatePath(`/book/${id}`)
}

// --- CHAPTERS ---
export async function getChapters(bookId: string) {
  return prisma.chapter.findMany({ where: { bookId }, orderBy: { order: 'asc' } })
}

export async function saveChapter(
  chapterId: string,
  title: string,
  content: string,
  opts?: { noSnap?: boolean; noStats?: boolean },
): Promise<{
  unknownEvents: string[]
  stats?: {
    dayWords: number
    dayChars: number
    dayChapters: number
    weekDone: number
    monthDone: number
    justCompleted: ('day' | 'week' | 'month')[]
  }
}> {
  const prev = await prisma.chapter.findUnique({
    where: { id: chapterId },
    select: { title: true, content: true },
  })
  await prisma.chapter.update({ where: { id: chapterId }, data: { title, content } })
  const chapter = await prisma.chapter.findUnique({
    where: { id: chapterId },
    select: { bookId: true },
  })
  if (!chapter) return { unknownEvents: [] }
  const bookId = chapter.bookId
  await prisma.book.update({ where: { id: bookId }, data: { updatedAt: new Date() } }).catch(() => {})

  const characters = await prisma.character.findMany({ where: { bookId } })
  const findChar = (raw: string) => {
    const low = raw.trim().toLowerCase()
    return characters.find((ch) =>
      [ch.name, ...parseAliases(ch.aliases)].some((k) => k.toLowerCase() === low),
    )
  }
  const oldMentions = await prisma.chapterMention.findMany({
    where: { chapterId, characterId: { not: null } },
    orderBy: { pos: 'asc' },
    select: { characterId: true, note: true },
  })
  const notePool = new Map<string, string[]>()
  for (const om of oldMentions) {
    if (!om.characterId) continue
    const arr = notePool.get(om.characterId) ?? []
    arr.push(om.note ?? '')
    notePool.set(om.characterId, arr)
  }
  const locations = await prisma.location.findMany({ where: { bookId } })
  await prisma.chapterMention.deleteMany({ where: { chapterId } })
  const mentionRows: {
    chapterId: string
    characterId?: string
    locationId?: string
    snippet: string
    pos: number | null
    note: string | null
  }[] = []
  const charOcc = new Map<string, number>()
  for (const m of content.matchAll(/\[@(.*?)\]/g)) {
    const ch = findChar(m[1])
    if (!ch) continue
    const pos = m.index ?? 0
    const snippet = content
      .slice(Math.max(0, pos - 60), pos + m[0].length + 60)
      .replace(/\s+/g, ' ')
      .trim()
    const occ = charOcc.get(ch.id) ?? 0
    charOcc.set(ch.id, occ + 1)
    const notes = notePool.get(ch.id) ?? []
    mentionRows.push({ chapterId, characterId: ch.id, snippet, pos, note: notes[occ] ?? null })
  }
  const locSeen = new Set<string>()
  for (const m of content.matchAll(/\[@(.*?)\]/g)) {
    const low = m[1].trim().toLowerCase()
    if (locSeen.has(low)) continue
    const loc = locations.find((l) => l.name.toLowerCase() === low)
    if (!loc) continue
    locSeen.add(low)
    mentionRows.push({ chapterId, locationId: loc.id, snippet: content.substring(0, 100), pos: null, note: null })
  }
  if (mentionRows.length > 0) await prisma.chapterMention.createMany({ data: mentionRows })

    const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, '_')
    const eventMarks: { name: string; raw: string; pos: number }[] = []
    for (const m of content.matchAll(/\[#(.*?)\]/g)) {
      const raw = m[1].trim()
      if (!raw) continue
      eventMarks.push({ name: norm(raw), raw, pos: m.index ?? 0 })
    }
    const events = await prisma.timelineEvent.findMany({ where: { bookId } })
    await prisma.eventMention.deleteMany({ where: { chapterId } })
    const unknown: string[] = []
    const seen = new Set<string>()
    const links: { eventId: string; pos: number }[] = []
    for (const mk of eventMarks) {
      let ev = events.find((e) => {
        const tag = (e.tag ?? '').replace(/^#/, '')
        return norm(tag) === mk.name || norm(e.description) === mk.name
      })
      if (!ev) {
        try {
          ev = await prisma.timelineEvent.create({
            data: {
              bookId,
              dateType: 'book',
              date: '',
              bookYear: null,
              bookDay: null,
              description: mk.raw,
              summary: '',
              chapterId,
              tag: '#' + mk.raw,
            },
          })
          events.push(ev)
        } catch (e) {
          console.error('[saveChapter] event autocreate skipped:', e)
          if (!unknown.includes(mk.name)) unknown.push(mk.name)
          continue
        }
      }
      if (seen.has(ev.id)) continue
      seen.add(ev.id)
      links.push({ eventId: ev.id, pos: mk.pos })
      if (ev.chapterId == null) {
        await prisma.timelineEvent.update({ where: { id: ev.id }, data: { chapterId } })
      }
    }
    if (links.length > 0) {
      await prisma.eventMention.createMany({
        data: links.map((l) => ({ chapterId, eventId: l.eventId, pos: l.pos })),
      })
    }

  const parsed = parseScenes(content)
  const existing = await prisma.scene.findMany({ where: { chapterId }, orderBy: { order: 'asc' } })
  for (let i = 0; i < parsed.length; i++) {
    const p = parsed[i]
    if (existing[i]) {
      await prisma.scene.update({
        where: { id: existing[i].id },
        data: { title: p.title, start: p.start, end: p.end, order: i },
      })
    } else {
      await prisma.scene.create({
        data: { chapterId, title: p.title, start: p.start, end: p.end, order: i },
      })
    }
  }
  if (existing.length > parsed.length) {
    const dead = existing.slice(parsed.length).map((s) => s.id)
    await sweepDeadSceneImages(bookId, dead)
    await prisma.sceneCharacter.deleteMany({ where: { sceneId: { in: dead } } })
    await prisma.scene.deleteMany({ where: { id: { in: dead } } })
  }
  if (!opts?.noSnap) await takeSnapshot(bookId, title)
  const fnIds = [...content.matchAll(/\[fn:([^\]]+)\]/g)].map((m) => m[1])
  await prisma.footnote.deleteMany({ where: { chapterId, id: { notIn: fnIds } } })
  revalidatePath(`/book/${bookId}`)
  const stats = opts?.noStats ? undefined : await accumulateWritingStats(bookId, prev, content)
  return { unknownEvents: unknown, ...(stats ? { stats } : {}) }
}

export async function createEventFromMark(
  bookId: string,
  mark: string,
  chapterId: string,
  pos: number | null,
) {
  await schemaReady
  const raw = mark.trim()
  const ev = await prisma.timelineEvent.create({
    data: {
      bookId,
      dateType: 'book',
      date: '',
      bookYear: null,
      bookDay: null,
      description: raw,
      summary: '',
      chapterId,
      tag: '#' + raw,
    },
  })
  try {
    await prisma.eventMention.create({ data: { chapterId, eventId: ev.id, pos } })
  } catch (e) {
    console.error('[createEventFromMark] mention link skipped:', e)
  }
  revalidatePath(`/book/${bookId}`)
  return ev.id
}

export async function createChapter(bookId: string, order: number) {
  const chapter = await prisma.chapter.create({
    data: { title: 'Новая глава', content: '', order, bookId },
  })
  revalidatePath(`/book/${bookId}`)
  return chapter.id
}

// --- CHARACTERS ---
export type CharacterInput = {
  name: string
  role: string
  bio: string
  appearance: string
  personality: string
  decisions: string
  arc: string
  aliases?: string
  nameForms?: string
  nicknames?: string
  portraitBase64?: string | null
  age?: string
  gender?: string
  birth?: string
  race?: string
  country?: string
  language?: string
  archetype?: string
  goal?: string
  conflict?: string
  trauma?: string
  obsession?: string
  strengths?: string
  weaknesses?: string
  height?: string
  weight?: string
  build?: string
  eyes?: string
  hair?: string
  clothing?: string
  posture?: string
  voice?: string
}

export async function setCharacterPortrait(id: string, fd: FormData) {
  await schemaReady
  const img = await readImageField(fd, 'portrait')
  const gender = (fd.get('gender') as string) ?? ''
  await prisma.character.update({
    where: { id },
    data: {
      ...(img.clear ? { portraitBase64: null } : img.keep ? {} : { portraitBase64: img.value }),
      gender,
    },
  })
  revalidatePath(await characterBookPath(id))
}

export async function getCharacters(bookId: string) {
  await schemaReady
  const rows = await prisma.character.findMany({
    where: { bookId },
    include: {
      relations: { include: { related: { select: { id: true, name: true } } } },
      seriesChar: {
        include: { doubles: { select: { bookId: true, book: { select: { title: true } } } } },
      },
    },
  })
  const relRows = await prisma.characterRelation.findMany({
    where: { OR: [{ character: { bookId } }, { related: { bookId } }] },
    include: {
      character: { select: { id: true, name: true } },
      related: { select: { id: true, name: true } },
    },
  })
  return rows.map((r) => ({
    ...r,
    seriesCharId: r.seriesCharId,
    soul: r.seriesChar
      ? {
          id: r.seriesChar.id,
          name: r.seriesChar.name,
          books: r.seriesChar.doubles.filter((d) => d.bookId !== bookId).map((d) => d.book.title),
        }
      : null,
    relationsAll: relRows
      .filter((x) => x.characterId === r.id || x.relatedId === r.id)
      .map((x) => {
        const out = x.characterId === r.id
        const other = out ? x.related : x.character
        return {
          id: x.id,
          otherId: other.id,
          otherName: other.name,
          note: x.note,
          kind: x.kind,
          dir: out ? ('out' as const) : ('in' as const),
        }
      }),
  }))
}

async function characterBookPath(id: string) {
  const c = await prisma.character.findUnique({ where: { id }, select: { bookId: true } })
  return c ? `/book/${c.bookId}` : '/'
}

export async function createCharacter(bookId: string, name: string, role: string) {
  await prisma.character.create({ data: { name, bookId, role: validRole(role) } })
  revalidatePath(`/book/${bookId}`)
}

export async function saveCharacter(id: string, data: CharacterInput) {
  await prisma.character.update({
    where: { id },
    data: {
      ...data,
      role: validRole(data.role),
      ...(data.aliases !== undefined ? { aliases: data.aliases } : {}),
      ...(data.nameForms !== undefined ? { nameForms: data.nameForms } : {}),
      ...(data.nicknames !== undefined ? { nicknames: data.nicknames } : {}),
    },
  })
  revalidatePath(await characterBookPath(id))
}

export async function addCharacterRelation(
  characterId: string,
  relatedId: string,
  note: string,
  kind: 'mutual' | 'oneway' = 'mutual',
) {
  await schemaReady
  if (!relatedId || characterId === relatedId) return
  const dup = await prisma.characterRelation.findFirst({
    where: { OR: [{ characterId, relatedId }, { characterId: relatedId, relatedId: characterId }] },
  })
  if (dup) return
  await prisma.characterRelation.create({ data: { characterId, relatedId, note, kind } })
  revalidatePath(await characterBookPath(characterId))
}

export async function removeCharacterRelation(relationId: string) {
  const rel = await prisma.characterRelation.findUnique({
    where: { id: relationId },
    select: { characterId: true },
  })
  await prisma.characterRelation.delete({ where: { id: relationId } })
  if (rel) revalidatePath(await characterBookPath(rel.characterId))
}

// --- LOCATIONS ---
export async function getLocations(bookId: string) {
  return prisma.location.findMany({ where: { bookId }, include: { mentions: { include: { chapter: true } } } })
}

export async function saveLocation(id: string, fd: FormData) {
  const name = (fd.get('name') as string) || ''
  const desc = (fd.get('desc') as string) ?? ''
  const img = await readImageField(fd, 'image')
  const current = await prisma.location.findUnique({ where: { id } })
  if (!current) return

  // Тип локации: принимаем только валидные из LOCATION_TYPES, иначе оставляем прежний.
  const rawType = fd.get('type')
  const typeValue = typeof rawType === 'string' && isLocationType(rawType) ? rawType : current.type

  // Родительская локация: null/пусто — корень; валидируем ту же книгу и отсутствие циклов (isDescendant).
  let parentValue: string | null | undefined = undefined
  const rawParent = fd.get('parentLocationId')
  if (typeof rawParent === 'string') {
    const candidate = rawParent.trim() || null
    if (!candidate) {
      parentValue = null
    } else if (canBeParentOf(id, candidate, await getBookLocationLinks(current.bookId))) {
      parentValue = candidate
    } else {
      parentValue = current.parentLocationId
    }
  }

  await prisma.location.update({
    where: { id },
    data: {
      name,
      desc,
      type: typeValue,
      ...(parentValue !== undefined ? { parentLocationId: parentValue } : {}),
      ...(img.clear ? { imageBase64: null } : img.keep ? {} : { imageBase64: img.value }),
    },
  })
  const loc = await prisma.location.findUnique({ where: { id }, select: { bookId: true } })
  if (loc) revalidatePath(`/book/${loc.bookId}`)
}

export async function removeLocationImage(id: string) {
  await prisma.location.update({ where: { id }, data: { imageBase64: null } })
  const loc = await prisma.location.findUnique({ where: { id }, select: { bookId: true } })
  if (loc) revalidatePath(`/book/${loc.bookId}`)
}

export async function createLocation(
  bookId: string,
  name: string,
  opts?: { type?: string; parentLocationId?: string | null },
) {
  // Валидность типа при create: только из LOCATION_TYPES, иначе дефолт 'city'.
  const type = opts?.type !== undefined ? parseLocationType(opts.type) : 'city'
  let parentLocationId: string | null = null
  const cand = (opts?.parentLocationId ?? '').trim()
  if (cand) {
    const links = await getBookLocationLinks(bookId)
    if (canBeParentOf('__new__', cand, links)) parentLocationId = cand
  }
  await prisma.location.create({ data: { name, bookId, type, parentLocationId } })
  revalidatePath(`/book/${bookId}`)
}

/** Локации книги в плоском виде для проверки иерархии (id, name, parentLocationId). */
async function getBookLocationLinks(bookId: string): Promise<{ id: string; name: string; parentLocationId: string | null }[]> {
  return prisma.location.findMany({ where: { bookId }, select: { id: true, name: true, parentLocationId: true } })
}

// --- TIMELINE ---
export type TimelineInput = {
  dateType: 'calendar' | 'book'
  date: string
  bookYear: number | null
  bookDay: number | null
  description: string
  summary: string
  chapterId: string | null
  tag: string | null
}

export type TimelineRow = {
  id: string
  dateType: 'calendar' | 'book'
  date: string
  bookYear: number | null
  bookDay: number | null
  description: string
  summary: string
  chapterId: string | null
  chapterTitle: string | null
  chapterFirstSentence: string | null
  participantIds: string[]
  mentions: { chapterId: string; title: string; pos: number | null }[]
  tag: string | null
  orderWarning: boolean
  participants: { id: string; name: string }[]
}

function extractFirstSentence(text: string): string | null {
  if (!text) return null
  const cleaned = text
    .replace(/\[@([^\]]*)\]/g, '$1')
    .replace(/\[#([^\]]*)\]/g, '$1')
    .replace(/\[sc:[^\]]*\]/g, '')
    .replace(/\[\/sc\]/g, '')
    .replace(/\[hl=\d+\]/g, '')
    .replace(/\[\/hl\]/g, '')
    .replace(/\[lng\]/g, '')
    .replace(/\[\/lng\]/g, '')
    .replace(/\[size=\d+\]/g, '')
    .replace(/\[\/size\]/g, '')
    .replace(/\*\*([^*]*)\*\*/g, '$1')
    .replace(/\*([^*]*)\*/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
  const match = cleaned.match(/[^.!?…]+[.!?…]+/)
  if (match) return match[0].trim()
  return cleaned.length > 120 ? cleaned.slice(0, 120) + '…' : cleaned || null
}

export async function getTimeline(bookId: string) {
  const rows = await prisma.timelineEvent.findMany({
    where: { bookId },
    include: {
      chapter: { select: { title: true, content: true, order: true } },
      participants: { select: { characterId: true, character: { select: { id: true, name: true } } } },
      mentions: { select: { pos: true, chapter: { select: { id: true, title: true, order: true } } } },
    },
  })
  const mapped = rows.map((r) => {
    const orders = r.mentions.map((m) => m.chapter.order)
    const anchor = r.chapter?.order ?? (orders.length ? Math.min(...orders) : null)
    return {
      id: r.id,
      dateType: (r.dateType === 'book' ? 'book' : 'calendar') as 'calendar' | 'book',
      date: r.date,
      bookYear: r.bookYear,
      bookDay: r.bookDay,
      description: r.description,
      summary: r.summary,
      chapterId: r.chapterId,
      chapterTitle: r.chapter?.title ?? null,
      chapterFirstSentence: r.chapter ? extractFirstSentence(r.chapter.content) : null,
      participantIds: r.participants.map((p) => p.characterId),
      participants: r.participants.map((p) => ({ id: p.characterId, name: p.character.name })),
      mentions: r.mentions.map((m) => ({ chapterId: m.chapter.id, title: m.chapter.title, pos: m.pos })),
      tag: r.tag,
      orderWarning: false,
      _time: r.bookYear != null ? r.bookYear * 1000 + (r.bookDay ?? 0) : null,
      _anchor: anchor,
    }
  })
  const dated = mapped
    .filter((m) => m._time != null && m._anchor != null)
    .sort((a, b) => (a._time ?? 0) - (b._time ?? 0))
  let prev = -1
  for (const m of dated) {
    if ((m._anchor ?? 0) < prev) m.orderWarning = true
    prev = Math.max(prev, m._anchor ?? 0)
  }
  return mapped.map<TimelineRow>(({ _time, _anchor, ...rest }) => rest)
}

export async function saveTimelineEvent(id: string, data: TimelineInput) {
  await prisma.timelineEvent.update({ where: { id }, data })
  const ev = await prisma.timelineEvent.findUnique({ where: { id }, select: { bookId: true } })
  if (ev) revalidatePath(`/book/${ev.bookId}`)
}

export async function createTimelineEvent(bookId: string, data: TimelineInput) {
  await prisma.timelineEvent.create({ data: { ...data, bookId } })
  revalidatePath(`/book/${bookId}`)
}

export async function deleteTimelineEvent(id: string) {
  const ev = await prisma.timelineEvent.findUnique({ where: { id }, select: { bookId: true } })
  await prisma.timelineEvent.delete({ where: { id } })
  if (ev) revalidatePath(`/book/${ev.bookId}`)
}

// --- EVENT PARTICIPANTS ---
async function eventBookPath(eventId: string) {
  const ev = await prisma.timelineEvent.findUnique({ where: { id: eventId }, select: { bookId: true } })
  return ev ? `/book/${ev.bookId}` : '/'
}

export async function addEventCharacter(eventId: string, characterId: string) {
  const exists = await prisma.eventCharacter.findFirst({ where: { eventId, characterId } })
  if (!exists) await prisma.eventCharacter.create({ data: { eventId, characterId } })
  revalidatePath(await eventBookPath(eventId))
}

export async function removeEventCharacter(eventId: string, characterId: string) {
  await prisma.eventCharacter.deleteMany({ where: { eventId, characterId } })
  revalidatePath(await eventBookPath(eventId))
}

// --- LORE ---
function parseTags(input: string): string[] {
  const hashed = input.match(/#[\p{L}\p{N}_-]+/gu) ?? []
  let tokens = hashed.map((t) => t.toLowerCase())
  if (tokens.length === 0) {
    tokens = input
      .split(/[\s,;]+/)
      .filter(Boolean)
      .map((t) => '#' + t.replace(/^#+/, '').toLowerCase())
  }
  return [...new Set(tokens.filter((t) => t.length > 1))]
}

export async function getLoreEntries(bookId: string) {
  const rows = await prisma.loreEntry.findMany({ where: { bookId }, orderBy: { createdAt: 'desc' } })
  return rows.map((r) => ({
    id: r.id,
    text: r.text,
    tags: parseTags(r.tags),
    createdAt: r.createdAt.toISOString(),
    imageBase64: r.imageBase64,
  }))
}

export async function createLoreEntry(bookId: string, text: string, tagsRaw: string) {
  const tags = parseTags(tagsRaw)
  if (!text.trim() || tags.length === 0) return
  await prisma.loreEntry.create({ data: { bookId, text: text.trim(), tags: tags.join(' ') } })
  revalidatePath(`/book/${bookId}`)
}

export async function updateLoreEntry(id: string, text: string, tagsRaw: string) {
  const tags = parseTags(tagsRaw)
  if (!text.trim() || tags.length === 0) return
  const entry = await prisma.loreEntry.findUnique({ where: { id }, select: { bookId: true } })
  await prisma.loreEntry.update({ where: { id }, data: { text: text.trim(), tags: tags.join(' ') } })
  if (entry) revalidatePath(`/book/${entry.bookId}`)
}

export async function deleteLoreEntry(id: string) {
  const entry = await prisma.loreEntry.findUnique({ where: { id }, select: { bookId: true } })
  await prisma.loreEntry.delete({ where: { id } })
  if (entry) revalidatePath(`/book/${entry.bookId}`)
}

// --- GRAPH ---
export type GraphData = {
  chapters: { id: string; title: string; firstSentence: string | null }[]
  characters: { id: string; name: string; role: string; snippet: string | null }[]
  events: { id: string; label: string; snippet: string | null }[]
  edges: { kind: 'ch-ch' | 'ch-char' | 'ch-event' | 'char-char' | 'ev-char'; a: string; b: string }[]
}

export async function getGraphData(bookId: string): Promise<GraphData> {
  const [chapters, characters, events, evChars, evMentions] = await Promise.all([
    prisma.chapter.findMany({
      where: { bookId },
      orderBy: { order: 'asc' },
      select: { id: true, title: true, content: true },
    }),
    prisma.character.findMany({
      where: { bookId },
      select: {
        id: true,
        name: true,
        role: true,
        bio: true,
        mentions: { select: { chapterId: true } },
        relations: { select: { relatedId: true } },
      },
    }),
    prisma.timelineEvent.findMany({
      where: { bookId },
      select: { id: true, description: true, summary: true, chapterId: true },
    }),
    prisma.eventCharacter.findMany({
      where: { event: { bookId } },
      select: { eventId: true, characterId: true },
    }),
    prisma.eventMention.findMany({
      where: { event: { bookId } },
      select: { eventId: true, chapterId: true },
    }),
  ])

  const edges: GraphData['edges'] = []
  for (let i = 0; i + 1 < chapters.length; i++) {
    edges.push({ kind: 'ch-ch', a: chapters[i].id, b: chapters[i + 1].id })
  }
  for (const c of characters) {
    for (const m of c.mentions) edges.push({ kind: 'ch-char', a: m.chapterId, b: c.id })
    for (const r of c.relations) edges.push({ kind: 'char-char', a: c.id, b: r.relatedId })
  }
  for (const e of events) {
    if (e.chapterId) edges.push({ kind: 'ch-event', a: e.chapterId, b: e.id })
  }
  for (const ec of evChars) edges.push({ kind: 'ev-char', a: ec.eventId, b: ec.characterId })
  for (const em of evMentions) edges.push({ kind: 'ch-event', a: em.chapterId, b: em.eventId })

  return {
    chapters: chapters.map((c) => ({
      id: c.id,
      title: c.title,
      firstSentence: extractFirstSentence(c.content),
    })),
    characters: characters.map((c) => ({
      id: c.id,
      name: c.name,
      role: c.role,
      snippet: c.bio ? extractFirstSentence(c.bio) ?? c.bio.slice(0, 140) : null,
    })),
    events: events.map((e) => ({
      id: e.id,
      label: e.description || 'Событие',
      snippet: e.summary || null,
    })),
    edges,
  }
}

// --- DELETE ---
export async function deleteBook(id: string) {
  await prisma.book.delete({ where: { id } })
  revalidatePath('/')
}

/**
 * No-op удаление книги для путей свипа/очистки (онбординг-демо, №135):
 * deleteMany не бросает P2025 при отсутствии записи (в отличие от delete).
 * Пользовательский deleteBook не трогаем — он должен сообщать об ошибке.
 */
export async function sweepBook(id: string): Promise<void> {
  if (!id) return
  try {
    await prisma.book.deleteMany({ where: { id } })
  } catch {
    /* таблица/схема ещё не готова — свипу важно лишь не падать */
  }
  revalidatePath('/')
}

export async function checkChapterExists(id: string): Promise<boolean> {
  const chapter = await prisma.chapter.findUnique({ where: { id }, select: { id: true } })
  return chapter !== null
}

export async function deleteChapter(id: string) {
  const chapter = await prisma.chapter.findUnique({
    where: { id },
    select: { bookId: true, title: true },
  })
  if (!chapter) return
  await takeSnapshot(
    chapter.bookId,
    ((await getLang()) === 'ru' ? 'Перед удалением: ' : 'Before delete: ') + chapter.title,
    true,
  )
  await prisma.$transaction([
    prisma.chapterMention.deleteMany({ where: { chapterId: id } }),
    prisma.eventMention.deleteMany({ where: { chapterId: id } }),
    prisma.chapter.delete({ where: { id } }),
  ])
  revalidatePath(`/book/${chapter.bookId}`)
}

export async function deleteCharacter(id: string) {
  const path = await characterBookPath(id)
  await prisma.character.delete({ where: { id } })
  revalidatePath(path)
}

export async function duplicateCharacter(id: string) {
  await schemaReady
  const c = await prisma.character.findUnique({ where: { id } })
  if (!c) return null
  const copy = await prisma.character.create({
    data: {
      bookId: c.bookId,
      name: c.name + ' (копия)',
      role: c.role,
      bio: c.bio,
      appearance: c.appearance,
      personality: c.personality,
      decisions: c.decisions,
      arc: c.arc,
      aliases: c.aliases,
      portraitBase64: c.portraitBase64,
    },
  })
  revalidatePath(`/book/${c.bookId}`)
  return copy
}

export async function createCharacterMinimal(bookId: string, name: string, role: string) {
  await schemaReady
  const n = name.trim()
  if (!n) return null
  const c = await prisma.character.create({ data: { bookId, name: n, role: role || 'secondary' } })
  revalidatePath(`/book/${bookId}`)
  return c
}

export async function getCharacterRelations(bookId: string): Promise<CharRelation[]> {
  await schemaReady
  const rows = await prisma.characterRelation.findMany({
    where: { character: { bookId } },
    select: { id: true, characterId: true, relatedId: true, note: true },
  })
  return rows
}

// --- FAMILY TREE (kin links) ---
export type KinRelation = {
  id: string
  charAId: string
  charBId: string
  kinType: 'ancestor' | 'sibling' | 'spouse'
  kinDegree: number | null
  note: string
}

export type KinChar = { id: string; name: string; portraitBase64: string | null }

const KIN_TYPES = ['ancestor', 'sibling', 'spouse'] as const

export async function getKinTree(
  bookId: string,
): Promise<{ relations: KinRelation[]; characters: KinChar[] }> {
  await schemaReady
  const [rows, chars] = await Promise.all([
    prisma.characterRelation.findMany({
      where: { character: { bookId }, kinType: { not: null } },
      select: { id: true, characterId: true, relatedId: true, kinType: true, kinDegree: true, note: true },
    }),
    prisma.character.findMany({
      where: { bookId },
      select: { id: true, name: true, portraitBase64: true },
      orderBy: { name: 'asc' },
    }),
  ])
  return {
    relations: rows
      .filter((r) => KIN_TYPES.includes(r.kinType as (typeof KIN_TYPES)[number]))
      .map((r) => ({
        id: r.id,
        charAId: r.characterId,
        charBId: r.relatedId,
        kinType: r.kinType as KinRelation['kinType'],
        kinDegree: r.kinDegree,
        note: r.note,
      })),
    characters: chars.map((c) => ({ id: c.id, name: c.name, portraitBase64: c.portraitBase64 })),
  }
}

export async function setKinLink(
  bookId: string,
  charAId: string,
  charBId: string,
  kinType: string,
  kinDegree?: number | null,
  comment?: string,
): Promise<{ ok: true } | { ok: false; error: 'cycle' | 'duplicate' | 'bad_degree' | 'no_premium' }> {
  await schemaReady
  if (!(await premiumOkServer())) return { ok: false, error: 'no_premium' }
  if (!charAId || !charBId || charAId === charBId) return { ok: false, error: 'duplicate' }
  if (!KIN_TYPES.includes(kinType as (typeof KIN_TYPES)[number])) return { ok: false, error: 'bad_degree' }
  const degree = kinType === 'ancestor' ? Number(kinDegree ?? 1) : null
  if (kinType === 'ancestor' && (!Number.isInteger(degree) || (degree as number) < 1 || (degree as number) > 5)) {
    return { ok: false, error: 'bad_degree' }
  }

  const dup = await prisma.characterRelation.findFirst({
    where: {
      OR: [
        { characterId: charAId, relatedId: charBId },
        { characterId: charBId, relatedId: charAId },
      ],
    },
    select: { id: true },
  })
  if (dup) return { ok: false, error: 'duplicate' }

  const chars = await prisma.character.findMany({
    where: { id: { in: [charAId, charBId] }, bookId },
    select: { id: true },
  })
  if (chars.length !== 2) return { ok: false, error: 'duplicate' }

  await prisma.characterRelation.create({
    data: {
      characterId: charAId,
      relatedId: charBId,
      note: (comment ?? '').trim(),
      kind: 'family',
      kinType,
      kinDegree: degree,
    },
  })
  revalidatePath(`/book/${bookId}`)
  return { ok: true }
}

export async function clearKinLink(
  bookId: string,
  charAId: string,
  charBId: string,
): Promise<{ ok: true } | { ok: false; error: 'no_premium' | 'not_found' }> {
  await schemaReady
  if (!(await premiumOkServer())) return { ok: false, error: 'no_premium' }
  const rel = await prisma.characterRelation.findFirst({
    where: {
      OR: [
        { characterId: charAId, relatedId: charBId },
        { characterId: charBId, relatedId: charAId },
      ],
      kinType: { not: null },
    },
    select: { id: true },
  })
  if (!rel) return { ok: false, error: 'not_found' }
  await prisma.characterRelation.delete({ where: { id: rel.id } })
  revalidatePath(`/book/${bookId}`)
  return { ok: true }
}

export async function moveCharacterOnBoard(id: string, x: number, y: number) {
  await schemaReady
  await prisma.character.update({ where: { id }, data: { boardX: Math.round(x), boardY: Math.round(y) } })
}

export async function setBookBoardHeight(bookId: string, h: number | null) {
  await schemaReady
  await prisma.book.update({ where: { id: bookId }, data: { boardH: h === null ? null : Math.round(h) } })
}

export async function deleteLocation(id: string) {
  const loc = await prisma.location.findUnique({ where: { id }, select: { bookId: true } })
  await prisma.location.delete({ where: { id } })
  if (loc) revalidatePath(`/book/${loc.bookId}`)
}

// --- SERIES ---
export async function getSeriesList() {
  await schemaReady
  return prisma.series.findMany({ orderBy: { name: 'asc' }, select: { id: true, name: true } })
}

export async function getBooksWithSeries() {
  await schemaReady
  return prisma.book.findMany({
    orderBy: { createdAt: 'asc' },
    include: { series: true },
  })
}

export async function createSeries(fd: FormData) {
  await schemaReady
  const name = ((fd.get('name') as string) ?? '').trim()
  if (!name) return
  const existing = await prisma.series.findUnique({ where: { name } })
  if (!existing) {
    await prisma.series.create({ data: { name } })
  }
  revalidatePath('/')
}

export async function createSeriesNamed(name: string): Promise<string | null> {
  await schemaReady
  const n = name.trim()
  if (!n) return null
  const ex = await prisma.series.findFirst({ where: { name: n } })
  if (ex) return ex.id
  const s = await prisma.series.create({ data: { name: n } })
  return s.id
}

export async function deleteSeries(id: string) {
  await schemaReady
  await prisma.series.delete({ where: { id } })
  revalidatePath('/')
}

export async function setBookSeries(bookId: string, seriesId: string | null) {
  await schemaReady
  await prisma.book.update({ where: { id: bookId }, data: { seriesId } })
  revalidatePath('/')
  revalidatePath(`/book/${bookId}`)
}

export type SeriesCharRow = {
  id: string
  name: string
  canonId: string | null
  doubles: { id: string; bookId: string; bookTitle: string; name: string }[]
}
export type SeriesCast = { series: { id: string; name: string } | null; souls: SeriesCharRow[] }
export async function getSeriesCast(bookId: string): Promise<SeriesCast> {
  await schemaReady
  const book = await prisma.book.findUnique({
    where: { id: bookId },
    select: { seriesId: true, series: { select: { id: true, name: true } } },
  })
  if (!book?.seriesId) return { series: null, souls: [] }
  const rows = await prisma.seriesChar.findMany({
    where: { seriesId: book.seriesId },
    orderBy: { name: 'asc' },
    include: { doubles: { include: { book: { select: { title: true } } } } },
  })
  return {
    series: book.series,
    souls: rows.map((r) => ({
      id: r.id,
      name: r.name,
      canonId: r.canonId,
      doubles: r.doubles.map((d) => ({ id: d.id, bookId: d.bookId, bookTitle: d.book.title, name: d.name })),
    })),
  }
}
export type CustomFieldRow = { fieldId: string; label: string; kind: string; order: number; value: string }

export async function getCustomFieldDefs(bookId: string) {
  await schemaReady
  return prisma.customFieldDef.findMany({
    where: { bookId },
    orderBy: [{ order: 'asc' }, { label: 'asc' }],
    select: { id: true, label: true, kind: true, order: true },
  })
}

export async function getCustomFieldValues(characterId: string): Promise<CustomFieldRow[]> {
  await schemaReady
  const ch = await prisma.character.findUnique({ where: { id: characterId }, select: { bookId: true } })
  if (!ch) return []
  const defs = await prisma.customFieldDef.findMany({
    where: { bookId: ch.bookId },
    orderBy: [{ order: 'asc' }, { label: 'asc' }],
    select: { id: true, label: true, kind: true, order: true },
  })
  const vals = await prisma.customFieldValue.findMany({
    where: { characterId },
    select: { fieldId: true, value: true },
  })
  const byId = new Map(vals.map((v) => [v.fieldId, v.value]))
  return defs.map((d) => ({ fieldId: d.id, label: d.label, kind: d.kind, order: d.order, value: byId.get(d.id) ?? '' }))
}

export async function setCustomFieldDefs(
  bookId: string,
  defs: { id: string | null; label: string; kind: string }[],
): Promise<{ ok: true } | { ok: false; error: 'no_premium' | 'bad_input' }> {
  await schemaReady
  if (!(await premiumOkServer())) return { ok: false, error: 'no_premium' }
  const kinds = new Set(['text', 'area', 'number'])
  const clean = defs
    .map((d) => ({ id: d.id, label: d.label.trim(), kind: kinds.has(d.kind) ? d.kind : 'text' }))
    .filter((d) => d.label.length > 0)
  const book = await prisma.book.findUnique({ where: { id: bookId }, select: { id: true } })
  if (!book) return { ok: false, error: 'bad_input' }
  const existing = await prisma.customFieldDef.findMany({ where: { bookId }, select: { id: true } })
  const keep = new Set(clean.filter((d) => d.id).map((d) => d.id as string))
  const drop = existing.filter((e) => !keep.has(e.id)).map((e) => e.id)
  if (drop.length > 0) await prisma.customFieldDef.deleteMany({ where: { id: { in: drop } } })
  let order = 0
  for (const d of clean) {
    order += 1
    if (d.id) {
      await prisma.customFieldDef.update({ where: { id: d.id }, data: { label: d.label, kind: d.kind, order } })
    } else {
      await prisma.customFieldDef.create({ data: { bookId, label: d.label, kind: d.kind, order } })
    }
  }
  revalidatePath(`/book/${bookId}`)
  return { ok: true }
}

function normalizeSectionOrder(raw: string): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const k of raw.split(',')) {
    const key = k.trim()
    if (!key || seen.has(key) || !(CHAR_SECTION_KEYS as readonly string[]).includes(key)) continue
    seen.add(key)
    out.push(key)
  }
  for (const k of CHAR_SECTION_KEYS) if (!seen.has(k)) out.push(k)
  return out
}

export async function getCharSectionsOrder(bookId: string): Promise<string[]> {
  await schemaReady
  const b = await prisma.book.findUnique({ where: { id: bookId }, select: { charSectionsOrder: true } })
  return normalizeSectionOrder(b?.charSectionsOrder ?? '')
}

export async function setCharSectionsOrder(
  bookId: string,
  order: string[],
): Promise<{ ok: true } | { ok: false; error: 'no_premium' | 'bad_order' }> {
  await schemaReady
  if (!(await premiumOkServer())) return { ok: false, error: 'no_premium' }
  const canon = new Set<string>(CHAR_SECTION_KEYS)
  const uniq = new Set(order)
  if (uniq.size !== order.length || order.some((k) => !canon.has(k))) return { ok: false, error: 'bad_order' }
  const full = normalizeSectionOrder(order.join(','))
  await prisma.book.update({ where: { id: bookId }, data: { charSectionsOrder: full.join(',') } })
  revalidatePath(`/book/${bookId}`)
  return { ok: true }
}

export async function getWorldMap(bookId: string): Promise<WorldMapData> {
  await schemaReady
  const b = await prisma.book.findUnique({ where: { id: bookId }, select: { worldMapData: true } })
  return parseWorldMap(b?.worldMapData)
}

export async function saveWorldMap(
  bookId: string,
  data: WorldMapData,
): Promise<{ ok: true } | { ok: false; error: 'no_premium' | 'bad_map' }> {
  await schemaReady
  if (!(await premiumOkServer())) return { ok: false, error: 'no_premium' }
  const problem = validateWorldMap(data)
  if (problem) return { ok: false, error: 'bad_map' }
  const book = await prisma.book.findUnique({ where: { id: bookId }, select: { id: true } })
  if (!book) return { ok: false, error: 'bad_map' }
  await prisma.book.update({ where: { id: bookId }, data: { worldMapData: JSON.stringify(data) } })
  revalidatePath(`/book/${bookId}`)
  return { ok: true }
}

export async function saveCustomFieldValues(
  characterId: string,
  entries: { fieldId: string; value: string }[],
): Promise<{ ok: true } | { ok: false; error: 'no_premium' | 'not_found' }> {
  await schemaReady
  if (!(await premiumOkServer())) return { ok: false, error: 'no_premium' }
  const ch = await prisma.character.findUnique({ where: { id: characterId }, select: { bookId: true } })
  if (!ch) return { ok: false, error: 'not_found' }
  const allowed = new Set(
    (await prisma.customFieldDef.findMany({ where: { bookId: ch.bookId }, select: { id: true } })).map((d) => d.id),
  )
  for (const e of entries) {
    if (!allowed.has(e.fieldId)) continue
    await prisma.customFieldValue.upsert({
      where: { characterId_fieldId: { characterId, fieldId: e.fieldId } },
      update: { value: e.value },
      create: { characterId, fieldId: e.fieldId, value: e.value },
    })
  }
  revalidatePath(`/book/${ch.bookId}`)
  return { ok: true }
}
export async function createSoulFromCharacter(charId: string) {
  await schemaReady
  const c = await prisma.character.findUnique({
    where: { id: charId },
    include: { book: { select: { seriesId: true } } },
  })
  if (!c?.book.seriesId) return null
  if (!(await premiumOkServer())) return null
  const base = c.name.trim()
  let name = base
  let k = 2
  while (await prisma.seriesChar.findUnique({ where: { seriesId_name: { seriesId: c.book.seriesId, name } } })) {
    name = base + ' ' + k++
  }
  const soul = await prisma.seriesChar.create({ data: { seriesId: c.book.seriesId, name, canonId: c.id } })
  await prisma.character.update({ where: { id: c.id }, data: { seriesCharId: soul.id } })
  revalidatePath(`/book/${c.bookId}`)
  return soul.id
}
export async function linkCharacterToSoul(charId: string, soulId: string) {
  await schemaReady
  const c = await prisma.character.findUnique({
    where: { id: charId },
    include: { book: { select: { seriesId: true } } },
  })
  const s = await prisma.seriesChar.findUnique({ where: { id: soulId }, select: { seriesId: true, canonId: true } })
  if (!c?.book.seriesId || !s || s.seriesId !== c.book.seriesId) return
  if (!(await premiumOkServer())) return
  await prisma.character.update({ where: { id: charId }, data: { seriesCharId: soulId } })
  if (!s.canonId) await prisma.seriesChar.update({ where: { id: soulId }, data: { canonId: charId } })
  revalidatePath(`/book/${c.bookId}`)
}
export async function unlinkCharacterFromSoul(charId: string) {
  await schemaReady
  const c = await prisma.character.findUnique({
    where: { id: charId },
    select: { bookId: true, seriesCharId: true },
  })
  if (!c?.seriesCharId) return
  const soulId = c.seriesCharId
  await prisma.character.update({ where: { id: charId }, data: { seriesCharId: null } })
  const rest = await prisma.character.findMany({
    where: { seriesCharId: soulId },
    orderBy: { id: 'asc' },
    select: { id: true },
  })
  if (rest.length === 0) await prisma.seriesChar.delete({ where: { id: soulId } })
  else await prisma.seriesChar.update({ where: { id: soulId }, data: { canonId: rest[0].id } })
  revalidatePath(`/book/${c.bookId}`)
}
export async function setSoulCanon(charId: string) {
  await schemaReady
  const c = await prisma.character.findUnique({
    where: { id: charId },
    select: { id: true, bookId: true, seriesCharId: true },
  })
  if (!c?.seriesCharId) return
  await prisma.seriesChar.update({ where: { id: c.seriesCharId }, data: { canonId: c.id } })
  revalidatePath(`/book/${c.bookId}`)
}
export async function bringSoulIntoBook(bookId: string, soulId: string) {
  await schemaReady
  if (!(await premiumOkServer())) return null
  const book = await prisma.book.findUnique({ where: { id: bookId }, select: { seriesId: true } })
  const soul = await prisma.seriesChar.findUnique({ where: { id: soulId }, include: { doubles: true } })
  if (!book?.seriesId || !soul || soul.seriesId !== book.seriesId) return null
  if (soul.doubles.some((d) => d.bookId === bookId)) return null
  const canon = soul.doubles.find((d) => d.id === soul.canonId) ?? soul.doubles[0]
  if (!canon) return null
  const src = await prisma.character.findUnique({ where: { id: canon.id } })
  if (!src) return null
  const copy = await prisma.character.create({
    data: {
      bookId,
      seriesCharId: soul.id,
      name: src.name,
      role: src.role,
      bio: src.bio,
      appearance: src.appearance,
      personality: src.personality,
      decisions: src.decisions,
      arc: src.arc,
      aliases: src.aliases,
      portraitBase64: src.portraitBase64,
      age: src.age,
      gender: src.gender,
      birth: src.birth,
      race: src.race,
      country: src.country,
      language: src.language,
      archetype: src.archetype,
      goal: src.goal,
      conflict: src.conflict,
      trauma: src.trauma,
      obsession: src.obsession,
      strengths: src.strengths,
      weaknesses: src.weaknesses,
      height: src.height,
      weight: src.weight,
      build: src.build,
      eyes: src.eyes,
      hair: src.hair,
      clothing: src.clothing,
      posture: src.posture,
      voice: src.voice,
    },
  })
  revalidatePath(`/book/${bookId}`)
  return copy.id
}

// --- CHAPTERS / ACTS / STRUCTURE ---
export async function moveChapter(chapterId: string, dir: number) {
  await schemaReady
  const ch = await prisma.chapter.findUnique({
    where: { id: chapterId },
    select: { id: true, bookId: true, actName: true },
  })
  if (!ch) return
  const siblings = await prisma.chapter.findMany({
    where: { bookId: ch.bookId, actName: ch.actName },
    orderBy: { order: 'asc' },
    select: { id: true },
  })
  const idx = siblings.findIndex((s) => s.id === chapterId)
  const target = idx + dir
  if (idx < 0 || target < 0 || target >= siblings.length) return
  const ids = siblings.map((s) => s.id)
  const [moved] = ids.splice(idx, 1)
  ids.splice(target, 0, moved)
  await prisma.$transaction(
    ids.map((id, i) => prisma.chapter.update({ where: { id }, data: { order: i + 1 } })),
  )
  await renumberBook(ch.bookId)
  revalidatePath(`/book/${ch.bookId}`)
}

export async function getBooksWithChapters() {
  await schemaReady
  return prisma.book.findMany({
    orderBy: { createdAt: 'asc' },
    select: {
      id: true,
      title: true,
      chapters: { orderBy: { order: 'asc' }, select: { id: true, title: true } },
    },
  })
}

export async function setChapterAct(chapterId: string, actName: string | null) {
  await schemaReady
  const ch = await prisma.chapter.findUnique({ where: { id: chapterId }, select: { bookId: true } })
  if (!ch) return
  const maxOrd = await prisma.chapter.aggregate({ where: { bookId: ch.bookId }, _max: { order: true } })
  await prisma.chapter.update({
    where: { id: chapterId },
    data: { actName, order: (maxOrd._max.order ?? 0) + 1 },
  })
  await renumberBook(ch.bookId)
  revalidatePath(`/book/${ch.bookId}`)
}

export async function renameActInBook(bookId: string, oldName: string, newName: string) {
  await schemaReady
  const name = newName.trim()
  if (!name) return
  await prisma.chapter.updateMany({ where: { bookId, actName: oldName }, data: { actName: name } })
  revalidatePath(`/book/${bookId}`)
}

export async function deleteActInBook(bookId: string, name: string) {
  await schemaReady
  await prisma.chapter.updateMany({ where: { bookId, actName: name }, data: { actName: null } })
  revalidatePath(`/book/${bookId}`)
}

export async function createChapterInAct(bookId: string, actName: string) {
  await schemaReady
  const count = await prisma.chapter.count({ where: { bookId } })
  const maxOrd = await prisma.chapter.aggregate({ where: { bookId }, _max: { order: true } })
  await prisma.chapter.create({
    data: { bookId, actName, title: `Глава ${count + 1}`, order: (maxOrd._max.order ?? 0) + 1 },
  })
  await renumberBook(bookId)
  revalidatePath(`/book/${bookId}`)
}

type BlockKey = { t: 'c' | 'a'; id: string }
const keyOf = (k: BlockKey) => k.t + ':' + k.id

async function readStructure(bookId: string): Promise<BlockKey[]> {
  const book = await prisma.book.findUnique({ where: { id: bookId }, select: { structure: true } })
  const chapters = await prisma.chapter.findMany({
    where: { bookId },
    orderBy: { order: 'asc' },
    select: { id: true, actName: true },
  })
  let list: BlockKey[] = []
  if (book?.structure) {
    try {
      list = JSON.parse(book.structure) as BlockKey[]
    } catch {
      list = []
    }
  }
  const looseIds = new Set(chapters.filter((c) => !c.actName).map((c) => c.id))
  const actNames: string[] = []
  for (const c of chapters) {
    if (c.actName && !actNames.includes(c.actName)) actNames.push(c.actName)
  }
  list = list.filter((k) => (k.t === 'c' ? looseIds.has(k.id) : actNames.includes(k.id)))
  const seen = new Set(list.map(keyOf))
  for (const c of chapters) {
    if (!c.actName && !seen.has('c:' + c.id)) list.push({ t: 'c', id: c.id })
  }
  for (const n of actNames) {
    if (!seen.has('a:' + n)) list.push({ t: 'a', id: n })
  }
  return list
}

async function writeStructure(bookId: string, list: BlockKey[]) {
  await prisma.book.update({ where: { id: bookId }, data: { structure: JSON.stringify(list) } })
}

async function renumberBook(bookId: string) {
  const list = await readStructure(bookId)
  const chapters = await prisma.chapter.findMany({
    where: { bookId },
    orderBy: { order: 'asc' },
    select: { id: true, actName: true },
  })
  const loose: string[] = []
  const byAct = new Map<string, string[]>()
  for (const c of chapters) {
    if (c.actName) {
      const arr = byAct.get(c.actName) ?? []
      arr.push(c.id)
      byAct.set(c.actName, arr)
    } else {
      loose.push(c.id)
    }
  }
  const looseSet = new Set(loose)
  const updates: { id: string; order: number }[] = []
  let n = 1
  for (const k of list) {
    if (k.t === 'c') {
      if (looseSet.has(k.id)) updates.push({ id: k.id, order: n++ })
    } else {
      for (const cid of byAct.get(k.id) ?? []) updates.push({ id: cid, order: n++ })
    }
  }
  if (updates.length > 0) {
    await prisma.$transaction(
      updates.map((u) => prisma.chapter.update({ where: { id: u.id }, data: { order: u.order } })),
    )
  }
}

export async function setBookExportMeta(bookId: string, value: boolean) {
  await schemaReady
  await prisma.book.update({ where: { id: bookId }, data: { exportMeta: value } })
  revalidatePath(`/book/${bookId}`)
}

export async function setBookExportFlag(
  bookId: string,
  field: 'exportTitle' | 'exportAnnotation' | 'exportSynopsis' | 'exportAuthor',
  value: boolean,
) {
  await schemaReady
  await prisma.book.update({ where: { id: bookId }, data: { [field]: value } })
  revalidatePath(`/book/${bookId}`)
}

export async function setBookAuthorName(bookId: string, name: string | null) {
  await schemaReady
  await prisma.book.update({ where: { id: bookId }, data: { authorName: name } })
  revalidatePath(`/book/${bookId}`)
}

export async function moveBlock(bookId: string, key: string, dir: number) {
  await schemaReady
  const list = await readStructure(bookId)
  const idx = list.findIndex((k) => keyOf(k) === key)
  const target = idx + dir
  if (idx < 0 || target < 0 || target >= list.length) return
  const [m] = list.splice(idx, 1)
  list.splice(target, 0, m)
  await writeStructure(bookId, list)
  await renumberBook(bookId)
  revalidatePath(`/book/${bookId}`)
}

export async function saveLoreEntryFull(fd: FormData) {
  await schemaReady
  const id = ((fd.get('id') as string) ?? '').trim() || null
  const bookId = ((fd.get('bookId') as string) ?? '').trim()
  const text = (fd.get('text') as string) ?? ''
  const tagsRaw = (fd.get('tags') as string) ?? ''
  const img = await readImageField(fd, 'image')
  const tags = parseTags(tagsRaw)
  if (!text.trim() || tags.length === 0) return
  if (id) {
    const entry = await prisma.loreEntry.findUnique({ where: { id }, select: { bookId: true, imageBase64: true } })
    await prisma.loreEntry.update({
      where: { id },
      data: {
        text: text.trim(),
        tags: tags.join(' '),
        ...(img.clear ? { imageBase64: null } : img.keep ? {} : { imageBase64: img.value }),
      },
    })
    if (entry) revalidatePath(`/book/${entry.bookId}`)
  } else {
    if (!bookId) return
    await prisma.loreEntry.create({
      data: { bookId, text: text.trim(), tags: tags.join(' '), imageBase64: img.clear ? null : img.value },
    })
    revalidatePath(`/book/${bookId}`)
  }
}

export async function getBookBlocks(bookId: string) {
  await schemaReady
  const list = await readStructure(bookId)
  const chapters = await prisma.chapter.findMany({ where: { bookId }, orderBy: { order: 'asc' } })
  const chMap = new Map(chapters.map((c) => [c.id, c]))
  const byAct = new Map<string, typeof chapters>()
  for (const c of chapters) {
    if (!c.actName) continue
    const arr = byAct.get(c.actName) ?? []
    arr.push(c)
    byAct.set(c.actName, arr)
  }
  const blocks: (
    | { kind: 'chapter'; ch: (typeof chapters)[number] }
    | { kind: 'act'; name: string; chs: typeof chapters }
  )[] = []
  for (const k of list) {
    if (k.t === 'c') {
      const ch = chMap.get(k.id)
      if (ch) blocks.push({ kind: 'chapter', ch })
    } else {
      blocks.push({ kind: 'act', name: k.id, chs: byAct.get(k.id) ?? [] })
    }
  }
  return blocks
}

// --- SNAPSHOTS ---
const SNAPSHOT_KEEP = 10
const SNAPSHOT_MIN_MS = 10 * 60 * 1000
// --- WRITING STATS & GOALS ---
type StatsAnswer = {
  dayWords: number
  dayChars: number
  dayChapters: number
  weekDone: number
  monthDone: number
  justCompleted: ('day' | 'week' | 'month')[]
}

type MetricSum = { words: number; chars: number; chapters: number }

const dayKey = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

const mondayOf = (d: Date): Date => {
  const copy = new Date(d.getFullYear(), d.getMonth(), d.getDate())
  copy.setDate(copy.getDate() - ((copy.getDay() + 6) % 7))
  return copy
}

const sumRange = async (bookId: string, from: string, to: string): Promise<MetricSum> => {
  const rows = await prisma.writingStat.findMany({
    where: { bookId, day: { gte: from, lte: to } },
    select: { words: true, chars: true, chapters: true },
  })
  return {
    words: rows.reduce((a, r) => a + r.words, 0),
    chars: rows.reduce((a, r) => a + r.chars, 0),
    chapters: rows.reduce((a, r) => a + r.chapters, 0),
  }
}

const metricValue = (metric: string, s: MetricSum): number =>
  metric === 'chars' ? s.chars : metric === 'chapters' ? s.chapters : s.words

const wordsOf = (s: string): number => (s.trim() ? s.trim().split(/\s+/).length : 0)

async function accumulateWritingStats(
  bookId: string,
  prev: { title: string; content: string } | null,
  nextContent: string,
): Promise<StatsAnswer> {
  const oldContent = prev?.content ?? ''
  const dWords = Math.max(0, wordsOf(nextContent) - wordsOf(oldContent))
  const dChars = Math.max(0, nextContent.length - oldContent.length)
  const oldQual = oldContent.length >= 15000
  const newQual = nextContent.length >= 15000
  const dChapters = newQual && !oldQual ? 1 : 0

  const now = new Date()
  const today = dayKey(now)
  const monday = dayKey(mondayOf(now))
  const monthStart = dayKey(new Date(now.getFullYear(), now.getMonth(), 1))
  const book = await prisma.book.findUnique({
    where: { id: bookId },
    select: { goalMetric: true, goalDaily: true, goalWeekly: true, goalMonthly: true },
  })
  const metric = book?.goalMetric ?? 'words'
  const before = {
    day: metricValue(metric, await sumRange(bookId, today, today)),
    week: metricValue(metric, await sumRange(bookId, monday, today)),
    month: metricValue(metric, await sumRange(bookId, monthStart, today)),
  }

  if (dWords > 0 || dChars > 0 || dChapters > 0) {
    await prisma.writingStat.upsert({
      where: { bookId_day: { bookId, day: today } },
      update: {
        words: { increment: dWords },
        chars: { increment: dChars },
        chapters: { increment: dChapters },
        updatedAt: now,
      },
      create: { bookId, day: today, words: dWords, chars: dChars, chapters: dChapters },
    })
  }

  const todayRow = await prisma.writingStat.findUnique({ where: { bookId_day: { bookId, day: today } } })
  const after = {
    day: metricValue(metric, await sumRange(bookId, today, today)),
    week: metricValue(metric, await sumRange(bookId, monday, today)),
    month: metricValue(metric, await sumRange(bookId, monthStart, today)),
  }
  const justCompleted: ('day' | 'week' | 'month')[] = []
  const hit = (goal: number | undefined, was: number, now2: number) =>
    Boolean(goal && goal > 0 && was < goal && now2 >= goal)
  if (hit(book?.goalDaily, before.day, after.day)) justCompleted.push('day')
  if (hit(book?.goalWeekly, before.week, after.week)) justCompleted.push('week')
  if (hit(book?.goalMonthly, before.month, after.month)) justCompleted.push('month')

  return {
    dayWords: todayRow?.words ?? 0,
    dayChars: todayRow?.chars ?? 0,
    dayChapters: todayRow?.chapters ?? 0,
    weekDone: after.week,
    monthDone: after.month,
    justCompleted,
  }
}

export async function setBookGoals(
  bookId: string,
  metric: string,
  daily: number,
  weekly: number,
  monthly: number,
): Promise<{ ok: true } | { ok: false; error: 'no_premium' | 'bad_input' }> {
  await schemaReady
  if (!(await premiumOkServer())) return { ok: false, error: 'no_premium' }
  const METRICS = ['words', 'chars', 'chapters']
  if (!METRICS.includes(metric)) return { ok: false, error: 'bad_input' }
  const clean = (v: number) => Math.max(0, Math.min(1000000, Math.round(Number(v) || 0)))
  await prisma.book.update({
    where: { id: bookId },
    data: {
      goalMetric: metric,
      goalDaily: clean(daily),
      goalWeekly: clean(weekly),
      goalMonthly: clean(monthly),
    },
  })
  revalidatePath(`/book/${bookId}`)
  return { ok: true }
}

export async function getWritingStats(bookId: string): Promise<{
  stats: { day: string; words: number; chars: number; chapters: number }[]
  goals: { metric: string; daily: number; weekly: number; monthly: number }
  progress: { day: number; week: number; month: number }
}> {
  await schemaReady
  const now = new Date()
  const from = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 181)
  const [rows, book] = await Promise.all([
    prisma.writingStat.findMany({
      where: { bookId, day: { gte: dayKey(from) } },
      select: { day: true, words: true, chars: true, chapters: true },
      orderBy: { day: 'asc' },
    }),
    prisma.book.findUnique({
      where: { id: bookId },
      select: { goalMetric: true, goalDaily: true, goalWeekly: true, goalMonthly: true },
    }),
  ])
  const metric = book?.goalMetric ?? 'words'
  const today = dayKey(now)
  const monday = dayKey(mondayOf(now))
  const monthStart = dayKey(new Date(now.getFullYear(), now.getMonth(), 1))
  const pick = (fromKey: string, toKey: string) =>
    rows.filter((r) => r.day >= fromKey && r.day <= toKey).reduce((a, r) => a + metricValue(metric, r), 0)
  return {
    stats: rows,
    goals: {
      metric,
      daily: book?.goalDaily ?? 0,
      weekly: book?.goalWeekly ?? 0,
      monthly: book?.goalMonthly ?? 0,
    },
    progress: { day: pick(today, today), week: pick(monday, today), month: pick(monthStart, today) },
  }
}

async function takeSnapshot(bookId: string, label: string, force = false) {
  if (!force) {
    const last = await prisma.bookSnapshot.findFirst({
      where: { bookId },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true },
    })
    if (last && Date.now() - last.createdAt.getTime() < SNAPSHOT_MIN_MS) return
  }
  const chapters = await prisma.chapter.findMany({
    where: { bookId },
    orderBy: { order: 'asc' },
    select: { id: true, title: true, content: true, order: true, actName: true },
  })
  const book = await prisma.book.findUnique({ where: { id: bookId }, select: { structure: true } })
  const payload = JSON.stringify({ v: 1, structure: book?.structure ?? null, chapters })
  await prisma.bookSnapshot.create({ data: { bookId, label: label.slice(0, 120), payload } })
  const keep = await prisma.bookSnapshot.findMany({
    where: { bookId },
    orderBy: { createdAt: 'desc' },
    take: SNAPSHOT_KEEP,
    select: { id: true },
  })
  await prisma.bookSnapshot.deleteMany({ where: { bookId, id: { notIn: keep.map((k) => k.id) } } })
}
export type SnapshotRow = { id: string; createdAt: string; label: string }
export async function getBookSnapshots(bookId: string): Promise<SnapshotRow[]> {
  await schemaReady
  const rows = await prisma.bookSnapshot.findMany({
    where: { bookId },
    orderBy: { createdAt: 'desc' },
    take: SNAPSHOT_KEEP,
    select: { id: true, createdAt: true, label: true },
  })
  return rows.map((r) => ({ id: r.id, createdAt: r.createdAt.toISOString(), label: r.label }))
}
export async function createManualSnapshot(bookId: string) {
  await schemaReady
  await takeSnapshot(bookId, (await getLang()) === 'ru' ? 'Ручной снимок' : 'Manual snapshot', true)
  revalidatePath(`/book/${bookId}`)
}
export async function deleteSnapshot(id: string) {
  await schemaReady
  const s = await prisma.bookSnapshot.findUnique({ where: { id }, select: { bookId: true } })
  await prisma.bookSnapshot.delete({ where: { id } })
  if (s) revalidatePath(`/book/${s.bookId}`)
}
async function sweepDeadSceneImages(bookId: string, deadSceneIds: string[]) {
  if (deadSceneIds.length === 0) return
  const rows = await prisma.sceneImage.findMany({
    where: { sceneId: { in: deadSceneIds } },
    select: { id: true },
  })
  if (rows.length === 0) return
  const markers = rows.map((r) => '[img:' + r.id + ']')
  const chapters = await prisma.chapter.findMany({ where: { bookId }, select: { id: true, content: true } })
  for (const ch of chapters) {
    let next = ch.content
    for (const m of markers) next = next.split(m).join('')
    if (next !== ch.content) {
      await prisma.chapter.update({ where: { id: ch.id }, data: { content: next } })
    }
  }
  await prisma.sceneImage.deleteMany({ where: { id: { in: rows.map((r) => r.id) } } })
}
export async function restoreSnapshot(snapshotId: string) {
  await schemaReady
  const snap = await prisma.bookSnapshot.findUnique({ where: { id: snapshotId } })
  if (!snap) return
  const data = JSON.parse(snap.payload) as {
    v: number
    structure: string | null
    chapters: { id: string; title: string; content: string; order: number; actName: string | null }[]
    characters?: { id: string; data: Record<string, unknown> }[]
    locations?: { id: string; data: Record<string, unknown> }[]
    notes?: { id: string; data: Record<string, unknown> }[]
    timelineEvents?: { id: string; data: Record<string, unknown> }[]
    loreEntries?: { id: string; data: Record<string, unknown> }[]
    creatures?: { id: string; data: Record<string, unknown> }[]
  }
  const bookId = snap.bookId
  const payloadIds = new Set(data.chapters.map((c) => c.id))
  const current = await prisma.chapter.findMany({ where: { bookId }, select: { id: true } })
  const deadIds = current.filter((c) => !payloadIds.has(c.id)).map((c) => c.id)
  await prisma.$transaction([
    ...(deadIds.length > 0
      ? [prisma.chapter.deleteMany({ where: { id: { in: deadIds } } })]
      : []),
    ...data.chapters.map((c) =>
      prisma.chapter.upsert({
        where: { id: c.id },
        update: { title: c.title, content: c.content, order: c.order, actName: c.actName },
        create: { id: c.id, bookId, title: c.title, content: c.content, order: c.order, actName: c.actName },
      }),
    ),
    prisma.book.update({ where: { id: bookId }, data: { structure: data.structure } }),
    // Снапшоты переименования (№146) дополнительно хранят текстовые поля библии и заметок для полного Undo.
    ...(data.characters ?? []).map((r) => prisma.character.updateMany({ where: { id: r.id }, data: r.data })),
    ...(data.locations ?? []).map((r) => prisma.location.updateMany({ where: { id: r.id }, data: r.data })),
    ...(data.notes ?? []).map((r) => prisma.note.updateMany({ where: { id: r.id }, data: r.data })),
    ...(data.timelineEvents ?? []).map((r) => prisma.timelineEvent.updateMany({ where: { id: r.id }, data: r.data })),
    ...(data.loreEntries ?? []).map((r) => prisma.loreEntry.updateMany({ where: { id: r.id }, data: r.data })),
    ...(data.creatures ?? []).map((r) => prisma.creature.updateMany({ where: { id: r.id }, data: r.data })),
  ])
  for (const c of data.chapters) {
    await saveChapter(c.id, c.title, c.content, { noSnap: true, noStats: true })
  }
  const survivors = await prisma.scene.findMany({ where: { chapter: { bookId } }, select: { id: true } })
  const liveSceneIds = new Set(survivors.map((s) => s.id))
  const images = await prisma.sceneImage.findMany({ where: { bookId }, select: { id: true, sceneId: true } })
  const goneSceneIds = [...new Set(images.filter((im) => !liveSceneIds.has(im.sceneId)).map((im) => im.sceneId))]
  if (goneSceneIds.length > 0) await sweepDeadSceneImages(bookId, goneSceneIds)
  revalidatePath(`/book/${bookId}`)
}
// --- RENAME TOOL (№146): массовое переименование персонажа/локации по библии и рукописи с Undo через снапшот ---

type RenameKind = 'character' | 'location' | 'creature'

export type RenamePreviewResult =
  | { ok: true; oldName: string; newName: string; total: number; counts: Record<RenameScope, number>; groups: ReturnType<typeof scanBookOccurrences> }
  | { ok: false; error: 'invalid_kind' | 'entity_not_found' | 'empty_name' | 'same_name' }

export type RenameApplyResult =
  | { ok: true; snapshotId: string; counts: Record<RenameScope, number>; total: number; oldName: string; newName: string }
  | { ok: false; error: 'invalid_kind' | 'entity_not_found' | 'empty_name' | 'same_name' | 'no_premium' }

function emptyScopeCounts(): Record<RenameScope, number> {
  return { chapters: 0, characters: 0, creatures: 0, locations: 0, notes: 0, scenes: 0, timeline: 0, lore: 0 }
}

async function loadRenameCorpus(bookId: string) {
  const charFields = scanFieldsForScope('characters').filter((f) => f !== 'body')
  const creatureFields = scanFieldsForScope('creatures').filter((f) => f !== 'body')
  const [chapters, characters, creatures, locations, notes, scenes, timeline, lore] = await Promise.all([
    prisma.chapter.findMany({ where: { bookId }, select: { id: true, title: true, content: true, actName: true } }),
    prisma.character.findMany({ where: { bookId } }),
    prisma.creature.findMany({ where: { bookId } }),
    prisma.location.findMany({ where: { bookId }, select: { id: true, name: true, desc: true } }),
    prisma.note.findMany({ where: { bookId }, select: { id: true, title: true, text: true } }),
    prisma.scene.findMany({ where: { chapter: { bookId } }, select: { id: true, title: true } }),
    prisma.timelineEvent.findMany({ where: { bookId }, select: { id: true, description: true, summary: true, tag: true } }),
    prisma.loreEntry.findMany({ where: { bookId }, select: { id: true, text: true, tags: true } }),
  ])
  const slim = (rows: unknown[], fields: string[]) =>
    rows.map((row) => {
      const r = row as Record<string, unknown>
      const o: Record<string, unknown> = { id: r.id }
      for (const f of fields) o[f] = r[f]
      return o
    })
  return {
    chapters,
    characters: slim(characters, charFields),
    creatures: slim(creatures, creatureFields),
    locations,
    notes,
    scenes,
    timeline,
    lore,
  }
}

async function getRenameEntity(
  bookId: string,
  kind: RenameKind,
  entityId: string,
): Promise<{ name: string; error?: undefined } | { name?: undefined; error: 'invalid_kind' | 'entity_not_found' }> {
  if (kind !== 'character' && kind !== 'location' && kind !== 'creature') return { error: 'invalid_kind' as const }
  if (kind === 'character') {
    const row = await prisma.character.findFirst({ where: { id: entityId, bookId }, select: { id: true, name: true } })
    return row ? { name: row.name } : { error: 'entity_not_found' as const }
  }
  if (kind === 'creature') {
    const row = await prisma.creature.findFirst({ where: { id: entityId, bookId }, select: { id: true, name: true } })
    return row ? { name: row.name } : { error: 'entity_not_found' as const }
  }
  const row = await prisma.location.findFirst({ where: { id: entityId, bookId }, select: { id: true, name: true } })
  return row ? { name: row.name } : { error: 'entity_not_found' as const }
}

export async function previewRenameEntity(
  bookId: string,
  kind: RenameKind,
  entityId: string,
  newName: string,
  opts?: { sourceForm?: string | null },
): Promise<RenamePreviewResult> {
  await schemaReady
  const entity = await getRenameEntity(bookId, kind, entityId)
  if (entity.error) return { ok: false, error: entity.error }
  const next = (newName ?? '').trim()
  const source = (opts?.sourceForm ?? '').trim()
  if (!next) return { ok: false, error: 'empty_name' }
  if (source ? normalizeYo(next) === normalizeYo(source) : next === entity.name.trim()) {
    return { ok: false, error: 'same_name' }
  }

  const pairs = source ? buildFormRenamePairs(source, next) : buildRenamePairs(entity.name, next)
  const corpus = (await loadRenameCorpus(bookId)) as unknown as Parameters<typeof scanBookOccurrences>[0]
  const groups = scanBookOccurrences(corpus, pairs)
  const counts = emptyScopeCounts()
  let total = 0
  for (const g of groups) {
    counts[g.scope] += g.count
    total += g.count
  }
  return { ok: true, oldName: source || entity.name, newName: next, total, counts, groups }
}

/** Счётчики вхождений для чипов «Что ищем» — read-only, один загруз корпуса, scanBookOccurrences по каждой форме. */
export async function getRenameSourceFormCounts(
  bookId: string,
  forms: string[],
): Promise<Record<string, number>> {
  await schemaReady
  const corpus = (await loadRenameCorpus(bookId)) as unknown as Parameters<typeof scanBookOccurrences>[0]
  return countFormsWithScan(corpus, forms.slice(0, 80))
}

/** Read-only кандидаты опечаток по формам карточки (токены длины ≥4 на расстоянии ≤1, кроме форм других сущностей). */
export async function getRenameTypoSuggestions(
  bookId: string,
  kind: RenameKind,
  entityId: string,
): Promise<TypoCandidateGroup[]> {
  await schemaReady
  if (kind !== 'character' && kind !== 'location' && kind !== 'creature') return []
  const card =
    kind === 'character'
      ? await prisma.character.findFirst({ where: { id: entityId, bookId }, select: { id: true, name: true, aliases: true, nicknames: true, nameForms: true } })
      : kind === 'creature'
        ? await prisma.creature.findFirst({ where: { id: entityId, bookId }, select: { id: true, name: true, aliases: true, nicknames: true, nameForms: true } })
        : await prisma.location.findFirst({ where: { id: entityId, bookId }, select: { id: true, name: true } })
  if (!card) return []

  const forms = listEntitySourceForms(card).map((f) => f.value)
  const [otherChars, otherLocs, otherCreatures, chapters] = await Promise.all([
    prisma.character.findMany({ where: { bookId, id: { not: entityId } }, select: { name: true, aliases: true, nicknames: true, nameForms: true } }),
    prisma.location.findMany({ where: { bookId, id: { not: entityId } }, select: { name: true } }),
    prisma.creature.findMany({ where: { bookId, id: { not: entityId } }, select: { name: true, aliases: true, nicknames: true, nameForms: true } }),
    prisma.chapter.findMany({ where: { bookId }, orderBy: { order: 'asc' }, select: { id: true, title: true, content: true } }),
  ])
  const excludeForms: string[] = []
  for (const c of otherChars) for (const f of listEntitySourceForms(c)) excludeForms.push(f.value)
  for (const l of otherLocs) excludeForms.push(l.name)
  for (const cr of otherCreatures) for (const f of listEntitySourceForms(cr)) excludeForms.push(f.value)
  return collectTypoCandidates(chapters, forms, excludeForms)
}

async function takeRenameSnapshot(bookId: string, label: string): Promise<string> {
  const [book, chapters, characters, creatures, locations, notes, timelineEvents, loreEntries] = await Promise.all([
    prisma.book.findUnique({ where: { id: bookId }, select: { structure: true } }),
    prisma.chapter.findMany({ where: { bookId }, orderBy: { order: 'asc' }, select: { id: true, title: true, content: true, order: true, actName: true } }),
    prisma.character.findMany({ where: { bookId } }),
    prisma.creature.findMany({ where: { bookId } }),
    prisma.location.findMany({ where: { bookId } }),
    prisma.note.findMany({ where: { bookId } }),
    prisma.timelineEvent.findMany({ where: { bookId } }),
    prisma.loreEntry.findMany({ where: { bookId } }),
  ])
  const pick = (rows: Record<string, unknown>[], scope: RenameScope) => {
    const fields = scanFieldsForScope(scope).filter((f) => f !== 'body')
    return rows.map((r) => {
      const data: Record<string, unknown> = {}
      for (const f of fields) if (f in r) data[f] = r[f]
      return { id: String(r.id), data }
    })
  }
  const payload = JSON.stringify({
    v: 2,
    structure: book?.structure ?? null,
    chapters,
    characters: pick(characters as unknown as Record<string, unknown>[], 'characters'),
    creatures: pick(creatures as unknown as Record<string, unknown>[], 'creatures'),
    locations: pick(locations as unknown as Record<string, unknown>[], 'locations'),
    notes: pick(notes as unknown as Record<string, unknown>[], 'notes'),
    timelineEvents: pick(timelineEvents as unknown as Record<string, unknown>[], 'timeline'),
    loreEntries: pick(loreEntries as unknown as Record<string, unknown>[], 'lore'),
  })
  const snap = await prisma.bookSnapshot.create({ data: { bookId, label: label.slice(0, 120), payload } })
  const keep = await prisma.bookSnapshot.findMany({
    where: { bookId },
    orderBy: { createdAt: 'desc' },
    take: SNAPSHOT_KEEP,
    select: { id: true },
  })
  await prisma.bookSnapshot.deleteMany({ where: { bookId, id: { notIn: keep.map((k) => k.id) } } })
  return snap.id
}

export async function renameEntityAcrossBook(
  bookId: string,
  kind: RenameKind,
  entityId: string,
  newName: string,
  opts?: { sourceForm?: string | null },
): Promise<RenameApplyResult> {
  await schemaReady
  if (kind === 'creature' && !(await premiumOkServer())) return { ok: false, error: 'no_premium' }
  const entity = await getRenameEntity(bookId, kind, entityId)
  if (entity.error) return { ok: false, error: entity.error }
  const next = (newName ?? '').trim()
  const source = (opts?.sourceForm ?? '').trim()
  if (!next) return { ok: false, error: 'empty_name' }
  if (source ? normalizeYo(next) === normalizeYo(source) : next === entity.name.trim()) {
    return { ok: false, error: 'same_name' }
  }

  const snapshotId = await takeRenameSnapshot(bookId, `Переименование: ${source || entity.name} → ${next}`)
  const pairs = source ? buildFormRenamePairs(source, next) : buildRenamePairs(entity.name, next)
  const renameMainName = !source || normalizeYo(source) === normalizeYo(entity.name)
  const corpus = (await loadRenameCorpus(bookId)) as unknown as Record<RenameScope, Record<string, unknown>[]>
  const groups = scanBookOccurrences(corpus as unknown as Parameters<typeof scanBookOccurrences>[0], pairs)
  const counts = emptyScopeCounts()
  let total = 0
  for (const g of groups) {
    counts[g.scope] += g.count
    total += g.count
  }

  const ops: import('@prisma/client').Prisma.PrismaPromise<unknown>[] = []
  for (const scope of Object.keys(corpus) as RenameScope[]) {
    const rows = corpus[scope] ?? []
    const fields = scanFieldsForScope(scope).filter((f) => f !== 'body')
    for (const row of rows) {
      const id = String(row.id)
      const patch: Record<string, unknown> = {}
      for (const field of fields) {
        const val = row[field]
        if (typeof val !== 'string' || !val) continue
        let updated = applyRenameToText(val, pairs)
        if (field === 'aliases' || field === 'nameForms' || field === 'nicknames') {
          updated = updated.split(',').map((s) => s.trim()).filter(Boolean).join(', ')
        }
        if (updated !== val) patch[field] = updated
      }
      if (id === entityId && renameMainName) patch.name = next
      if (Object.keys(patch).length === 0) continue
      if (scope === 'chapters') ops.push(prisma.chapter.updateMany({ where: { id }, data: patch }))
      else if (scope === 'characters') ops.push(prisma.character.updateMany({ where: { id }, data: patch }))
      else if (scope === 'creatures') ops.push(prisma.creature.updateMany({ where: { id }, data: patch }))
      else if (scope === 'locations') ops.push(prisma.location.updateMany({ where: { id }, data: patch }))
      else if (scope === 'notes') ops.push(prisma.note.updateMany({ where: { id }, data: patch }))
      else if (scope === 'scenes') ops.push(prisma.scene.updateMany({ where: { id }, data: patch }))
      else if (scope === 'timeline') ops.push(prisma.timelineEvent.updateMany({ where: { id }, data: patch }))
      else if (scope === 'lore') ops.push(prisma.loreEntry.updateMany({ where: { id }, data: patch }))
    }
  }
  if (ops.length > 0) await prisma.$transaction(ops)
  try {
    revalidatePath(`/book/${bookId}`)
  } catch {
    // Вне HTTP-контекста Next (автономный вызов) static generation store отсутствует — пропускаем инвалидацию.
  }
  return { ok: true, snapshotId, counts, total, oldName: source || entity.name, newName: next }
}

// --- BESTIARY (№156): существа книги — Pro-модуль с формами, упоминаниями, ареалом и серверным гейтом premiumOkServer ---

export type CreatureRow = {
  id: string
  bookId: string
  name: string
  kind: string
  danger: number
  habitatLocationId: string | null
  habitatName: string | null
  desc: string
  abilities: string
  weaknesses: string
  imageBase64: string | null
  aliases: string
  nameForms: string
  nicknames: string
  createdAt: string
}

type CreatureDbRow = {
  id: string
  bookId: string
  name: string
  kind: string
  danger: number
  habitatLocationId: string | null
  desc: string
  abilities: string
  weaknesses: string
  imageBase64: string | null
  aliases: string
  nameForms: string
  nicknames: string
  createdAt: Date
  habitat?: { name: string } | null
}

function toCreatureRow(r: CreatureDbRow): CreatureRow {
  return {
    id: r.id,
    bookId: r.bookId,
    name: r.name,
    kind: r.kind,
    danger: r.danger,
    habitatLocationId: r.habitatLocationId,
    habitatName: r.habitat?.name ?? null,
    desc: r.desc,
    abilities: r.abilities,
    weaknesses: r.weaknesses,
    imageBase64: r.imageBase64,
    aliases: r.aliases,
    nameForms: r.nameForms,
    nicknames: r.nicknames,
    createdAt: r.createdAt.toISOString(),
  }
}

export async function getCreatures(bookId: string): Promise<CreatureRow[]> {
  await schemaReady
  const rows = await prisma.creature.findMany({
    where: { bookId },
    orderBy: [{ danger: 'desc' }, { name: 'asc' }],
    include: { habitat: { select: { name: true } } },
  })
  return rows.map(toCreatureRow)
}

async function validHabitatForBook(bookId: string, raw: unknown): Promise<string | null> {
  const id = typeof raw === 'string' ? raw.trim() : ''
  if (!id) return null
  const loc = await prisma.location.findFirst({ where: { id, bookId }, select: { id: true } })
  return loc ? loc.id : null
}

export async function createCreature(
  bookId: string,
  fd: FormData,
): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  await schemaReady
  if (!(await premiumOkServer())) return { ok: false, error: 'no_premium' }
  const name = String(fd.get('name') ?? '').trim()
  if (!name) return { ok: false, error: 'empty_name' }
  const img = await readImageField(fd, 'image')
  const habitatLocationId = await validHabitatForBook(bookId, fd.get('habitatLocationId'))
  const row = await prisma.creature.create({
    data: {
      bookId,
      name,
      kind: parseCreatureKind(fd.get('kind')),
      danger: parseCreatureDanger(fd.get('danger')),
      habitatLocationId,
      desc: String(fd.get('desc') ?? ''),
      abilities: String(fd.get('abilities') ?? ''),
      weaknesses: String(fd.get('weaknesses') ?? ''),
      imageBase64: img.keep ? null : img.value ?? null,
      aliases: String(fd.get('aliases') ?? ''),
      nameForms: String(fd.get('nameForms') ?? ''),
      nicknames: String(fd.get('nicknames') ?? ''),
    },
  })
  revalidatePath(`/book/${bookId}`)
  return { ok: true, id: row.id }
}

export async function saveCreature(
  id: string,
  fd: FormData,
): Promise<{ ok: true } | { ok: false; error: string }> {
  await schemaReady
  if (!(await premiumOkServer())) return { ok: false, error: 'no_premium' }
  const cur = await prisma.creature.findUnique({ where: { id } })
  if (!cur) return { ok: false, error: 'not_found' }
  const name = String(fd.get('name') ?? '').trim() || cur.name
  const img = await readImageField(fd, 'image')
  const patch: Record<string, unknown> = {
    name,
    kind: parseCreatureKind(fd.get('kind')),
    danger: parseCreatureDanger(fd.get('danger')),
    habitatLocationId: await validHabitatForBook(cur.bookId, fd.get('habitatLocationId')),
    desc: String(fd.get('desc') ?? ''),
    abilities: String(fd.get('abilities') ?? ''),
    weaknesses: String(fd.get('weaknesses') ?? ''),
    aliases: String(fd.get('aliases') ?? ''),
    nameForms: String(fd.get('nameForms') ?? ''),
    nicknames: String(fd.get('nicknames') ?? ''),
  }
  if (img.clear) patch.imageBase64 = null
  else if (!img.keep && img.value !== null) patch.imageBase64 = img.value
  await prisma.creature.updateMany({ where: { id }, data: patch })
  revalidatePath(`/book/${cur.bookId}`)
  return { ok: true }
}

export async function deleteCreature(id: string): Promise<{ ok: boolean }> {
  await schemaReady
  if (!(await premiumOkServer())) return { ok: false }
  const cur = await prisma.creature.findUnique({ where: { id }, select: { bookId: true } })
  await prisma.creature.deleteMany({ where: { id } })
  if (cur) revalidatePath(`/book/${cur.bookId}`)
  return { ok: true }
}

/** Упоминания существа по формам карточки (name/aliases/nameForms/nicknames) через findFormMentions по главам. */
export async function getCreatureMentions(creatureId: string): Promise<{
  mentions: { id: string; chapterId: string; chapterTitle: string; pos: number; len: number; form: string; snippet: string }[]
  total: number
  chaptersWithMentions: number
}> {
  await schemaReady
  const cr = await prisma.creature.findUnique({ where: { id: creatureId } })
  if (!cr) return { mentions: [], total: 0, chaptersWithMentions: 0 }
  const forms = buildFormSet({ name: cr.name, aliases: cr.aliases, nameForms: cr.nameForms, nicknames: cr.nicknames })
  const chapters = await prisma.chapter.findMany({
    where: { bookId: cr.bookId },
    orderBy: { order: 'asc' },
    select: { id: true, title: true, content: true },
  })
  const mentions: { id: string; chapterId: string; chapterTitle: string; pos: number; len: number; form: string; snippet: string }[] = []
  const chSet = new Set<string>()
  for (const ch of chapters) {
    const text = ch.content ?? ''
    const hits = findFormMentions(text, forms)
    if (hits.length === 0) continue
    chSet.add(ch.id)
    for (const h of hits) {
      const len = h.end - h.start
      mentions.push({
        id: `${ch.id}:${h.start}`,
        chapterId: ch.id,
        chapterTitle: ch.title,
        pos: h.start,
        len,
        form: h.form,
        snippet: snippetAround(text, h.start, len),
      })
    }
  }
  return { mentions, total: mentions.length, chaptersWithMentions: chSet.size }
}

// --- NOTES ---
export type NoteRow = {


  id: string
  title: string
  text: string
  kind: string
  done: boolean
  color: string
  pinned: boolean
  order: number
  imageBase64: string | null
  posX: number | null
  posY: number | null
  createdAt: string
}

type NoteDbRow = {
  id: string
  title: string
  text: string
  kind: string
  done: boolean
  color: string
  pinned: boolean
  order: number
  imageBase64: string | null
  posX: number | null
  posY: number | null
  createdAt: Date
}

function toNoteRow(r: NoteDbRow): NoteRow {
  return {
    id: r.id,
    title: r.title,
    text: r.text,
    kind: r.kind,
    done: r.done,
    color: r.color,
    pinned: r.pinned,
    order: r.order,
    imageBase64: r.imageBase64,
    posX: r.posX,
    posY: r.posY,
    createdAt: r.createdAt.toISOString(),
  }
}

export async function getNotes(bookId: string): Promise<NoteRow[]> {
  await schemaReady
  const rows = await prisma.note.findMany({ where: { bookId }, orderBy: { createdAt: 'asc' } })
  return rows.map(toNoteRow)
}

export async function createNote(bookId: string, fd?: FormData) {
  await schemaReady
  const title = ((fd?.get('title') as string) ?? '').trim()
  await prisma.note.create({ data: { bookId, title } })
  revalidatePath(`/book/${bookId}`)
}

/** Новая заметка прямо на доске: возвращает созданную строку (для мгновенного редактирования). */
export async function createBoardNote(bookId: string, color = ''): Promise<NoteRow> {
  await schemaReady
  const last = await prisma.note.findFirst({ where: { bookId }, orderBy: { order: 'desc' }, select: { order: true } })
  const row = await prisma.note.create({
    data: { bookId, title: '', text: '', color, order: (last?.order ?? 0) + 1 },
  })
  revalidatePath(`/book/${bookId}`)
  return toNoteRow(row)
}

export async function setNotePinned(id: string, pinned: boolean) {
  await schemaReady
  const n = await prisma.note.findUnique({ where: { id }, select: { bookId: true } })
  if (!n) return
  await prisma.note.updateMany({ where: { id }, data: { pinned } })
  revalidatePath(`/book/${n.bookId}`)
}

export async function setNoteDone(id: string, done: boolean) {
  await schemaReady
  const n = await prisma.note.findUnique({ where: { id }, select: { bookId: true } })
  if (!n) return
  await prisma.note.updateMany({ where: { id }, data: { done } })
  revalidatePath(`/book/${n.bookId}`)
}

/** Сохранение ручного порядка заметок на доске (order = 0..n-1). */
export async function saveNoteOrder(ids: string[]): Promise<void> {
  await schemaReady
  await Promise.all(ids.map((id, i) => prisma.note.updateMany({ where: { id }, data: { order: i } })))
}

export async function saveNote(id: string, fd: FormData) {
  await schemaReady
  const title = ((fd.get('title') as string) ?? '').trim()
  const text = (fd.get('text') as string) ?? ''
  const kind = (fd.get('kind') as string) ?? 'other'
  const done = fd.get('done') === '1'
  const img = await readImageField(fd, 'image')
  const note = await prisma.note.findUnique({ where: { id }, select: { bookId: true } })
  if (!note) return
  await prisma.note.update({
    where: { id },
    data: {
      title,
      text,
      kind,
      done,
      ...(img.clear ? { imageBase64: null } : img.keep ? {} : { imageBase64: img.value }),
    },
  })
  revalidatePath(`/book/${note.bookId}`)
}

export async function toggleNoteDone(id: string) {
  await schemaReady
  const n = await prisma.note.findUnique({ where: { id }, select: { bookId: true, done: true } })
  if (!n) return
  await prisma.note.update({ where: { id }, data: { done: !n.done } })
  revalidatePath(`/book/${n.bookId}`)
}

export async function moveNote(id: string, x: number, y: number) {
  await schemaReady
  await prisma.note.update({ where: { id }, data: { posX: x, posY: y } })
}

export async function deleteNote(id: string) {
  await schemaReady
  const n = await prisma.note.findUnique({ where: { id }, select: { bookId: true } })
  if (!n) return
  await prisma.note.delete({ where: { id } })
  revalidatePath(`/book/${n.bookId}`)
}

// --- BOOK STATUS ---
export async function setBookStatus(bookId: string, status: string) {
  await schemaReady
  const st = status === 'idea' || status === 'archive' ? status : 'active'
  await prisma.book.update({ where: { id: bookId }, data: { status: st } })
  revalidatePath('/')
  revalidatePath(`/book/${bookId}`)
}

export async function setSeriesStatus(seriesId: string, status: string) {
  await schemaReady
  const st = status === 'idea' || status === 'archive' ? status : 'active'
  await prisma.book.updateMany({ where: { seriesId }, data: { status: st } })
  revalidatePath('/')
}

// --- STORYLINES ---
export type StorylineRow = {
  id: string
  name: string
  beats: {
    id: string
    title: string
    summary: string
    chapterId: string | null
    chapterTitle: string | null
    chapterOrder: number | null
    eventId: string | null
    eventLabel: string | null
    eventYear: number | null
    eventDay: number | null
    characters: { id: string; name: string; roleLabel: string }[]
    lines: { id: string; name: string }[]
  }[]
}

export type CanvasBeat = {
  id: string
  title: string
  summary: string
  chapterId: string | null
  chapterTitle: string | null
  eventId: string | null
  characters: { id: string; name: string }[]
  lines: { id: string; name: string }[]
  canvasX: number | null
  canvasY: number | null
}
export async function getCanvasBeats(bookId: string): Promise<CanvasBeat[]> {
  await schemaReady
  const rows = await prisma.plotBeat.findMany({
    where: { bookId },
    include: {
      chapter: { select: { title: true } },
      characters: { include: { character: { select: { id: true, name: true } } } },
      lines: { include: { line: { select: { id: true, name: true } } } },
    },
  })
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    summary: r.summary,
    chapterId: r.chapterId,
    chapterTitle: r.chapter?.title ?? null,
    eventId: r.eventId,
    characters: r.characters.map((c) => ({ id: c.character.id, name: c.character.name })),
    lines: r.lines.map((l) => ({ id: l.line.id, name: l.line.name })),
    canvasX: r.canvasX,
    canvasY: r.canvasY,
  }))
}
export async function getBeatLinks(bookId: string): Promise<{ id: string; aId: string; bId: string }[]> {
  await schemaReady
  const rows = await prisma.beatLink.findMany({ where: { a: { bookId } } })
  return rows.map((r) => ({ id: r.id, aId: r.aId, bId: r.bId }))
}
export async function moveBeatOnCanvas(id: string, x: number, y: number) {
  await schemaReady
  await prisma.plotBeat.update({ where: { id }, data: { canvasX: Math.round(x), canvasY: Math.round(y) } })
}
export async function linkBeats(aId: string, bId: string) {
  await schemaReady
  if (!aId || !bId || aId === bId) return
  const dup = await prisma.beatLink.findFirst({ where: { OR: [{ aId, bId }, { aId: bId, bId: aId }] } })
  if (dup) return
  await prisma.beatLink.create({ data: { aId, bId } })
}
export async function unlinkBeats(linkId: string) {
  await schemaReady
  await prisma.beatLink.delete({ where: { id: linkId } })
}
export async function createBeatAt(bookId: string, x: number, y: number) {
  await schemaReady
  const b = await prisma.plotBeat.create({
    data: { bookId, title: '', summary: '', canvasX: Math.round(x), canvasY: Math.round(y) },
  })
  revalidatePath(`/book/${bookId}`)
  return b.id
}

export async function getStorylines(bookId: string): Promise<StorylineRow[]> {
  await schemaReady
  const lang = await getLang()
  const rows = await prisma.storyline.findMany({
    where: { bookId },
    orderBy: { order: 'asc' },
    include: {
      beats: {
        orderBy: { order: 'asc' },
        include: {
          beat: {
            include: {
              chapter: { select: { title: true, order: true } },
              event: { select: { description: true, bookYear: true, bookDay: true } },
              characters: { include: { character: { select: { id: true, name: true, role: true } } } },
              lines: { include: { line: { select: { id: true, name: true } } } },
            },
          },
        },
      },
    },
  })
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    beats: r.beats.map((bl) => {
      const b = bl.beat
      return {
        id: b.id,
        title: b.title,
        summary: b.summary,
        chapterId: b.chapterId,
        chapterTitle: b.chapter?.title ?? null,
        chapterOrder: b.chapter?.order ?? null,
        eventId: b.eventId,
        eventLabel: b.event?.description ?? null,
        eventYear: b.event?.bookYear ?? null,
        eventDay: b.event?.bookDay ?? null,
        characters: b.characters.map((bc) => {
          const role = ROLES.find((x) => x.key === bc.character.role)
          return {
            id: bc.character.id,
            name: bc.character.name,
            roleLabel: role ? (lang === 'ru' ? role.ru : role.en) : bc.character.role,
          }
        }),
        lines: b.lines.map((x) => ({ id: x.line.id, name: x.line.name })),
      }
    }),
  }))
}

export async function getBookBeats(bookId: string): Promise<{ id: string; title: string }[]> {
  await schemaReady
  const rows = await prisma.plotBeat.findMany({ where: { bookId }, select: { id: true, title: true } })
  return rows.map((r) => ({ id: r.id, title: r.title }))
}

export async function createStoryline(bookId: string, fd: FormData) {
  await schemaReady
  const name = ((fd.get('name') as string) ?? '').trim()
  if (!name) return
  const count = await prisma.storyline.count({ where: { bookId } })
  await prisma.storyline.create({ data: { bookId, name, order: count + 1 } })
  revalidatePath(`/book/${bookId}`)
}

export async function saveStoryline(id: string, fd: FormData) {
  await schemaReady
  const name = ((fd.get('name') as string) ?? '').trim()
  if (!name) return
  const line = await prisma.storyline.findUnique({ where: { id }, select: { bookId: true } })
  if (!line) return
  await prisma.storyline.update({ where: { id }, data: { name } })
  revalidatePath(`/book/${line.bookId}`)
}

export async function deleteStoryline(id: string) {
  await schemaReady
  const line = await prisma.storyline.findUnique({ where: { id }, select: { bookId: true } })
  if (!line) return
  const links = await prisma.beatLine.findMany({ where: { lineId: id }, select: { beatId: true } })
  await prisma.beatLine.deleteMany({ where: { lineId: id } })
  for (const l of links) {
    const left = await prisma.beatLine.count({ where: { beatId: l.beatId } })
    if (left === 0) await prisma.plotBeat.delete({ where: { id: l.beatId } })
  }
  await prisma.storyline.delete({ where: { id } })
  revalidatePath(`/book/${line.bookId}`)
}

/**
 * Применение шаблона сюжета: создаёт новую линию и её биты (существующие линии не изменяются).
 * Единый Pro-гейт — клиентский usePremium('plotTemplates'); параллельная проверка локального плана удалена (№153).
 */
export async function applyPlotTemplate(
  bookId: string,
  templateId: string,
  lang: 'ru' | 'en',
): Promise<{ ok: true; lineId: string } | { ok: false; error: 'bad_template' }> {
  await schemaReady
  const tpl = getPlotTemplate(templateId)
  if (!tpl) return { ok: false, error: 'bad_template' }
  const book = await prisma.book.findUnique({ where: { id: bookId }, select: { id: true } })
  if (!book) return { ok: false, error: 'bad_template' }
  const locale = lang === 'en' ? tpl.en : tpl.ru
  const count = await prisma.storyline.count({ where: { bookId } })
  const siblings = await prisma.storyline.findMany({ where: { bookId }, select: { name: true } })
  const taken = new Set(siblings.map((s) => s.name))
  let lineName = locale.name
  let dup = 2
  while (taken.has(lineName)) {
    lineName = `${locale.name} (${dup})`
    dup += 1
  }
  const line = await prisma.storyline.create({
    data: { bookId, name: lineName, order: count + 1 },
  })
  let order = 0
  for (const beatTitle of locale.beats) {
    order += 1
    const beat = await prisma.plotBeat.create({ data: { bookId, lineId: line.id, title: beatTitle } })
    await prisma.beatLine.create({ data: { lineId: line.id, beatId: beat.id, order } })
  }
  revalidatePath(`/book/${bookId}`)
  return { ok: true, lineId: line.id }
}

export async function moveStoryline(id: string, dir: number) {
  await schemaReady
  const line = await prisma.storyline.findUnique({ where: { id }, select: { bookId: true } })
  if (!line) return
  const siblings = await prisma.storyline.findMany({
    where: { bookId: line.bookId },
    orderBy: { order: 'asc' },
    select: { id: true },
  })
  const idx = siblings.findIndex((s) => s.id === id)
  const target = idx + dir
  if (idx < 0 || target < 0 || target >= siblings.length) return
  const ids = siblings.map((s) => s.id)
  const [m] = ids.splice(idx, 1)
  ids.splice(target, 0, m)
  await prisma.$transaction(
    ids.map((sid, i) => prisma.storyline.update({ where: { id: sid }, data: { order: i + 1 } })),
  )
  revalidatePath(`/book/${line.bookId}`)
}

export async function reorderBeats(lineId: string, beatIds: string[]) {
  await schemaReady
  const line = await prisma.storyline.findUnique({ where: { id: lineId }, select: { bookId: true } })
  if (!line || !line.bookId) return
  const rows = await prisma.beatLine.findMany({ where: { lineId }, select: { id: true, beatId: true } })
  if (rows.length !== beatIds.length) return
  const known = new Set(rows.map((r) => r.beatId))
  if (new Set(beatIds).size !== beatIds.length) return
  if (!beatIds.every((id) => known.has(id))) return
  const byBeat = new Map(rows.map((r) => [r.beatId, r.id]))
  await prisma.$transaction(
    beatIds.map((beatId, i) =>
      prisma.beatLine.update({ where: { id: byBeat.get(beatId)! }, data: { order: i + 1 } }),
    ),
  )
  revalidatePath(`/book/${line.bookId}`)
}

export async function createBeat(lineId: string, fd: FormData) {
  await schemaReady
  const title = ((fd.get('title') as string) ?? '').trim()
  const line = await prisma.storyline.findUnique({ where: { id: lineId }, select: { bookId: true } })
  if (!line || !line.bookId) return
  const count = await prisma.beatLine.count({ where: { lineId } })
  const beat = await prisma.plotBeat.create({
    data: { bookId: line.bookId, lineId, title },
  })
  await prisma.beatLine.create({ data: { lineId, beatId: beat.id, order: count + 1 } })
  revalidatePath(`/book/${line.bookId}`)
}

export async function saveBeat(id: string, fd: FormData) {
  await schemaReady
  const title = ((fd.get('title') as string) ?? '').trim()
  const summary = (fd.get('summary') as string) ?? ''
  const chapterId = ((fd.get('chapterId') as string) ?? '') || null
  const eventId = ((fd.get('eventId') as string) ?? '') || null
  const beat = await prisma.plotBeat.findUnique({ where: { id }, select: { bookId: true } })
  if (!beat || !beat.bookId) return
  await prisma.plotBeat.update({ where: { id }, data: { title, summary, chapterId, eventId } })
  const charIds = fd.getAll('charIds').map((v) => String(v))
  await prisma.beatCharacter.deleteMany({ where: { beatId: id } })
  for (const cid of charIds) {
    await prisma.beatCharacter.create({ data: { beatId: id, characterId: cid } })
  }
  revalidatePath(`/book/${beat.bookId}`)
}

export async function deleteBeat(id: string) {
  await schemaReady
  const beat = await prisma.plotBeat.findUnique({ where: { id }, select: { bookId: true } })
  if (!beat || !beat.bookId) return
  await prisma.plotBeat.delete({ where: { id } })
  revalidatePath(`/book/${beat.bookId}`)
}

export async function unlinkBeat(lineId: string, beatId: string) {
  await schemaReady
  const line = await prisma.storyline.findUnique({ where: { id: lineId }, select: { bookId: true } })
  if (!line) return
  await prisma.beatLine.deleteMany({ where: { lineId, beatId } })
  const left = await prisma.beatLine.count({ where: { beatId } })
  if (left === 0) await prisma.plotBeat.delete({ where: { id: beatId } })
  revalidatePath(`/book/${line.bookId}`)
}

export async function linkBeat(lineId: string, fd: FormData) {
  await schemaReady
  const beatId = ((fd.get('beatId') as string) ?? '') || null
  if (!beatId) return
  const line = await prisma.storyline.findUnique({ where: { id: lineId }, select: { bookId: true } })
  if (!line) return
  const exists = await prisma.beatLine.findUnique({ where: { beatId_lineId: { beatId, lineId } } })
  if (exists) return
  const count = await prisma.beatLine.count({ where: { lineId } })
  await prisma.beatLine.create({ data: { lineId, beatId, order: count + 1 } })
  revalidatePath(`/book/${line.bookId}`)
}

export async function moveBeat(lineId: string, id: string, dir: number) {
  await schemaReady
  const line = await prisma.storyline.findUnique({ where: { id: lineId }, select: { bookId: true } })
  if (!line) return
  const siblings = await prisma.beatLine.findMany({
    where: { lineId },
    orderBy: { order: 'asc' },
    select: { id: true, beatId: true },
  })
  const idx = siblings.findIndex((s) => s.beatId === id)
  const target = idx + dir
  if (idx < 0 || target < 0 || target >= siblings.length) return
  const a = siblings[idx]
  const b = siblings[target]
  await prisma.$transaction([
    prisma.beatLine.update({ where: { id: a.id }, data: { order: target + 1 } }),
    prisma.beatLine.update({ where: { id: b.id }, data: { order: idx + 1 } }),
  ])
  revalidatePath(`/book/${line.bookId}`)
}

// --- DOCX IMPORT ---
export async function importBookFromDocx(
  fd: FormData,
): Promise<{ ok: true; bookId: string } | { ok: false; error: string }> {
  await schemaReady
  try {
    const file = fd.get('file')
    if (!(file instanceof File) || file.size === 0) return { ok: false, error: 'Файл не выбран или пуст' }
    const name = file.name.toLowerCase()
    if (!name.endsWith('.docx')) {
      return {
        ok: false,
        error: 'Формат .doc не поддерживается. Сохраните файл как .docx в Word или LibreOffice и попробуйте снова.',
      }
    }
    const buffer = Buffer.from(await file.arrayBuffer())
    const { coverBase64, chapters } = await importDocx(buffer)
    const bookTitle = file.name.replace(/\.docx?$/i, '')
    const book = await prisma.book.create({
      data: { title: bookTitle, coverBase64, status: 'active', exportMeta: true },
    })
    for (let i = 0; i < chapters.length; i++) {
      await prisma.chapter.create({
        data: { bookId: book.id, title: chapters[i].title, content: chapters[i].content, order: i + 1 },
      })
    }
    revalidatePath('/')
    return { ok: true, bookId: book.id }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Ошибка импорта' }
  }
}

export async function importChaptersFromDocx(
  bookId: string,
  fd: FormData,
): Promise<{ ok: true } | { ok: false; error: string }> {
  await schemaReady
  try {
    const file = fd.get('file')
    if (!(file instanceof File) || file.size === 0) return { ok: false, error: 'Файл не выбран или пуст' }
    const name = file.name.toLowerCase()
    if (!name.endsWith('.docx')) {
      return {
        ok: false,
        error: 'Формат .doc не поддерживается. Сохраните файл как .docx в Word или LibreOffice и попробуйте снова.',
      }
    }
    const book = await prisma.book.findUnique({ where: { id: bookId }, select: { id: true } })
    if (!book) return { ok: false, error: 'Книга не найдена' }
    const buffer = Buffer.from(await file.arrayBuffer())
    const { chapters } = await importDocx(buffer)
    const maxOrd = await prisma.chapter.aggregate({ where: { bookId }, _max: { order: true } })
    let next = (maxOrd._max.order ?? 0) + 1
    for (const ch of chapters) {
      await prisma.chapter.create({ data: { bookId, title: ch.title, content: ch.content, order: next++ } })
    }
    revalidatePath(`/book/${bookId}`)
    return { ok: true }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Ошибка импорта' }
  }
}

export async function importChaptersFromFb2(
  bookId: string,
  fd: FormData,
): Promise<{ ok: true; chapters: number; footnotes: number } | { ok: false; error: string }> {
  await schemaReady
  try {
    const file = fd.get('file')
    if (!(file instanceof File) || file.size === 0) return { ok: false, error: 'Файл не выбран или пуст' }
    if (!file.name.toLowerCase().endsWith('.fb2')) {
      return { ok: false, error: 'Импорт поддерживает файлы .fb2' }
    }
    const book = await prisma.book.findUnique({ where: { id: bookId }, select: { id: true } })
    if (!book) return { ok: false, error: 'Книга не найдена' }
    const xml = await file.text()
    const doc = parseFb2(xml)
    if (doc.chapters.length === 0) return { ok: false, error: 'В файле не найдено глав' }
    const maxOrd = await prisma.chapter.aggregate({ where: { bookId }, _max: { order: true } })
    let next = (maxOrd._max.order ?? 0) + 1
    let fnCount = 0
    for (const ch of doc.chapters) {
      const created = await prisma.chapter.create({
        data: { bookId, title: ch.title, content: ch.content, order: next++, actName: ch.actName },
      })
      let content = ch.content
      for (const [placeholder, fb2Id] of ch.noteRefs) {
        const text = doc.footnotes.get(fb2Id) ?? ''
        const fn = await prisma.footnote.create({ data: { chapterId: created.id, text } })
        content = content.split(placeholder).join('[fn:' + fn.id + ']')
        fnCount += 1
      }
      if (content !== ch.content) {
        await prisma.chapter.update({ where: { id: created.id }, data: { content } })
      }
    }
    revalidatePath(`/book/${bookId}`)
    return { ok: true, chapters: doc.chapters.length, footnotes: fnCount }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Ошибка импорта' }
  }
}

// --- DICT ---
export type DictRow = {
  id: string
  key: string
  word: string
  meaning: string
  forms: { d: string; b: string }[]
  groupId: string | null
}

function makeKey(word: string): string {
  return word.toLowerCase().replace(/\s+/g, '_').replace(/[^\p{L}\p{N}_-]/gu, '').slice(0, 40) || 'w'
}

export async function getDict(bookId: string): Promise<DictRow[]> {
  await schemaReady
  const rows = await prisma.dictEntry.findMany({ where: { bookId }, orderBy: { key: 'asc' } })
  return rows.map((r) => ({
    id: r.id,
    key: r.key,
    word: r.word,
    meaning: r.meaning,
    forms: parseForms(r.forms),
    groupId: r.groupId,
  }))
}

export type DictGroupRow = { id: string; name: string; slug: string; color: string }
export async function getDictGroups(bookId: string): Promise<DictGroupRow[]> {
  await schemaReady
  const rows = await prisma.dictGroup.findMany({ where: { bookId }, orderBy: { name: 'asc' } })
  return rows.map((r) => ({ id: r.id, name: r.name, slug: r.slug, color: r.color }))
}
export async function createDictGroup(bookId: string, name: string, color: string) {
  await schemaReady
  const n = name.trim()
  if (!n) return
  let slug = makeKey(n)
  if (await prisma.dictGroup.findUnique({ where: { bookId_slug: { bookId, slug } } })) {
    let k = 2
    while (await prisma.dictGroup.findUnique({ where: { bookId_slug: { bookId, slug: slug + k } } })) k++
    slug = slug + k
  }
  await prisma.dictGroup.create({ data: { bookId, name: n, slug, color } })
  revalidatePath(`/book/${bookId}`)
}
export async function renameDictGroup(id: string, name: string) {
  await schemaReady
  const n = name.trim()
  if (!n) return
  const g = await prisma.dictGroup.findUnique({ where: { id }, select: { id: true, bookId: true, slug: true } })
  if (!g) return
  let slug = makeKey(n)
  const clash = await prisma.dictGroup.findUnique({ where: { bookId_slug: { bookId: g.bookId, slug } } })
  if (clash && clash.id !== g.id) {
    let k = 2
    while (await prisma.dictGroup.findUnique({ where: { bookId_slug: { bookId: g.bookId, slug: slug + k } } })) k++
    slug = slug + k
  }
  await prisma.dictGroup.update({ where: { id }, data: { name: n, slug } })
  if (slug !== g.slug) {
    const esc = g.slug.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const re = new RegExp('\\[lang:' + esc + '\\]', 'gi')
    const chapters = await prisma.chapter.findMany({ where: { bookId: g.bookId }, select: { id: true, content: true } })
    for (const c of chapters) {
      re.lastIndex = 0
      if (!re.test(c.content)) continue
      re.lastIndex = 0
      await prisma.chapter.update({
        where: { id: c.id },
        data: { content: c.content.replace(re, '[lang:' + slug + ']') },
      })
    }
  }
  revalidatePath(`/book/${g.bookId}`)
}
export async function deleteDictGroup(id: string) {
  await schemaReady
  const g = await prisma.dictGroup.findUnique({ where: { id }, select: { bookId: true } })
  await prisma.dictGroup.delete({ where: { id } })
  if (g) revalidatePath(`/book/${g.bookId}`)
}
export async function setDictEntryGroup(entryId: string, groupId: string | null) {
  await schemaReady
  await prisma.dictEntry.update({ where: { id: entryId }, data: { groupId } })
  const e = await prisma.dictEntry.findUnique({ where: { id: entryId }, select: { bookId: true } })
  if (e) revalidatePath(`/book/${e.bookId}`)
}

export async function createDictEntry(
  bookId: string,
  fd: FormData,
): Promise<{ ok: true } | { ok: false; error: 'word' | 'meaning' }> {
  await schemaReady
  const word = ((fd.get('word') as string) ?? '').trim()
  const meaning = ((fd.get('meaning') as string) ?? '').trim()
  if (!word) return { ok: false, error: 'word' }
  if (!meaning) return { ok: false, error: 'meaning' }
  let key = makeKey(meaning)
  const exists = await prisma.dictEntry.findUnique({ where: { bookId_key: { bookId, key } } })
  if (exists) {
    let n = 2
    while (await prisma.dictEntry.findUnique({ where: { bookId_key: { bookId, key: key + n } } })) n++
    key = key + n
  }
  await prisma.dictEntry.create({ data: { bookId, key, word, meaning } })
  revalidatePath(`/book/${bookId}`)
  return { ok: true }
}

export async function getDictUsage(bookId: string): Promise<Record<string, number>> {
  await schemaReady
  const rows = await prisma.chapter.findMany({ where: { bookId }, select: { content: true } })
  const out: Record<string, number> = {}
  for (const r of rows) {
    for (const m of r.content.matchAll(/\[~([^\]\n]+)\]/g)) {
      const k = m[1].trim().toLowerCase()
      out[k] = (out[k] ?? 0) + 1
    }
  }
  return out
}

export async function saveDictEntry(id: string, fd: FormData) {
  await schemaReady
  const word = ((fd.get('word') as string) ?? '').trim()
  const meaning = ((fd.get('meaning') as string) ?? '').trim()
  if (!word || !meaning) return
  const e = await prisma.dictEntry.findUnique({ where: { id }, select: { id: true, bookId: true, key: true } })
  if (!e) return
  let key = e.key
  const want = makeKey(meaning)
  if (want && want !== e.key) {
    const clash = await prisma.dictEntry.findUnique({ where: { bookId_key: { bookId: e.bookId, key: want } } })
    if (!clash) key = want
  }
  let formsJson = '[]'
  const fr = fd.get('forms')
  if (typeof fr === 'string') {
    formsJson = JSON.stringify(parseForms(fr))
  }
  await prisma.dictEntry.update({ where: { id }, data: { word, meaning, key, forms: formsJson } })
  revalidatePath(`/book/${e.bookId}`)
}

export async function deleteDictEntry(id: string) {
  await schemaReady
  const e = await prisma.dictEntry.findUnique({ where: { id }, select: { bookId: true } })
  if (!e) return
  await prisma.dictEntry.delete({ where: { id } })
  revalidatePath(`/book/${e.bookId}`)
}

// --- LAZY READ / SEARCH ---
export async function getBookReadData(bookId: string) {
  await schemaReady
  const blocks = await getBookBlocks(bookId)
  const out: { id: string; title: string; content: string; act: string | null }[] = []
  for (const b of blocks) {
    if (b.kind === 'act') {
      for (const ch of b.chs) out.push({ id: ch.id, title: ch.title, content: ch.content, act: b.name })
    } else {
      out.push({ id: b.ch.id, title: b.ch.title, content: b.ch.content, act: null })
    }
  }
  return out
}

export async function getChapterIndex(bookId: string) {
  await schemaReady
  const rows = await prisma.chapter.findMany({
    where: { bookId },
    orderBy: { order: 'asc' },
    select: { id: true, title: true, content: true },
  })
  return rows.map((r, i) => ({ id: r.id, title: r.title, content: r.content, index: i }))
}

export async function normalizeCovers() {
  await schemaReady
  const rows = await prisma.book.findMany({
    where: { NOT: { coverBase64: null } },
    select: { id: true, coverBase64: true },
  })
  const Jimp = (await import('jimp')).default
  for (const r of rows) {
    if (!r.coverBase64 || !r.coverBase64.startsWith('data:image')) continue
    try {
      const img = await Jimp.read(r.coverBase64)
      if (img.bitmap.width > 1000 || img.bitmap.height > 1000) {
        if (img.bitmap.width >= img.bitmap.height) img.resize(1000, Jimp.AUTO)
        else img.resize(Jimp.AUTO, 1000)
      }
      img.quality(82)
      const buf = await img.getBufferAsync(Jimp.MIME_JPEG)
      await prisma.book.update({
        where: { id: r.id },
        data: { coverBase64: 'data:image/jpeg;base64,' + buf.toString('base64') },
      })
    } catch {
      /* пропускаем проблемную обложку */
    }
  }
  revalidatePath('/')
}

// --- SCENES ---
export type SceneRow = {
  id: string
  chapterId: string
  chapterTitle: string
  chapterOrder: number
  order: number
  title: string
  start: number
  text: string
  characters: { id: string; name: string }[]
}

export async function getScenes(bookId: string): Promise<SceneRow[]> {
  await schemaReady
  const rows = await prisma.scene.findMany({
    where: { chapter: { bookId } },
    orderBy: [{ chapter: { order: 'asc' } }, { order: 'asc' }],
    include: {
      chapter: { select: { id: true, title: true, order: true, content: true } },
      characters: { include: { character: { select: { id: true, name: true } } } },
    },
  })
  return rows.map((r) => {
    const openLen = ('[sc:' + r.title + ']').length
    return {
      id: r.id,
      chapterId: r.chapter.id,
      chapterTitle: r.chapter.title,
      chapterOrder: r.chapter.order,
      order: r.order,
      title: r.title.trim(),
      start: r.start,
      text: r.chapter.content.slice(r.start + openLen, r.end - '[/sc]'.length),
      characters: r.characters.map((c) => ({ id: c.character.id, name: c.character.name })),
    }
  })
}

export async function updateSceneText(sceneId: string, text: string) {
  await schemaReady
  const sc = await prisma.scene.findUnique({
    where: { id: sceneId },
    select: { id: true, chapterId: true, title: true, start: true, end: true },
  })
  if (!sc) return
  const ch = await prisma.chapter.findUnique({ where: { id: sc.chapterId } })
  if (!ch) return
  const innerStart = sc.start + ('[sc:' + sc.title + ']').length
  const innerEnd = sc.end - '[/sc]'.length
  const next = ch.content.slice(0, innerStart) + text + ch.content.slice(innerEnd)
  await saveChapter(ch.id, ch.title, next)
}

export async function setSceneCharacters(sceneId: string, charIds: string[]) {
  await schemaReady
  await prisma.sceneCharacter.deleteMany({ where: { sceneId } })
  for (const cid of charIds) {
    await prisma.sceneCharacter.create({ data: { sceneId, characterId: cid } })
  }
  const sc = await prisma.scene.findUnique({
    where: { id: sceneId },
    select: { chapter: { select: { bookId: true } } },
  })
  if (sc) revalidatePath(`/book/${sc.chapter.bookId}`)
}

export async function updateMentionNote(mentionId: string, note: string) {
  await schemaReady
  await prisma.chapterMention.update({ where: { id: mentionId }, data: { note } })
}

export async function getCharacterAnalytics(characterId: string) {
  await schemaReady
  const char = await prisma.character.findUnique({
    where: { id: characterId },
    select: { id: true, name: true, aliases: true, nameForms: true, nicknames: true, bookId: true },
  })
  if (!char)
    return {
      mentions: [],
      scenes: [],
      heat: [],
      totalScenes: 0,
      withScenes: 0,
      chaptersTotal: 0,
      chaptersWithMentions: 0,
    }
  const forms = buildFormSet(char)
  // Упоминания: поиск по формам карточки (имя + варианты + склонения + прозвища) по тексту глав книги.
  const chapterRows = await prisma.chapter.findMany({
    where: { bookId: char.bookId },
    orderBy: { order: 'asc' },
    select: { id: true, title: true, content: true },
  })
  const noteRows = await prisma.chapterMention.findMany({
    where: { characterId, pos: { not: null } },
    orderBy: { pos: 'asc' },
    select: { chapterId: true, pos: true, note: true, snippet: true },
  })
  const notePool = new Map<string, string[]>()
  for (const nr of noteRows) {
    if (!nr.note) continue
    const arr = notePool.get(nr.chapterId) ?? []
    arr.push(nr.note)
    notePool.set(nr.chapterId, arr)
  }
  const mentions: {
    id: string
    chapterId: string
    chapterTitle: string
    pos: number | null
    snippet: string
    note: string | null
  }[] = []
  const mentionCounts = new Map<string, number>()
  for (const ch of chapterRows) {
    const hits = findFormMentions(ch.content ?? '', forms)
    if (hits.length === 0) continue
    mentionCounts.set(ch.id, hits.length)
    const notes = notePool.get(ch.id) ?? []
    hits.forEach((h, idx) => {
      mentions.push({
        id: ch.id + ':' + h.start,
        chapterId: ch.id,
        chapterTitle: ch.title,
        pos: h.start,
        snippet: snippetAround(ch.content ?? '', h.start, h.end - h.start),
        note: notes[idx] ?? null,
      })
    })
  }
  const sceneRows = await prisma.scene.findMany({
    where: { chapter: { bookId: char.bookId } },
    orderBy: [{ chapter: { order: 'asc' } }, { order: 'asc' }],
    include: {
      chapter: { select: { id: true, title: true, order: true } },
      characters: { select: { characterId: true } },
    },
  })
  const scenes = sceneRows
    .filter((s) => s.characters.some((c) => c.characterId === characterId))
    .map((s) => ({ id: s.id, title: s.title.trim(), chapterId: s.chapter.id, chapterTitle: s.chapter.title }))
  const sceneStat = new Map<string, { total: number; withChar: number }>()
  for (const s of sceneRows) {
    const cur = sceneStat.get(s.chapter.id) ?? { total: 0, withChar: 0 }
    cur.total++
    if (s.characters.some((c) => c.characterId === characterId)) cur.withChar++
    sceneStat.set(s.chapter.id, cur)
  }
  const heat = chapterRows.map((c) => {
    const st = sceneStat.get(c.id) ?? { total: 0, withChar: 0 }
    return {
      chapterId: c.id,
      chapterTitle: c.title,
      mentions: mentionCounts.get(c.id) ?? 0,
      scenesTotal: st.total,
      scenesWithChar: st.withChar,
    }
  })
  const chaptersWithMentions = heat.filter((h) => h.mentions > 0).length
  return {
    mentions,
    scenes,
    heat,
    chaptersTotal: chapterRows.length,
    chaptersWithMentions,
    totalScenes: sceneRows.length,
    withScenes: scenes.length,
  }
}

export async function getCharacterEgo(characterId: string) {
  await schemaReady
  const center = await prisma.character.findUnique({
    where: { id: characterId },
    select: { id: true, name: true, bookId: true },
  })
  if (!center) return { center: null, nodes: [] as { id: string; name: string }[], edges: [] as { other: string; weight: number; kinds: string[]; note: string | null }[] }
  const edgesMap = new Map<string, { other: string; weight: number; kinds: string[]; note: string | null }>()
  const touch = (other: string, kind: string, note: string | null = null) => {
    if (!other || other === characterId) return
    const cur = edgesMap.get(other) ?? { other, weight: 0, kinds: [], note: null }
    cur.weight++
    if (!cur.kinds.includes(kind)) cur.kinds.push(kind)
    if (note && !cur.note) cur.note = note
    edgesMap.set(other, cur)
  }
  const relsOut = await prisma.characterRelation.findMany({ where: { characterId } })
  for (const r of relsOut) touch(r.relatedId, 'relation', r.note)
  const relsIn = await prisma.characterRelation.findMany({ where: { relatedId: characterId } })
  for (const r of relsIn) touch(r.characterId, 'relation', r.note)
  const sceneRows = await prisma.scene.findMany({
    where: { chapter: { bookId: center.bookId }, characters: { some: { characterId } } },
    include: { characters: { select: { characterId: true } } },
  })
  for (const s of sceneRows) for (const c of s.characters) touch(c.characterId, 'scene')
  const mentionRows = await prisma.chapterMention.findMany({
    where: { characterId, pos: { not: null } },
    select: { chapterId: true },
  })
  const chapterIds = [...new Set(mentionRows.map((m) => m.chapterId))]
  if (chapterIds.length > 0) {
    const coRows = await prisma.chapterMention.findMany({
      where: { chapterId: { in: chapterIds }, characterId: { not: null }, pos: { not: null } },
      select: { chapterId: true, characterId: true },
    })
    const byChapter = new Map<string, string[]>()
    for (const r of coRows) {
      if (!r.characterId) continue
      const arr = byChapter.get(r.chapterId) ?? []
      arr.push(r.characterId)
      byChapter.set(r.chapterId, arr)
    }
    for (const list of byChapter.values()) for (const other of list) touch(other, 'chapter')
  }
  const nodeIds = [...edgesMap.keys()]
  const nodes = await prisma.character.findMany({
    where: { id: { in: nodeIds } },
    select: { id: true, name: true },
  })
  return {
    center: { id: center.id, name: center.name },
    nodes,
    edges: [...edgesMap.values()],
  }
}

export async function getRefInfo(bookId: string, kind: string, key: string) {
  await schemaReady
  const norm = (s: unknown) => String(s ?? '').trim().toLowerCase().replace(/\s+/g, '_')
  const k = norm(key).replace(/^#/, '')
  if (kind === 'char') {
    const rows = await prisma.character.findMany({
      where: { bookId },
      select: {
        id: true,
        name: true,
        role: true,
        aliases: true,
        bio: true,
        decisions: true,
        arc: true,
        portraitBase64: true,
      },
    })
    const hit = rows.find(
      (r) =>
        r.name.trim().toLowerCase() === k ||
        r.aliases
          .split(',')
          .map((s) => s.trim().toLowerCase())
          .includes(k),
    )
    if (!hit) return null
    return { kind: 'char' as const, ...hit }
  }
  const evs = await prisma.timelineEvent.findMany({ where: { bookId } })
  const asRec = (e: unknown) => e as Record<string, unknown>
  const matchKey = (e: Record<string, unknown>) => {
    for (const c of [e.mark, e.tag, e.label, e.title, e.name]) {
      if (typeof c === 'string' && c.trim()) return norm(c).replace(/^#/, '')
    }
    return ''
  }
  const displayTitle = (e: Record<string, unknown>) => {
    for (const c of [e.title, e.name, e.mark, e.tag]) {
      if (typeof c === 'string' && c.trim()) return c.replace(/^#/, '')
    }
    return ''
  }
  const hitEv = evs.find((e) => {
    const r = asRec(e)
    return matchKey(r) === k || displayTitle(r) === k
  })
  if (!hitEv) return null
  const h = asRec(hitEv)
  return {
    kind: 'event' as const,
    id: String(h.id ?? ''),
    title: displayTitle(h),
    desc: String(h.desc ?? h.summary ?? h.text ?? ''),
    dateType: String(h.dateType ?? 'book'),
    date: h.date != null ? String(h.date) : null,
    bookYear: (h.bookYear as number | null) ?? null,
    bookDay: (h.bookDay as number | null) ?? null,
  }
}

export async function updateCharacterFields(
  id: string,
  patch: { bio?: string; decisions?: string; arc?: string },
) {
  await schemaReady
  await prisma.character.update({ where: { id }, data: patch })
}

export async function getBookVolumes() {
  await schemaReady
  const rows = await prisma.chapter.findMany({ select: { bookId: true, content: true } })
  const out: Record<string, { chars: number; words: number }> = {}
  for (const r of rows) {
    const cur = out[r.bookId] ?? { chars: 0, words: 0 }
    cur.chars += r.content.length
    cur.words += r.content.trim() ? r.content.trim().split(/\s+/).length : 0
    out[r.bookId] = cur
  }
  return out
}

export async function getIdeaNotes() {
  await schemaReady
  return prisma.ideaNote.findMany({ orderBy: { createdAt: 'asc' } })
}
export async function createIdeaNote(x: number, y: number, text: string, color: string) {
  await schemaReady
  return prisma.ideaNote.create({ data: { x, y, text, color } })
}
export async function updateIdeaNote(
  id: string,
  patch: { text?: string; x?: number; y?: number; color?: string },
) {
  await schemaReady
  await prisma.ideaNote.update({ where: { id }, data: patch })
}
export async function deleteIdeaNote(id: string) {
  await schemaReady
  await prisma.ideaNote.delete({ where: { id } })
}

export async function getChapterOptions(bookId: string) {
  await schemaReady
  return prisma.chapter.findMany({
    where: { bookId },
    orderBy: { order: 'asc' },
    select: { id: true, title: true, order: true },
  })
}

export async function mergeIdeasToScene(
  bookId: string,
  chapterId: string,
  title: string,
  ideaIds: string[],
  deleteAfter: boolean,
): Promise<{ ok: true } | { ok: false; error: 'bad_input' | 'not_found' }> {
  await schemaReady
  const cleanTitle = title.trim()
  if (!cleanTitle || ideaIds.length === 0) return { ok: false, error: 'bad_input' }
  const ch = await prisma.chapter.findUnique({
    where: { id: chapterId },
    select: { id: true, title: true, content: true, bookId: true },
  })
  if (!ch || ch.bookId !== bookId) return { ok: false, error: 'not_found' }
  const ideas = await prisma.ideaNote.findMany({ where: { id: { in: ideaIds } }, select: { id: true, text: true } })
  if (ideas.length !== ideaIds.length) return { ok: false, error: 'not_found' }
  const ordered = ideaIds.map((id) => ideas.find((x) => x.id === id)?.text ?? '')
  const interior = joinInteriors(ordered.filter((t) => t.trim().length > 0))
  if (!interior.trim()) return { ok: false, error: 'bad_input' }
  await saveChapter(ch.id, ch.title, appendSceneBlock(ch.content, cleanTitle, interior), { noStats: true })
  if (deleteAfter) await prisma.ideaNote.deleteMany({ where: { id: { in: ideaIds } } })
  revalidatePath(`/book/${bookId}`)
  return { ok: true }
}

export async function mergeScenes(
  bookId: string,
  chapterId: string,
  sceneIds: string[],
  title: string,
): Promise<{ ok: true } | { ok: false; error: 'bad_input' | 'not_found' }> {
  await schemaReady
  const cleanTitle = title.trim()
  if (!cleanTitle || sceneIds.length < 2) return { ok: false, error: 'bad_input' }
  const ch = await prisma.chapter.findUnique({
    where: { id: chapterId },
    select: { id: true, title: true, content: true, bookId: true },
  })
  if (!ch || ch.bookId !== bookId) return { ok: false, error: 'not_found' }
  const spans = await loadSceneSpans(chapterId)
  const picked = sceneIds.map((id) => spans.find((s) => s.id === id))
  if (picked.some((s) => !s)) return { ok: false, error: 'not_found' }
  const blocks = parseSceneBlocks(ch.content)
  const indices: number[] = []
  for (const s of picked as SceneSpan[]) {
    const idx = blocks.findIndex((b) => b.start === s.start && b.title === s.title)
    if (idx < 0) return { ok: false, error: 'not_found' }
    indices.push(idx)
  }
  const next = mergeSceneBlocks(ch.content, indices, cleanTitle)
  await saveChapter(ch.id, ch.title, next, { noStats: true })
  revalidatePath(`/book/${bookId}`)
  return { ok: true }
}

export async function splitScene(
  bookId: string,
  chapterId: string,
  sceneId: string,
  pos: number,
  secondTitle: string,
): Promise<{ ok: true } | { ok: false; error: 'bad_input' | 'bad_split' | 'not_found' }> {
  await schemaReady
  const cleanSecond = secondTitle.trim()
  if (!cleanSecond) return { ok: false, error: 'bad_input' }
  const ch = await prisma.chapter.findUnique({
    where: { id: chapterId },
    select: { id: true, title: true, content: true, bookId: true },
  })
  if (!ch || ch.bookId !== bookId) return { ok: false, error: 'not_found' }
  const spans = await loadSceneSpans(chapterId)
  const target = spans.find((s) => s.id === sceneId)
  if (!target) return { ok: false, error: 'not_found' }
  const blocks = parseSceneBlocks(ch.content)
  const idx = blocks.findIndex((b) => b.start === target.start && b.title === target.title)
  if (idx < 0) return { ok: false, error: 'not_found' }
  const res = splitSceneBlock(ch.content, idx, pos, cleanSecond)
  if (!res.ok) return { ok: false, error: 'bad_split' }
  await saveChapter(ch.id, ch.title, res.next, { noStats: true })
  revalidatePath(`/book/${bookId}`)
  return { ok: true }
}

type SceneSpan = { id: string; title: string; start: number; end: number; order: number }

async function loadSceneSpans(chapterId: string): Promise<SceneSpan[]> {
  const rows = await prisma.scene.findMany({
    where: { chapterId },
    select: { id: true, title: true, start: true, end: true, order: true },
    orderBy: { order: 'asc' },
  })
  return rows
}

// --- AUTHOR PROFILE ---
export async function getAuthorProfile() {
  await schemaReady
  const r = await prisma.authorProfile.findUnique({ where: { id: 'local' } })
  if (r) return r
  return prisma.authorProfile.create({ data: { id: 'local' } })
}
export async function saveAuthorProfile(fd: FormData) {
  await schemaReady
  await prisma.authorProfile.update({
    where: { id: 'local' },
    data: {
      name: ((fd.get('name') as string) ?? '').trim(),
      penNames: ((fd.get('penNames') as string) ?? '').trim(),
      genres: ((fd.get('genres') as string) ?? '').trim(),
    },
  })
  revalidatePath('/profile')
}
export async function getProfileStats() {
  await schemaReady
  const [books, series, characters, events, scenes, chapterRows] = await Promise.all([
    prisma.book.count(),
    prisma.series.count(),
    prisma.character.count(),
    prisma.timelineEvent.count(),
    prisma.scene.count(),
    prisma.chapter.findMany({ select: { title: true, content: true } }),
  ])
  const words = chapterRows.reduce(
    (s, c) =>
      s +
      (c.title.trim() ? c.title.trim().split(/\s+/).length : 0) +
      (c.content.trim() ? c.content.trim().split(/\s+/).length : 0),
    0,
  )
  return { words, books, series, characters, events, scenes }
}

// --- CLOUD BACKUP ---
export async function detectCloudClients(): Promise<DetectedClient[]> {
  await schemaReady
  if (!(await premiumOkServer())) return []
  return scanCloudClients()
}
export type CloudTargetRow = {
  id: string
  provider: string
  name: string
  rootPath: string
  enabled: boolean
  lastRunAt: string | null
  lastStatus: string
}
export async function getCloudTargets(): Promise<CloudTargetRow[]> {
  await schemaReady
  const rows = await prisma.cloudTarget.findMany({ orderBy: { createdAt: 'asc' } })
  return rows.map((r) => ({
    id: r.id,
    provider: r.provider,
    name: r.name,
    rootPath: r.rootPath,
    enabled: r.enabled,
    lastRunAt: r.lastRunAt ? r.lastRunAt.toISOString() : null,
    lastStatus: r.lastStatus,
  }))
}
export async function addCloudTarget(provider: string, name: string, rootPath: string) {
  await schemaReady
  if (!(await premiumOkServer())) return
  const p = rootPath.trim()
  if (!p) return
  await prisma.cloudTarget.create({ data: { provider, name: name.trim() || provider, rootPath: p } })
  revalidatePath('/settings')
}
export async function removeCloudTarget(id: string) {
  await schemaReady
  await prisma.cloudTarget.delete({ where: { id } })
  revalidatePath('/settings')
}
export async function setBookCloudBackup(bookId: string, on: boolean) {
  await schemaReady
  await prisma.book.update({ where: { id: bookId }, data: { cloudBackup: on } })
  revalidatePath(`/book/${bookId}`)
}
const CLOUD_KEEP = 5
export async function cloudBackupBook(
  bookId: string,
  targetId?: string,
): Promise<{ ok: boolean; error?: string; count?: number }> {
  await schemaReady
  if (!(await premiumOkServer())) return { ok: false, error: 'premium' }
  const book = await prisma.book.findUnique({ where: { id: bookId }, select: { title: true } })
  if (!book) return { ok: false, error: 'book' }
  const targets = await prisma.cloudTarget.findMany({
    where: targetId ? { id: targetId } : { enabled: true },
  })
  if (targets.length === 0) return { ok: false, error: 'notargets' }
  const packed = await packBook(bookId)
  const bytes: Buffer = Buffer.isBuffer(packed)
    ? packed
    : Buffer.from((packed as unknown as { buffer: number[] }).buffer)
  const slug = mdSlug(book.title)
  const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 16)
  let done = 0
  let lastErr = ''
  for (const tg of targets) {
    try {
      const fs = await import('fs')
      const path = await import('path')
      const dir = path.join(tg.rootPath, 'WriterVault', slug)
      fs.mkdirSync(dir, { recursive: true })
      const tmp = path.join(dir, stamp + '.tmp')
      const final = path.join(dir, stamp + '.wvproj')
      fs.writeFileSync(tmp, bytes)
      fs.renameSync(tmp, final)
      fs.writeFileSync(path.join(dir, 'latest.wvproj'), bytes)
      const olds = fs
        .readdirSync(dir)
        .filter((f) => /^\d{4}-\d{2}-\d{2}-\d{2}-\d{2}\.wvproj$/.test(f))
        .sort()
        .reverse()
      for (const f of olds.slice(CLOUD_KEEP)) fs.unlinkSync(path.join(dir, f))
      await prisma.cloudTarget.update({
        where: { id: tg.id },
        data: { lastRunAt: new Date(), lastStatus: 'ok' },
      })
      done++
    } catch (e) {
      lastErr = e instanceof Error ? e.message : String(e)
      await prisma.cloudTarget.update({
        where: { id: tg.id },
        data: { lastRunAt: new Date(), lastStatus: lastErr.slice(0, 200) },
      })
    }
  }
  revalidatePath(`/book/${bookId}`)
  if (done === 0) return { ok: false, error: lastErr || 'notargets' }
  return { ok: true, count: done }
}

// --- SCENE IMAGES ---
export type SceneImageRow = {
  id: string
  sceneId: string
  caption: string
  align: string
  widthPct: number
  base64: string
  order: number
}
export async function getSceneImages(bookId: string): Promise<SceneImageRow[]> {
  await schemaReady
  const rows = await prisma.sceneImage.findMany({
    where: { bookId },
    orderBy: [{ sceneId: 'asc' }, { order: 'asc' }],
  })
  return rows.map((r) => ({
    id: r.id,
    sceneId: r.sceneId,
    caption: r.caption,
    align: r.align,
    widthPct: r.widthPct,
    base64: r.base64,
    order: r.order,
  }))
}
export async function getChapterSceneImages(
  chapterId: string,
): Promise<{ sceneId: string; sceneTitle: string; images: SceneImageRow[] }[]> {
  await schemaReady
  const scenes = await prisma.scene.findMany({
    where: { chapterId },
    orderBy: { order: 'asc' },
    include: { images: { orderBy: { order: 'asc' } } },
  })
  return scenes.map((s) => ({
    sceneId: s.id,
    sceneTitle: s.title,
    images: s.images.map((r) => ({
      id: r.id,
      sceneId: r.sceneId,
      caption: r.caption,
      align: r.align,
      widthPct: r.widthPct,
      base64: r.base64,
      order: r.order,
    })),
  }))
}
export async function createSceneImage(sceneId: string, fd: FormData) {
  await schemaReady
  const img = await readImageField(fd, 'image')
  if (!img.value) return
  const sc = await prisma.scene.findUnique({
    where: { id: sceneId },
    select: { chapter: { select: { bookId: true } } },
  })
  if (!sc) return
  const count = await prisma.sceneImage.count({ where: { sceneId } })
  await prisma.sceneImage.create({
    data: {
      sceneId,
      bookId: sc.chapter.bookId,
      base64: img.value,
      caption: String(fd.get('caption') ?? '').trim(),
      order: count + 1,
    },
  })
  revalidatePath(`/book/${sc.chapter.bookId}`)
}
export async function updateSceneImage(
  id: string,
  patch: { caption?: string; align?: string; widthPct?: number },
) {
  await schemaReady
  const data: Record<string, unknown> = {}
  if (patch.caption !== undefined) data.caption = patch.caption
  if (patch.align !== undefined) data.align = patch.align
  if (patch.widthPct !== undefined) data.widthPct = Math.max(30, Math.min(100, Math.round(patch.widthPct)))
  await prisma.sceneImage.update({ where: { id }, data })
  const row = await prisma.sceneImage.findUnique({ where: { id }, select: { bookId: true } })
  if (row) revalidatePath(`/book/${row.bookId}`)
}
export async function deleteSceneImage(id: string) {
  await schemaReady
  const row = await prisma.sceneImage.findUnique({ where: { id }, select: { bookId: true } })
  await prisma.sceneImage.delete({ where: { id } })
  if (!row) return
  const chapters = await prisma.chapter.findMany({
    where: { bookId: row.bookId },
    select: { id: true, content: true },
  })
  const re = new RegExp('\\[img:' + id + '\\]', 'g')
  for (const ch of chapters) {
    if (!re.test(ch.content)) continue
    re.lastIndex = 0
    await prisma.chapter.update({ where: { id: ch.id }, data: { content: ch.content.replace(re, '') } })
  }
  revalidatePath(`/book/${row.bookId}`)
}

export async function getSceneImagesForScene(sceneId: string): Promise<SceneImageRow[]> {
  await schemaReady
  const rows = await prisma.sceneImage.findMany({ where: { sceneId }, orderBy: { order: 'asc' } })
  return rows.map((r) => ({
    id: r.id,
    sceneId: r.sceneId,
    caption: r.caption,
    align: r.align,
    widthPct: r.widthPct,
    base64: r.base64,
    order: r.order,
  }))
}

// --- FOOTNOTES ---
export async function createFootnote(chapterId: string): Promise<string | null> {
  await schemaReady
  const fn = await prisma.footnote.create({ data: { chapterId, text: '' } })
  return fn.id
}
export async function updateFootnote(id: string, text: string) {
  await schemaReady
  await prisma.footnote.update({ where: { id }, data: { text } })
}
export async function deleteFootnote(id: string) {
  await schemaReady
  const fn = await prisma.footnote.findUnique({
    where: { id },
    select: { chapter: { select: { id: true, bookId: true, content: true } } },
  })
  if (!fn) return
  await prisma.footnote.delete({ where: { id } })
  const marker = '[fn:' + id + ']'
  if (fn.chapter.content.includes(marker)) {
    await prisma.chapter.update({
      where: { id: fn.chapter.id },
      data: { content: fn.chapter.content.split(marker).join('') },
    })
  }
  revalidatePath(`/book/${fn.chapter.bookId}`)
}
export async function getBookFootnotes(bookId: string): Promise<Record<string, string>> {
  await schemaReady
  const rows = await prisma.footnote.findMany({
    where: { chapter: { bookId } },
    select: { id: true, text: true },
  })
  const out: Record<string, string> = {}
  for (const r of rows) out[r.id] = r.text
  return out
}

/** Игнорируемые слова книги (для панели анализа). */
export async function getAnalysisIgnored(bookId: string) {
  await schemaReady
  const rows = await prisma.entityIgnore.findMany({ where: { bookId }, select: { word: true } })
  return rows.map((r) => r.word)
}

/** Добавить игнорируемое слово (кандидат больше не предлагается в этой книге). */
export async function ignoreAnalysisWord(bookId: string, word: string) {
  await schemaReady
  const w = word.trim().toLowerCase()
  if (!w) return { ok: false as const }
  await prisma.entityIgnore.upsert({
    where: { bookId_word: { bookId, word: w } },
    update: {},
    create: { bookId, word: w },
  })
  revalidatePath(`/book/${bookId}`)
  return { ok: true as const }
}

/** Кандидат → персонаж или место (создание сущности из панели анализа). */
export async function promoteAnalysisCandidate(bookId: string, word: string, kind: 'character' | 'location') {
  await schemaReady
  const name = word.trim()
  if (!name) return { ok: false as const, error: 'bad_input' as const }
  if (kind === 'character') {
    await prisma.character.create({ data: { bookId, name } })
  } else {
    await prisma.location.create({ data: { bookId, name } })
  }
  await prisma.entityIgnore.upsert({
    where: { bookId_word: { bookId, word: name.toLowerCase() } },
    update: {},
    create: { bookId, word: name.toLowerCase() },
  })
  revalidatePath(`/book/${bookId}`)
  return { ok: true as const }
}

/** Отклонить предложение по карточке: больше не показывается. */
export async function dismissSuggestion(bookId: string, entityId: string, kind: string, value: string) {
  await schemaReady
  await prisma.suggestionDismissed.upsert({
    where: { entityId_kind_value: { entityId, kind, value } },
    update: {},
    create: { bookId, entityId, kind, value },
  })
  revalidatePath(`/book/${bookId}`)
  return { ok: true as const }
}

/** Отклонённые предложения книги (для фильтра панели). */
export async function getDismissedSuggestions(bookId: string) {
  await schemaReady
  const rows = await prisma.suggestionDismissed.findMany({
    where: { bookId },
    select: { entityId: true, kind: true, value: true },
  })
  return rows
}

/** Применить предложение к карточке персонажа: возраст/родство/внешность/роль. */
export async function applySuggestion(
  bookId: string,
  characterId: string,
  field: string,
  value: string,
  kind: string,
) {
  await schemaReady
  const ch = await prisma.character.findUnique({ where: { id: characterId } })
  if (!ch) return { ok: false as const, error: 'not_found' as const }
  const append = (cur: string, add: string) => (cur.trim() ? (cur.includes(add) ? cur : cur + ', ' + add) : add)
  const data: Record<string, string> = {}
  if (field === 'age') data.bio = append(ch.bio, 'Возраст: ' + value)
  else if (field === 'appearance') data.appearance = append(ch.appearance, value)
  else if (field === 'role') data.role = value
  else if (field === 'relations') data.bio = append(ch.bio, value)
  else data.bio = append(ch.bio, value)
  await prisma.character.update({ where: { id: characterId }, data })
  await dismissSuggestion(bookId, characterId, kind, value)
  revalidatePath(`/book/${bookId}`)
  return { ok: true as const }
}

// --- SPRINTS ---
export type SprintInput = {
  bookId: string
  startedAt: string
  minutes: number
  goalWords: number
  words: number
  met: boolean
}

export type SprintRow = {
  id: string
  bookId: string
  startedAt: string
  minutes: number
  goalWords: number
  words: number
  met: boolean
}

/** Завершить спринт письма: записать запись в историю (отмена спринта сюда не попадает). */
export async function finishSprint(payload: SprintInput) {
  await schemaReady
  const started = new Date(payload.startedAt)
  const row = await prisma.sprint.create({
    data: {
      bookId: payload.bookId,
      startedAt: Number.isNaN(started.getTime()) ? new Date() : started,
      minutes: Math.max(1, Math.round(payload.minutes)),
      goalWords: Math.max(0, Math.round(payload.goalWords)),
      words: Math.max(0, Math.round(payload.words)),
      met: Boolean(payload.met),
    },
  })
  revalidatePath(`/book/${payload.bookId}`)
  revalidatePath('/profile')
  await prisma.book.update({ where: { id: payload.bookId }, data: { updatedAt: new Date() } }).catch(() => {})
  return { ok: true as const, id: row.id }
}

/** Последние спринты конкретной книги (для блока «Последние сессии» в панели спринта). */
export async function getBookSprints(bookId: string, limit = 5): Promise<SprintRow[]> {
  await schemaReady
  const rows = await prisma.sprint.findMany({
    where: { bookId },
    orderBy: { startedAt: 'desc' },
    take: Math.max(1, Math.min(20, Math.round(limit))),
  })
  return rows.map((r) => ({
    id: r.id,
    bookId: r.bookId,
    startedAt: r.startedAt.toISOString(),
    minutes: r.minutes,
    goalWords: r.goalWords,
    words: r.words,
    met: r.met,
  }))
}

/** Главы книги для селектора «Working on» в спринт-панели. */
export async function getBookChapterTitles(bookId: string): Promise<{ id: string; title: string }[]> {
  await schemaReady
  const rows = await prisma.chapter.findMany({
    where: { bookId },
    orderBy: { order: 'asc' },
    select: { id: true, title: true },
  })
  return rows.map((r) => ({ id: r.id, title: r.title || '' }))
}

/** История спринтов: последние 10 (для профиля) + агрегаты по всем. */
export async function getSprints(): Promise<{
  rows: SprintRow[]
  total: number
  totalWords: number
  avgWpm: number
}> {
  await schemaReady
  const all = await prisma.sprint.findMany({ orderBy: { createdAt: 'desc' } })
  const total = all.length
  const totalWords = all.reduce((s, r) => s + r.words, 0)
  const totalMinutes = all.reduce((s, r) => s + r.minutes, 0)
  const avgWpm = totalMinutes > 0 ? Math.round(totalWords / totalMinutes) : 0
  const rows: SprintRow[] = all.slice(0, 10).map((r) => ({
    id: r.id,
    bookId: r.bookId,
    startedAt: r.startedAt.toISOString(),
    minutes: r.minutes,
    goalWords: r.goalWords,
    words: r.words,
    met: r.met,
  }))
  return { rows, total, totalWords, avgWpm }
}


