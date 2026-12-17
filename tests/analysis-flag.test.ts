import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { ANALYSIS_ENABLED } from '../lib/flags.ts'
import { findCandidates, buildGazetteer } from '../lib/textAnalysis.ts'

test('flags: ANALYSIS_ENABLED выключен (временно, до редизайна)', () => {
  assert.equal(ANALYSIS_ENABLED, false)
})

test('флаг off: код анализа сохранён и работоспособен (для возврата)', () => {
  const c = findCandidates('— Федя! — крикнул он. Федя сказал.', buildGazetteer([]), new Set(), new Set())
  assert.ok(c.some((x) => x.text === 'Федя' && x.bucket === 'person'))
})

test('панель: при off рендерит заметку analysisDisabledNote, а не панель data-analysis-panel', () => {
  const src = readFileSync('components/TextAnalysisPanel.tsx', 'utf8')
  assert.ok(src.includes('ANALYSIS_ENABLED'), 'импорт флага')
  assert.ok(src.includes('if (!ANALYSIS_ENABLED)'), 'ранний return при off')
  assert.ok(src.includes('analysisDisabledNote'), 'заметка об отключении')
  const offIdx = src.indexOf('if (!ANALYSIS_ENABLED)')
  const panelIdx = src.indexOf('data-analysis-panel')
  assert.ok(offIdx > 0 && panelIdx > offIdx, 'заметка до панели (панель за флагом)')
})

test('ручной путь selToEntity не зависит от флага (вне ветки ANALYSIS_ENABLED)', () => {
  const src = readFileSync('components/ChapterEditor.tsx', 'utf8')
  const selIdx = src.indexOf('data-sel-to-chars')
  assert.ok(selIdx > 0, 'кнопка В персонажи из выделения')
  assert.ok(src.includes('data-sel-to-places'), 'кнопка В места из выделения')
  assert.ok(src.includes('const selToEntity'), 'обработчик selToEntity')
  // кнопки не обёрнуты в ANALYSIS_ENABLED
  const around = src.slice(Math.max(0, selIdx - 400), selIdx)
  assert.equal(/ANALYSIS_ENABLED/.test(around), false, 'кнопки выделения вне флага')
})

test('подсветка сущностей не монтируется при off (EntityHighlightLayer за флагом)', () => {
  const src = readFileSync('components/ChapterEditor.tsx', 'utf8')
  const idx = src.indexOf('<EntityHighlightLayer')
  assert.ok(idx > 0)
  const before = src.slice(Math.max(0, idx - 120), idx)
  assert.ok(before.includes('ANALYSIS_ENABLED'), 'EntityHighlightLayer за флагом')
})
