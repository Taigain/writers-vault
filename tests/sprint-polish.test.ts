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

test('№152 блок «О программе» в настройках: одна кнопка проверки, лог рядом, подкарточка только при обновлении', () => {
  const page = readFileSync('app/settings/page.tsx', 'utf8').replace(/\r\n/g, '\n')
  const btn = readFileSync('components/CheckUpdatesButton.tsx', 'utf8').replace(/\r\n/g, '\n')
  const prov = readFileSync('components/UpdateProvider.tsx', 'utf8').replace(/\r\n/g, '\n')

  // Ровно один экземпляр кнопки проверки в разметке страницы и один data-update-log.
  const checkCalls = page.match(/<CheckUpdatesButton\s*\/>/g) ?? []
  assert.equal(checkCalls.length, 1, 'ровно один <CheckUpdatesButton /> в page.tsx')
  assert.ok(!page.includes('<ChangelogButton />'), 'старое разрозненное сочетание кнопок удалено')
  assert.equal((page.match(/data-update-log="1"/g) ?? []).length, 1, 'одна кнопка data-update-log')

  // CheckUpdatesButton — одна чистая кнопка btn-sm с RefreshCw, без вложенной карточки-острова.
  assert.ok(btn.includes('data-update-check="1"'), 'data-update-check в кнопке')
  assert.ok(btn.includes('className="btn btn-ghost btn-sm"'), 'btn-ghost btn-sm')
  assert.ok(btn.includes('<RefreshCw'), 'иконка RefreshCw')
  assert.ok(!btn.includes('UpdateSettingsCard'), 'CheckUpdatesButton больше не рендерит UpdateSettingsCard внутри себя')

  // Компоновка: карточка с двумя строками и space-y-3, правая группа flex gap-2 в один ряд, подкарточка ниже строки 2.
  assert.ok(page.includes('space-y-3') && page.includes('data-about-card="1"'), 'space-y-3 карточка О программе')
  assert.ok(page.includes('flex flex-wrap items-center gap-2'), 'правая группа кнопок flex gap-2 с переносом на мобильном')
  assert.ok(page.includes("t('setUpdatesRow')"), 'подпись Обновления и история изменений')
  assert.ok(page.includes('APP_URL'), 'ссылка автора перенесена в строку 1')
  const logPos = page.indexOf('data-update-log="1"')
  const cardPos = page.indexOf('<UpdateSettingsCard />')
  assert.ok(logPos > 0 && cardPos > logPos, 'подкарточка UpdateSettingsCard расположена НИЖЕ строки 2 с кнопками')
  assert.ok(page.includes('{shouldRenderUpdateSettingsCard(upd.status) && <UpdateSettingsCard />}'), 'подкарточка gated предикатом')
  assert.ok(page.includes('<ChangelogModal') && page.includes('t(\'setUpdatesRow\')'), 'ChangelogModal для лога подключён')

  // Unit-ветка предиката из реального исходника UpdateProvider: 0 при отсутствии обновления, 1 при simulated available.
  assert.ok(prov.includes('if (!shouldRenderUpdateSettingsCard(u.status)) return null'), 'UpdateSettingsCard возвращает null без обновления')
  const fnMatch = prov.match(/export function shouldRenderUpdateSettingsCard\(status:\s*UpdateStatus\):\s*boolean\s*\{([^}]+)\}/)
  assert.ok(fnMatch, 'функция предиката найдена в исходнике')
  const fn = new Function('status', fnMatch![1]) as (s: string) => boolean
  const renderCardMarker = (status: string) => (fn(status) ? 'data-update-card="1"' : '')
  assert.equal(renderCardMarker('idle'), '', 'idle → карточка не рендерится (data-update-card=0)')
  assert.equal(renderCardMarker('latest'), '', 'latest → карточка не рендерится')
  assert.equal(renderCardMarker('checking'), '', 'checking → карточка не рендерится')
  assert.equal(renderCardMarker('dev'), '', 'dev → карточка не рендерится')
  assert.equal(renderCardMarker('available'), 'data-update-card="1"', 'simulated available → data-update-card=1')
  assert.ok(fn('downloaded') && fn('error'), 'downloaded и error рендерят карточку')

  // Удалённые осиротевшие ключи действительно отсутствуют в i18n и не используются нигде в .tsx.
  const i18n = readFileSync('lib/i18n.ts', 'utf8')
  assert.ok(!i18n.includes('updAvailable:') && !i18n.includes('updDownloaded:'), 'осиротевшие ключи удалены парно')
})

