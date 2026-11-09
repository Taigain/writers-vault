import { XMLParser, XMLValidator } from 'fast-xml-parser'
import type { RichBlock } from './richtext'

export type Fb2Image = { id: string; base64: string; caption: string }

export type Fb2Segment = { subtitle: string | null; blocks: RichBlock[] }

export type Fb2ChapterInput = {
  actName: string | null
  title: string
  segments: Fb2Segment[]
}

export type Fb2Chapter = {
  actName: string | null
  title: string
  content: string
  noteRefs: Map<string, string>
}

export type Fb2Doc = {
  title: string
  authorName: string
  annotation: string
  chapters: Fb2Chapter[]
  footnotes: Map<string, string>
  coverBase64: string | null
}

export const XML_ESCAPE: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&apos;',
}

export function xmlEscape(s: string): string {
  return String(s ?? '').replace(/[&<>"']/g, (ch) => XML_ESCAPE[ch] ?? ch)
}

const splitAuthor = (name: string): { first: string; middle: string; last: string } => {
  const tokens = (name ?? '').trim().split(/\s+/).filter(Boolean)
  if (tokens.length === 0) return { first: '', middle: '', last: '' }
  if (tokens.length === 1) return { first: '', middle: '', last: tokens[0] }
  return {
    first: tokens[0],
    middle: tokens.slice(1, -1).join(' '),
    last: tokens[tokens.length - 1],
  }
}

const imageMime = (src: string): string =>
  src.startsWith('data:image/png') || src.includes('iVBORw0KGgo') ? 'image/png' : 'image/jpeg'

const base64Body = (src: string): string => (src.includes(',') ? src.slice(src.indexOf(',') + 1) : src)

const paragraphText = (text: string): string =>
  text
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => '<p>' + xmlEscape(p) + '</p>')
    .join('')

export function buildFb2(args: {
  title: string
  authorName: string
  annotation: string
  genre?: string
  lang?: string
  coverBase64?: string | null
  chapters: Fb2ChapterInput[]
  images: Fb2Image[]
  footnotes: Map<string, string>
}): string {
  const author = splitAuthor(args.authorName)
  const genre = (args.genre ?? '').trim() || 'prose'
  const lang = args.lang ?? 'ru'
  const iso = new Date().toISOString()

  const fnNum = new Map<string, number>()
  const imgNum = new Map<string, number>()
  let fnSeq = 0
  let imgSeq = 0
  const images = new Map(args.images.map((im) => [im.id, im]))

  const renderRun = (r: RichBlock['lines'][number]['runs'][number]): string => {
    if (r.imgId) {
      const n = imgNum.get(r.imgId)
      if (!n) return ''
      const im = images.get(r.imgId)
      let out = '<p><image l:href="#wvimg' + n + '"/></p>'
      if (im && im.caption.trim()) out += '<p><emphasis>' + xmlEscape(im.caption.trim()) + '</emphasis></p>'
      return out
    }
    if (r.fnId) {
      const n = fnNum.get(r.fnId)
      if (!n) return ''
      return '<a type="note" l:href="#wv' + n + '">' + n + '</a>'
    }
    const text = xmlEscape(r.text)
    if (!text.trim()) return text
    if (r.mention || r.refKind) return '<strong>' + text + '</strong>'
    let out = text
    if (r.italic) out = '<emphasis>' + out + '</emphasis>'
    if (r.bold) out = '<strong>' + out + '</strong>'
    return out
  }

  let chSeq = 0
  const chapterXml = (ch: Fb2ChapterInput): string => {
    const id = String(++chSeq)
    for (const seg of ch.segments) {
      for (const line of seg.blocks.flatMap((b) => b.lines)) {
        for (const r of line.runs) {
          if (r.imgId && !imgNum.has(r.imgId)) imgNum.set(r.imgId, ++imgSeq)
          if (r.fnId && !fnNum.has(r.fnId)) fnNum.set(r.fnId, ++fnSeq)
        }
      }
    }
    const body = ch.segments
      .map((seg) => {
        const subtitle = seg.subtitle && seg.subtitle.trim()
          ? '<subtitle>' + xmlEscape(seg.subtitle.trim()) + '</subtitle>'
          : ''
        const blocks = seg.blocks
          .filter((b) => b.sep || b.lines.some((l) => l.runs.some((r) => r.text.trim() || r.fnId || r.imgId)))
          .map((b) => {
            if (b.sep) return '<p>* * *</p>'
            return b.lines.map((line) => '<p>' + line.runs.map(renderRun).join('') + '</p>').join('')
          })
          .join('')
        return subtitle + blocks
      })
      .join('')
    return (
      '<section id="ch' + id + '"><title><p>' + xmlEscape(ch.title) + '</p></title>' + body + '</section>'
    )
  }

  const acts: { name: string; chs: Fb2ChapterInput[] }[] = []
  const loose: Fb2ChapterInput[] = []
  for (const ch of args.chapters) {
    if (ch.actName) {
      const found = acts.find((a) => a.name === ch.actName)
      if (found) found.chs.push(ch)
      else acts.push({ name: ch.actName, chs: [ch] })
    } else {
      loose.push(ch)
    }
  }

  const bodyParts: string[] = []
  for (const act of acts) {
    bodyParts.push(
      '<section><title><p>' + xmlEscape(act.name) + '</p></title>' + act.chs.map(chapterXml).join('') + '</section>',
    )
  }
  for (const ch of loose) bodyParts.push(chapterXml(ch))

  const noteIds = [...fnNum.entries()].sort((a, b) => a[1] - b[1]).map(([id]) => id)
  const notesXml = noteIds
    .map((id) => {
      const n = fnNum.get(id) ?? 0
      const text = args.footnotes.get(id) ?? ''
      return '<section id="wv' + n + '"><title><p>' + n + '</p></title>' + paragraphText(text) + '</section>'
    })
    .join('')

  const binaries: string[] = []
  for (const [imgId, n] of [...imgNum.entries()].sort((a, b) => a[1] - b[1])) {
    const im = images.get(imgId)
    if (!im) continue
    binaries.push(
      '<binary id="wvimg' + n + '" content-type="' + imageMime(im.base64) + '">' + base64Body(im.base64) + '</binary>',
    )
  }
  let coverXml = ''
  if (args.coverBase64 && args.coverBase64.trim()) {
    binaries.push(
      '<binary id="cover" content-type="' + imageMime(args.coverBase64) + '">' + base64Body(args.coverBase64) + '</binary>',
    )
    coverXml = '<coverpage><image l:href="#cover"/></coverpage>'
  }

  const annotationXml = args.annotation.trim() ? paragraphText(args.annotation) : ''
  const docId =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : String(Date.now())

  const head =
    '<?xml version="1.0" encoding="utf-8"?>\n' +
    '<FictionBook xmlns="http://www.gribuser.ru/xml/fictionbook/2.0" xmlns:l="http://www.w3.org/1999/xlink">\n' +
    '<description><title-info>' +
    '<genre>' + xmlEscape(genre) + '</genre>' +
    (author.first || author.middle || author.last
      ? '<author>' +
        (author.first ? '<first-name>' + xmlEscape(author.first) + '</first-name>' : '') +
        (author.middle ? '<middle-name>' + xmlEscape(author.middle) + '</middle-name>' : '') +
        (author.last ? '<last-name>' + xmlEscape(author.last) + '</last-name>' : '') +
        '</author>'
      : '') +
    '<book-title>' + xmlEscape(args.title) + '</book-title>' +
    annotationXml +
    '<date value="' + iso.slice(0, 10) + '">' + iso.slice(0, 10) + '</date>' +
    coverXml +
    '<lang>' + xmlEscape(lang) + '</lang>' +
    '</title-info><document-info>' +
    "<program-used>Writer's Vault</program-used>" +
    '<date value="' + iso.slice(0, 10) + '">' + iso.slice(0, 10) + '</date>' +
    '<version>1.0</version>' +
    '<id>' + xmlEscape(docId) + '</id>' +
    '</document-info></description>\n' +
    '<body><title><p>' + xmlEscape(args.title) + '</p></title>' + bodyParts.join('') + '</body>\n' +
    (notesXml ? '<body name="notes">' + notesXml + '</body>\n' : '')

  return head + binaries.join('\n') + '\n</FictionBook>\n'
}

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  textNodeName: '#text',
  isArray: (name) => ['p', 'section', 'strong', 'emphasis', 'subtitle', 'a', 'image', 'binary'].includes(name),
  parseAttributeValue: false,
  trimValues: false,
})

