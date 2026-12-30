# Writer's Vault — операционное состояние
Обновлено: 16.12.2026 (фиксация №61). Точка правды: релиз 1.7.5 готов — тег v1.7.5 = 244f193 (обновления в фоне: скачивание в фоне, установка при выходе или по кнопке, тихая NSIS-установка без потери данных, восстановление рабочего места — та же книга, глава и панели после перезапуска; №127 инверсия анализа: формы имени/склонения/прозвища в карточке, поиск и подсветка упоминаний по ним, автокаднидаты off флагом); 1.7.4 опубликован ранее (00c5dbc).

## Выпущено
- ≤ 1.6.11: ядро, словарь, линтер, экспорты, снимки книг, сканер меток, сноски F1+F2 с
  Word-экспортом, иллюстрации сцен I1, облачный резерв C1, кнопка создания в плитках.
- **1.7.0 (08.12.2026):** премиум-контур и кабинет (vault-api, триал 14 дней, лицензия 1890₽,
  промо 1490₽, устройства и коды активации, двухступенчатые флаги LICENSE_NET/PAYMENTS_ENABLED,
  exit-режим PREMIUM_OPEN); доска связей с зумом, панорамой и темизацией; экспорт и импорт FB2;
  генеалогическое древо персонажей; панель форматирования в редакторе сцен; цели письма с
  тепловой картой; шаблоны сюжета и сеточный таймлайн с drag-перестановкой; порталы секционных
  оверлеев; панель повторов; кастомные поля персонажей; карта мира с гексагональным рельефом;
  слияние и разделение сцен; промокоды; оплата ЮKassa с чеками 54-ФЗ.
- **1.7.1 (10.12.2026):** релиз 1.7.1 опубликован: тег `v1.7.1` = `cfa82d3`, сервер
  vault-api = `5f55d7b` (локальный тег `v0.1.0`), почта RuSender ключ 26249 домен
  `mail.taigadev.ru` (квота 100/мес до 09.01.2027), SMTP хостера заблокирован (бэклог);
  активация/реактивация/восстановление/отзыв проверены боевым прогоном.
- **1.7.3 (12.12.2026, опубликован 15.12.2026):** тег `v1.7.3` = `53e2f80`, сервер на бою `6fd6eff`
  (админ v2 + почта RuSender). Пользовательские срезы — четыре: справочник функций base/Pro с CTA
  на покупку; онбординг с навигацией по разделам, демо-книгой, геометрией подсветки/карточки и
  повторным показом + empty-state библиотеки + бейдж плана в сайдбаре; локальный анализ текста без
  ИИ (подсветка, кандидаты, счётчики; Pro-предложения по карточке); split view с регулируемой
  шириной и табами на узких окнах. Принято автором в бою.
- **1.7.5 (16.12.2026):** обновления в фоне как VS Code (1.7.4 опубликован — bump 1.7.5).
  electron-updater: autoDownload=true, autoInstallOnAppQuit=true; при `update-downloaded` НЕ показываем
  модальный диалог и не перезапускаем — состояние (version/size/progress/status) прокидывается в renderer
  через `update:status` (payload); IPC `update:install` (flush → NSIS silent → forceRunAfter), `update:state`,
  `wv-workspace-save`; preload: `installUpdate`/`getUpdateState`/`saveWorkspace`; NSIS `oneClick=true`,
  `perMachine=false`, `allowToChangeInstallationDirectory=false`, `deleteAppDataOnUninstall=false`
  (AppData/userData не трогается, installer.nsh только закрывает процесс). `UpdateProvider` (контекст):
  бейдж в футере сайдбара (`data-update-badge`), карточка в Настройках (`data-update-card`) с «Доступно
  обновление X.Y.Z (размер)», кнопками «Перезапустить и установить» / «Установить при выходе» / «Позже»
  (snooze 24ч `wv-update-snooze`), прогресс-бар, неблокирующий тост при downloaded; ручная проверка
  (`CheckUpdatesButton` через провайдер) осталась. Flush перед установкой: `window.__wvSaveAll` +
  событие `wv-flush-save`; `lib/workspaceSnapshot.ts` (ключ `wv-workspace`, serialize/restore/restoreSprint/
  isWorkspaceFresh) + `tests/workspace-snapshot.test.ts` (11); `WorkspaceRestore` (снапшот при flush/дебаунсе
  500 мс, userData/workspace-snapshot.json), `WorkspaceAutoRestore` (только wvBridge: на `/` открывает
  последнюю книгу/вкладку/главу); SprintPanel пишет `wv-sprint-epoch/min/goal` и восстанавливает идущий/
  истёкший спринт. Документы: changelog 1.7.5 ru/en, FAQ «Как работают обновления приложения?» (ru/en),
  features `updates` + `feat_updates`; i18n `upd*` (ru/en). test:analysis 117/117; 4 состояния зелёные.
  **№142 доска заметок и спринт-циферблат (base):** `Note` += `color`/`pinned`/`order` (done уже был;
  schema + MIGRATIONS ALTER в `lib/prisma.ts`); `NotesBoard` (пробка canvas-tile, 4 цвета стикеров,
  пины, drag-to-reorder Pointer Events + `saveNoteOrder` debounce, pin/done optimistic, dblclick →
  штатный `NoteEditor`, фильтры, сортировка `sortNotes` upnext/title/manual, поиск, удаление с Undo
  5 с отложенным delete, пустое состояние на скотче, кастомный скроллбар, мобайл 2 колонки); переключатель
  Список|Доска в `NotesSection` (`data-notes-board-toggle`, персист `wv-notes-view-<bookId>`).
  `SprintDial` (SVG циферблат, `atan2` поворот 5–60 мин) + переработка `SprintPanel` (бумажная карточка
  на скотче, чипы 15/25/45, custom 5–120, `Working on` главы, reset, последние сессии, WebAudio тик и
  чайм + mute `data-sprint-mute` в `wv-sprint-muted`; портал/Esc/`wv-sprint-open` целы, маркер
  `data-sprint-dial`). Хелперы `lib/notesBoard.ts`, `lib/sprintDial.ts`; шрифт `@fontsource/caveat`
  (OFL, кириллица) в `layout` с fallback `Segoe Script`; i18n/FAQ/features/changelog синхронно.
- **Бестиарий (Pro) (№156, версия 1.7.7):** модель `Creature` (`kind` default `'beast'`, `danger` 1..5,
  `habitatLocationId` → `Location` `SetNull`, `desc`, `abilities`, `weaknesses`, `imageBase64`,
  `aliases`/`nameForms`/`nicknames`) + `MIGRATIONS` (`CREATE TABLE` + 2 индекса) и обратные поля в
  `Book`/`Location`. Чистый `lib/creatureTypes.ts` (валидация kinds/danger и сериализаторы `.wvproj`).
  Вкладка «Бестиарий» (`PawPrint`) в `BookBar` и `SidebarNav` фильтруется по `usePremium('bestiary').shown`
  (state1 → вкладки нет). `BestiarySection` (`usePremium('bestiary')`, `visible: 'public'`): free+shown →
  locked-тизер в `LicenseDialog`; unlocked → поиск/фильтр kind, карточки со шкалой опасности 1..5 и
  ареал-ссылкой в `LocationModal`, создание, удаление через `ConfirmDialog`. `CreatureModal` — все поля,
  изображение, чипы форм + «Сгенерировать склонения», «Найти упоминания» (модалка глав со сниппетами и
  переходом `?tab=chapters&ch&q&pos`) и «Переименовать везде» (`RenameTool` `kind: 'creature'` + scope
  `creatures` в корпусе/снапшоте Undo/опечатках; серверный rename для существа через `premiumOkServer`).
  Мутации `createCreature`/`saveCreature`/`deleteCreature` — через `premiumOkServer()`. Упоминания —
  `findFormMentions` по главам без новой таблицы. `.wvproj` (`lib/projectPack.ts` — реальный файл упаковки):
  `creatures.json`, новые id при импорте, `habitat` по имени локации, совместимость старых архивов.
  i18n/FAQ/внешний пункт changelog 1.7.7/STATE в одном коммите; ре-тег `v1.7.7` выполнен на `fe53b6b`
  (`v1.7.7` релиз на GitHub не опубликован, HTTP 404 проверено повторно; `dist:win` exit 0, `latest.yml`
  `version: 1.7.7`, `test:analysis` 212/212 одиночным прогоном, `tsc` 0, eslint 126 — база №155; живой
  стек на копии БД в production подтвердил миграцию, гейты, упоминания, rename+Undo и `.wvproj` roundtrip).
