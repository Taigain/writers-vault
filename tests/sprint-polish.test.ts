import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

test('спринт-полиш: постоянная шапка книги с триггером на всех вкладках', () => {
  const page = readFileSync('app/book/[id]/page.tsx', 'utf8')
  assert.ok(page.includes('data-book-header="1"'), 'шапка книги')
  assert.ok(page.includes('data-sprint-trigger="book-header"'), 'триггер в шапке')
  assert.ok(page.includes('SprintTriggerButton'), 'кнопка-триггер в шапке')
  // шапка вне условных вкладок (до SplitViewProvider)
  const hdr = page.indexOf('data-book-header="1"')
  const svp = page.indexOf('<SplitViewProvider')
  assert.ok(hdr > 0 && svp > hdr, 'шапка перед контентом вкладок')
})

test('спринт-полиш: Book.updatedAt + миграция + обновление в saveChapter/finishSprint + getBooks по updatedAt', () => {
  const schema = readFileSync('prisma/schema.prisma', 'utf8')
  assert.ok(/model Book \{[\s\S]*updatedAt DateTime @default\(now\(\)\)/.test(schema), 'updatedAt в модели Book')
  const prisma = readFileSync('lib/prisma.ts', 'utf8')
  assert.ok(prisma.includes('ALTER TABLE Book ADD COLUMN updatedAt'), 'миграция updatedAt')
  const actions = readFileSync('lib/actions.ts', 'utf8')
  assert.ok(actions.includes("orderBy: { updatedAt: 'desc' }"), 'getBooks сортирует по updatedAt')
  assert.ok((actions.match(/updatedAt: new Date\(\)/g) ?? []).length >= 2, 'сохранение главы и спринт обновляют updatedAt')
})

test('спринт-полиш: SprintAutoOpen снимает ?sprint из URL после автозапуска', () => {
  const auto = readFileSync('components/SprintAutoOpen.tsx', 'utf8')
  assert.ok(auto.includes('router.replace'), 'router.replace')
  assert.ok(auto.includes("sp.delete('sprint')"), 'удаление sprint из query')
  assert.ok(auto.includes('requestAnimationFrame'), 'rAF')
})