type AnyObj = Record<string, unknown>

const asArr = (v: unknown): unknown[] => (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v])

const textOf = (node: unknown): string => {
  if (node === null || node === undefined) return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join('')
  const obj = node as AnyObj
  return '#text' in obj ? String(obj['#text']) : ''
}

const inlineToMarkers = (nodes: unknown[]): string =>
  nodes
    .map((n) => {
      if (typeof n === 'string' || typeof n === 'number') return String(n)
      const obj = n as AnyObj
      if ('strong' in obj) return '**' + inlineToMarkers(asArr(obj.strong)) + '**'
      if ('emphasis' in obj) return '*' + inlineToMarkers(asArr(obj.emphasis)) + '*'
      if ('a' in obj) {
        for (const a of asArr(obj.a) as AnyObj[]) {
          const type = String(a['@_type'] ?? '')
          const href = String(a['@_l:href'] ?? a['@_href'] ?? '')
          if (type === 'note' && href) return '[[FB2NOTE:' + href.replace(/^#/, '') + ']]'
        }
        return inlineToMarkers(asArr(obj.a))
      }
      return '#text' in obj ? String(obj['#text']) : ''
    })
    .join('')

const blockToMarkers = (nodes: unknown[], out: string[]): void => {
  for (const n of nodes) {
    if (typeof n === 'string' || typeof n === 'number') continue
    const obj = n as AnyObj
    if ('p' in obj) {
      for (const p of asArr(obj.p)) {
        if (p && typeof p === 'object' && 'image' in (p as AnyObj)) continue
        out.push(inlineToMarkers(asArr(p)).trim())
      }
    }
    if ('subtitle' in obj) {
      for (const s of asArr(obj.subtitle)) out.push('[center]' + inlineToMarkers(asArr(s)).trim())
    }
    if ('empty-line' in obj) out.push('')
  }
}


export function parseFb2(xml: string): Fb2Doc {
  const parsed = parser.parse(xml) as AnyObj
  const fbRoot = (parsed.FictionBook ?? parsed['fictionbook'] ?? {}) as AnyObj
  const description = (fbRoot.description ?? {}) as AnyObj
  const titleInfo = (description['title-info'] ?? {}) as AnyObj

  const title = textOf(titleInfo['book-title']).trim()
  const authorName = (asArr(titleInfo.author) as AnyObj[])
    .map((a) => [textOf(a['first-name']), textOf(a['last-name'])].filter(Boolean).join(' ').trim())
    .filter(Boolean)
    .join(', ')

  const annParts: string[] = []
  if (titleInfo.annotation) blockToMarkers(asArr(titleInfo.annotation), annParts)
  const annotation = annParts.filter(Boolean).join('\n\n').trim()

  const binaries = asArr(fbRoot.binary) as AnyObj[]
  let coverBase64: string | null = null
  const coverpage = titleInfo.coverpage as AnyObj | undefined
  if (coverpage) {
    const img = (asArr(coverpage.image)[0] ?? {}) as AnyObj
    const href = String(img['@_l:href'] ?? img['@_href'] ?? '').replace(/^#/, '')
    if (href) {
      const bin = binaries.find((b) => String(b['@_id'] ?? '') === href)
      if (bin) coverBase64 = textOf(bin).trim()
    }
  }

  const bodies = asArr(fbRoot.body) as AnyObj[]
  const footnotes = new Map<string, string>()
  for (const b of bodies) {
    if (String(b['@_name'] ?? '') !== 'notes') continue
    for (const sec of asArr(b.section) as AnyObj[]) {
      const id = String(sec['@_id'] ?? '')
      if (!id) continue
      const parts: string[] = []
      const rest: AnyObj = { ...sec }
      delete rest.title
      blockToMarkers(asArr(rest), parts)
      footnotes.set(id, parts.filter(Boolean).join('\n\n').trim())
    }
  }

  const chapters: Fb2Chapter[] = []
  const pushChapter = (sec: AnyObj, actName: string | null): void => {
    const parts: string[] = []
    const rest: AnyObj = { ...sec }
    delete rest.title
    delete rest.section
    blockToMarkers(asArr(rest), parts)
    const ownTitle = sec.title ? textOf((sec.title as AnyObj).p).trim() : ''
    const content = parts.filter(Boolean).join('\n\n').trim()
    if (!ownTitle && !content) return
    const noteRefs = new Map<string, string>()
    for (const m of content.matchAll(/\[\[FB2NOTE:([^\]]+)\]\]/g)) noteRefs.set(m[0], m[1])
    chapters.push({ actName, title: ownTitle || 'Без названия', content, noteRefs })
  }

  for (const body of bodies) {
    if (String(body['@_name'] ?? '') === 'notes') continue
    for (const sec of asArr(body.section) as AnyObj[]) {
      const inner = asArr(sec.section) as AnyObj[]
      if (inner.length > 0) {
        const actName = sec.title ? textOf((sec.title as AnyObj).p).trim() : ''
        for (const ch of inner) pushChapter(ch, actName || null)
      } else {
        pushChapter(sec, null)
      }
    }
  }

  return { title, authorName, annotation, chapters, footnotes, coverBase64 }
}

export function validateFb2(xml: string): true | string {
  const r = XMLValidator.validate(xml)
  return r === true ? true : String(r.err?.msg ?? 'invalid')
}

