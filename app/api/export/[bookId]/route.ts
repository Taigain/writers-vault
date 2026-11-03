import { NextResponse } from 'next/server'
import {
  Document,
  Packer,
  Paragraph,
  TextRun,
  HeadingLevel,
  AlignmentType,
  LineRuleType,
  FootnoteReferenceRun,
} from 'docx'
import { prisma, schemaReady } from '@/lib/prisma'
import { parseRichText } from '@/lib/richtext'
import { getBookBlocks } from '@/lib/actions'
import { parseForms } from '@/lib/dict'
import { applyDictFull } from '@/lib/dictzones'
import { replaceDashes, type DashStyle } from '@/lib/dashes'

const ALIGN_MAP = {
  left: AlignmentType.LEFT,
  center: AlignmentType.CENTER,
  right: AlignmentType.RIGHT,
} as const

const BODY_SPACING = { after: 160, line: 259, lineRule: LineRuleType.AUTO } as const

const prepMarkers = (s: string) =>
  s
    .replace(/\[#(.*?)\]/g, (_m, g: string) => '[#' + g.replace(/_/g, ' ') + ']')
    .replace(/\[sc:[^\]]*\]/g, '')
    .replace(/\[\/sc\]/g, '')
    .replace(/\[\/hl\]/g, '')
    .replace(/\[\/hl\]/g, '')

export async function GET(_req: Request, { params }: { params: Promise<{ bookId: string }> }) {
  const { bookId } = await params
  await schemaReady
  const url = new URL(_req.url)
  const dashStyle: DashStyle = url.searchParams.get('dash') === 'em' ? 'em' : 'en'
  const D = (s: string) => replaceDashes(s, dashStyle)
  const chapterOnly = url.searchParams.get('chapter')
  const cleanPlain = (t: string) =>
    D(
      t
        .replace(/\[@(.*?)\]/g, '$1')
        .replace(/\[#(.*?)\]/g, (_m, g: string) => g.replace(/_/g, ' ')),
    )

  const book = await prisma.book.findUnique({
    where: { id: bookId },
    select: {
      id: true,
      title: true,
      annotation: true,
      synopsis: true,
      exportMeta: true,
      exportTitle: true,
      exportAnnotation: true,
      exportSynopsis: true,
      authorName: true,
      exportAuthor: true,
    }
  })
  if (!book) {
    return NextResponse.json({ error: 'Книга не найдена' }, { status: 404 })
  }

  let chapterRow: { id: string; title: string; content: string } | null = null
  if (chapterOnly) {
    const row = await prisma.chapter.findUnique({
      where: { id: chapterOnly },
      select: { id: true, title: true, content: true, bookId: true },
    })
    if (!row || row.bookId !== bookId) {
      return NextResponse.json({ error: 'Глава не найдена' }, { status: 404 })
    }
    chapterRow = { id: row.id, title: row.title, content: row.content }
  }

  const dictRows = await prisma.dictEntry.findMany({
    where: { bookId },
    select: { key: true, word: true, meaning: true, forms: true, groupId: true },
  })
  const dictEntries = dictRows.map((r) => ({
    key: r.key,
    word: r.word,
    meaning: r.meaning,
    forms: parseForms(r.forms),
    groupId: r.groupId,
  }))
  const zoneGroups = await prisma.dictGroup.findMany({
    where: { bookId },
    select: { id: true, name: true, slug: true, color: true },
  })

  const fnRows = await prisma.footnote.findMany({
    where: { chapter: { bookId } },
    select: { id: true, text: true },
  })
  const fnText = new Map(fnRows.map((r) => [r.id, r.text]))
  const footnotes: Record<number, { children: Paragraph[] }> = {}
  let fnSeq = 0

  const blocks = chapterRow ? [] : await getBookBlocks(bookId)
  const children: Paragraph[] = []

  const pushChapter = (
    ch: { id: string; title: string; content: string },
    heading: (typeof HeadingLevel)[keyof typeof HeadingLevel],
  ) => {
    children.push(
      new Paragraph({
        text: cleanPlain(ch.title),
        heading,
        spacing: BODY_SPACING,
      }),
    )
    for (const block of parseRichText(D(prepMarkers(applyDictFull(ch.content, dictEntries, zoneGroups))))) {
      for (const line of block.lines) {
        if (line.runs.every((r) => !r.text.trim() && !r.fnId)) continue
        const runs: (TextRun | FootnoteReferenceRun)[] = []
        for (const r of line.runs) {
          if (r.fnId) {
            const ftxt = fnText.get(r.fnId)
            if (ftxt === undefined || ftxt.trim() === '') continue
            fnSeq += 1
            const n = fnSeq
            footnotes[n] = {
              children: [new Paragraph({ children: [new TextRun({ text: D(ftxt), size: 20 })] })],
            }
            runs.push(new FootnoteReferenceRun(n))
            continue
          }
          runs.push(
            new TextRun({
              text: r.text,
              bold: r.mention ? false : r.bold,
              italics: r.italic,
              size: r.size ? Math.round(r.size * 1.5) : undefined,
            }),
          )
        }
        if (runs.length === 0) runs.push(new TextRun({ text: '' }))
        children.push(
          new Paragraph({
            alignment: ALIGN_MAP[line.align],
            children: runs,
            spacing: BODY_SPACING,
          }),
        )
      }
    }
  }

  if (chapterRow) {
    pushChapter(chapterRow, HeadingLevel.HEADING_1)
  } else {
    if (book.exportAuthor && book.authorName) {
      children.push(
        new Paragraph({
          children: [new TextRun({ text: book.authorName, italics: true, size: 24 })],
          spacing: { after: 120 },
        }),
      )
    }
    if (book.exportTitle) {
      children.push(
        new Paragraph({
          text: cleanPlain(book.title),
          style: 'Title',
        }),
      )
    }
    if (book.exportAnnotation && book.annotation.trim()) {
      children.push(
        new Paragraph({
          children: [new TextRun({ text: D(book.annotation.trim()), italics: true, size: 24 })],
          spacing: { after: 120 },
        }),
      )
    }
    if (book.exportSynopsis && book.synopsis.trim()) {
      children.push(
        new Paragraph({
          children: [new TextRun({ text: D(book.synopsis.trim()), size: 24 })],
          spacing: { after: 240 },
        }),
      )
    }
    for (const b of blocks) {
      if (b.kind === 'act') {
        children.push(
          new Paragraph({
            text: cleanPlain(b.name),
            heading: HeadingLevel.HEADING_1,
            spacing: BODY_SPACING,
          }),
        )
        for (const ch of b.chs) pushChapter(ch, HeadingLevel.HEADING_2)
      } else {
        pushChapter(b.ch, HeadingLevel.HEADING_1)
      }
    }
  }

  const doc = new Document({
    footnotes,
    creator: 'Taiga Develop',
    lastModifiedBy: 'Taiga Develop',
    title: cleanPlain(book.title),
    description: cleanPlain(book.annotation),
    styles: {
      default: {
        document: {
          run: { font: 'Times New Roman', size: 22 },
          paragraph: {
            spacing: { after: 160, line: 259, lineRule: LineRuleType.AUTO },
          },
        },
      },
      paragraphStyles: [
        {
          id: 'Title',
          name: 'Title',
          basedOn: 'Normal',
          run: { font: 'Times New Roman', size: 48, bold: true },
          paragraph: { alignment: AlignmentType.CENTER, spacing: { before: 240, after: 240 } },
        },
        {
          id: 'Heading1',
          name: 'Heading 1',
          basedOn: 'Normal',
          next: 'Normal',
          run: { font: 'Times New Roman', size: 32, bold: true },
          paragraph: { spacing: { before: 360, after: 240 }, outlineLevel: 0 },
        },
        {
          id: 'Heading2',
          name: 'Heading 2',
          basedOn: 'Normal',
          next: 'Normal',
          run: { font: 'Times New Roman', size: 26, bold: true },
          paragraph: { spacing: { before: 240, after: 160 }, outlineLevel: 1 },
        },
      ],
    },
    sections: [{ properties: {}, children }],
  })

  const buffer = await Packer.toBuffer(doc)
  const safeName =
    (chapterRow ? chapterRow.title : book.title).replace(/[\/:*?"<>|]/g, '_') || 'book'
  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      'Content-Type':
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'Content-Disposition':
        `attachment; filename="book.docx"; filename*=UTF-8''${encodeURIComponent(safeName + '.docx')}`,
    },
  })
}