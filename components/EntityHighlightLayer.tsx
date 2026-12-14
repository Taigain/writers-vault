'use client'

import { memo, useMemo, useRef, useEffect } from 'react'
import { buildGazetteer, findMentions, type GazEntity } from '@/lib/textAnalysis'

type Props = {
  text: string
  entities: GazEntity[]
  enabled: boolean
  /** Ссылка на textarea, чей скролл синхронизируем. */
  taRef: React.RefObject<HTMLTextAreaElement | null>
}

/**
 * Backdrop-слой подсветки сущностей: div ПОД textarea с идентичными метриками.
 * Текст рендерится прозрачным, сущности — mark с фоном по типу. textarea сверху
 * остаётся интерактивной (каретка и выделение видны, текст непрозрачный).
 */
function EntityHighlightLayer({ text, entities, enabled, taRef }: Props) {
  const backdropRef = useRef<HTMLDivElement | null>(null)

  const gazetteer = useMemo(() => buildGazetteer(entities), [entities])
  const mentions = useMemo(() => findMentions(text, gazetteer), [text, gazetteer])

  // Мемоизация разметки: только по тексту и газеттиру, не на каждый keystroke.
  const markup = useMemo(() => {
    if (mentions.length === 0) return text
    const nodes: React.ReactNode[] = []
    let last = 0
    for (const m of mentions) {
      if (m.start > last) nodes.push(text.slice(last, m.start))
      nodes.push(
        <mark
          key={m.start}
          data-entity-mark="1"
          data-entity-type={m.type}
          style={{
            background: m.type === 'character' ? 'rgba(124, 108, 209, 0.28)' : 'rgba(80, 150, 120, 0.28)',
            color: 'transparent',
            borderRadius: 3,
          }}
        >
          {m.form}
        </mark>,
      )
      last = m.end
    }
    if (last < text.length) nodes.push(text.slice(last))
    return nodes
  }, [text, mentions])

  // Синхронизация скролла: textarea → backdrop.
  useEffect(() => {
    if (!enabled) return
    const ta = taRef.current
    const bd = backdropRef.current
    if (!ta || !bd) return
    const onScroll = () => {
      bd.scrollTop = ta.scrollTop
      bd.scrollLeft = ta.scrollLeft
    }
    onScroll()
    ta.addEventListener('scroll', onScroll)
    return () => ta.removeEventListener('scroll', onScroll)
  }, [enabled, taRef])

  if (!enabled) return null

  return (
    <div
      ref={backdropRef}
      aria-hidden
      data-entity-backdrop="1"
      style={{
        position: 'absolute',
        inset: 0,
        overflow: 'hidden',
        pointerEvents: 'none',
        whiteSpace: 'pre-wrap',
        wordBreak: 'break-word',
        fontFamily: 'var(--font-write)',
        fontSize: '1.02rem',
        lineHeight: 1.75,
        padding: 'inherit',
        color: 'transparent',
      }}
    >
      {markup}
    </div>
  )
}

export default memo(EntityHighlightLayer)
