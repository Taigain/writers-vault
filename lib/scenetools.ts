const TOKEN_HEADS = [
  '[sc:',
  '[/sc]',
  '[hl=',
  '[/hl]',
  '[fn:',
  '[@',
  '[#',
  '[~',
  '[lng]',
  '[/lng]',
  '[lang:',
  '[/lang]',
  '[size=',
  '[/size]',
  '[left]',
  '[center]',
  '[right]',
]

export function safeSplitPos(text: string, pos: number): number {
  const p = Math.max(0, Math.min(text.length, Math.floor(pos)))
  let i = 0
  while (i < text.length) {
    let head: string | null = null
    for (const h of TOKEN_HEADS) {
      if (text.startsWith(h, i)) {
        head = h
        break
      }
    }
    if (head) {
      let end = text.indexOf(']', i + head.length - 1)
      if (end < 0) end = text.length - 1
      const tokenEnd = end + 1
      if (p > i && p < tokenEnd) return tokenEnd
      i = tokenEnd
      continue
    }
    i += 1
  }
  return p
}

export function splitInterior(text: string, pos: number): [string, string] {
  const p = safeSplitPos(text, pos)
  return [text.slice(0, p), text.slice(p)]
}

export function joinInteriors(texts: string[]): string {
  return texts.filter((t) => t.length > 0).join('\n\n')
}

export type SceneBlock = { title: string; interior: string; start: number; end: number }

export function parseSceneBlocks(content: string): SceneBlock[] {
  const out: SceneBlock[] = []
  let i = 0
  while (i < content.length) {
    if (content.startsWith('[sc:', i)) {
      const titleEnd = content.indexOf(']', i + 4)
      if (titleEnd < 0) break
      const close = content.indexOf('[/sc]', titleEnd + 1)
      if (close < 0) break
      out.push({
        title: content.slice(i + 4, titleEnd),
        interior: content.slice(titleEnd + 1, close),
        start: i,
        end: close + '[/sc]'.length,
      })
      i = close + '[/sc]'.length
      continue
    }
    i += 1
  }
  return out
}

export function mergeSceneBlocks(content: string, orderedIndices: number[], newTitle: string): string {
  const blocks = parseSceneBlocks(content)
  if (blocks.length === 0 || orderedIndices.length === 0) return content
  const picked = orderedIndices.map((i) => blocks[i]).filter((b): b is SceneBlock => Boolean(b))
  if (picked.length === 0) return content
  const chosen = new Set(picked.map((b) => b.start))
  const leftMost = picked.reduce((acc, b) => (b.start < acc.start ? b : acc), picked[0])
  const mergedInterior = joinInteriors(picked.map((b) => b.interior))
  let out = ''
  let cursor = 0
  for (const b of blocks) {
    if (b.start < cursor) continue
    out += content.slice(cursor, b.start)
    if (b.start === leftMost.start) out += `[sc:${newTitle}]${mergedInterior}[/sc]`
    else if (!chosen.has(b.start)) out += content.slice(b.start, b.end)
    cursor = b.end
  }
  out += content.slice(cursor)
  return out
}

export function splitSceneBlock(
  content: string,
  blockIndex: number,
  pos: number,
  secondTitle: string,
): { ok: true; next: string; left: string; right: string } | { ok: false; error: 'bad_split' } {
  const blocks = parseSceneBlocks(content)
  const target = blocks[blockIndex]
  if (!target) return { ok: false, error: 'bad_split' }
  const [left, right] = splitInterior(target.interior, pos)
  if (!left.trim() || !right.trim()) return { ok: false, error: 'bad_split' }
  const replacement = `[sc:${target.title}]${left}[/sc][sc:${secondTitle}]${right}[/sc]`
  return { ok: true, next: content.slice(0, target.start) + replacement + content.slice(target.end), left, right }
}

export function appendSceneBlock(content: string, title: string, interior: string): string {
  const tail = content.length === 0 ? '' : content.endsWith('\n') ? '\n' : '\n\n'
  return content + tail + `[sc:${title}]${interior}[/sc]`
}

