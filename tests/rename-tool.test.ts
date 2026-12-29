import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildRenamePairs,
  applyRenameToText,
  scanBookOccurrences,
  listEntitySourceForms,
  buildFormRenamePairs,
  countFormsWithScan,
  countFormOccurrencesInBook,
  levenshtein1,
  collectTypoCandidates,
} from '../lib/renameTool.ts'
import { readFileSync } from 'node:fs'
import { forwardForms } from '../lib/morph.ts'

test('rename: падежные формы по индексам forwardForms(old) → forwardForms(new)', () => {
  const oldF = [...forwardForms('Иван'), 'Иван']
  const newF = [...forwardForms('Пётр'), 'Пётр']
  const pairs = buildRenamePairs('Иван', 'Пётр')
  const len = Math.min(oldF.length, newF.length)
  assert.ok(len >= 6)
  for (let i = 0; i < len; i++) {
    assert.ok(
      pairs.some((p) => p.from.toLowerCase() === oldF[i].toLowerCase() && p.to.toLowerCase() === newF[i].toLowerCase()),
      `индексная пара i=${i}: ${oldF[i]} → ${newF[i]}`,
    )
  }
  // Женская форма с винительным падежом — МариЮ заменяется на Анну.
  const pf = buildRenamePairs('Мария', 'Анна')
  assert.equal(applyRenameToText('Марию звали к столу.', pf), 'Анну звали к столу.')
  assert.equal(applyRenameToText('Мария и Марии.', pf), 'Анна и Анны.')
})

test('rename: варианты регистра Cap/lower/UPPER, longest-first, уникальность from, пустые/равные', () => {
  const pairs = buildRenamePairs('Иван', 'Пётр')
  assert.ok(pairs.some((p) => p.from === 'Иван' && p.to === 'Пётр'))
  assert.ok(pairs.some((p) => p.from === 'иван' && p.to === 'пётр'))
  assert.ok(pairs.some((p) => p.from === 'ИВАН' && p.to === 'ПЁТР'))

  for (let i = 1; i < pairs.length; i++) {
    assert.ok(pairs[i - 1].from.length >= pairs[i].from.length, 'сортировка longest-first')
  }
  assert.equal(new Set(pairs.map((p) => p.from)).size, pairs.length, 'нет пересечений from')

  assert.deepEqual(buildRenamePairs('', 'Пётр'), [])
  assert.deepEqual(buildRenamePairs('   ', 'Пётр'), [])
  assert.deepEqual(buildRenamePairs('Иван', ''), [])
  assert.deepEqual(buildRenamePairs('Иван', 'Иван'), [])
  assert.deepEqual(buildRenamePairs('Иван', 'Пётр'), buildRenamePairs('Иван', 'Пётр'), 'детерминизм')
})

test('rename: applyRenameToText — регистр матча, ё, границы слов и отсутствие каскадной порчи', () => {
  const pairs = buildRenamePairs('Иван', 'Пётр')
  assert.equal(
    applyRenameToText('Иван пришёл к Ивану. Иваном доволен, видел ивана. ИВАН! иван,', pairs),
    'Пётр пришёл к Петру. Петром доволен, видел петра. ПЁТР! пётр,',
  )
  // Границы слов: фамилии/производные с той же основой не заменяются.
  assert.equal(applyRenameToText('Иванов, Иваныч, Иванский, ивановский', pairs), 'Иванов, Иваныч, Иванский, ивановский')

  // Один проход: форма, появившаяся при замене, вторично не заменяется другой парой.
  const chain = [
    { from: 'Иван', to: 'Петр' },
    { from: 'Петр', to: 'Олег' },
  ]
  assert.equal(applyRenameToText('Иван и Петр', chain), 'Петр и Олег')
  assert.equal(applyRenameToText('', pairs), '')
  assert.equal(applyRenameToText('Текст', []), 'Текст')
})

