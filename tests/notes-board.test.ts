import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { noteColor, noteRotation, pinColor, sortNotes, reorderIds, NOTE_COLORS, PIN_COLORS } from '../lib/notesBoard.ts'

test('notes-board: noteColor — явный цвет приоритетен, auto детерминирован из палитры 4 цветов', () => {
  for (const c of NOTE_COLORS) {
    assert.equal(noteColor('id-any', c), c, 'явный цвет ' + c)
  }
  const auto = noteColor('note-123', '')
  assert.ok(NOTE_COLORS.includes(auto), 'auto возвращает цвет из 4')
  assert.equal(noteColor('note-123', ''), noteColor('note-123', null), 'auto детерминирован')
  assert.equal(noteColor('note-123', 'unknown'), auto, 'неизвестный цвет → auto')
  const seen = new Set<string>()
  for (let i = 0; i < 40; i++) seen.add(noteColor('n' + i, ''))
  assert.ok(seen.size >= 2, 'разные id дают разные auto-цвета')
})

test('notes-board: noteRotation в -3..3 и детерминирован; pinColor в red|teal|gray', () => {
  for (let i = 0; i < 80; i++) {
    const id = 'sticker-' + i
    const r = noteRotation(id)
    assert.equal(r, noteRotation(id), 'поворот детерминирован')
    assert.ok(r >= -3 && r <= 3, `поворот ${r} в [-3..3]`)
    const p = pinColor(id)
    assert.equal(p, pinColor(id), 'цвет пина детерминирован')
    assert.ok(PIN_COLORS.includes(p), 'pinColor из red|teal|gray: ' + p)
  }
})

test('notes-board: sortNotes — upnext по дате, title по заголовку, manual по order', () => {
  const rows = [
    { id: 'a', title: 'Charlie', order: 2, createdAt: '2026-02-10T10:00:00.000Z' },
    { id: 'b', title: 'alpha', order: 0, createdAt: '2026-03-01T10:00:00.000Z' },
    { id: 'c', title: 'Bravo', order: 1, createdAt: '2026-01-05T10:00:00.000Z' },
  ]
  const snapshot = JSON.stringify(rows)
  assert.deepEqual(sortNotes(rows, 'upnext').map((r) => r.id), ['c', 'a', 'b'], 'upnext = по дате')
  assert.deepEqual(sortNotes(rows, 'title').map((r) => r.id), ['b', 'c', 'a'], 'title = по алфавиту без учёта регистра')
  assert.deepEqual(sortNotes(rows, 'manual').map((r) => r.id), ['b', 'c', 'a'], 'manual = по order')
  assert.equal(JSON.stringify(rows), snapshot, 'исходный массив не мутируется')
})

test('notes-board: reorderIds переставляет без потери элементов', () => {
  const ids = ['a', 'b', 'c', 'd']
  const next = reorderIds(ids, 'd', 'b')
  assert.equal(next.length, ids.length)
  assert.deepEqual([...next].sort(), ['a', 'b', 'c', 'd'])
  assert.notDeepEqual(next, ids)
  assert.deepEqual(reorderIds(ids, 'a', 'a'), ids, 'на место — без изменений')
  assert.deepEqual(reorderIds(ids, 'x', 'b'), ids, 'неизвестный id — копия без изменений')
})

test('notes-board: модель/миграции и SSR-маркер переключателя доски', () => {
  const schema = readFileSync('prisma/schema.prisma', 'utf8')
  assert.ok(/model Note \{[\s\S]*color\s+String\s+@default\(""\)/.test(schema), 'Note.color в схеме')
  assert.ok(/model Note \{[\s\S]*pinned\s+Boolean\s+@default\(false\)/.test(schema), 'Note.pinned в схеме')
  assert.ok(/model Note \{[\s\S]*order\s+Int\s+@default\(0\)/.test(schema), 'Note.order в схеме')
  const prisma = readFileSync('lib/prisma.ts', 'utf8')
  assert.ok(prisma.includes('ALTER TABLE Note ADD COLUMN color'), 'миграция color')
  assert.ok(prisma.includes('ALTER TABLE Note ADD COLUMN pinned'), 'миграция pinned')
  assert.ok(prisma.includes('ADD COLUMN "order" INTEGER'), 'миграция order')
  const section = readFileSync('components/NotesSection.tsx', 'utf8')
  assert.ok(section.includes('data-notes-board-toggle'), 'переключатель data-notes-board-toggle')
  assert.ok(section.includes('wv-notes-view-'), 'персист per-book localStorage')
  const board = readFileSync('components/NotesBoard.tsx', 'utf8')
  assert.ok(board.includes('data-notes-board="1"'), 'корень доски')
  assert.ok(board.includes('onDoubleClick'), 'dblclick открывает редактор')
  assert.ok(board.includes('5000'), 'окно Undo 5 секунд')
})
