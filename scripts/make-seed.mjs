import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

/**
 * Создаёт prisma/seed.db — ЧИСТУЮ базу только со схемой (ноль строк во всех таблицах).
 * Это шаблон для новых установок: рабочая база автора (dev.db/apptest.db) не трогается.
 *
 * Файл пересоздаётся с нуля: удаляем старый seed.db, применяем всю цепочку миграций
 * через `prisma migrate deploy` с DATABASE_URL на seed.db, затем проверяем, что
 * ни в одной таблице нет строк.
 */

const root = process.cwd()
const seedPath = path.join(root, 'prisma', 'seed.db')

for (const suffix of ['', '-journal', '-wal', '-shm']) {
  const f = seedPath + suffix
  if (fs.existsSync(f)) fs.rmSync(f, { force: true })
}

const env = { ...process.env, DATABASE_URL: 'file:./seed.db' }
const run = (args) => {
  if (process.platform === 'win32') {
    execFileSync('cmd', ['/c', 'npx', ...args], { env, cwd: root, stdio: 'inherit' })
  } else {
    execFileSync('npx', args, { env, cwd: root, stdio: 'inherit' })
  }
}

// Полная схема одним шагом: `db push` создаёт ВСЕ таблицы и колонки из schema.prisma,
// включая те, что боевой код доводит через ensureSchema. Без этого seed-база падала
// на P2022 (column Book.annotation does not exist) при первом открытии.
run(['prisma', 'db', 'push', '--skip-generate'])

const { PrismaClient } = await import('@prisma/client')
process.env.DATABASE_URL = 'file:./seed.db'
const prisma = new PrismaClient()

// Проверяем только те таблицы, которые реально созданы миграциями: остальные
// (Scene, Footnote, SceneImage и др.) добавляет ensureSchema при первом старте
// приложения — на чистом seed их ещё нет, и это нормально.
const existing = await prisma.$queryRawUnsafe(`SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE '\\_prisma%' ESCAPE '\\' AND name NOT LIKE 'sqlite_%'`)
const tables = existing.map((r) => String(r.name)).sort()
let dirty = 0
for (const t of tables) {
  const rows = await prisma.$queryRawUnsafe(`SELECT COUNT(*) AS c FROM "${t}"`)
  const count = Number(rows[0]?.c ?? 0)
  if (count !== 0) {
    console.error(`[make-seed] таблица ${t} не пуста: ${count}`)
    dirty += 1
  }
}
await prisma.$disconnect()

if (dirty > 0) {
  console.error('[make-seed] FAIL: seed.db содержит данные')
  process.exit(1)
}

console.log(`[make-seed] prisma/seed.db создан: схема без данных (${tables.length} таблиц, все пусты)`)
