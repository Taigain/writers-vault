import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { ANALYSIS_ENABLED, ANALYSIS_CANDIDATES_ENABLED, ANALYSIS_MENTIONS_ENABLED } from '../lib/flags.ts'
import { findCandidates, buildGazetteer } from '../lib/textAnalysis.ts'

test('flags: инверсия анализа — упоминания включены, кандидаты выключены', () => {
  assert.equal(ANALYSIS_MENTIONS_ENABLED, true)
  assert.equal(ANALYSIS_CANDIDATES_ENABLED, false)
  assert.equal(ANALYSIS_ENABLED, true, 'совместимый алиас = mentions || candidates')
})

test('флаг candidates off: код кандидатов сохранён и работоспособен (для возврата)', () => {
  const c = findCandidates('— Федя! — крикнул он. Федя сказал.', buildGazetteer([]), new Set(), new Set())
  assert.ok(c.some((x) => x.text === 'Федя' && x.bucket === 'person'))
})

test('панель: кандидаты и предложения за флагом ANALYSIS_CANDIDATES_ENABLED с честной заметкой', () => {
  const src = readFileSync('components/TextAnalysisPanel.tsx', 'utf8')
  assert.ok(src.includes('ANALYSIS_CANDIDATES_ENABLED'), 'импорт флага кандидатов')
  assert.ok(src.includes('ANALYSIS_MENTIONS_ENABLED'), 'импорт флага упоминаний')
  assert.ok(src.includes('analysisCandidatesOff'), 'заметка об отключении кандидатов')
  const candIdx = src.indexOf('open && ANALYSIS_CANDIDATES_ENABLED')
  const noteIdx = src.indexOf('analysisCandidatesOff')
  const panelIdx = src.indexOf('data-analysis-panel')
  assert.ok(panelIdx > 0 && noteIdx > panelIdx, 'панель есть, заметка внутри неё')
  assert.ok(candIdx > 0, 'секции кандидатов/предложений рендерятся только при флаге')
})

test('панель: при mentions-on рендерит сводку упоминаний и тумблер подсветки', () => {
  const src = readFileSync('components/TextAnalysisPanel.tsx', 'utf8')
  assert.ok(src.includes('data-analysis-mentions-summary'), 'сводка упоминаний')
  assert.ok(src.includes('analysisMentionsSummary'), 'ключ сводки')
  assert.ok(src.includes('data-entities-toggle'), 'тумблер подсветки')
  const toggleIdx = src.indexOf('data-entities-toggle')
  const around = src.slice(Math.max(0, toggleIdx - 600), toggleIdx)
  assert.ok(around.includes('ANALYSIS_MENTIONS_ENABLED'), 'тумблер под флагом упоминаний')
})

test('ручной путь selToEntity не зависит от флагов (вне ветки ANALYSIS_*)', () => {
  const src = readFileSync('components/ChapterEditor.tsx', 'utf8')
  const selIdx = src.indexOf('data-sel-to-chars')
  assert.ok(selIdx > 0, 'кнопка В персонажи из выделения')
  assert.ok(src.includes('data-sel-to-places'), 'кнопка В места из выделения')
  assert.ok(src.includes('const selToEntity'), 'обработчик selToEntity')
  const around = src.slice(Math.max(0, selIdx - 400), selIdx)
  assert.equal(/ANALYSIS_(ENABLED|MENTIONS_ENABLED|CANDIDATES_ENABLED)/.test(around), false, 'кнопки выделения вне флагов')
})

test('подсветка сущностей монтируется под флагом упоминаний (ANALYSIS_MENTIONS_ENABLED)', () => {
  const src = readFileSync('components/ChapterEditor.tsx', 'utf8')
  const idx = src.indexOf('<EntityHighlightLayer')
  assert.ok(idx > 0)
  const before = src.slice(Math.max(0, idx - 120), idx)
  assert.ok(before.includes('ANALYSIS_MENTIONS_ENABLED'), 'EntityHighlightLayer за флагом упоминаний')
})
