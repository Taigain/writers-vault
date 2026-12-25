'use client'

import { useEffect, useRef, useState } from 'react'
import { useLang } from '@/lib/useLang'
import { angleToMinutes, minutesToAngle, tickPositions, DIAL_SETUP_MIN_MINUTES } from '@/lib/sprintDial'

export default function SprintDial({
  minutes,
  angleDeg,
  interactive = true,
  onChange,
  size = 180,
}: {
  /** Минуты для setup-режима (ручка стоит на minutesToAngle(minutes)). */
  minutes: number
  /** Явный угол в градусах (для run — плавный отсчёт оставшегося времени). */
  angleDeg?: number
  interactive?: boolean
  onChange?: (minutes: number) => void
  size?: number
}) {
  const { t } = useLang()
  const svgRef = useRef<SVGSVGElement | null>(null)
  const draggingRef = useRef(false)
  const onChangeRef = useRef(onChange)
  const [dragging, setDragging] = useState(false)
  useEffect(() => {
    onChangeRef.current = onChange
  })

  const angle = angleDeg !== undefined ? angleDeg : minutesToAngle(minutes)
  const ticks = tickPositions(100, 100, 84, 73)

  useEffect(() => {
    const applyPointer = (clientX: number, clientY: number) => {
      const svg = svgRef.current
      if (!svg) return
      const rect = svg.getBoundingClientRect()
      const cx = rect.left + rect.width / 2
      const cy = rect.top + rect.height / 2
      // atan2: 0° — верх, по часовой стрелке.
      const deg = ((Math.atan2(clientX - cx, -(clientY - cy)) * 180) / Math.PI + 360) % 360
      const raw = angleToMinutes(deg)
      const nextMin = Math.max(DIAL_SETUP_MIN_MINUTES, Math.min(60, raw))
      onChangeRef.current?.(nextMin)
    }
    const onMove = (e: PointerEvent) => {
      if (!draggingRef.current) return
      applyPointer(e.clientX, e.clientY)
    }
    const onUp = () => {
      if (!draggingRef.current) return
      draggingRef.current = false
      setDragging(false)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
    }
  }, [])

  const onPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!interactive || !onChange) return
    if (e.pointerType === 'mouse' && e.button !== 0) return
    draggingRef.current = true
    setDragging(true)
    const rect = e.currentTarget.getBoundingClientRect()
    const cx = rect.left + rect.width / 2
    const cy = rect.top + rect.height / 2
    const deg = ((Math.atan2(e.clientX - cx, -(e.clientY - cy)) * 180) / Math.PI + 360) % 360
    const nextMin = Math.max(DIAL_SETUP_MIN_MINUTES, Math.min(60, angleToMinutes(deg)))
    onChange(nextMin)
  }

  return (
    <div className="flex flex-col items-center gap-1.5" data-sprint-dial-widget={interactive ? 'setup' : 'run'}>
      <svg
        ref={svgRef}
        className="sprint-dial-svg"
        width={size}
        height={size}
        viewBox="0 0 200 200"
        role="img"
        aria-label={t('sprintDialTitle')}
        data-dial-angle={Math.round(angle * 10) / 10}
        data-dial-minutes={minutes}
        style={{
          touchAction: interactive ? 'none' : undefined,
          cursor: interactive ? (dragging ? 'grabbing' : 'grab') : 'default',
          userSelect: 'none',
        }}
        tabIndex={interactive ? 0 : undefined}
        onPointerDown={onPointerDown}
        onKeyDown={(e) => {
          if (!interactive || !onChange) return
          if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
            e.preventDefault()
            onChange(Math.min(60, Math.max(DIAL_SETUP_MIN_MINUTES, minutes + 1)))
          } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
            e.preventDefault()
            onChange(Math.min(60, Math.max(DIAL_SETUP_MIN_MINUTES, minutes - 1)))
          }
        }}
      >
        <circle cx="100" cy="100" r="96" fill="#ffffff" stroke="#d6cfc2" strokeWidth="2.5" />
        <circle cx="100" cy="100" r="88" fill="none" stroke="#efeae0" strokeWidth="1" />
        {ticks.map((tk) => (
          <line
            key={tk.minute}
            x1={tk.x1}
            y1={tk.y1}
            x2={tk.x2}
            y2={tk.y2}
            stroke={tk.minute % 15 === 0 ? '#2e2720' : '#6e655a'}
            strokeWidth={tk.minute % 15 === 0 ? 2.4 : 1.5}
            strokeLinecap="round"
          />
        ))}
        {[0, 15, 30, 45].map((m) => {
          const a = ((minutesToAngle(m) - 90) * Math.PI) / 180
          const tx = 100 + Math.cos(a) * 58
          const ty = 100 + Math.sin(a) * 58
          return (
            <text
              key={m}
              x={tx}
              y={ty}
              textAnchor="middle"
              dominantBaseline="central"
              fontSize="13"
              fontWeight={m % 30 === 0 ? 700 : 600}
              fill="#4a4035"
            >
              {m === 0 ? '0' : m}
            </text>
          )
        })}
        {/* Красная ручка с grip-линией */}
        <g transform={`rotate(${angle} 100 100)`}>
          <line x1="100" y1="116" x2="100" y2="34" stroke="#c9302c" strokeWidth="5" strokeLinecap="round" />
          <line x1="100" y1="40" x2="100" y2="66" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" />
          <circle cx="100" cy="100" r="11" fill="#c9302c" stroke="#ffffff" strokeWidth="2" />
          <circle cx="100" cy="100" r="3.5" fill="#7c1d1a" />
        </g>
      </svg>
      <span className="text-[11px] text-center" style={{ color: 'var(--soft)' }}>
        {interactive ? t('sprintDialRotateHint') : `${Math.max(0, Math.round(minutes))} ${t('sprintMinShort')}`}
      </span>
    </div>
  )
}