test('rename: scanBookOccurrences группирует по scope/id/field с count и до 3 samples', () => {
  const bookData = {
    chapters: [
      { id: 'ch2', title: 'Олег уходит', content: 'Олег пошёл. Для Олега важно слово Олегом. Олег.' },
      { id: 'ch1', title: 'Тихий день', content: 'Здесь никого нет.' },
    ],
    characters: [{ id: 'ch-char', name: 'Олег', bio: 'Олег родился в лесу.', role: 'protagonist' }],
    locations: [{ id: 'loc1', name: 'Дом Олега', desc: 'Здесь живёт Олег' }],
    notes: [{ id: 'n1', title: 'Идея', text: 'Олег и Олег.' }],
    scenes: [{ id: 'sc1', title: 'Ссора Олега' }],
    timelineEvents: [{ id: 'ev1', description: 'Приезд Олега', summary: '' }],
    loreEntries: [{ id: 'lr1', text: 'Легенда об Олеге', tags: 'Олег' }],
  }
  const pairs = buildRenamePairs('Олег', 'Игорь')
  const groups = scanBookOccurrences(bookData, pairs)
  assert.ok(groups.length >= 8, 'группы во всех 7 scope присутствуют')
  const scopes = new Set(groups.map((g) => g.scope))
  for (const s of ['chapters', 'characters', 'locations', 'notes', 'scenes', 'timeline', 'lore']) {
    assert.ok(scopes.has(s as never), 'есть scope ' + s)
  }
  for (const g of groups) {
    assert.ok(g.id && g.field && g.count > 0)
    assert.ok(g.samples.length >= 1 && g.samples.length <= 3, 'samples[3] максимум')
  }
  // Производная «Олегов» или enum role ('protagonist') не попадают.
  const roleGroup = groups.find((g) => g.field === 'role')
  assert.equal(roleGroup, undefined, 'служебное поле role не сканируется')
  // Детерминизм порядка и содержимого.
  assert.deepEqual(scanBookOccurrences(bookData, pairs), groups)
  // samples не содержат пустых сниппетов и короче контекста.
  const ch1 = groups.find((g) => g.scope === 'chapters' && g.id === 'ch2' && g.field === 'content')
  assert.ok(ch1 && ch1.count === 4, '4 вхождения в content')
})

test('rename source forms: полное имя + aliases + nicknames + nameForms с дедупом по нормализации', () => {
  const forms = listEntitySourceForms({
    name: 'Мария',
    aliases: 'Маша, Мария ,  Машенька',
    nicknames: 'Солнечная,Маша',
    nameForms: 'Марии,Марию',
  })
  assert.deepEqual(
    forms.map((f) => f.value),
    ['Мария', 'Маша', 'Машенька', 'Солнечная', 'Марии', 'Марию'],
  )
  assert.equal(forms[0].kind, 'name')
  assert.equal(forms[1].kind, 'alias')
  assert.equal(forms[3].kind, 'nickname')
  assert.equal(forms[4].kind, 'form')

  // Локация — только название (и варианты, если переданы).
  assert.deepEqual(listEntitySourceForms({ name: 'Хогвартс' }), [{ value: 'Хогвартс', kind: 'name' }])
  assert.deepEqual(listEntitySourceForms({ name: '', aliases: 'Волк' }), [{ value: 'Волк', kind: 'alias' }])
})

test('rename single form: пары только case-варианты выбранной формы (без падежей), режим всех форм — прежний', () => {
  const single = buildFormRenamePairs('Марию', 'Анну')
  assert.ok(single.every((p) => p.from.toLowerCase() === 'марию'), 'только источник «Марию»')
  assert.ok(single.some((p) => p.from === 'Марию' && p.to === 'Анну'))
  assert.deepEqual(buildFormRenamePairs('Марию', 'Марию'), [])
  assert.deepEqual(buildFormRenamePairs('', 'Анну'), [])

  // Замена одной формы НЕ трогает остальные падежи и другие слова с той же основой, сохраняет регистр и границы.
  const text = 'Мария встретила Марию и Мариюшку. Для Марии: МАРИЮ, марию.'
  const afterSingle = applyRenameToText(text, buildFormRenamePairs('Марию', 'Анну'))
  assert.equal(afterSingle, 'Мария встретила Анну и Мариюшку. Для Марии: АННУ, анну.')

  // Режим всех форм — прежний buildRenamePairs: падежи тоже заменяются.
  const allPairs = buildRenamePairs('Мария', 'Анна')
  const afterAll = applyRenameToText(text, allPairs)
  assert.equal(afterAll, 'Анна встретила Анну и Мариюшку. Для Анны: АННУ, анну.')
})

