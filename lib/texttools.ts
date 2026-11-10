export type EditResult = { next: string; selFrom: number; selTo: number }

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v))

const starsBack = (text: string, pos: number): number => {
  let k = 0
  while (pos - k - 1 >= 0 && text[pos - k - 1] === '*') k++
  return k
}

const starsFwd = (text: string, pos: number): number => {
  let k = 0
  while (pos + k < text.length && text[pos + k] === '*') k++
  return k
}

export function wrapApply(
  text: string,
  selStart: number,
  selEnd: number,
  before: string,
  after: string,
): EditResult {
  const s = clamp(selStart, 0, text.length)
  const e = clamp(selEnd, s, text.length)
  return {
    next: text.slice(0, s) + before + text.slice(s, e) + after + text.slice(e),
    selFrom: s + before.length,
    selTo: e + before.length,
  }
}

export function toggleWrap(
  text: string,
  selStart: number,
  selEnd: number,
  before: string,
  after: string,
): EditResult {
  const s = clamp(selStart, 0, text.length)
  const e = clamp(selEnd, s, text.length)
  const single = before === '*'
  const outerMatch =
    s >= before.length &&
    e + after.length <= text.length &&
    text.slice(s - before.length, s) === before &&
    text.slice(e, e + after.length) === after
  const outerOk =
    outerMatch &&
    (!single ||
      ((starsBack(text, s) === 1 || starsBack(text, s) >= 3) &&
        (starsFwd(text, e) === 1 || starsFwd(text, e) >= 3)))
  if (outerOk) {
    return {
      next:
        text.slice(0, s - before.length) + text.slice(s, e) + text.slice(e + after.length),
      selFrom: s - before.length,
      selTo: e - before.length,
    }
  }
  const innerMatch =
    e - s >= before.length + after.length &&
    text.slice(s, s + before.length) === before &&
    text.slice(e - after.length, e) === after
  const innerOk = innerMatch && (!single || (text[s + 1] !== ' ' && text[e - 2] !== ' '))
  if (innerOk) {
    return {
      next: text.slice(0, s) + text.slice(s + before.length, e - after.length) + text.slice(e),
      selFrom: s,
      selTo: e - before.length - after.length,
    }
  }
  return wrapApply(text, s, e, before, after)
}

export function wrapPair(
  text: string,
  selStart: number,
  selEnd: number,
  open: string,
  close: string,
): EditResult {
  const s = clamp(selStart, 0, text.length)
  const e = clamp(selEnd, s, text.length)
  const sel = text.slice(s, e)
  const outerOk =
    s >= open.length &&
    e + close.length <= text.length &&
    text.slice(s - open.length, s) === open &&
    text.slice(e, e + close.length) === close
  if (outerOk) {
    return {
      next: text.slice(0, s - open.length) + sel + text.slice(e + close.length),
      selFrom: s - open.length,
      selTo: e - open.length,
    }
  }
  const innerOk = sel.startsWith(open) && sel.endsWith(close) && sel.length >= open.length + close.length
  if (innerOk) {
    return {
      next: text.slice(0, s) + sel.slice(open.length, sel.length - close.length) + text.slice(e),
      selFrom: s,
      selTo: e - open.length - close.length,
    }
  }
  return {
    next: text.slice(0, s) + open + sel + close + text.slice(e),
    selFrom: s + open.length,
    selTo: e + open.length,
  }
}

export function alignLines(
  text: string,
  selStart: number,
  selEnd: number,
  align: 'left' | 'center' | 'right',
): EditResult {
  const s = clamp(selStart, 0, text.length)
  const e = clamp(selEnd, s, text.length)
  const MARK = /^\[(left|center|right)\]\s*/i
  const prefix = align === 'left' ? '' : `[${align}]`
  const lines: { start: number; end: number }[] = []
  let pos = 0
  for (const ln of text.split('\n')) {
    lines.push({ start: pos, end: pos + ln.length })
    pos += ln.length + 1
  }
  let newS = s
  let newE = e
  const nextLines = lines.map((L) => {
    const raw = text.slice(L.start, L.end)
    const touched = (e > L.start && s < L.end) || (s === e && s >= L.start && s <= L.end)
    if (!touched) return raw
    const stripped = raw.replace(MARK, '')
    const next = prefix + stripped
    const d = next.length - raw.length
    if (d !== 0) {
      if (L.start < s) newS += d
      if (L.start < e) newE += d
    }
    return next
  })
  const next = nextLines.join('\n')
  return {
    next,
    selFrom: Math.max(0, Math.min(newS, next.length)),
    selTo: Math.max(0, Math.min(newE, next.length)),
  }
}

