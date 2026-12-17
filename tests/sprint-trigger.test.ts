import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

test('спринт: панель монтируется один раз (page.tsx) и слушает событие wv-sprint-open', () => {
  const page = readFileSync('app/book/[id]/page.tsx', 'utf8')
  const panel = readFileSync('components/SprintPanel.tsx', 'utf8')
  const pagePanels = (page.match(/<SprintPanel\b/g) ?? []).length
  assert.equal(pagePanels, 1, 'SprintPanel в page.tsx ровно один')
  assert.ok(panel.includes("addEventListener('wv-sprint-open'"), 'слушатель события')
  assert.ok(panel.includes("removeEventListener('wv-sprint-open'"), 'cleanup слушателя')
  assert.ok(!panel.includes('data-sprint-open'), 'в панели нет собственной кнопки-триггера')
})

test('спринт: кнопки-триггеры в тулбаре редактора, тулбаре глав и профиле', () => {
  const editor = readFileSync('components/ChapterEditor.tsx', 'utf8')
  const page = readFileSync('app/book/[id]/page.tsx', 'utf8')
  const profile = readFileSync('app/profile/page.tsx', 'utf8')
  const trigger = readFileSync('components/SprintTriggerButton.tsx', 'utf8')
  assert.ok(editor.includes('SprintTriggerButton'), 'триггер в ChapterEditor')
  assert.ok(page.includes('SprintTriggerButton'), 'триггер в тулбаре глав (page.tsx)')
  assert.ok(trigger.includes("dispatchEvent(new CustomEvent('wv-sprint-open'))"), 'триггер диспатчит событие')
  assert.ok(trigger.includes('data-sprint-open'), 'маркер data-sprint-open на кнопке')
  assert.ok(profile.includes('data-sprint-start-profile="1"'), 'кнопка в профиле')
  assert.ok(profile.includes('sprint=1'), 'профиль ведёт на книгу с ?sprint=1')
  assert.ok(page.includes("sprint === '1'") && page.includes('SprintAutoOpen'), 'автозапуск при sprint=1')
})

test('спринт: автозапуск SprintAutoOpen диспатчит событие после монтирования (rAF)', () => {
  const auto = readFileSync('components/SprintAutoOpen.tsx', 'utf8')
  assert.ok(auto.includes('requestAnimationFrame'))
  assert.ok(auto.includes("dispatchEvent(new CustomEvent('wv-sprint-open'))"))
})