test('rename source counts: счётчики форм через scanBookOccurrences по каждой форме отдельно', () => {
  const bookData = {
    chapters: [
      { id: 'c1', title: 'Глава Маши', content: 'Мария встретила Машу. Маша спешила к Марии. МАРИЯ звала Машу.' },
      { id: 'c2', title: 'Маша идёт', content: 'Солнечная и Машенька говорили о Маше.' },
    ],
    characters: [{ id: 'p1', name: 'Маша', bio: 'Мария любит Машу' }],
  }
  const forms = ['Мария', 'Маша', 'Солнечная', 'НетТакого']
  const counts = countFormsWithScan(bookData, forms)
  assert.equal(counts['Мария'], 3, 'только поверхность «Мария» (Мария, МАРИЯ, Мария в bio); «Марии» не считается')
  assert.equal(counts['Маша'], 3, 'только поверхность «Маша»; «Машу»/«Маши»/«Маше»/«Машенька» не считаются')
  assert.equal(counts['Солнечная'], 1)
  assert.equal(counts['НетТакого'], 0)
  assert.equal(countFormOccurrencesInBook(bookData, 'Мария'), counts['Мария'])
  // Повтор в массиве форм не считается дважды, порядок ключей детерминирован.
  assert.deepEqual(Object.keys(countFormsWithScan(bookData, ['Маша', 'Мария', 'Маша'])), ['Маша', 'Мария'])
})

test('rename entry points: кнопка тулбара удалена из page.tsx, хост модалки и блок источника на месте', () => {
  const page = readFileSync('app/book/[id]/page.tsx', 'utf8')
  assert.ok(!page.includes('RenameToolTriggerButton'), 'нет RenameToolTriggerButton в page.tsx')
  assert.ok(page.includes('<RenameTool'), 'хост RenameTool смонтирован на странице книги')
  assert.ok(page.includes("from '@/components/RenameTool'"), 'импорт хост-модалки RenameTool')

  const ui = readFileSync('components/RenameTool.tsx', 'utf8')
  assert.ok(!ui.includes('data-rename-open='), 'data-rename-open не выводится')
  assert.ok(!ui.includes('RenameToolTriggerButton'), 'компонент триггера тулбара удалён')
  for (const marker of ['data-rename-source=', 'renameLookingFor', 'renameSourceAll', 'data-rename-source-all=']) {
    assert.ok(ui.includes(marker), 'маркер есть: ' + marker)
  }
})

test('levenshtein1: замена/вставка/удаление/транспозиция ≤1 и ранний выход', () => {
  assert.equal(levenshtein1('кеджи', 'кеджи'), 0)
  assert.equal(levenshtein1('кеджи', 'кегджи'), 1, 'замена одной буквы')
  assert.equal(levenshtein1('кеджи', 'кежди'), 1, 'транспозиция соседних букв')
  assert.equal(levenshtein1('таказши', 'таказаши'), 1, 'вставка одной буквы')
  assert.equal(levenshtein1('таказаши', 'таказши'), 1, 'удаление одной буквы')
  assert.equal(levenshtein1('кеджи', 'кд'), 2, 'ранний выход по разнице длин >1')
  assert.equal(levenshtein1('кеджи', 'кегджу'), 2, 'две замены → расстояние 2')
})