export function sizeWrap(text: string, selStart: number, selEnd: number, size: number): EditResult {
  const s = clamp(selStart, 0, text.length)
  const e = clamp(selEnd, s, text.length)
  const CLOSE = '[/size]'
  const OPEN = `[size=${size}]`
  const beforePart = text.slice(0, s)
  const afterPart = text.slice(e)
  const mOpen = beforePart.match(/\[size=(\d+)\]$/)
  if (mOpen && afterPart.startsWith(CLOSE)) {
    const curSize = parseInt(mOpen[1], 10)
    const openOld = mOpen[0].length
    if (curSize === size) {
      return {
        next: beforePart.slice(0, beforePart.length - openOld) + text.slice(s, e) + afterPart.slice(CLOSE.length),
        selFrom: s - openOld,
        selTo: e - openOld,
      }
    }
    const delta = -openOld + OPEN.length
    return {
      next: beforePart.slice(0, beforePart.length - openOld) + OPEN + text.slice(s, e) + afterPart,
      selFrom: s + delta,
      selTo: e + delta,
    }
  }
  const selText = text.slice(s, e)
  const mIn = selText.match(/^\[size=(\d+)\]([\s\S]*?)\[\/size\]$/)
  if (mIn) {
    const curSize = parseInt(mIn[1], 10)
    const inner = mIn[2]
    if (curSize === size) {
      return {
        next: text.slice(0, s) + inner + text.slice(e),
        selFrom: s,
        selTo: s + inner.length,
      }
    }
    return {
      next: text.slice(0, s) + OPEN + inner + CLOSE + text.slice(e),
      selFrom: s + OPEN.length,
      selTo: s + OPEN.length + inner.length,
    }
  }
  return wrapApply(text, s, e, OPEN, CLOSE)
}

export function clearFormat(text: string, selStart: number, selEnd: number): EditResult {
  const s = clamp(selStart, 0, text.length)
  const e = clamp(selEnd, s, text.length)
  if (e <= s) return { next: text, selFrom: s, selTo: e }
  const original = text.slice(s, e)
  let sel = original
  sel = sel.replace(/\[size=\d+\]/g, '').replace(/\[\/size\]/g, '')
  for (let i = 0; i < 5; i++) {
    const next = sel.replace(/\*\*([\s\S]+?)\*\*/g, '$1')
    if (next === sel) break
    sel = next
  }
  for (let i = 0; i < 5; i++) {
    const next = sel.replace(/\*([\s\S]+?)\*/g, '$1')
    if (next === sel) break
    sel = next
  }
  sel = sel.replace(/^(\s*)\[(left|center|right)\]\s*/gim, '$1')
  sel = sel.replace(/\[lng\]/g, '').replace(/\[\/lng\]/g, '')
  if (sel === original) return { next: text, selFrom: s, selTo: e }
  return {
    next: text.slice(0, s) + sel + text.slice(e),
    selFrom: s,
    selTo: s + sel.length,
  }
}

export function eventWrap(text: string, selStart: number, selEnd: number): EditResult {
  const s = clamp(selStart, 0, text.length)
  const e = clamp(selEnd, s, text.length)
  if (e > s) {
    const sel = text.slice(s, e)
    if (sel.startsWith('[#') && sel.endsWith(']')) {
      const next = text.slice(0, s) + sel.slice(2, -1).replace(/_/g, ' ') + text.slice(e)
      return { next, selFrom: s, selTo: Math.max(s, e - 3) }
    }
    const windowText = text.slice(Math.max(0, s - 2), Math.min(text.length, e + 1))
    if (s >= 2 && e + 1 <= text.length && windowText.startsWith('[#') && windowText.endsWith(']')) {
      const inner = text.slice(s, e).replace(/_/g, ' ')
      const next = text.slice(0, s - 2) + inner + text.slice(e + 1)
      return { next, selFrom: s - 2, selTo: e - 2 }
    }
    const rawSel = sel.trim()
    const under = rawSel.replace(/\s+/g, '_')
    const next = text.slice(0, s) + '[#' + under + ']' + text.slice(e)
    return { next, selFrom: s + 2, selTo: s + 2 + under.length }
  }
  return toggleWrap(text, s, e, '[#', ']')
}