- **Синхронизация `License('local')` и единый серверный Pro-гейт (№155, версия 1.7.7):**
  `lib/licenseActions.ts` — `syncLocalLicenseState` (штатный upsert по `id='local'`, идемпотентный:
  при совпадении `keyText`/`proUntil` запись не выполняется; книги не трогает) и `premiumOkServer()`
  (dev-override + чтение синхронизированной записи через `getLicenseState()`/`computeState`).
  `lib/license.ts` — маркеры `net-sync:*` в существующих полях `keyText`/`proUntil` (колонки `source`
  в схеме БД нет — `source` вычисляется: `pro`/admin → `'key'`, триал → `'trial'`, истёк/free → `null`
  и очистка). Все 6 ad-hoc `*PremiumOk` хелперов в `lib/actions.ts` удалены, 13 точек вызова переведены
  на `premiumOkServer()` (шаблоны сюжета уже унифицированы на клиентский `usePremium` в №153).
  В `LicenseProvider.tsx` единый `useEffect` вызывает `syncLocalLicenseState` при изменениях лицензии
  (активация/триал/heartbeat/восстановление/выход/админ-режим/OPEN). Тесты `tests/license-sync.test.ts`
  в `test:analysis`; ре-тег неопубликованного `v1.7.7` выполнен на `fe9cc27` (`dist:win` exit 0,
  `latest.yml` `version: 1.7.7`, `test:analysis` 207/207 в одиночном прогоне, `tsc` exit 0,
  живой прогон production-БД `syncLocalLicenseState`/`premiumOkServer` все 6 сценариев подтвердил).
- **Локации: вид «Схема» tech-tree (№154, версия 1.7.7, Pro):** новые `lib/locationGraph.ts`
  (`tidyTreeLayout`/`layoutLocationGraph`: `y = depth*140`, листья слотами 190, родители средним детей,
  пост-проход без пересечений карточек 160×84, орфаны/циклы → корни, сворачивание поддеревьев с
  `childrenCount`, `elbowPath` со скруглёнными углами) и `components/LocationGraph.tsx` (SVG elbow
  линии, карточки с иконкой типа/счётчиком детей, клик в `LocationModal`, hover-подсветка пути к
  корню, сворачивание per-node в localStorage, pan/zoom и «Вписать», поиск, пустое состояние).
  `LocationsSection` — переключатель `Список|Дерево|Схема` (`data-location-view-switch`, persist per-book
  `wv-locations-view-<bookId>`) под `usePremium('locationTree')`: free → Список base + два locked-чипа
  с апсейлом; state1 → только Список; Pro/OPEN → все три вида, по умолчанию в SSR `scheme` (при
  неизменённом пользователем localStorage). Документы (changelog 1.7.7, FAQ) и `tests/location-graph.test.ts`
  в `test:analysis`. Релиз `v1.7.7` не опубликован (HTTP 404 проверено повторно) → ре-тег `v1.7.7`
  выполнен на `879e65f` (`dist:win` exit 0, `latest.yml` `version: 1.7.7`, прод-SSR матрица на 4 состояниях
  подтверждена, `test:analysis` 205/205 в одиночном прогоне).
- **Шаблоны сюжета работают в Pro (№153, bump 1.7.7):** релиз `v1.7.6` опубликован на GitHub → bump
  `1.7.7` (`package.json`, `package-lock.json`, `lib/appinfo.ts`, новая запись `1.7.7` в changelog).
  Корень бага: `applyPlotTemplate` проверял `plotTemplatesPremiumOk()` → старую локальную таблицу
  `License('local')` (`proUntil`/`keyText`), а не активный серверный Pro из `LicenseProvider`.
  Параллельный серверный гейт удалён из `applyPlotTemplate`; единый гейт `usePremium('plotTemplates')`
  в `StorylineSection.tsx` и `PlotTemplateDialog.tsx`: `unlocked` → штатный apply (новая линия + биты,
  существующие не меняются), `!unlocked && shown` → locked-кнопки с замком, открывающие `LicenseDialog`,
  `!shown` (state1) → кнопка и модалка скрыты. Ошибки применения — `ptApplyError` вместо «Доступно в Pro».
  Новый тег `v1.7.7` запушен на `527eb2f` (`v1.7.6` на `f0587de` и `v1.7.5` на `19e0ef6` не тронуты);
  `npm run dist:win` exit 0, `dist/latest.yml` `version: 1.7.7`, `test:analysis` 200/200 (одиночный прогон),
  `tsc` exit 0, `eslint` база 127. Живой прогон `applyPlotTemplate` в `NODE_ENV=production` на копии БД
  подтвердил создание новой линии из 8 битов без изменения существующих линий.
- **Блок «О программе» в настройках упорядочен (№152, 1.7.6):** карточка `data-about-card` —
  две строки (`space-y-3`): строка 1 (название, copyright, ссылка автора | бейдж версии) и
  строка 2 («Обновления и история изменений» | единая группа кнопок `gap-2` с одной «Проверить
  обновления» `data-update-check` и «Лог обновлений» `data-update-log` через `ChangelogModal`).
  `CheckUpdatesButton` стал чистой кнопкой без вложенного `<UpdateSettingsCard />`; подкарточка
  `data-update-card` рендерится ниже строки 2 только при статусах `available`/`downloading`/
  `downloaded`/`error` (предикат `shouldRenderUpdateSettingsCard`); тост и бейдж сайдбара прежние.
  Осиротевшие ключи `updAvailable`/`updDownloaded` удалены парно RU/EN; внешних пунктов changelog
  не добавлено (только internal). Тест — в `tests/sprint-polish.test.ts`; ре-тег `v1.7.6` выполнен
  на `f0587de` (`v1.7.5` не тронут, `dist:win` exit 0, `latest.yml` `version: 1.7.6`, прод-SSR
  `/settings` в 4 состояниях `data-update-check=1`, `data-update-log=1`, `data-update-card=0`).
- **Полка: натуральные материалы корешков (№151, 1.7.6):** на обёртке полки атрибут
  `data-shelf-material` и селект «Материал» в тулбаре (persist `localStorage` `wv-shelf-material`,
  i18n `shelfMaterial`/`shelfMatCloth`/`shelfMatLeather`/`shelfMatPaper`). Материалы:
  `cloth` (по умолчанию — широкий блик -10%/+6% на 0/12/50/88/100%, зерно `feTurbulence .9` opacity .06
  multiply, вертикальный износ, радиус 3px, SpineDeco без двух металлических полос), `leather`
  (-16%/+8% на 45%, зерно `.5`/.09, тиснение титула), `paper` (светлее, радиус 4px, без хабов,
  постоянная кромка 3px). Торец страниц `::after` у cloth/leather скрыт в покое (`width: 0; opacity: 0`)
  и выезжает при подъёме книги (`6px`, `z-index: -1`, `#efe7d8`). Доска `border-radius: 10px` с
  end-grain торцами в `::after` (12px, `border-radius: inherit`); переменные и глубокие тени по темам.
  Ряды по 8 и слот «+» прежние. Документы и тесты `tests/shelf-visual.test.ts` в том же коммите.
  Ре-тег неопубликованного `v1.7.6` выполнен на `da4dcbc` (`v1.7.5` не тронут, `dist:win` exit 0,
  `latest.yml` `version: 1.7.6`, прод-SSR главной `data-shelf-material="cloth"` в 4 состояниях).