test('collectTypoCandidates: Кегджи/Таказаши, exclude equal/distance2/otherEntities, pos и cap', () => {
  const chapters = [
    { id: 'c1', title: 'Встреча', content: 'Кеджи пришёл с Кегджи. Там стоял Таказаши и Кегджу.' },
    { id: 'c2', title: 'Вторая', content: 'Снова Кегджи! А вот Таказаши ушёл.' },
  ]
  // forms: Кеджи и Таказши. Токены Кегджи (1 правка к Кеджи) и Таказаши (1 вставка к Таказши).
  const groups = collectTypoCandidates(chapters, ['Кеджи', 'Таказши'])
  const ke = groups.find((g) => g.token === 'Кегджи')
  const ta = groups.find((g) => g.token === 'Таказаши')
  assert.ok(ke && ke.form === 'Кеджи' && ke.count === 2, 'Кегджи найден 2 раза к форме Кеджи')
  assert.ok(ta && ta.form === 'Таказши' && ta.count === 2, 'Таказаши найден 2 раза (в c1 и c2) к форме Таказши')
  assert.ok(!groups.some((g) => g.token === 'Кегджу'), 'distance 2 отсекается')
  assert.ok(!groups.some((g) => g.token === 'Кеджи' || g.token === 'Таказши'), 'равные форме токены отсекаются')

  // pos указывает ровно на токен в тексте главы (для перехода router ?ch=...&pos=...).
  for (const occ of ke.occurrences) {
    const ch = chapters.find((c) => c.id === occ.chapterId)
    assert.ok(ch && occ.chapterTitle === ch.title)
    assert.equal(ch!.content.slice(occ.pos, occ.pos + ke.token.length), ke.token, 'pos совпадает с позицией токена')
    assert.ok(occ.snippet.includes(ke.token))
  }

  // excludeForms: токен является формой другой сущности — исключён.
  const excl = collectTypoCandidates(chapters, ['Кеджи'], ['Кегджи'])
  assert.ok(!excl.some((g) => g.token === 'Кегджи'), 'форма другой сущности в excludeForms исключена')

  // Сортировка count desc и cap: cap 1 вернёт только топ-группу.
  const capped = collectTypoCandidates(chapters, ['Кеджи', 'Таказши'], [], { cap: 1 })
  assert.equal(capped.length, 1)
  assert.equal(capped[0].token, 'Кегджи')

  // Стоп-лист: даже если токен на расстоянии 1 от формы, служебное слово не предлагается.
  const stop = collectTypoCandidates('Этот идёт', ['Этог'])
  assert.ok(!stop.some((g) => g.token === 'Этот'), 'стоп-слово «Этот» не предлагается как опечатка')

  // Строка-вход с chapterId/chapterTitle из opts работает тоже.
  const fromStr = collectTypoCandidates('Кегджи здесь', ['Кеджи'], [], { chapterId: 'chX', chapterTitle: 'Глава X' })
  assert.equal(fromStr[0]?.occurrences[0]?.chapterId, 'chX')
  assert.equal(fromStr[0]?.occurrences[0]?.chapterTitle, 'Глава X')
})

test('скрытие панели анализа и UI таба «Возможные ошибки» (маркеры)', () => {
  const page = readFileSync('app/book/[id]/page.tsx', 'utf8')
  assert.ok(!page.includes('TextAnalysisPanel'), 'page.tsx не монтирует TextAnalysisPanel')
  assert.ok(!page.includes('analysisIgnored') && !page.includes('analysisDismissed'), 'данные панели не загружаются')
  assert.ok(page.includes('analysisEntities'), 'analysisEntities остаются для ChapterEditor/подсветки')

  const ui = readFileSync('components/RenameTool.tsx', 'utf8')
  for (const m of ['data-rename-typos-tab', 'renameTypoFix', 'renameTypoGo', 'renameTypoIgnore', 'data-rename-typos-empty', 'data-rename-typos-loading', 'wv-rename-ignore:']) {
    assert.ok(ui.includes(m), 'UI содержит: ' + m)
  }
  assert.ok(ui.includes('router.push(') && ui.includes('&pos='), 'переход к месту через ch/pos в router.push')
  assert.ok(ui.includes('{ sourceForm: g.token }'), 'замена токена через opts.sourceForm')
  assert.ok(ui.includes('restoreSnapshot(toast.snapshotId)'), 'Undo вызывает restoreSnapshot')
})

