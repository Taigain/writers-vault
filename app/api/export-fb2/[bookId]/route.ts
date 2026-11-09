import { prisma, schemaReady } from '@/lib/prisma'
import { getBookBlocks } from '@/lib/actions'
import { parseForms } from '@/lib/dict'
import { applyDictFull } from '@/lib/dictzones'
import { replaceDashes, type DashStyle } from '@/lib/dashes'
import { parseRichText } from '@/lib/richtext'
import { parseScenes } from '@/lib/scenes'
import { buildFb2, type Fb2ChapterInput, type Fb2Image, type Fb2Segment } from '@/lib/fb2'
import { mdSlug } from '@/lib/markdown'

export async function GET(req: Request, ctx: { params: Promise<{ bookId: string }> }) {
  await schemaReady
  const { bookId } = await ctx.params
  const url = new URL(req.url)
  const dashStyle: DashStyle = url.searchParams.get('dash') === 'em' ? 'em' : 'en'
  const D = (s: string) => replaceDashes(s, dashStyle)
  const chapterOnly = url.searchParams.get('chapter')

  const book = await prisma.book.findUnique({
    where: { id: bookId },
    select: {
      id: true,
      title: true,
      annotation: true,
      authorName: true,
      genre: true,
      coverBase64: true,
    },
  })
  if (!book) return new Response('Not found', { status: 404 })

  const [dictRows, zoneGroups, fnRows, imgRows] = await Promise.all([
    prisma.dictEntry.findMany({
      where: { bookId },
      select: { key: true, word: true, meaning: true, forms: true, groupId: true },
    }),
    prisma.dictGroup.findMany({ where: { bookId }, select: { id: true, name: true, slug: true, color: true } }),
    prisma.footnote.findMany({ where: { chapter: { bookId } }, select: { id: true, text: true } }),
    prisma.sceneImage.findMany({ where: { bookId }, select: { id: true, base64: true, caption: true } }),
  ])

  const dictEntries = dictRows.map((r) => ({
    key: r.key,
    word: r.word,
    meaning: r.meaning,
    forms: parseForms(r.forms),
    groupId: r.groupId,
  }))
  const footnotes = new Map(fnRows.map((r) => [r.id, r.text]))
  const images: Fb2Image[] = imgRows.map((r) => ({ id: r.id, base64: r.base64, caption: r.caption }))

  const blocks = await getBookBlocks(bookId)
  const chapters: (Fb2ChapterInput & { chapterId: string })[] = []
  for (const b of blocks) {
    if (b.kind === 'act') {
      for (const ch of b.chs) chapters.push(toChapter(ch, b.name))
    } else {
      chapters.push(toChapter(b.ch, null))
    }
  }
  const picked: Fb2ChapterInput[] = chapterOnly
    ? chapters.filter((c) => c.chapterId === chapterOnly)
    : chapters
  if (chapterOnly && picked.length === 0) return new Response('Not found', { status: 404 })

  function toChapter(
    ch: { id: string; title: string; content: string },
    actName: string | null,
  ): Fb2ChapterInput & { chapterId: string } {
    const scenes = parseScenes(ch.content)
    const segments: Fb2Segment[] = []
    const emit = (raw: string, subtitle: string | null) => {
      const clean = D(applyDictFull(raw, dictEntries, zoneGroups))
      const blocks = parseRichText(clean)
      if (blocks.length === 0) return
      segments.push({ subtitle, blocks })
    }
    const openLen = (title: string) => '[sc:'.length + title.length + ']'.length
    let cursor = 0
    for (const sc of scenes) {
      const bodyStart = sc.start + openLen(sc.title)
      const bodyEnd = sc.end - '[/sc]'.length
      if (bodyStart > cursor) emit(ch.content.slice(cursor, bodyStart), null)
      emit(ch.content.slice(bodyStart, bodyEnd), sc.title)
      cursor = bodyEnd
    }
    if (cursor < ch.content.length) emit(ch.content.slice(cursor), null)
    return {
      chapterId: ch.id,
      actName,
      title: ch.title,
      segments,
    }
  }

  const xml = buildFb2({
    title: book.title,
    authorName: book.authorName ?? '',
    annotation: book.annotation ?? '',
    genre: book.genre ?? '',
    lang: 'ru',
    coverBase64: book.coverBase64,
    chapters: picked,
    images,
    footnotes,
  })

  const safeName = mdSlug(chapterOnly ? picked[0].title : book.title)
  return new Response(xml, {
    headers: {
      'Content-Type': 'application/x-fictionbook',
      'Content-Disposition': `attachment; filename="book.fb2"; filename*=UTF-8''${encodeURIComponent(safeName + '.fb2')}`,
    },
  })
}