- **Книжная полка: деревянные доски и объёмные корешки (№150, 1.7.6):** в `components/HomeView.tsx`
  полка сгруппирована в ряды по 8 корешков (`SHELF_ROW_SIZE`) + слот «+» на последнем/неполном ряду;
  под каждым рядом `.shelf-plank` (`data-shelf-plank="1"`), корешки `.book-spine` (`data-book-spine="1"`).
  В `app/globals.css` доска с `wood.png` (repeat-x, `auto 100%`), контактной тенью 8px и SVG-fallback
  `feTurbulence`; корешки с бликом-градиентом от цвета книги, верхним торцом, торцом страниц, тенями,
  наклоном `hashTilt(id)` ±1.2° и hover/focus `translateY(-6px)`; темы `paper`/`ivory` — светлое
  дерево, `dark` — `wood_dark.png` и глубокие тени. Ассеты автора `public/shelf/*.png` добавлены в git;
  начальный вид полки — `shelf` (выбор из `wv-home-view` сохраняется). Документы и
  `tests/shelf-visual.test.ts` в том же коммите; ре-тег `v1.7.6` выполнен на `02b0c49` (`v1.7.5`
  не тронут, `dist:win` exit 0, `latest.yml` `version: 1.7.6`, прод-SSR главной в 4 состояниях
  `data-shelf-plank=1`, `data-book-spine=7`).
- **ConfirmDialog для переименования (№149, 1.7.6):** новый `components/ConfirmDialog.tsx`
  (портал, общий стиль `.card`/`btn-primary`/`btn-ghost`, `zIndex: 1400`, `role="dialog"`/`aria-modal`,
  Esc и клик по оверлею — отмена, автофокус на подтверждении). В `RenameTool` нативный браузерный
  confirm заменён на состояние `pendingAction` + `ConfirmDialog`: OK запускает прежний apply и
  Undo-тост, отмена закрывает только модалку подтверждения без побочных эффектов; Esc основной
  модалки блокируется, пока открыт confirm. i18n `confirmOk`/`confirmCancel` RU/EN, тесты и
  internal changelog обновлены; ре-тег `v1.7.6` выполнен на `05256f0` (`v1.7.5` не тронут,
  `dist:win` exit 0, `latest.yml` `version: 1.7.6`).
- **Скрыта панель анализа со страницы глав; вкладка «Возможные ошибки» в переименовании (№148, 1.7.6, Pro):**
  `<TextAnalysisPanel>` убран из `app/book/[id]/page.tsx` (сам компонент и тесты сохранены, ключи i18n
  не удалены); `EntityHighlightLayer` остаётся смонтированным в `ChapterEditor` (подсветка по умолчанию
  выключена, тумблера панели нет). Упоминания по формам — через «Найти упоминания» в карточках.
  В `lib/renameTool.ts`: `levenshtein1` (Даммерау ≤1 с ранним выходом) и `collectTypoCandidates`
  (токены ≥4 букв на расстоянии ≤1 к формам карточки, исключая формы других сущностей и стоп-слова,
  sort count desc, cap 50); серверный read-only `getRenameTypoSuggestions`. В `RenameTool` вкладки
  «Замена» (`data-rename-replace-tab`) и «Возможные ошибки» (`data-rename-typos-tab`): строки
  «токен ×N → форма», «Перейти» (`?tab=chapters&ch=…&q=…&pos=…` — скролл и выделение), «Заменить»
  (confirm → `opts.sourceForm=token` → тост Undo 10 с, имя сущности не меняется) и «Игнорировать»
  (localStorage `wv-rename-ignore:<bookId>:<entityId>`). Документы и unit-тесты в том же коммите.
  Ре-тег `v1.7.6` выполнен на `fbcefd6` (`v1.7.5` на `19e0ef6` не тронут; `dist:win` exit 0,
  `latest.yml` `version: 1.7.6`, прод-SSR `data-analysis-*=0` на глав во всех 4 состояниях).
- **Поиск и замена: вход из карточек, источник — конкретная форма (№147, версия 1.7.6, Pro):**
  кнопка тулбара книги (`RenameToolTriggerButton`) удалена — вход только из карточек персонажа и
  локации (`wv-rename-open` с префиллом, хост `<RenameTool>` остаётся на странице книги).
  В модалке блок «Что ищем» (`data-rename-source`) с чипами форм сущности (имя, aliases,
  nicknames, nameForms) и счётчиками вхождений каждой формы через `scanBookOccurrences`, плюс
  опция «Все формы имени (авто-сопоставление)». Выбор одной формы (`buildFormRenamePairs`) меняет
  только эту форму (word-boundary, регистр-паттерн), метка `renameLookingFor` («Ищем: …»);
  `entity.name` обновляется только при замене полного имени или в режиме «все формы». Undo — прежний
  через снапшот. Документы (changelog 1.7.6, FAQ, feat_renameTool) в том же коммите; ре-тег `v1.7.6`
  выполнен на `4289a88` (`dist:win` exit 0, `latest.yml` `version: 1.7.6`, `data-rename-open=0` в 4 состояниях).
- **Поиск и замена: массовое переименование сущности (№146, версия 1.7.6, Pro):** ядро
  `lib/renameTool.ts` (`buildRenamePairs` по индексам `forwardForms` + регистровые варианты,
  `applyRenameToText` — один проход по границам слов с сохранением регистра, `scanBookOccurrences`
  по 7 scope). `lib/actions.ts`: `previewRenameEntity` и `renameEntityAcrossBook` — снапшот ДО правки
  (`takeRenameSnapshot`, payload v2 с полями сущностей, хранятся последние 10) → транзакция замен во всех
  текстовых полях глав/персонажей/локаций/заметок/сцен/таймлайна/записей мира → `restoreSnapshot`
  для Undo. UI `components/RenameTool.tsx` (тулбар глав, карточки персонажа/локации через
  `RenameEntityButton`, предпросмотр, чекбокс согласия, тост с Undo 10 с). Pro-гейт `renameTool`
  (`visible: 'public'`): free → `data-rename-locked`, state1 — скрыт целиком, Pro/OPEN — доступен.
  Документы (changelog 1.7.6, FAQ, features) и `tests/rename-tool.test.ts` (в `test:analysis`).
  Ре-тег неопубликованного `v1.7.6` выполнен на `0aaf3fd` (v1.7.5 на `19e0ef6` не тронут);
  `npm run dist:win` exit 0, `dist/latest.yml` `version: 1.7.6`; Undo через `restoreSnapshot`
  проверен на sandbox-копии БД (`UNDO_FULL_RESTORED=true`).