test('№149 ConfirmDialog: в RenameTool нет нативного confirm, подключена штатная модалка с role=dialog и кнопками', () => {
  const ui = readFileSync('components/RenameTool.tsx', 'utf8')
  assert.equal(ui.includes('window.confirm'), false, 'window.confirm полностью убран из RenameTool (даже в комментариях)')
  assert.ok(ui.includes('pendingAction'), 'состояние pendingAction присутствует')
  assert.ok(ui.includes('<ConfirmDialog'), 'ConfirmDialog рендерится в RenameTool')
  assert.ok(ui.includes('onCancel={() => setPendingAction(null)}'), 'отмена просто закрывает подтверждение без побочных эффектов')
  assert.ok(ui.includes('applyTypoFix(g)'), 'после подтверждения выполняется прежний apply + Undo-тост')
  // Родительская модалка не закрывается по Escape, пока открыт ConfirmDialog.
  assert.ok(ui.includes("e.key === 'Escape' && !pendingAction"), 'Esc уходит в ConfirmDialog, а не в закрытие RenameTool')

  const dlg = readFileSync('components/ConfirmDialog.tsx', 'utf8')
  assert.ok(dlg.startsWith("'use client'"), 'ConfirmDialog — клиентский компонент')
  assert.ok(dlg.includes('createPortal(') && dlg.includes('document.body'), 'рендер через портал в body')
  assert.ok(dlg.includes('role="dialog"'), 'рендер role="dialog"')
  assert.ok(dlg.includes('aria-modal="true"'), 'aria-modal=true')
  assert.ok(dlg.includes('zIndex: 1400'), 'zIndex выше RenameTool (1200) и тоста (1300)')
  // Карточка в общем стиле приложения и пара кнопок btn-ghost / btn-primary.
  assert.ok(dlg.includes('className="card p-5 w-full max-w-md space-y-4"'), 'бумажная карточка в общем стиле')
  const cancelBtn = dlg.match(/<button[^>]*className="btn btn-ghost btn-sm"[^>]*data-confirm-cancel="1"[\s\S]*?<\/button>/)
  const okBtn = dlg.match(/<button[\s\S]*?ref=\{confirmRef\}[\s\S]*?className="btn btn-primary btn-sm"[\s\S]*?data-confirm-ok="1"[\s\S]*?<\/button>/)
  assert.ok(cancelBtn && okBtn, 'обе кнопки отрисованы в JSX: btn-ghost (Отмена) и btn-primary (Подтвердить)')
  assert.ok(cancelBtn![0].includes("t('confirmCancel')"), 'кнопка Отмена берёт i18n confirmCancel')
  assert.ok(okBtn![0].includes("t('confirmOk')"), 'кнопка OK берёт i18n confirmOk')
  assert.ok(dlg.includes('e.target === e.currentTarget) onCancel()'), 'клик по оверлею = отмена')
  assert.ok(dlg.includes("e.key === 'Escape'") && dlg.includes('onCancel()'), 'Escape = отмена')
  assert.ok(dlg.includes('confirmRef.current?.focus()'), 'фокус на кнопке подтверждения при открытии')

  // Ключи confirmOk/confirmCancel есть в RU и EN.
  const i18nSrc = readFileSync('lib/i18n.ts', 'utf8')
  assert.ok(i18nSrc.includes("confirmOk: 'Подтвердить'") && i18nSrc.includes("confirmOk: 'Confirm'"), 'confirmOk RU/EN')
  assert.ok(i18nSrc.includes("confirmCancel: 'Отмена'") && i18nSrc.includes("confirmCancel: 'Cancel'"), 'confirmCancel RU/EN')
})