- **Локации: селекты текущих значений и дерево в Pro (№145, версия 1.7.6):** `LocationTypeParentSelects`
  принимает `currentType`/`currentParentLocationId` → `defaultValue` (uncontrolled форма); блок селектов
  редактирования получает `key` по серверным `type|parentLocationId` — значения сохраняются после
  `saveLocation`/`router.refresh()`. Дерево переведено в Pro: ключ `locationTree` в `PREMIUM_CATALOG`
  (`lib/premium.ts`) и `tier: 'pro'` в `lib/features.ts` (+ `feat_locationTree`, `feat_location` — только
  типы/родитель в base). Матрица `LocationsSection` (`usePremium('locationTree')`): free → замок/Pro
  (`data-location-tree-locked`) с апсейлом (клик → `LicenseDialog`), `data-location-tree-toggle` скрыт;
  unlocked → штатный переключатель «Список | Дерево»; state1 (премиум скрыт) → ни toggle, ни апсейла,
  только base-список. Документы (changelog 1.7.6/FAQ/features/STATE) в том же коммите; тег `v1.7.5`
  не трогаем (опубликован), ре-тег неопубликованного `v1.7.6` выполнен на `7c5fb6f`
  (`npm run dist:win` exit 0, `dist/latest.yml` `version: 1.7.6`, прод-SSR матрица дерева
  `release/free` 0/1, `state1` 0/0, `state2` 0/1, `OPEN` 1/0 и `<option selected>` текущих
  типа и родителя проверены).
- **Локации: типы и иерархия (№144, в линии 1.7.6):** `Location` += `type` (default `'city'`, 13 типов
  `lib/locationTypes.ts`) и `parentLocationId` (self-relation `LocationHierarchy` `parent`/`children`,
  `onDelete: SetNull`, индекс; MIGRATIONS ALTER в `lib/prisma.ts`). `createLocation` сохраняет 2-аргументную
  совместимость (+опц. `type`/`parentLocationId` с валидацией), `saveLocation` принимает `type` и
  `parentLocationId` с серверной проверкой отсутствия циклов (`isDescendant`/`canBeParentOf`). Новые
  компоненты `components/LocationsSection.tsx` (переключатель Список|Дерево с персистом per-book,
  бейдж типа `data-location-type`, ссылка на родителя открывает его карточку, модалка редактирования),
  `LocationModal.tsx` (селекты типа и родителя без себя/потомков), `LocationTree.tsx` (разворачивание
  с persist collapsed per-book, отступы, поиск с предками, клик по строке открывает карточку).
  Подключены в `app/book/[id]/page.tsx` (ранее локации были инлайн там — файлов LocationsSection/
  LocationModal в проекте не было). Unit `tests/location-tree.test.ts` (test:analysis 180/180);
  i18n/FAQ/changelog/features/STATE. **Ре-тег `v1.7.6` = `b8f6fc4`** (неопубликованная линия 1.7.6;
  релиз `v1.7.5` уже опубликован на GitHub — его тег намеренно не переносился). `dist:win` exit 0,
  `dist/latest.yml` `version: 1.7.6`, 4 состояния prod-SSR локаций с маркерами переключателя/селектов.
- **1.7.6 (28.12.2026):** тег `v1.7.6` = `ad2dd62` (запушен на origin), коммит сервера vault-api `dd0484d` (локально, ветка `master`, git remote в vault-api не настроен — push/деплой за автором). Bump с 1.7.5 (`APP_VERSION` + `package.json`/`package-lock.json` = 1.7.6, запись в `lib/changelog.ts`).
  Триггер — GitHub Release `v1.7.5` опубликован (`published_at=2026-12-26`, не draft). **Возврат Pro
  из приложения (№143):** кнопка `data-refund-request` в карточке лицензии Настроек (`RefundControl`)
  и в `ProfilePlanCard` при активном Pro; модалка причины (`not_fit`/`bugs`/`accidental`/`other`) +
  комментарий + текст политики 14 дней/отключение Pro + чекбокс; статус-бейджи `pending`/`refunded`/
  `rejected`/`failed` (`data-refund-status-badge`); polling `refund-status` при открытии карточки и
  каждые 15 с с `refresh()` лицензии при `refunded` (Pro выключается в UI); тост/строка ошибки с retry.
  Сервер `vault-api` (`C:\APP_DEV\vault-api`): модель `RefundRequest` + миграция `20261226140000_refund_request`,
  `lib/refunds.ts` (`createRefund` в ЮKassa с `Idempotence-Key = refundRequest.id`, окно 14 дней,
  rate-limit, идемпотентность decide, отзыв `revokedAt`/`paidAt=null`), маршруты `/api/v1/license/refund-request`,
  `/api/v1/license/refund-status`, `/api/v1/refund/decide`, шаблоны писем в `lib/mail.ts`.
  **Ре-тег `v1.7.5` = `19e0ef6` (№142, 25.12.2026; прежние `244f193` → `394a6c8`):** доска-пробка
  заметок и физический спринт-циферблат. `dist:win` exit 0, `dist/latest.yml` `version: 1.7.5`
  (`Writers-Vault-Setup-1.7.5.exe`), 4 состояния prod-сборок (`release/state1/state2/OPEN`) дают
  `data-notes-board-toggle` и `data-sprint-dial` в SSR HTML.
  **Ре-тег `v1.7.5` = `394a6c8` (№141, 25.12.2026; прежний `244f193`):** справочник `/features`
  показывает Pro-секцию при `premiumShown('cloudSync')` и в бесплатной версии: free — locked-карточки
  (замок + бейдж `featLocked` = «Pro») + CTA «Оформить Pro» (`data-features-cta`, штатный диалог
  лицензии); state2 (payments off, license on) — CTA «Ввести ключ / восстановить лицензию»; unlocked
  (Pro) — enabled-карточки + `featIncluded`, CTA скрыт; state1 (`premiumShown=false`) — секция
  скрыта целиком; OPEN — `pro-section=1`, `cta=1`. Матрица — `featuresProMode` в `lib/features.ts`,
  маркер-тест `tests/features-pro.test.ts` (3/3); i18n `featProSection/featProTeaser/featLocked/
  featCtaBuy/featCtaKey` RU/EN; FAQ «Что даёт Pro и где посмотреть список?» (ru/en); changelog 1.7.5
  ru/en + internal. `dist:win` exit 0, `dist/latest.yml` `version: 1.7.5`.
- **1.7.4 (15.12.2026):** тег `v1.7.4` = `00c5dbc`, сервер на бою `6fd6eff`. Суперседит 1.7.3
  (опубликованный с артефактами 53e2f80): панель анализа текста сворачивается и запоминает
  состояние; предложения показывают персонажа/поле/значение и кнопки Принять/Отклонить; починка
  разметки страницы Помощи и панели анализа; tsconfig покрывает тесты (allowImportingTsExtensions,
  types node), @types/node; **спринты письма (base):** таймер 15/25/45 или custom 5..120, цель по
  словам (250/500/750 или своё), живой счёт слов/прогресс/ wpm, кнопки «Завершить досрочно» (пишет
  историю) и «Отменить» (не пишет); модель Sprint (миграция в MIGRATIONS), SprintPanel, lib/sprints.ts;
  история последних 10 спринтов и агрегаты в профиле. Правило «Документы после функций» в «Правилах
  проекта»: после любой новой пользовательской функции в том же коммите обязательны changelog (ru/en),
  FAQ (help), пункт справочника (features.ts + i18n feat_*), техчасть — в internal.
  **split view (base) редизайн+фикс:** кнопка с иконкой правой панели в тулбаре ChapterEditor
  (`data-split-open`, событие `wv-split-open`); узкая правая панель (ratio default 0.72) с большой
  кнопкой «+» (`data-split-add`) при right=null; пикер с 4 табами глава/сцена/заметка/персонаж;
  панели рендерят одиночные сущности (ScenePane/NotePane/CharacterModal embedded/второй ChapterEditor
  paneMode без zen); корень «не работает» — renderPane возвращал секции-списки, а при right=null
  SplitView возвращал null; kind 'chapter' в splitView.ts (старые пары валидны), unit splitView.
  №115 lift состояния в SplitViewContext (SplitViewProvider: left/right, useSplitLift/useSplitHere);
  кнопки «Открыть рядом» (data-split-here) в строке сцены (SceneSection), строке заметки
  (NotesSection), карточке персонажа (CharactersRegistry + CharacterTile); splitEmpty как подпись
  «+» в пустой правой панели; удалён мёртвый taApplyOk; sprintMinShort ('мин'/'min') в истории
  спринтов профиля вместо sprintPresets.
  №117: CharacterPane (компактная карточка персонажа в правой панели: портрет/имя/роль/теги/счётчики,
  bio excerpt раскрывается; кнопка «Открыть анкету» → полный CharacterModal порталом) — embedded
  CharacterModal из сплита убран; ResizeObserver+modeForWidth (compact по реальной ширине >=900,
  старт оптимистично row, data-split-row на контейнере), панели min-width:0/overflow, paneMode без
  дока + перенос тулбара (CSS .pane-mode); дубль data-split-here убран из CharactersRegistry
  (оставлена одна кнопка на плитку в CharacterTile); в бэклоге 1.7.5 splitHere помечен выполненным.
  №118: split на месте — SplitLayout-обёртка контента активной вкладки (`data-split-inline`,
  children = левая колонка с ratio), блок SplitViewHost под списком и дубль ChapterEditor слева
  удалены (редактор главы живёт только в своём аккордеоне); `active` в модели SplitState
  (старые сохранения без active → active=false); закрытие целиком (× `data-split-close` /
  повторная кнопка тулбара / Esc → active=false+right=null); компактные табы [имя вкладки |
  kind правой панели]; i18n splitClose = «Закрыть разделённый экран» / «Close split view»;
  мёртвые splitSwap/splitReset удалены.
  №119: CharacterPane — рабочая контекст-карточка: lib/characterPane.ts `buildPaneSections`
  (досье — только непустые поля по группам main/demographics/personality/appearance; связи —
  kind-подпись + имя связанного; упоминания до 8; сцены до 8; кастомные поля под гейтом
  `customFields` из lib/premium.ts, иначе апсейл); секции с collapse, счётчики-якоря (скролл
  внутри панели), копирование длинных значений (clipboard + «Скопировано»); навигация: клик по
  связи → `lift.setRight({kind:'character',id})`, по упоминанию/сцене → `router.push(?tab=chapters&ch=)`;
  unit tests/character-pane.test.ts (6 кейсов, test:analysis 73/73); мёртвый charPaneBio удалён,
  добавлены ccRelMutual/ccRelOneway.
  №120: анализатор — lib/morph.ts (`normalizeYo` ё→е, `forwardForms` с беглой гласной
  Павел→Павла/Пётр, `reverseLemmas` с кэшем); газеттир по нормализованным формам +
  `buildGazetteerLemmas` (склонённые известных имён — упоминания, не кандидаты); фильтр начала
  предложения `isSentenceStartAt` (O(1), окно 8 символов; только-начала не кандидаты); лемма-
  группировка кандидатов (union-find по reverseLemmas, поле `lemma`, пометка в панели);
  стоп-лист расширен началами реплик; `ROLE_LEXICON` (~200) и `APPEARANCE_LEXICON` (~75) с
  родовыми формами (`isRole`/`isAppearance`); где/родство/внешность/роль — по леммам имён;
  unit tests/morph.test.ts (9) + 6 новых в text-analysis; test:analysis 88/88, бенч 50k ~36мс.
  №121: РЕДИЗАЙН КАНДИДАТОВ СУЩНОСТЕЙ — evidence-scoring `lib/nameEvidence.ts`: `nameLikeness`
  (имя-подобные/не-имя окончания), `contextInfo` (глагол речи/действия рядом, звательная адресация
  «— Федя!»/«Федя,», середина предложения), `placeContextScore` (предлоги в/на/к/из/по/под/над/у/о +
  Cap); `bucketOf`: place при локативе, person при nameLikeness≥2 + strong≥3 (речь/звательность) или
  strong≥1+mid, иначе подавление; `EVIDENCE_STOP` (~300); начало предложения = .!?…/строка/тире/
  открывающая кавычка; `Candidate` += `bucket`/`surfaces`; газеттир-леммы исключаются; лемма:
  -е/-и/-у/-ю → -я/-а (Земле→земля), -а/-я → основа (Марса→марс); приёмочный fixture
  `tests/fixtures/candidates.fixture.ts` (27 кейсов: reject-set 13, person-set 5, place/not-person 7,
  registered 2, lemma 2) — 27/27 (100%); панель: «Кандидаты в персонажи» + свёрнутая «Кандидаты в
  места»; feat_analysis в справочнике; FAQ-запись; bench 50k ~45мс.
  №122: кандидаты — реплики не субъект (contextInfo.replicaContent: тире-реплика до закрывающего
  тире → не субъект/не адресат; speechVerb только вне реплики; vocative «— Федя!»/«Ваня, послушай»
  через IMPERATIVES), фильтры person (isInterjection, isAbbrev, COMMON_NOUN_STOP, nameLikeness
  ужесточён), person-приоритет над place при сильном контексте, lemmaNominative (Федя/Ваня/Логика/
  Беляй → поверхность, Земля, Марс), ручной выбор: ChapterEditor `selToEntity` (выделение →
  createCharacter/createLocation, data-sel-to-chars/data-sel-to-places, i18n selToChars/selToPlaces),
  taCandidatesHint; fixture += REJECT_REPLICA_CASES (7) + ACCEPT_CONTEXT_CASES (3) = 37/37 (100%);
  test:analysis 95/95.
  **Автоанализ текста временно отключён флагом** `lib/flags.ts` (`ANALYSIS_ENABLED = false`):
  панель рендерит компактную заметку + ссылку в FAQ (без кандидатов/предложений/тумблера),
  подсветка сущностей не монтируется; ручной путь `selToEntity` (выделение → персонажи/места)
  остаётся; код `textAnalysis`/`nameEvidence`/`morph` и тесты сохранены для возврата;
  features: `analysis` с бейджем «временно отключено» (`featDisabled`); changelog/FAQ переписаны
  честно; бэклог: «Анализ текста v2 (post-1.7.4)». Флаг-тесты: tests/analysis-flag.test.ts (5).
  №127 (инверсия анализа): флаги разделены — `ANALYSIS_MENTIONS_ENABLED=true` (упоминания по формам
  имени из карточек: подсветка в редакторе, сводка в панели, поиск из карточки) и
  `ANALYSIS_CANDIDATES_ENABLED=false` (bottom-up кандидаты и предложения off с честной заметкой);
  `ANALYSIS_ENABLED` = OR (совместимый алиас). Character += `nameForms`/`nicknames` (schema +
  MIGRATIONS `ALTER TABLE Character ADD COLUMN ...`), `lib/characterForms.ts` (buildFormSet /
  generateDeclensions / mergeForms / findFormMentions / snippetAround) + `tests/character-forms.test.ts`;
  `forwardForms` для мягкого знака/й (Василий→Василия, Костыль→Костыля); CharacterModal секция
  «Формы имени и прозвища» (чипы Варианты/Склонения/Прозвища + «Сгенерировать склонения») и кнопка
  «Найти упоминания» (модалка по главам, клик → глава `?tab=chapters&ch=...&q=...&pos=...`), CharacterPane
  кнопка; `getCharacterAnalytics` считает mentions/heat по buildFormSet (findFormMentions по главам,
  notes сохраняются из ChapterMention); газеттир `analysisEntities` в page.tsx = aliases+nameForms+nicknames;
  TextAnalysisPanel: сводка упоминаний + тумблер подсветки, кандидаты/предложения за флагом с заметкой
  `analysisCandidatesOff`; EntityHighlightLayer под `ANALYSIS_MENTIONS_ENABLED`; features `analysis` без
  бейджа disabled, `feat_analysis` переписан; i18n `charForms*/charNicknames*/charGenForms/charFindMentions/
  charMentions*/analysisMentionsSummary/analysisCandidatesOff`; test:analysis 132/132.
  №124: спринт — панель `SprintPanel` смонтирована ОДИН раз в острове книги (page.tsx, вне
  условных вкладок) и открывается по событию `wv-sprint-open`; видимые кнопки-триггеры
  `SprintTriggerButton` в тулбаре `ChapterEditor` (data-sprint-trigger-attr="chapter-editor") и
  в тулбаре вкладки chapters (data-sprint-trigger="chapters"); в профиле — ссылка «Начать спринт»
  (data-sprint-start-profile="1" → /book/<last>?tab=chapters&sprint=1); `SprintAutoOpen` диспатчит
  событие через rAF при `?sprint=1`; i18n `sprintStartProfile`; tests/sprint-trigger.test.ts (3).
  №125 (полиш спринта): постоянная тонкая книжная шапка над контентом ВСЕХ вкладок
  (`data-book-header`: название книги + счётчик слов + SprintTriggerButton `data-sprint-trigger="book-header"`);
  триггеры в тулбаре редактора/глав остаются; `Book.updatedAt` (schema + MIGRATIONS `ALTER TABLE Book
  ADD COLUMN updatedAt` + `UPDATE Book SET updatedAt=createdAt`), обновляется в `saveChapter`/`finishSprint`;
  `getBooks()` → `orderBy updatedAt desc` (профиль → последняя рабочая книга); `SprintAutoOpen`
  после диспатча снимает `?sprint` из URL через `router.replace` (сохраняя `tab/ch`, rAF);
  `tests/sprint-polish.test.ts` (3); test:analysis 106/106.

## Рабочий набор 1.7.0 (готовится к релизу)

Админский промокод (is_admin=true): 100% скидка, без срока и лимита, активация создаёт лицензию
source=admin_promo, не увеличивает usedCount, не пишется в PromoRedemption; эндпоинт создания
в админке, бейдж в UI.

— (остальное пусто: релиз 1.7.0 выпущен 08.12.2026)

## Правила проекта
Все правила ревизии 21 сохраняются. Дополнения:
- **Политика heartbeat:** раз в 7 дней + при появлении сети; отсутствие связи не отключает
  оплаченный премиум (кэш последней проверки держит состояние бесконечно).
- **Двухступенчатые флаги:** LICENSE_NET (видимость премиума) и PAYMENTS_ENABLED (кнопка оплаты)
  для безопасного релиза без готового сервера; переключение без правок кода.
- **Env-файлы:** продакшен-дефолты лицензионного контура живут в .env.production; локальные
  разработческие NEXT_PUBLIC_* — только в .env.development.local; состояние 1 собирается скриптом
  build:state1 (сентинел NEXT_PUBLIC_LICENSE_API_URL=off), состояние 2 — build:state2
  (PAYMENTS_ENABLED=0), релиз — build:release/dist:win на дефолтах .env.production; пустая строка
  env НЕ перекрывает .env в Next, поэтому используется непустой сентинел off.
- **Восстановление лицензии:** почта покупки — якорь; POST license/recover шлёт одноразовый код
  (ttl 30 мин) письмом, activate привязывает устройство с учётом DEVICE_LIMIT; ответ
  анти-перечисление; ключ виден в секции лицензии при pro.
- **Почта:** SMTP приоритет, fallback HTTPS API (RuSender public/emails или Resend);
  поддомен отправителя изолирован (MAIL_FROM на mail.<домен>); письма с ключом на промо-активацию,
  оплату и деактивацию; статус клиента дообновляется polling на success и refresh по фокусу окна.
- **Реактивация:** отозванная лицензия реактивируется любой успешной активацией (промо, оплата,
  код восстановления) — revokedAt снимается, постоянный ключ сохраняется; recover отозванные
  по-прежнему не находит (анти-перечисление и защита от обхода отзыва).
- **Отказ сервера и офлайн:** 401/404 от vault-api — явный отказ (устройство отвязано, лицензия
  отозвана/удалена) и понижает клиента до free с очисткой токена и кэша; сетевой сбой,
  503 и прочие ошибки кэш НЕ трогают (офлайн-политика).
- **Кодировка build/installer.nsh:** файл хранится в UTF-8 **с BOM** (EF BB BF) — NSIS 3 без
  /INPUTCHARSET читает его как ANSI, и кириллица в строке MessageBox ломает парсер; менять
  кодировку и снимать BOM запрещено.
- **Changelog:** пользовательский changelog — только видимые пользователю изменения; техническое
  и админское — в поле `internal` (и STATE/README). Серверные сюжеты (сессии, архивы, транспорт
  почты) в `ru`/`en` не попадают.
- **Статус плана:** статус плана и покупки рендерится только через usePlanStatus
  (lib/planStatus.ts); прямое чтение флагов PREMIUM_OPEN/LICENSE_NET/PAYMENTS_ENABLED в
  компонентах запрещено.
- **Админ-тумблер:** «Вид: Премиум / Обычный» для контроля отображения после обновлений;
  гасит все премиум-срезы, не меняя статус лицензии.
- **Матрица иллюстраций:** коллекция сцены базовая, постановка в текст премиум; серверных
  гейтов у среза нет (исключение из правила серверных гейтов).
- **Облачный периметр:** server-гейт на трёх пишущих/читающих экшенах + UI-гейт на двух
  компонентах; маршрут .wvproj свободен осознанно.
- **Семантика степеней родства:** kinDegree = число поколений между предком и потомком
  (1 = родитель); братья и супруги всегда в одном поколении; изолированные компоненты
  укореняются сверху; цикл → предупреждение + скрытие длинного ребра без удаления связи.
- **Подсчёт писательского прогресса:** только положительные дельты между сохранениями главы;
  удаления не вычитают; пересечение порога 15000 символов засчитывает главу; импорт и
  восстановление снимков прогресс не меняют (noStats).
- **Оверлеи секционных диалогов:** рендерятся только через createPortal(document.body); контейнеры
  вкладок несут anim-fade с transform, который ломает position:fixed без портала; конечный кадр
  fadeUp обязан быть transform: none.
- **Панель повторов:** никакой морфологии и внешних словарей — точные формы, кураторские леммы и
  кураторские синоним-пакеты; имена собственные (заглавные) в узком окне не помечаются;
  двухбуквенные смежные дубли не помечаются как ошибка (экспрессия диалога).
- **`use server`-модули:** файлы с директивой use server экспортируют только асинхронные функции;
  общие константы сервера и клиента живут в модулях без директив. Экшены с семантикой полной
  замены списка обязывают клиента отправлять полный список: инициализация форм диалогов всегда
  из актуального состояния плюс новые строки.
- **Ручные слушатели:** wheel (passive:false) привязывается к смене DOM-узла через callback-ref:
  переключение инлайн/портал пересоздаёт узел холста, и mount-only эффект оставляет слушатель на
  отсоединённом узле (колесо мертво до перемонтирования).
- **Ключи SVG-слоёв:** ключи списков SVG-рендера обязаны нести префикс слоя: заливка и оверлей
  одного элемента, равно как двусторонние кромки, не могут делить ключ; уникальность набора
  ключей проверяется юнитом collectRenderKeys.
- **Перестройка контента:** перестройка контента главы только через parse-rebuild одним проходом;
  splice по сохранённым start/end запрещён (офсеты съезжают после первой замены).
- **Webhook ЮKassa:** проверяется перезапросом платежа из API; тело уведомления не является
  источником истины.
- **Exit-режим премиума:** включается только пересборкой с `NEXT_PUBLIC_PREMIUM_OPEN=1`;
  релизные сборки всегда `OPEN=0` (`.env.production` коммитится с нулём).
- **Состояние 1:** прод-сборка без `NEXT_PUBLIC_LICENSE_API_URL` — премиум скрыт; домен
  лицензий и `NEXT_PUBLIC_PAYMENTS_ENABLED` в репозиторий не коммитятся, задаются окружением.
- **Скидки по промокодам:** промокод 100% активирует лицензию без платежа; учёт использования
  промокода — только после успешной оплаты или активации, не после применения.
- **Денежные суммы:** хранятся в копейках (Int); рубли — только отображение и `amount.value`
  в ЮKassa; refund возвращает ровно списанную сумму.
- **Документы после функций:** После принятия любой новой пользовательской функции в том же коммите
  обязательны: пользовательские пункты changelog (ru/en), запись в FAQ (help), пункт в справочнике
  функций (features.ts + i18n feat_*); техническая часть — в internal. Коммит без этих трёх
  обновлений считается неполным.


## Не проверено после последних правок
- Визуальная приёмка древа автором (раскладка, дуги, подписи степеней, нить на доске при
  родстве) — первый запуск режима Tree.
- Финальная визуальная приёмка автором карточки целей (тон пустых клеток, ширина плиток) и
  генеалогического древа.
- Markdown-сноски [^n] не реализованы (срез F3).
- Иллюстрации сцен в DOCX/MD не экспортируются (срез I2).
- Облачное расписание и OAuth Яндекса не реализованы (срезы C2/C3).
- Стадия E2 (связи серии между душами) не реализована.

## Хрупкие места (grep перед КАЖДЫМ релизом)
- lib/licenseClient.ts: deviceId в localStorage, heartbeat с online-слушателем, кэш последней
  проверки, cabinetToken для входа в кабинет.
- components/LicenseProvider.tsx: состояние {kind, trialEndsAt, isAdmin, adminView, devices},
  планировщик heartbeat раз в час с проверкой 7 суток, online-слушатель для немедленного
  heartbeat, adminView гасит видимость без изменения kind.
- components/LicenseDialog.tsx: кнопка licCabinet только при kind==='pro', isConfigured-ветка
  для dev без базы, PAYMENTS_ENABLED-заглушка оплаты.
- app/settings/page.tsx: секция лицензии под условием LICENSE_NET || development.
- lib/premium.ts: LICENSE_NET и PAYMENTS_ENABLED из env, premiumShown с dev-разблокировкой.
- vault-api: rate-limit для /admin (10 попыток/минуту), DEVICE_LIMIT из env, mark-paid роут,
  cabinet-token одноразовый, webhook всегда 200.
- components/CustomFieldsDialog.tsx: строки инициализируются только из актуального initial плюс
  preset-строка; onApplied обязан перечитывать defs (reload), потому что setCustomFieldDefs —
  полнозаменяющая семантика.
- Порядок секций досье (charSectionsOrder): серверная нормализация канона в actions, CSS order в
  CharacterModal, константа ключей только в lib/charSections.ts.
- WorldMap: wheel на callback-ref, fullscreen-портал zIndex 40, terrain-длина 1120 неизменна при
  смене геометрии рендера.

## Бэклог (после 1.7.0)
- **F3:** Markdown-сноски [^n] с определениями в конце главы.
- **I2:** иллюстрации сцен в DOCX (ImageRun + подписи) и политика для MD.
- **C2:** расписание облачного резерва (интервал-проверка по lastRunAt, глобальный тумблер +
  флаг книги).
- **C3:** OAuth-адаптер Яндекс Диска (localhost-callback, refresh, REST-загрузка и prune),
  шаблон для Google Drive/Dropbox; pull-восстановление из облака.
- **E2:** связи серии между душами (SeriesRelation UI) с серверным гейтом.
- Награды профиля; счётчики зонных подстановок словаря; расширение .wvproj; облачная
  синхронизация срезы 2–4; мудборд; онбординг; управление сериями; стили корешков; счётчики
  BookBar; эстетический проход; Yandex Speller opt-in.
- **Доска идей:** переработать смысл и привязку к книге (IdeaNote без bookId), ценность слияния
  идей→сцена под вопросом.
- ~~**1.7.5:** splitHere-кнопки в SceneCard/NotesSection/CharactersRegistry + lift split-состояния
  в page.tsx~~ — **выполнено в №115** (splitHere в списках, lift в SplitViewProvider; кнопка сплита в
  тулбаре редактора — №114; split на месте и закрытие целиком — №118). Пункт закрыт.
- **Анализ текста v2 (post-1.7.4):** редизайн на корпусе реальных рукописей с precision-порогом
  на них; корни текущих проблем: газеттир пуст для книг с персонажами → mentions 0 и все имена
  кандидаты; person-имена попадают в place-bucket; качество предложений (цель/self-связи/дубли
  мест); леммы. Упоминания по формам карточки уже включены (№127, `ANALYSIS_MENTIONS_ENABLED=true`),
  автокаднидаты выключены (`ANALYSIS_CANDIDATES_ENABLED=false`); включать кандидаты только после
  достижения порога на корпусе.
- **Карта v2 (фазы A/B/C/D; флаг `MAP_V2_ENABLED`, lib/flags.ts, по умолчанию off; гейт Pro `worldMap` сохранён):**
  - **Фаза A (сделана, №128, за флагом `MAP_V2_ENABLED=false`):** процедурный движок `lib/mapgen.ts`
    (simplex+domain warping → heightmap, thermal-эрозия, биомы Whittaker-lite, flowAccumulation D8 →
    реки/озёра, marching squares → замкнутый coast, ridge-детекция; детерминизм по seed; bench
    512×512 < 300 мс — фактически ~100–240 мс); слоистый рендер `lib/mapRender.ts` (8 слоёв) на
    canvas 2D (`components/WorldMapV2.tsx`: dpr, pan/zoom, seed+слайдеры seaLevel/mountains/forests/
    rivers/erosion, пресеты континент/архипелаг/пангея, экспорт PNG toBlob, params+seed в
    localStorage `wv-mapv2:<bookId>`); worker `lib/mapWorker.ts` (+ sync fallback); i18n `mapV2*`;
    tests/mapgen.test.ts (14, test:analysis 146/146).
  - **Фаза B (сделана, №129, за флагом `MAP_V2_ENABLED=false`; визуальная приёмка — автором):**
    `public/mapv2/stamps/*.svg` (13 штампов, viewBox 64, якорь 32,60, currentColor, ink #3a3226) +
    `tex/parchment_tile.svg`, `sea_tile.svg`, `grain_overlay.svg` (бесшовные 256); `lib/mapStamps.ts`
    (реестр, jitter, fallback) + `lib/mapPalettes.ts` (default/winter/autumn/desert/night);
    `lib/mapRender.ts` рисует штампы/pattern/зерно, процедурный fallback сохранён; переключатель
    палитры в WorldMapV2; `public/mapv2/preview.html` — сетка штампов и текстур для сравнения с
    эталоном ink+watercolor; tests/map-stamps.test.ts. Порог первого кадра <500 мс — кэш Image +
    offscreen не вводился (рендер синхронный по смене карты). №133: фикс ink `#3a3226` в linework
    (stroke 1.2–1.6, round join/cap; wash `currentColor` opacity .22–.28), `scripts.lint = "eslint ."`;
    atlas-дивергенция parked в ветке `atlas-v2-divergence` (не принята); фаза B готова к визуальной
    приёмке автором (`public/mapv2/preview.html`). №134: реальное превью через Next-роут
    `/dev/map-preview` (`app/dev/map-preview/page.tsx`, гейт `NEXT_PUBLIC_DEV_LABEL=1`): рендер
    через тот же `renderWorldMap` (mapRender `renderWorldMap`/`resolvePalette`/`WORLD_MAP_LAYERS`),
    что и WorldMapV2 — все слои + штампы (wash тонируется палитрой: `currentColor` → `palette.stamp`
    в `mapStamps` с кэшем по id|tint; ink `#3a3226` не тонируется) + seed/пресеты (continent 131 /
    archipelago 271 / pangaea 613) + pixel-audit (getImageData: non-bg >25%, кластеры sea/land/ink);
    `public/mapv2/preview.html` → редирект на `/dev/map-preview`; tests/map-render.test.ts (7,
    canvas-stub ловит скип fill/drawImage). Визуальная приёмка — автором на `/dev/map-preview`.
    №135: гейт превью = `NODE_ENV === 'development'` (в `npm run dev` доступно без env) ||
    `NEXT_PUBLIC_DEV_LABEL === '1'`; в prod — безопасный notice (prerender закрыт). Guard свипа:
    `sweepBook` в `lib/actions.ts` (`prisma.book.deleteMany({where:{id}})` → нет P2025), используется
    в `OnboardSweep`/`OnboardingTour` вместо `deleteBook`; пользовательский `deleteBook` (delete,
    сообщает об ошибке) не тронут.
    №136: арт-проход к ink+watercolor reference — плотные ориентированные mountain-хребты со
    snow caps (ridge>=40), forest-кластеры tree stamps вместо пятен (tree>=150), irregular lakes
    с ink-контуром, видимые taper rivers до 3px, ink coast `#3a3226` + glow, teal sea
    mottle/ripple, parchment grain; audit/stats в preview и `tests/map-render.test.ts`.
    MAP_V2=false, Pro `worldMap` цел; визуальная приёмка — автором; без релиза/тега/bump.
    №137: интеграция PNG-ассетов — `parchment/sea/grain` (.png, opacity .15, seam-check +
    procedural fallback), 24 PNG-штампа (13 природных + 11 поселений settlement) с PNG-preferred
    и SVG-fallback (tint к PNG не применяется, цвета запечены), `drawRoads` (track pattern-stroke,
    paved pattern-fill, ink-края, экспорт для фазы C); preview с поселениями и дорогами, audit
    `settlementIcons`/`roadStrokePresent`. Приёмка — автором на `/dev/map-preview`.
    №138: масштаб/плотность — деревья мельче/реже (~8–12px, cluster 2–3, moisture-порог выше,
    `treeStamps` 500–1100, `treeMaxSize<=14`), хребты ×1.45 (доминанта, шаг 0.6, snow caps),
    порядок слоёв sea→land→coast→lakes→rivers→trees→ridges→settlements→roads→snow, деревья не
    ставятся рядом с ridge; поселения 16–22px, дороги 2–3px; audit `treeAvgSize`/`treeMaxSize`/
    `ridgeAvgSize`/`settlementSize`. Приёмка — автором на `/dev/map-preview`.
    №139: горы вертикально (`rotation` = 0 + jitter ±8°, `ridgeRotationMax<=10°`; `rg.dir` только для
    позиций цепочки) — цепочки вдоль хребта с шагом ~0.9 размера и поперечным offset ±2px, cap
    размера ≤26px (факт 21.5px), `ridgeStamps` 80–140 (факт 82 вместо 234); порядок
    trees→ridges→settlements→roads→snow сохранён; поселения 20–24px + белый halo/контур,
    читаемы поверх гор. Приёмка — автором на `/dev/map-preview`.
    №140: поселения без белой halo-подложки — прямая иконка 14–18px на суше (якорь низ-центр,
    мягкая тень `shadowBlur 2.5` alpha `.25`, `settlementHalo=false`, факт 15.96px); дороги тонкие
    «ручные» без жирного ink-контура (track: `setLineDash [4,3]`, 1.4px sepia alpha .8 + wobble;
    paved: solid 2.1px pattern alpha .68, `roadMaxWidth` 2.1px ≤2.5); берег мягкий акварельный
    (lineWidth 1.2, ink alpha .55, `shadowBlur` 3 светлый inner-glow, замкнутый контур,
    `coastAlpha` .55 ≤.7). Приёмка — автором на `/dev/map-preview`.
  - **Фаза C:** сохранение seed+params в книгу (поле Book/worldMapV2 или таблица + MIGRATIONS),
    привязка меток/регионов/дорог/мест (Location) к координатам v2, миграция данных старой карты
    (hex). Порог — миграция без потери меток.
  - **Фаза D:** включение `MAP_V2_ENABLED=true` по умолчанию после приёмки A/B/C (скриншот-эталоны,
    бенч < 300 мс в проде, регресс-прогоны 4 состояний), документация (FAQ/features/changelog),
    отдельный релиз (bump версии).
- **1.8:** mac-сборка + подпись + нотаризация (по прибытии карты); админ-косметика (дубль `licRecoverGeneric`
  в RecoverDialog, мёртвый экспорт `setTransportForTests`, дебаунс двойного refresh
  focus+visibility); инструмент чистки дублей-лицензий эпохи случайного порта; тикет хостеру
  на разблокировку SMTP (опционально, RuSender работает).
- **Обновления, фаза 2 (опционально):** горячая подмена versioned-сервера + reload renderer без рестарта main.
- **2.0:** мобильные платежи (IAP сторов или веб-покупка + лицензионный файл).
- **Техдолг:** 54 предсуществующие ошибки eslint `react-hooks`.
- **Community-спринты (№116 отменена):** post-launch Pro-срез, только для Pro, после
  мультиплатформенного запуска; до критической массы (~30 активных обновившихся, ~100+ скачавших)
  не реализовывать; клиентский режим community не добавлять, серверных моделей/маршрутов нет.

## Продуктовые решения (15.12.2026)

- **Community-механики** (спринты с сообществом и любые социальные функции) — **после
  мультиплатформенного запуска и только для Pro**; до достижения критической массы не
  реализовывать. Основание: ~30 активных обновившихся пользователей, ~100+ скачавших.
  Задача №116 (спринты с сообществом) отменена: серверные модели/маршруты спринтов не
  создаются, клиентского режима community нет; в пользовательских changelog/FAQ/справочнике
  обещаний community нет (только internal-пометка).
- **Приоритет расходов с премиум-выручки:** (1) подпись Windows (OV/EV или Trusted Signing),
  (2) mac-подпись/нотаризация по прибытии карты.
- **Бэклог:** community-спринты перенесены в post-launch Pro-срез; задача №116 отменена.

## Процедура релиза
Документарный пакет (эта задача) → bump 1.7.0 в package.json и lib/appinfo.ts → dist:win →
локальные прогон-сценарии (состояние 1: без LICENSE_NET, премиум невидим; состояние 2: dev
с LICENSE_NET, триал стартует, оплата-заглушка, админ-тумблер; состояние 3: боевой URL +
PAYMENTS_ENABLED=1 после настройки ЮKassa) → коммит, тег v1.7.0, GH-релиз с упоминанием
премиум-премьеры и трёхсостоятельных флагов.
