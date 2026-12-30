export type ChangeEntry = {
  version: string
  date: string
  ru: string[]
  en: string[]
  /** Служебные пункты: не рендерятся в UI, только для GH-заметок и STATE. */
  internal?: string[]
}

export const CHANGELOG: ChangeEntry[] = [
  {
    version: '1.7.7',
    date: '30.12.2026',
    ru: [
      'Исправлено: шаблоны сюжета применяются в Pro-версии корректно',
      'Локации: вид «Схема» — вертикальное ветвление карточками, как дерево технологий; переключатель Список/Дерево/Схема (Pro)',
      'Исправлено: серверные Pro-проверки согласованы с активацией лицензии (единый источник)',
      'Бестиарий (Pro): существа с типом, опасностью, ареалом, способностями и слабостями; формы имени, упоминания, замена и опечатки как у персонажей',
    ],
    en: [
      'Fixed: plot templates now apply correctly in the Pro version',
      'Locations: Scheme view — vertical branching with tech-tree style cards and connectors; List/Tree/Scheme switcher (Pro)',
      'Fixed: server-side Pro checks now stay in sync with license activation (single source of truth)',
      'Bestiary (Pro): creatures with type, danger, habitat, abilities and weaknesses; name forms, mentions, rename and typo suggestions just like characters',
    ],
    internal: [
      '№156 бестиарий (Pro) — модель/гейт/формы/.wvproj: модель Creature {id, bookId, name, kind default beast, danger Int default 1 (1..5), habitatLocationId?, habitat Location? onDelete SetNull, desc, abilities, weaknesses, imageBase64?, aliases/nameForms/nicknames default \"\", createdAt} + @@index bookId/habitatLocationId + обратные поля Book.creatures и Location.inhabitants (без новой таблицы упоминаний — упоминания считаются по главам). lib/prisma.ts MIGRATIONS += CREATE TABLE IF NOT EXISTS Creature (все колонки и дефолты) и два CREATE INDEX IF NOT EXISTS; выполнен prisma generate. lib/creatureTypes.ts: CREATURE_KINDS (9), isCreatureKind/parseCreatureKind, isCreatureDanger/parseCreatureDanger (int 1..5), чистые сериализаторы packCreaturesToRows и buildImportedCreatureData (без node:crypto — пригодны для клиентского и серверного кода). Гейт: lib/premium.ts PremiumKey/PREMIUM_CATALOG += bestiary {visible: public}; features.ts += {id: bestiary, tier: pro} + feat_bestiary RU/EN. UI: вкладка bestiary с иконкой PawPrint в components/BookBar.tsx (ITEMS) и components/SidebarNav.tsx (BOOK_TABS, TabKey += secBestiary) — фильтруются по usePremium(bestiary).shown (в state1 при !shown пункт вкладки не выводится уже в прод-SSR → вкладка=0; в free shown=true → пункт ведёт на locked-тизер); VIEWS и VIEW_LABEL_KEY в app/book/[id]/page.tsx += bestiary, серверная загрузка getCreatures(id), рендер BestiarySection с locations и передача creatures в хост RenameTool. BestiarySection: usePremium(bestiary) → !shown null, shown&&!unlocked locked-тизер (data-bestiary-locked, кнопка openLicense в LicenseDialog), unlocked → тулбар поиска/фильтра kind и кнопка создания, карточки с иконкой kind, бейджем, шкалой опасности 1..5 (5 сегментов), ареал-ссылкой открывающей LocationModal локации ареала, фрагментами способностей/слабостей; удаление через штатный ConfirmDialog → deleteCreature + router.refresh. CreatureModal: name, kind-select (9), danger-select (1..5), habitat-select локаций книги, описание/способности/слабости, ImageAttach, блок форм (варианты/склонения/прозвища чипами, скрытые inputs в FormData, кнопка «Сгенерировать склонения» через generateDeclensions/mergeForms из characterForms), кнопка «Найти упоминания» (getCreatureMentions → модалка групп по главам со сниппетами и переходом /book/<id>?tab=chapters&ch=<id>&q=<form>&pos=<start>) и кнопка «Переименовать везде» (RenameEntityButton kind=creature, usePremium bestiary у кнопки для creature). Серверные экшены lib/actions.ts (getCreatures, createCreature, saveCreature, deleteCreature, getCreatureMentions): все мутации через premiumOkServer(); валидация kind/danger через parseCreatureKind/parseCreatureDanger, habitat проверяется принадлежностью книге, updateMany/deleteMany без P2025, ареал при удалении локации обнуляется самой БД (SetNull). Формы/упоминания: getCreatureMentions использует buildFormSet + findFormMentions + snippetAround по главам без новой таблицы ChapterMention. RenameTool/renameTool/actions: RenameEntityKind и RenameKind += creature, в RenameTool проп creatures и выбор kind creature в селектах замены и опечаток, ключи i18n renameKindCreature/renameScopeCreatures; lib/renameTool.ts RenameScope += creatures с RENAME_FIELDS.creatures (name/desc/abilities/weaknesses/aliases/nameForms/nicknames) в RENAME_SCOPES/RENAME_FIELDS/scanBookOccurrences — чипы форм со счётчиками (getRenameSourceFormCounts теперь учитывает и поля существ в корпусе), режим всех форм и по одной форме работают единообразно; loadRenameCorpus/takeRenameSnapshot(v2)/restoreSnapshot включают creatures для полного Undo существ и полей о существах; getRenameTypoSuggestions принимает kind creature (формы существа из Creature) и добавляет формы других существ книги в excludeForms; renameEntityAcrossBook при kind creature проверяет premiumOkServer() (ошибка no_premium ведёт в openLicense в RenameTool). .wvproj: packBook/unpackBook физически в lib/projectPack.ts (закрытый список упоминал «lib/exportImport (.wvproj если в actions — там)» — по разведке реальный файл упаковки/распаковки projectPack.ts): packBook пишет creatures.json (packCreaturesToRows с habitat.name), unpackBook читает creatures.json с fallback [] (старые архивы совместимы), создаёт существ БЕЗ старого id (новые id от Prisma default cuid) и сопоставляет habitatLocationId по ИМЕНИ локации (lowercase trim) в новой книге (запасной remap по старому id, иначе null — FK не битые). i18n bestiary*/creature* и 9 видов creatureKind* RU/EN, FAQ += парный вопрос про бестиарий (группы не разорваны, RU/EN длины равны), STATE, tests/bestiary.test.ts в test:analysis; ре-тег неопубликованного v1.7.7 (GitHub API 404)',
      '№155 синхронизация License(local) и единый серверный гейт premiumOkServer (версия остаётся 1.7.7 — GitHub Release v1.7.7 не опубликован, API 404). Аудит серверных премиум-проверок в lib/ и app/ (grep getLicenseState/proUntil/*PremiumOk/no_premium): шаблоны сюжета applyPlotTemplate уже унифицированы в №153 (клиентский usePremium(plotTemplates), серверный гейт не возвращается, тест №153 его охраняет), а оставались 6 ad-hoc хелперов в lib/actions.ts с копипастом «if NODE_ENV==development return true; getLicenseState().isPro»: seriesPremiumOk(bookId) (createSoulFromCharacter, linkCharacterToSoul, bringSoulIntoBook — 3 вызова), cloudPremiumOk (detectCloudClients, addCloudTarget, cloudBackupBook — 3 вызова; в cloudBackupBook сохранён формат ответа error:\'premium\'), familyPremiumOk (setKinLink, clearKinLink — 2), customFieldsPremiumOk (setCustomFieldDefs, setCharSectionsOrder, saveCustomFieldValues — 3), worldMapPremiumOk (saveWorldMap — 1), goalsPremiumOk (setBookGoals — 1). Все 6 удалены, 13 точек вызова переведены на premiumOkServer() (getLicenseState в actions.ts больше не импортируется). Источник данных: раньше писателей в License(\'local\') у сетевой активации не было (только мёртвые старые activateTrial/activateKey писали локально, они не используются UI). Фикс синхронизации: lib/license.ts += buildSyncedLicenseRow(SyncLicenseInput{kind, trialEndsAt?, keyText?, isAdmin?}) и маркеры NET_SYNC_KEY_PREFIX=net-sync:key / NET_SYNC_TRIAL=net-sync:trial / NET_SYNC_ADMIN=net-sync:admin в существующих колонках keyText/proUntil (колонки source в модели License нет — source вычисляется в computeState: pro/admin → source=\'key\' с expiresAt=null, активный триал → proUntil=trialEndsAt и source=\'trial\', истёкший триал очищается и сам по себе даёт isPro=false по proUntil<=now, free/выход → пустые keyText/proUntil; старый формат WV1-ключей/локального proUntil продолжает работать). lib/licenseActions.ts: syncLocalLicenseState — штатный prisma.license.upsert по id=\'local\', идемпотентность (если cur.keyText и proUntil совпадают — запись не выполняется, updatedAt не меняется), книги не трогаются, возвращает {ok, isPro, source}; premiumOkServer — dev-override NODE_ENV=development + чтение синхронизированной License(\'local\'). LicenseProvider.tsx: единый useEffect синхронизации по [state.kind, state.trialEndsAt, state.licenseKey, state.isAdmin, state.adminView] (и PREMIUM_OPEN → kind=pro), передаёт isAdmin=state.isAdmin && adminView===\'premium\' — покрывает активацию ключа (applyToken), восстановление и закрытие LicenseDialog (refresh/heartbeat), старт и окончание триала, отзыв/выход (hb free/revoked/401/404), переключение админ-режима и OPEN. Клиентский usePremium остаётся единственным UI-гейтом. Тесты: tests/license-sync.test.ts (чистая логика + маркер отсутствия ad-hoc и подсчёт 13 вызовов) добавлен в test:analysis; дополнительно прогнана реальная БД-цепочка на временной копии (sync→premiumOkServer→идемпотентность updatedAt→выход/истечение) при NODE_ENV=production',
      '№154 локации — вид «Схема» (вертикальное ветвление tech-tree) под Pro locationTree; версия остаётся 1.7.7 (проверка GitHub API releases/tags/v1.7.7 → 404 не опубликован, ре-тег разрешён). Новый lib/locationGraph.ts (чистый TS): tidyTreeLayout (алиас layoutLocationGraph) — иерархия по parentLocationId (isDescendant из locationTypes для разрыва циклов в данных, орфаны и родители вне списка → корни depth 0), сортировка соседей по (name.toLowerCase(), id), обход от корней с visited-защитой, y = depth * 140, листья получают последовательные x-слоты шагом 190, родитель x = среднее x видимых детей, пост-проход по каждому уровню разносит узлы ближе 190px друг к другу вправо → математически гарантированы непересекающиеся прямоугольники карточек (160×84 при шаге y=140); узлы {id,name,type,depth,x,y,childrenCount}, рёбра {from,to}, поддержка collapsedIds (скрывает потомков, сохраняя childrenCount). elbowPath(x1,y1,x2,y2,r=12) — ортогональный путь через midY со скруглёнными углами Q. Новый components/LocationGraph.tsx: SVG-слой <path> elbow (ink цвет темы var(--ink), активный путь — var(--accent)) + DOM-карточки-узлы .card с иконкой типа по TYPE_ICON, именем, подписью типа, счётчиком childrenCount и кнопкой сворачивания (data-location-collapse-node, persist localStorage ключ wv-loc-graph-collapsed:<bookId>); клик по узлу открывает штатную <LocationModal>; hover подсвечивает путь к корню (nodesSet/edgesSet через parentByChild); pan (pointer drag по фону с setPointerCapture) и zoom (нативный wheel listener passive:false) + кнопка «Вписать» (locationFit, data-location-fit, fitView пересчитывает zoom/pan под clientWidth/clientHeight); поиск подсвечивает совпадения и приглушает остальные узлы; пустое состояние при locations.length===0. LocationsSection.tsx: переключатель трёх видов data-location-view-switch (и сохранён data-location-tree-toggle для старого теста), значения list|tree|scheme с persist per-book в wv-locations-view-<bookId>, начальный view=scheme для SSR графа у Pro; effectiveView = treeShown && treeUnlocked ? view : list. Матрица под usePremium(locationTree): unlocked (OPEN/Pro) → три активных вида и рендер LocationGraph; free+shown → чип Список активен + два locked-чипа (data-location-tree-locked и data-location-scheme-locked) с кликом в openLicense (LicenseDialog), список base всегда виден; state1 (!treeShown) → панель переключателя не рендерится, только список base. i18n locationGraph/locationViewScheme/locationFit/locationCollapseSubtree/locationGraphSearch RU/EN, feat_locationTree обновлён с упоминанием схемы (описания feat_* живут в i18n.ts — в lib/features.ts только пары {id,tier}, файл не требовал изменений), FAQ += парный вопрос про схему (группы Сюжет и мир / Plot & world не разорваны). Unit tests/location-graph.test.ts добавлен в test:analysis',
      '№153 шаблоны сюжета — единый гейт usePremium(plotTemplates) и bump 1.7.7 (релиз v1.7.6 опубликован на GitHub: draft=False, published_at=2026-12-29T10:27:10Z, assets=3 — поэтому bump, а не ре-тег). Корень бага: кнопка в секции сюжета проверяла unlocked из usePremium(plotTemplates) (серверный контур лицензий licenseClient/LicenseProvider: kind=pro/trial/isAdmin/adminView, PREMIUM_OPEN), но server action applyPlotTemplate в lib/actions.ts повторно проверял план через приватный plotTemplatesPremiumOk() → getLicenseState() из lib/licenseActions.ts (СТАРАЯ ЛОКАЛЬНАЯ таблица SQLite License(id=local) с proUntil/keyText — computeState, не связанная с сетевой активацией лицензии vault-api). При активном сетевом Pro строка License(local) оставалась free → action возвращал { ok:false, error:no_premium }, а модалка PlotTemplateDialog безусловно выводила licProRequired («Возможность доступна в PRO-версии.»), маскируя сбой под отсутствие Pro. Фикс: 1) в applyPlotTemplate удалены параллельная серверная проверка плана plotTemplatesPremiumOk() и сам хелпер (поток больше не возвращает no_premium; action по-прежнему создаёт новую Storyline с уникальным именем + PlotBeat/BeatLine на каждый beat шаблона и не меняет существующие линии); 2) единый гейт — usePremium(plotTemplates) и в StorylineSection (shown/unlocked/open), и в PlotTemplateDialog: unlocked → штатный applyPlotTemplate (data-plot-template-apply, кнопка Шаблоны сюжета data-plot-templates открывает модалку); !unlocked && shown → locked-кнопки с Lock и бейджем Pro (data-plot-templates-locked в секции, data-plot-template-locked в модалке), клик вызывает open() из useLicense (штатный LicenseDialog-апсейл, без мёртвого тоста); !shown (state1) → ни кнопки в секции, ни модалки (PlotTemplateDialog возвращает null при !tplShown, секция рендерит модалку при tplShown && tplOpen). Ошибки применения (bad_template/сбой) показывают ptApplyError вместо ложного «Доступно в PRO»; licProRequired в модалке шаблонов не вызывается, параллельных plan.isPro проверок в потоке нет. Ключ plotTemplates в PREMIUM_CATALOG уже { visible: public }. Документы в одном коммите: changelog 1.7.7 ru/en, FAQ, STATE; unit-матрица реального хука usePremium и маркер-тесты — tests/plot-template-gate.test.ts (в test:analysis). Bump package.json, package-lock.json, lib/appinfo.ts APP_VERSION = 1.7.7; новый тег v1.7.7',
    ],
  }, 
  {
    version: '1.7.6',
    date: '28.12.2026',
    ru: [
      'Запрос возврата Pro из приложения: письмо автору, решение и автоматический возврат, статус в карточке лицензии',
      'Локации: типы (мир/континент/страна/регион/город/…) и иерархия: типы и родительская связь — во всех версиях, дерево — в Pro',
      'Поиск и замена: массовое переименование персонажа или локации (вход из карточек; замена по конкретной форме имени/прозвища или по всем формам сразу) с предпросмотром и отменой + вкладка возможных ошибок написания с переходом и заменой (Pro)',
      'Панель «Найдено в тексте» скрыта со страницы глав: упоминания доступны через кнопку «Найти упоминания» в карточках персонажей',
      'Книжная полка: деревянные полки и натуральные материалы корешков: ткань/кожа/мягкая обложка, торец страниц при подъёме книги, скруглённые торцы досок',
    ],
    en: [
      'Request a Pro refund right from the app: email to the author, decision and automatic refund, status right in the license card',
      'Locations: types (world/continent/country/region/city/…) and hierarchy — types and parent link in all versions, tree in Pro',
      'Find and replace: bulk rename a character or location (opened from cards; rename a specific name/nickname form or all forms at once) with preview and undo + Possible typos tab with jump-to and replace (Pro)',
      '"Found in text" panel hidden from the Chapters page: mentions are available via "Find mentions" in character cards',
      'Bookshelf: wooden shelves and natural spine materials: cloth/leather/paperback, page edge revealed when lifting a book, rounded plank ends',
    ],
    internal: [
      '№152 компоновка блока «О программе» в настройках (внешних пунктов нет): в app/settings/page.tsx корневая карточка data-about-card переведена на p-4 space-y-3 с двумя строками flex flex-wrap items-center justify-between gap-3. Строка 1 — Feather + APP_NAME + copyright + ссылка автора APP_URL (перенесена из строки 2) слева, бейдж версии APP_VERSION справа. Строка 2 — History + подпись setUpdatesRow («Обновления и история изменений») слева (мелкая подпись статуса только при checking/latest/dev — обратная связь ручной проверки) и единая правая группа flex flex-wrap items-center gap-2 (data-update-actions, без плавающих колонок-островов) с ОДНОЙ кнопкой «Проверить обновления» и кнопкой «Лог обновлений». Причина прежнего дубля/раздувания: CheckUpdatesButton.tsx рендерил внутри собственной flex-col обёртки и кнопку проверки data-update-check, и текст note, и вложенный <UpdateSettingsCard /> (который отрисовывал пустую data-update-card даже при idle), а рядом стоял ChangelogButton. Теперь CheckUpdatesButton.tsx — чистая кнопка btn-ghost btn-sm с RefreshCw и data-update-check="1" без внутренней карточки и обёртки; кнопка лога btn-ghost btn-sm data-update-log="1" (ScrollText + stChangelog) рисуется в строке 2 и открывает штатный ChangelogModal с CHANGELOG (модалка подключена в page.tsx; WhatsNewModal в layout не трогался; ChangelogButton.tsx оставлен как живой файл). UpdateSettingsCard рендерится одним экземпляром отдельной подкарточкой НИЖЕ строки 2 только при shouldRenderUpdateSettingsCard(status) = available|downloading|downloaded|error (idle/checking/latest/dev → null, внешний вызов в page.tsx тоже проверяет предикат; downloading добавлен, чтобы прогресс-бар data-update-progress не пропадал во время загрузки); внутри карточки детали доступного/скачанного показаны независимо от snooze (после «Позже» в настройках кнопку установки всё ещё видно). Тост и UpdateBadge сайдбара не тронуты. Контактная форма ContactForm и донат-ссылки вынесены в отдельную нижнюю карточку ниже блока «О программе» (содержимое сохранено). Предварительным grep найдены и удалены парно RU/EN действительно осиротевшие ключи updAvailable и updDownloaded (остальные ключи используются). Тест №152 добавлен в существующий tests/sprint-polish.test.ts (входит в test:analysis — package.json не менялся)',
      '№151 натуральные материалы корешков: HomeView += material (cloth default | leather | paper) с persist localStorage ключ wv-shelf-material (чтение через queueMicrotask в отдельном эффекте — база eslint set-state-in-effect не растёт), select «Материал» в тулбаре (data-shelf-material-select, i18n shelfMaterial/shelfMatCloth/shelfMatLeather/shelfMatPaper RU/EN); на обёртке .shelf-rows атрибут data-shelf-material={material} (в прод-SSR видно значение cloth). Вместо металлического градиента: cloth — один широкий мягкий блик linear-gradient(90deg, shade(-10%) 0%, base 12%, light(+6%) 50%, base 88%, shade(-10%) 100%) (без двух ярких полос 16%/60%), зерно ткани SVG feTurbulence baseFrequency=.9 opacity=.06 с background-blend-mode multiply, вертикальный износ linear-gradient(180deg, rgba(0,0,0,.16) 0%, transparent 7%, transparent 93%, rgba(0,0,0,.2) 100%), border-radius 3px, бинты SpineDeco (кроме paper) + 1px inset-тени; leather — shade(-16%), узкий блик light(+8%) на 45% (0/32/45/58/100%), зерно baseFrequency=.5 opacity=.09 multiply, тиснение .spine-title text-shadow 0 1px 0 rgba(255,255,255,.12), 0 -1px 0 rgba(0,0,0,.35); paper — base светлее на 14% (и fg контраст пересчитан isDark от baseBg), border-radius 4px, без SpineDeco, постоянная кромка страниц 3px. Торец страниц ::after: в покое width 0/opacity 0 (никакой белой полосы), при hover/focus-visible у cloth/leather — width 6px opacity 1 z-index -1 cream #efe7d8 repeating-linear-gradient 1px border-radius 0 2px 2px 0; подъём книги translateY(-6px) прежний. Доска .shelf-plank border-radius 10px, торцы end-grain в ::after (12px слева/справа linear-gradient затемнение 0→transparent 12px / transparent calc(100%-12px)→12px, border-radius inherit, прежняя нижняя тень влита в box-shadow доски); wood.png/wood_dark.png и контактная тень ::before 8px сохранены. Переменные материалов/теней по темам light/dark/paper/ivory, hover-тени dark глубже (rgba(0,0,0,.85) и отдельный тёмный hover box-shadow). Документы (changelog/FAQ/STATE), тесты tests/shelf-visual.test.ts обновлены под материалы; ре-тег неопубликованного v1.7.6',
      '№150 книжная полка — деревянные доски и объёмные корешки: разметка полки живёт в components/HomeView.tsx (монтируется из app/page.tsx — app/page.tsx сам без визуальных классов полки). Ряды-полки: группировка отсортированного sorted в shelfRows по SHELF_ROW_SIZE=8 (пустой список → один пустой ряд со слотом «+»; последний/неполный ряд содержит слот «+» .spine-add; сохранены сортировка status/genre/series/date, переключатели видов shelf/tiles с localStorage wv-home-view, пустое состояние data-onb-empty, CreateBookModal с DOCX-импортом и кнопка ImportProjectButton .wvproj в app/page.tsx; начальный useState view изменён с tiles на shelf, чтобы ряды-полки попадали в прод-SSR главной — data-shelf-plank>0, data-book-spine>0). CSS app/globals.css: .shelf-plank (height 26px, background-image url(/shelf/wood.png) + процедурный SVG data-URI с feTurbulence как fallback вторым слоем — рисуется, если PNG недоступен, repeat-x, background-size auto 100%, контактная тень ::before 8px linear-gradient прозрачный→тёмный и мягкая тень под доской ::after); .book-spine (className="spine book-spine", inline style без background, CSS-переменные --spine-base/--spine-light/--spine-shade через mixHex из цвета книги, linear-gradient(90deg shade 0% / light 16% / base 45% / light 60% / shade 100%), ::before верхний торец height 6px skewX(-12deg), ::after торец страниц справа width 5px repeating-linear-gradient, контактная и правая box-shadow, наклон hashTilt(id) FNV-1a в ±1.2deg с transform-origin bottom center, hover/focus translateY(-6px) rotate(0) z-index 6 и тень глубже, transition 120ms, текст/иконки z-index 2 поверх псевдоэлементов). Темы: :root/[data-theme=paper]/[data-theme=ivory] — wood.png и светлые тени, [data-theme=dark] — wood_dark.png и более глубокие тени через CSS-переменные; поддержан и prefers-reduced-motion. Ассеты автора public/shelf/wood.png (1024×256) и public/shelf/wood_dark.png (1024×256) добавлены в git. Документы (changelog/FAQ/STATE), маркер-тест tests/shelf-visual.test.ts; ре-тег неопубликованного v1.7.6',
      '№149 стилевой confirm вместо нативного: новый компонент components/ConfirmDialog.tsx (клиентский портал в body, оверлей rgba(20,16,12,.55) с zIndex 1400 выше RenameTool 1200 и тоста 1300, бумажная .card p-5 max-w-md в общем стиле LicenseDialog/RenameTool, заголовок, текст body, кнопки btn-ghost «Отмена» и btn-primary «Подтвердить», пропсы {title, body, confirmLabel?, onConfirm, onCancel}, role=dialog + aria-modal=true + aria-labelledby, Escape и клик по оверлею = onCancel, фокус на кнопке подтверждения при открытии через ref). В RenameTool удалён нативный браузерный confirm (0 вхождений строки в файле); замена опечатки идёт через состояние pendingAction ({title, body, run}) → ConfirmDialog: после OK сброс pendingAction и прежний applyTypoFix (renameEntityAcrossBook с opts.sourceForm=token → showUndoToast 10 с + router.refresh), после отмены только сброс состояния без побочных эффектов и без смены вкладки. В Esc-обработчике RenameTool добавлена проверка !pendingAction, чтобы Esc при открытом подтверждении закрывал только ConfirmDialog, а не основную модалку. i18n += confirmOk/confirmCancel/renameConfirmTitle RU/EN; обновлены unit-тесты tests/rename-tool.test.ts; Pro-матрица и версия 1.7.6 без изменений',
      '№148 скрыта панель анализа со страницы глав + вкладка «Возможные ошибки» в RenameTool: из app/book/[id]/page.tsx удалён <TextAnalysisPanel> (и неиспользуемые загрузки getAnalysisIgnored/getDismissedSuggestions); компонент TextAnalysisPanel и его тесты сохранены, осиротевшие ключи панели i18n не удалены (компонент жив); EntityHighlightLayer остаётся смонтированным внутри ChapterEditor (подсветка по умолчанию выключена, тумблера панели больше нет), analysisEntities продолжают передаваться в ChapterEditor/SplitViewHost. Ядро lib/renameTool.ts: levenshtein1(a,b) — расстояние Даммерау с транспозицией (возвращает 0/1 при d≤1, иначе 2; ранний выход по разнице длин >1 и min строки >2), collectTypoCandidates(text|chapters, forms, excludeForms, opts) — токены len≥4 с distance ≤1 к формам, не равные формам, вне RENAME_TYPO_STOP/stoplist и excludeForms, группы {token, form, count, occurrences[{chapterId, chapterTitle, pos, snippet}]} (occurrences cap 12), sort count desc, cap 50. lib/actions.ts: read-only getRenameTypoSuggestions(bookId, kind, entityId) — формы карточки listEntitySourceForms, excludeForms = формы всех других персонажей и названия других локаций книги, поиск по главам; замена через существующий opts.sourceForm=token (пары case-вариантов token→form, entity.name не перезаписывается, т.к. sourceForm≠entity.name) — снапшот+Undo прежние. UI: табы «Замена»/«Возможные ошибки» (data-rename-typos-tab), строки token ×count → form с кнопками «Перейти» (router.push /book/<id>?tab=chapters&ch=<chapterId>&q=<token>&pos=<pos> — штатные autoOpen+highlight+jumpTo в ChapterEditor), «Заменить» (window.confirm + renameEntityAcrossBook + Undo-тост 10 с) и «Игнорировать» (persist localStorage ключ wv-rename-ignore:<bookId>:<entityId>, клиентский фильтр); пустое/загрузочное состояния, i18n renameTypos*/renameTypo* RU/EN. Pro-гейт renameTool без изменений. Документы (changelog 1.7.6, FAQ, feat_renameTool, feat_analysis), unit-тесты дополнены в tests/rename-tool.test.ts; ре-тег неопубликованного v1.7.6',
      '№147 поиск и замена — вход только из карточек и источник = конкретная форма: из тулбара книги удалена RenameToolTriggerButton (data-rename-open=0 во всех состояниях) и осиротевшие ключи renameOpen/renameLocked; хост RenameTool остаётся на странице книги и слушает событие wv-rename-open от карточек (CharacterModal, LocationsSection, LocationModal — data-rename-entity-open / locked по Pro-матрице). lib/renameTool.ts: listEntitySourceForms (name + parseFormsList(aliases) + nicknames + nameForms, дедуп по normalizeYo), buildFormRenamePairs (case-варианты формы → case-варианты замены Cap/lower/UPPER без forwardForms, longest-first), countFormsWithScan / countFormOccurrencesInBook (счётчики строго через scanBookOccurrences по каждой форме отдельно). В lib/actions.ts добавлены необязательный 5-й параметр opts?: { sourceForm?: string | null } в previewRenameEntity и renameEntityAcrossBook (4-аргументный вызов работает без изменений) и read-only getRenameSourceFormCounts (один loadRenameCorpus + countFormsWithScan). Режим одной формы заменяет только эту форму (границы слов, регистр-паттерн) и в nameForms/aliases/nicknames; entity.name перезаписывается только если заменяем само полное имя или включён режим «все формы»; Undo прежний через restoreSnapshot. UI: блок «Что ищем» data-rename-source с чипами форм и счётчиками (default — полное имя) и чипом «Все формы имени (авто-сопоставление)» data-rename-source-all, подсказка renameFormsHint, метка renameLookingFor («Ищем: …») над полем нового имени. i18n RU/EN renameSource/renameSourceAll/renameFormsHint/renameLookingFor, changelog 1.7.6/FAQ/feat_renameTool обновлены, unit-тесты дополнены в tests/rename-tool.test.ts; ре-тег неопубликованного v1.7.6',
      '№146 поиск и замена (массовое переименование, Pro): lib/renameTool.ts (чистое ядро buildRenamePairs — forwardForms(old)+[old] → forwardForms(new)+[new] по индексам + варианты Cap/lower/UPPER, сортировка longest-first и дедуп from; applyRenameToText — один проход с regex границ слов \\p{L} без \\b, поддержкой ё в матче и сохранением регистр-паттерна UPPER/Cap/lower без каскадных замен; scanBookOccurrences — группы {scope, id, field, count, samples[3]} по 7 scope: chapters/characters/locations/notes/scenes/timeline/lore, RENAME_FIELDS). lib/actions.ts: previewRenameEntity (read-only), renameEntityAcrossBook — валидация (не пусто/не равно текущему/trim/принадлежность книге), снапшот ДО правки takeRenameSnapshot (формат payload v:2 = v:1 главы+структура + текстовые поля characters/locations/notes/timelineEvents/loreEntries, обрезка последних SNAPSHOT_KEEP=10), транзакция updateMany по изменённым строкам (entity.name=newName, aliases склонения заменяются), revalidatePath; возврат {snapshotId, counts, total}; Undo через штатный restoreSnapshot (расширен обратно совместимо: восстанавливает v:2 поля сущностей в той же $transaction, v:1 работает как раньше). UI components/RenameTool.tsx (RenameToolTriggerButton в тулбаре глав, RenameEntityButton в CharacterModal и LocationModal/LocationsSection с префиллом через событие wv-rename-open; модалка preview→чекбокс согласия→apply с прогрессом, тост результата с Undo 10 с). Pro-гейт usePremium(\'renameTool\') visible public, PREMIUM_CATALOG += renameTool, features { id:\'renameTool\', tier:\'pro\' } + feat_renameTool: state1 shown=false → кнопка скрыта (data-rename-open=0); free → кнопка есть data-rename-open=1 но data-rename-locked=1 (замок+Pro → openLicense LicenseDialog); unlocked/OPEN → data-rename-open=1, locked=0 (клик открывает модалку). i18n rename* RU/EN, FAQ про массовое переименование/Undo, unit tests/rename-tool.test.ts (в test:analysis); версия 1.7.6 (ре-тег неопубликованного v1.7.6)',
      '№145 локации фикс инициализации селектов + дерево в Pro: LocationTypeParentSelects принимает currentType/currentParentLocationId → defaultValue (uncontrolled форма), key по серверным type|parentLocationId на форме редактирования — значения не сбрасываются после saveLocation и router.refresh/revalidate; создание — city/корень, модалка и редактирование — текущие type/parentLocationId. Гейт дерева: lib/premium.ts PremiumKey += locationTree, PREMIUM_CATALOG.locationTree = { visible: \'public\' }; features.ts { id: \'locationTree\', tier: \'pro\' } + feat_locationTree (RU/EN), feat_location без дерева. LocationsSection через usePremium(\'locationTree\'): матрица SSR — release/free (premiumShown=true, !unlocked) → data-location-tree-toggle=0, data-location-tree-locked=1 (замок+Pro+текст, клик → LicenseDialog через open()); unlocked(Pro) → toggle=1, locked=0; state1 (premiumShown=false) → toggle=0, locked=0 (апсейл не показывается, только base список); state2 free → toggle=0, locked=1; OPEN → unlocked=true → toggle=1, locked=0. i18n locationTreeLocked/locationTreeUpsell RU/EN; changelog 1.7.6 уточнён; FAQ дополнен гейтом; unit tests/location-tree-pro.test.ts; версия остаётся 1.7.6 (ре-тег неопубликованного v1.7.6, v1.7.5 не трогаем)',
      '№144 локации типы и иерархия: Location += type String @default("city"), parentLocationId String? (self-relation LocationHierarchy parent/children onDelete SetNull) + @@index([parentLocationId]); lib/prisma.ts MIGRATIONS += ALTER TABLE Location ADD COLUMN type, "parentLocationId", CREATE INDEX Location_parentLocationId_idx; lib/locationTypes.ts (LOCATION_TYPES 13, LOCATION_TYPE_I18N_KEY, isLocationType/parseLocationType — валидация при create/update, isDescendant итеративный с Set-защитой от цикла, canBeParentOf, buildTree, filterTreeByName с предками); lib/actions.ts: createLocation сохраняет 2-арг совместимость (+3-й опц opts type/parentLocationId), saveLocation читает FormData type/parentLocationId с проверкой типа, книги и isDescendant. Новые компоненты components/LocationsSection.tsx (переключатель Список|Дерево data-location-tree-toggle с персистом wv-locations-view-<bookId>, форма создания, список с бейджем data-location-type и ссылкой-открытием родителя, инлайн-редактор + модалка), components/LocationModal.tsx (LocationTypeParentSelects data-location-type-select / data-location-parent-select с исключением себя и потомков + модалка редактирования), components/LocationTree.tsx (buildTree, кнопки data-location-expand, отступы, collapsed в localStorage wv-loc-collapsed-<bookId>, поиск по имени с предками, пустое состояние); подключено в app/book/[id]/page.tsx вместо прежнего инлайн-блока (в проекте не существовало файлов LocationsSection/LocationModal). i18n locationTypeWorld..Other, locationTreeView/locationList/locationExpand/locationCollapse/locationNoParent и пр. RU/EN; features location (feat_location) + feat_world; FAQ (ru/en); unit tests/location-tree.test.ts; версия 1.7.6 (релиз v1.7.5 уже опубликован на GitHub — не перезаписывается)',
      '№143 возврат Pro: сервер vault-api — модель RefundRequest {id, licenseId, paymentId (providerPaymentId ЮKassa), reason, comment, status pending|approved|rejected|refunded|failed, refundId?, reasonReject?, decideToken @unique (64 hex), createdAt, decidedAt?} + миграция 20261226140000_refund_request; lib/refunds.ts (createRefund через POST ЮKassa /refunds с Idempotence-Key = refundRequest.id, окно 14 дней с paidAt, один активный запрос на лицензию, rate-limit IP 10/ч и лицензия 3/ч; decide по публичной ссылке decideToken TTL 14 дней без admin-сессии, идемпотентность повторных кликов + ретрай из failed с тем же idempotenceKey; approve → refund + license.revokedAt + paidAt=null (statusOf=free) + Payment.status=refunded + письма обеим; reject → status rejected + reasonReject + письмо пользователю; failed → status failed + письмо автору); маршруты POST /api/v1/license/refund-request, GET /api/v1/license/refund-status, GET /api/v1/refund/decide (HTML для браузера, JSON по format=json); шаблоны в lib/mail.ts (SMTP + RuSender/Resend fallback); YOOKASSA_MOCK=1/fail и SMTP_STUB=1 для sandbox. Клиент writer-app: lib/licenseClient.ts requestProRefund/getProRefundStatus, компонент RefundControl в карточке лицензии Настроек и ProfilePlanCard (data-refund-request, модалка причина/комментарий/политика 14 дней/чекбокс, статус-бейджи pending/refunded/rejected/failed, polling refund-status 15 с и refresh лицензии при refunded, тост с retry); bump 1.7.5 → 1.7.6 (v1.7.5 опубликован на GitHub); без проведения реальных платежей',
    ],
  },
  {
    version: '1.7.5',
    date: '16.12.2026',
    ru: [
      'Обновления в фоне: установка при выходе или по вашей кнопке, без потери рабочего места — после перезапуска открыты та же книга, глава и панели',
      'Карточка персонажа: варианты имени, склонения и прозвища; поиск и подсветка упоминаний по ним прямо из карточки',
      'Справочник функций показывает Pro-возможности с предложением оформления и в бесплатной версии',
      'Заметки: доска-пробка со стикерами, пинами и перетаскиванием; спринт-таймер с физическим циферблатом и звуком',
    ],
    en: [
      'Background updates: install on exit or by button, without losing your workspace — after restart the same book, chapter and panes are open',
      'Character card: name variants, declensions and nicknames; find and highlight mentions by them right from the card',
      'Feature guide shows Pro features with an offer to upgrade in the free version too',
      'Notes: corkboard with sticky notes, pins and drag-and-drop; sprint timer with a physical dial and sound',
    ],
    internal: [
      '№142 заметки-доска и спринт-циферблат: Note += color String(\'\'), pinned Boolean(false), order Int(0) (done уже был) — prisma/schema.prisma + MIGRATIONS в lib/prisma.ts (ALTER TABLE Note ADD COLUMN color/pinned/"order"); NoteRow += color/pinned/order/createdAt; actions: createBoardNote, setNotePinned, setNoteDone, saveNoteOrder (updateMany order=0..n-1), getBookSprints, getBookChapterTitles. Хелперы lib/notesBoard.ts (noteColor, noteRotation -3..3, pinColor red|teal|gray, sortNotes upnext=date/title/manual=order, reorderIds) и lib/sprintDial.ts (angleToMinutes, minutesToAngle 6°/мин clamp round 0..60, tickPositions 12 тиков). NotesBoard (пробковый фон canvas 96×96 noise-tile → data URL, 4 цвета стикеров, пин SVG, drag-to-reorder Pointer Events + order persist debounce 350 мс, pin/done optimistic, dblclick → штатный NoteEditor в модале, + Новая заметка, фильтры Все/Закреплённые/Выполненные, сортировка, поиск заголовка, удаление → toast Undo 5 с (отложенный deleteNote до истечения), пустое состояние на скотче, кастомный scrollbar в палитре, мобайл 2 колонки touch). SprintDial (белый SVG 200×200, тики, красная ручка + grip, pointer-drag atan2 → минуты 5..60). SprintPanel (setup циферблат + бумажная карточка на скотче, чипы 15/25/45, custom 5–120, Working on select глав, goal, reset, последние сессии; run ручка по remaining, mm:ss, слова/wpm; WebAudio тик раз в секунду + финиш-чайм, mute-тоггл в шапке data-sprint-mute персист wv-sprint-muted; портал/Esc/wv-sprint-open и epoch-сохранение сохранены; маркеры data-notes-board-toggle и data-sprint-dial). Шрифт @fontsource/caveat (OFL, кириллица+латиница) импорт в layout + fallback Segoe Script. i18n notesBoard*/sprintDial*/sprintMute*/feat_notes + feat_sprint RU/EN; FAQ доска и циферблат (ru/en); тесты notes-board/sprint-dial; без bump (ре-тег v1.7.5)',
      '№141 справочник функций: гейт Pro-секции заменён с plan.view!==hidden на premiumShown(cloudSync) + featuresProMode (lib/features.ts). Матрица CTA: state1 premiumShown=false → pro-section=0; release/free (payments on, !isPro) → pro-section=1, locked-карточки (замок+бейдж featLocked), data-features-cta=1 mode=buy (open() диалог checkout); state2 (payments off, license net on) → pro-section=1, CTA mode=key (featCtaKey — ввод кода в штатном диалоге лицензии); release/unlocked (isPro && view=pro) → enabled-карточки + featIncluded, cta=0; OPEN (view=open) → pro-section=1, cta=1 (mode=key). i18n featProSection/featProTeaser/featLocked/featCtaBuy/featCtaKey (featIncluded уже есть) RU/EN; FAQ «Что даёт Pro и где посмотреть список?»; маркер-тест tests/features-pro.test.ts; без bump (1.7.5 ре-тег)',
      '140 карта v2: поселения без белой halo-подложки (прямая иконка 14–18px на суше anchor низ-центр, мягкая тень shadowBlur 2.5 alpha .25, settlementHalo=false, факт 15.96px), дороги тонкие «ручные» без жирного ink-контура (track: setLineDash [4,3], 1.4px sepia alpha .8 + wobble; paved: solid 2.1px pattern alpha .68, roadMaxWidth 2.1px ≤2.5), берег мягкий акварельный (lineWidth 1.2, ink alpha .55, shadowBlur 3 светлый inner-glow, замкнутый контур, coastAlpha .55 ≤.7); audit + unit (12); MAP_V2=false, Pro worldMap цел; без релиза/тега/bump',
      '139 карта v2: горы вертикально (rotation = 0 + jitter ±8°, ridgeRotationMax<=10°, не rg.dir; rg.dir только для позиций цепочки), цепочки вдоль хребта шаг 0.9 размера + поперечный offset ±2px, cap размера ≤26px (факт 21.5px), ridgeStamps 80–140 (факт 82 вместо 234); порядок trees→ridges→settlements→roads→snow сохранён; поселения 20–24px + белый halo/контур для читаемости поверх гор; audit ridgeRotationMax/ridgeMaxSize/settlementSize; tests/map-render.test.ts; MAP_V2=false, Pro worldMap цел; без релиза/тега/bump',
      '138 карта v2: деревья мельче/реже (~8–12px, cluster 2–3, moisture-порог выше, treeStamps 500–1100, treeMaxSize<=14), хребты ×1.45 (доминанта, шаг 0.6, snow caps), порядок sea→land→coast→lakes→rivers→trees→ridges→settlements→roads→snow, деревья не ставятся рядом с ridge, поселения 16–22px, дороги 2–3px; audit treeAvgSize/treeMaxSize/ridgeAvgSize/settlementSize; tests/map-render.test.ts (11); MAP_V2=false, Pro worldMap цел; без релиза/тега/bump',
      '137 карта v2: интеграция PNG-ассетов — текстуры parchment/sea/grain (opacity .15, seam-check+procedural fallback), 24 PNG-штампа (13 природных + 11 поселений settlement: city/town/village/castle/fortress/tower/port/camp/ruins/temple/mine, PNG-preferred + SVG-fallback, tint не применяется к PNG), drawRoads (track pattern-stroke, paved pattern-fill, ink-края, экспорт для фазы C); preview: поселения+дороги+audit settlementIcons/roadStroke; tests/map-render.test.ts (10) + tests/map-stamps.test.ts (7); MAP_V2=false, Pro worldMap цел; без релиза/тега/bump',
      '136 арт-проход карты v2 к ink+watercolor reference: плотные ориентированные mountain-хребты со snow caps (ridge>=40), forest-кластеры tree stamps вместо пятен (tree>=150), irregular lakes с ink-контуром, видимые taper rivers до 3px, ink coast #3a3226+glow, teal sea mottle/ripple, parchment grain; audit/stats в preview и tests/map-render.test.ts; MAP_V2=false, Pro worldMap цел; без релиза/тега/bump',
      '135 dev-превью карты: гейт NODE_ENV=development (npm run dev рендерит превью без env) || NEXT_PUBLIC_DEV_LABEL=1; в prod — безопасный notice; guard свипа: sweepBook (deleteMany) для онбординг-демо вместо delete (P2025 → no-op), пользовательский deleteBook не тронут; без релиза/тега/bump',
      '134 карта v2 preview: реальный пайплайн через Next-роут /dev/map-preview (renderWorldMap = WorldMapV2; все слои+штампы+seed, pixel-audit; гейт NEXT_PUBLIC_DEV_LABEL=1); lib/mapRender renderWorldMap/resolvePalette/WORLD_MAP_LAYERS; mapStamps tint wash (currentColor→palette.stamp) + await/cache; preview.html → редирект на /dev/map-preview; tests/map-render.test.ts (7); MAP_V2=false, Pro-гейт worldMap цел; без релиза/тега/bump',
      '133 карта v2 фаза B: фикс ink #3a3226 (linework stroke, wash currentColor), lint eslint; atlas-дивергенция parked в ветке atlas-v2-divergence; фаза B готова к визуальной приёмке автором (preview.html)',
      '129 карта v2 фаза B (флаг MAP_V2_ENABLED=false, Pro-гейт worldMap не тронут): public/mapv2/stamps 13 SVG, tex parchment/sea/grain 256; lib/mapStamps.ts + lib/mapPalettes.ts; mapRender drawImage/pattern/grain, fallback; WorldMapV2 палитры; preview.html; tests/map-stamps.test.ts. ез dist/bump/тега. electron-updater: autoDownload=true, autoInstallOnAppQuit=true; update-downloaded без модального диалога (решение о моменте — UpdateProvider: бейдж в футере сайдбара, карточка в Настройках, неблокирующий тост Перезапустить/Установить при выходе/Позже + snooze 24ч wv-update-snooze); IPC update:status(status,payload version/size/percent), update:install (flush → NSIS silent → forceRunAfter), update:state, wv-workspace-save; preload installUpdate/getUpdateState/saveWorkspace; NSIS oneClick=true perMachine=false allowToChangeInstallationDirectory=false deleteAppDataOnUninstall=false (AppData не трогается); flush перед установкой: window.__wvSaveAll + wv-flush-save (WorkspaceRestore пишет wv-workspace + userData/workspace-snapshot.json); lib/workspaceSnapshot.ts + tests/workspace-snapshot.test.ts (11); SprintPanel пишет wv-sprint-epoch/min/goal и восстанавливает спринт; WorkspaceAutoRestore (только wvBridge) открывает последнюю книгу/вкладку/главу; features updates + feat_updates; 1.7.4 опубликован — bump 1.7.5; бэклог: фаза 2 — горячая подмена versioned-сервера + reload renderer без рестарта main (опционально); №127 инверсия анализа: Character += nameForms/nicknames (schema + MIGRATIONS ALTER TABLE), lib/characterForms.ts (buildFormSet/generateDeclensions/mergeForms/findFormMentions/snippetAround) + tests/character-forms.test.ts; forwardForms мягкий знак/й (Василий→Василия, Костыль→Костыля); CharacterModal секция «Формы имени и прозвища» (чипы + Сгенерировать склонения) + кнопка «Найти упоминания» (модалка по главам, клик → глава с подсветкой) + CharacterPane кнопка; getCharacterAnalytics считает mentions/heat по buildFormSet (findFormMentions по главам); газеттир page.tsx = aliases+nameForms+nicknames; флаги: ANALYSIS_MENTIONS_ENABLED=true, ANALYSIS_CANDIDATES_ENABLED=false, ANALYSIS_ENABLED = OR; TextAnalysisPanel: сводка упоминаний + тумблер подсветки, кандидаты/предложения за флагом с заметкой; EntityHighlightLayer под ANALYSIS_MENTIONS_ENABLED; i18n charForms*/charNicknames*/charGenForms/charFindMentions/charMentions*/analysisMentionsSummary/analysisCandidatesOff; features feat_analysis переписан (упоминания доступны, автокаднидаты off); №128 карта v2 фаза A (за флагом MAP_V2_ENABLED=false, без релиза): lib/mapgen.ts (simplex+domain warping → heightmap, thermal-эрозия, биомы Whittaker-lite, flowAccumulation D8 → реки + озёра, marching squares → замкнутый coast, ridge-детекция), lib/mapRender.ts (8 слоёв: море/суша/берег/озёра/реки/гребни/деревья/снег), lib/mapWorker.ts (worker + sync fallback), components/WorldMapV2.tsx (canvas 2D, devicePixelRatio, pan/zoom, seed+слайдеры+пресеты+экспорт PNG toBlob, localStorage wv-mapv2:<bookId>), WorldSection рендерит WorldMapV2 при флаге (гейт Pro worldMap сохранён), i18n mapV2*, tests/mapgen.test.ts (14, bench 512x512 < 300 мс), test:analysis 146/146',
    ],
  },
  {
    version: '1.7.4',
    date: '15.12.2026',
    ru: [
      'Спринты письма: таймер 15/25/45 минут или свой, цель по словам, живой счёт и итоговая сводка; история спринтов в профиле; запуск из шапки книги на всех вкладках, из тулбара редактора и глав, а также из профиля',
      'Разделённый экран: кнопка в тулбаре редактора; разделение происходит в рабочей зоне вкладки — контент сжимается влево, справа открывается узкая панель с главой, сценой, заметкой или карточкой персонажа; закрытие возвращает контент на всю ширину; панель персонажа показывает досье, связи, упоминания и сцены — клик по связи открывает связанного персонажа, по упоминанию — главу; полная анкета — по кнопке; кнопки «Открыть рядом» в списках сцен, заметок и персонажей',
      'Автоматический анализ текста (кандидаты в персонажи/места и предложения по карточке) временно отключён: качество распознавания на реальных рукописях не соответствует ожиданиям. Выделенный текст можно добавлять в персонажи/места вручную. Вернёмся к функции отдельным обновлением.',
    ],
    en: [
      'Writing sprints: a 15/25/45-minute timer or custom, a word goal, a live counter and a summary; sprint history in the profile; start from the book header on every tab, from the editor and chapters toolbar, or from the profile',
      'Split view: a button in the editor toolbar; splitting happens in the tab work area — the content shrinks to the left and a narrow pane opens on the right with a chapter, scene, note or character card; closing returns the content to full width; the character pane shows dossier, relations, mentions and scenes — a click on a relation opens the related character, on a mention — the chapter; the full profile is opened by a button; "Open beside" buttons in the scene, note and character lists',
      'Automatic text analysis (character/place candidates and card suggestions) is temporarily disabled: recognition quality on real manuscripts does not meet expectations. Selected text can be added to characters/places manually. We will return to the feature in a separate update.',
    ],
    internal: [
      'починка JSX help/панели (если была), tsconfig покрывает тесты, @types/node; 1.7.3 опубликован с артефактами 53e2f80 — 1.7.4 суперседит; Sprint-модель и миграция, SprintPanel, либ sprints; сообщество — задача №116 отменена (community-спринты — post-launch Pro-срез, после мультиплатформенного запуска); splitHere в списках сцен/заметок/персонажей (useSplitHere, data-split-here), lift split-состояния в SplitViewProvider (left/right), splitEmpty как подпись пустой правой панели, чистка мёртвого taApplyOk, sprintMinShort (подпись минут); split view: кнопка в тулбаре ChapterEditor (PanelRight, data-split-open), узкая правая панель с «+» (data-split-add), пикер 4 таба (глава/сцена/заметка/персонаж), renderPane одиночными сущностями (ScenePane/NotePane/CharacterModal embedded/второй ChapterEditor paneMode), ratio default 0.72; корень «не работает» — панели рендерили секции-списки, а при right=null SplitView возвращал null; CharacterPane (компактная карточка персонажа в панели, полная анкета по кнопке charPaneOpen), ResizeObserver+modeForWidth (compact по реальной ширине, data-split-row), paneMode без дока и с переносом тулбара, чистка дубля data-split-here (оставлен один на плитку CharacterTile); split на месте: SplitLayout-обёртка контента активной вкладки (data-split-inline, children=левая колонка, ratio), active в модели SplitState (старые сохранения → active=false), удалён дубль ChapterEditor слева (блок SplitViewHost под списком убран, обёртка вокруг контента вкладки), закрытие целиком (× data-split-close / повторная кнопка тулбара / Esc → active=false+right=null), компактные табы [имя вкладки | kind правой панели], i18n splitClose = «Закрыть разделённый экран» / «Close split view»; CharacterPane рабочий: lib/characterPane.ts buildPaneSections (досье непустые поля по группам main/demographics/personality/appearance, связи kind-подпись+имя, упоминания до 8, сцены до 8, кастомные под гейтом customFields), секции с collapse и якорями-счётчиками, копирование длинных значений, навигация панели (связь → lift.setRight character, упоминание/сцена → router.push ?tab=chapters&ch=), unit tests/character-pane.test.ts (6), мёртвый charPaneBio удалён, ccRelMutual/ccRelOneway; анализатор: lib/morph.ts (normalizeYo ё→е, forwardForms с беглой гласной Павел→Павла/Пётр, reverseLemmas), gazetteer по нормализованным формам + buildGazetteerLemmas (склонённые известных имён — упоминания, не кандидаты), фильтр начала предложения isSentenceStartAt (O(1) окно 8 символов; только-начала не кандидаты), лемма-группировка кандидатов (union-find по reverseLemmas, поле lemma), стоп-лист расширен началами реплик, ROLE_LEXICON (~200) и APPEARANCE_LEXICON (~75) с родовыми формами (isRole/isAppearance), где-шаблон и родство/внешность/роль — по леммам имён; test:analysis 88/88; DESIGN-NOTE кандидатов (№121): evidence-scoring lib/nameEvidence.ts — nameLikeness (имя-подобные/не-имя окончания) + contextInfo (глагол речи/действия рядом, звательная адресация «— Федя!»/«Федя,», середина предложения) + placeContextScore (предлоги в/на/к/из/по/под/над/у/о + Cap); bucketOf: place при локативе, person при nameLikeness≥2 + strong≥3 (речь/звательность) или strong≥1+mid, иначе подавление; EVIDENCE_STOP (~300), начало предложения = .!?…/строка/тире/открывающая кавычка (guillemet/double/single/ger); Candidate += bucket/surfaces; газеттир-леммы исключаются; лемма: -е/-и/-у/-ю → -я/-а (Земле→земля), -а/-я → основа (Марса→марс); приёмочный fixture tests/fixtures/candidates.fixture.ts (reject-set 13, person-set 5, place/not-person 7, registered 2, lemma 2) — 27/27 (100%); панель: секция «Кандидаты в персонажи» + свёрнутая «Кандидаты в места» (data-analysis-person/place-toggle); bench 50k ~65мс; №122: контекст реплик — contextInfo.replicaContent (тире-реплика до закрывающего тире → не субъект/не адресат; «— Сейчас, — сказал он», «— Аaaaa! — крикнул он»), speechVerb только вне реплики (субъект до/после глагола речи: «Федя сказал», «ответил Беляй»), vocative — «— Федя!»/«— Федя?» и «Ваня, послушай» (IMPERATIVES-лексикон); фильтры person: isInterjection (повтор ≥3 гласных, ай/ой/ах/…), isAbbrev (все заглавные → не person, place только при локативе), COMMON_NOUN_STOP (~150 сущ.), nameLikeness ужесточён (короткое на согласную не +2; -ика/-ики/-ицы → не имя), person-приоритет над place при сильном контексте; lemmaNominative (Федя/Ваня/Логика/Беляй → поверхность, Земля, Марс); ручной выбор: ChapterEditor selToEntity (выделение → createCharacter/createLocation, data-sel-to-chars/data-sel-to-places, i18n selToChars/selToPlaces), taCandidatesHint; fixture += REJECT_REPLICA_CASES (7) + ACCEPT_CONTEXT_CASES (3) = 37/37 (100%); test:analysis 95/95; АВТОАНАЛИЗ ОТКЛЮЧЁН ФЛАГОМ: lib/flags.ts ANALYSIS_ENABLED=false (комментарий — временно до редизайна, см. STATE бэклог «Анализ текста v2 (post-1.7.4)»); TextAnalysisPanel при off рендерит компактную заметку analysisDisabledNote + ссылку analysisDisabledLink (data-analysis-disabled, data-analysis-panel отсутствует, без кандидатов/предложений/тумблера); EntityHighlightLayer не монтируется при off (ChapterEditor); ручной путь selToEntity (data-sel-to-chars/data-sel-to-places) от флага не зависит; код textAnalysis/nameEvidence/morph и тесты сохранены; features: analysis disabled:true + бейдж featDisabled (data-feature-badge="disabled"); корни отключения: газеттир пуст для книг с персонажами → mentions 0 и все имена кандидаты; person-имена в place-bucket; предложения с пустой целью/self-связи/дубли мест; леммы (Федя→фед и т.п.); спринт: панель SprintPanel смонтирована ОДИН раз в острове книги (page.tsx) и открывается по событию wv-sprint-open (addEventListener+cleanup); кнопки-триггеры всегда видимы: SprintTriggerButton в тулбаре ChapterEditor (data-sprint-open, data-sprint-trigger-attr=chapter-editor), в тулбаре вкладки chapters (page.tsx, data-sprint-trigger=chapters), в профиле ссылка «Начать спринт» (data-sprint-start-profile=1 → /book/<last>?tab=chapters&sprint=1; SprintAutoOpen диспатчит событие через rAF после монтирования); i18n sprintStartProfile; потеря кнопки при переписях тулбара (№114/№118) — восстановлено; №125 полиш: постоянная тонкая книжная шапка над контентом ВСЕХ вкладок (data-book-header: название книги + счётчик слов + SprintTriggerButton data-sprint-trigger="book-header"); триггеры в тулбаре редактора/глав остаются; модель Book += updatedAt (default now()) + MIGRATIONS ALTER TABLE Book ADD COLUMN updatedAt + UPDATE Book SET updatedAt=createdAt; saveChapter/finishSprint обновляют Book.updatedAt; getBooks() → orderBy updatedAt desc (профиль → последняя рабочая книга); SprintAutoOpen после диспатча снимает ?sprint из URL через router.replace (сохраняя tab/ch, rAF, без setState)',
    ],
  },

  {
    version: '1.7.3',
    date: '12.12.2026',
    ru: [
      'Справочник функций: базовые и Pro-возможности с короткими описаниями; переход к покупке из справочника',
      'Обучение ведёт по нужным разделам; временная демо-книга показывает главы и редактор и удаляется после обучения; кнопки обучения на главной и в Помощи; прерванное обучение не оставляет демо-книгу; пустая библиотека встречает карточкой быстрого старта; статус плана виден в сайдбаре',
      'Локальный анализ текста без ИИ: подсветка сущностей в редакторе, кандидаты и счётчики упоминаний; предложения по обновлению карточки персонажа — в Pro',
      'Панель анализа текста сворачивается и запоминает состояние; предложения показывают персонажа/поле/значение и кнопки Принять/Отклонить',
      'Разделённый экран: две сцены, сцена и заметка или карточка персонажа рядом; ширина панелей регулируется перетаскиванием и запоминается для каждой книги; на узких окнах — табы',
    ],
    en: [
      'Features guide: base and Pro capabilities with short descriptions; jump to the purchase right from the guide',
      'The tour walks you through the right sections; a temporary demo book shows chapters and the editor and is deleted after the tour; tour buttons on the home page and in Help; an interrupted tour leaves no demo book behind; an empty library greets you with a quick-start card; the plan status is visible in the sidebar',
      'Local text analysis without AI: entity highlighting in the editor, candidates and mention counters; card update suggestions are part of Pro',
      'The text analysis panel collapses and remembers its state; suggestions show character/field/value and Accept/Dismiss buttons',
      'Split view: two scenes, a scene with a note or a character card side by side; pane width adjusts by dragging and is remembered per book; narrow windows switch to tabs',
    ],
    internal: [
      'seed самодостаточен (35 таблиц, make-seed + db push); оверлей подсветки backdrop+scroll-sync; чистки мёртвых экспортов; тур: один экземпляр в layout (событие wv-onb-start, синхронный флаг wv-onb-active, pathname-сравнение+grace для отмены чужой навигации, self-heal демо-книги через getBookExists, sweep на главной и в layout, retry rAF до 2 с и fallback-подсказка onbNavHint); геометрия тура: реестр целей с fallback и scrollIntoView, кламп подсветки/карточки (onboardingGeometry), запрет перекрытий, точные таргеты textarea/экспорт/секции (data-chapter-row, data-lic-section, data-features-base/pro); демо-книга wv-onb-demo; autoOpen главы по ?ch=; fixes #107 self-cancel; splitHere в списках и точное размещение кнопки в тулбаре вкладки — дефер 1.7.4; админ v2 и почта RuSender — серверный деплой 6fd6eff, в пользовательский changelog не входят',
    ],
  },
  {
    version: '1.7.2',
    date: '10.12.2026',
    ru: [
      'Новые установки гарантированно создаются с пустой библиотекой: база-заготовка пересоздаётся при каждой сборке и проверяется на отсутствие данных',
      'Отсутствующая книга показывает понятную страницу с возвратом в библиотеку вместо технической 404',
    ],
    en: [
      'Fresh installations are guaranteed to start with an empty library: the template database is recreated on every build and checked to contain no data',
      'A missing book shows a friendly page with a way back to the library instead of a technical 404',
    ],
    internal: [
      'make-seed.mjs в пайплайне; not-found сегмент книги; дефект 404 книги без глав не воспроизводился — формулировка исправлена',
    ],
  },
  {
    version: '1.7.1',
    date: '08.12.2026',
    ru: [
      'Открыта покупка премиума: кнопки оплаты, триала и поле промокода доступны в кабинете релизной сборки; промокоды дают скидку до 100% включая бесплатную активацию',
    ],
    en: [
      'Premium purchase is open: payment, trial buttons and the promo code field are available in the cabinet of the release build; promo codes give discounts up to 100% including free activation',
    ],
    internal: [
      'Продакшен-дефолты NEXT_PUBLIC_LICENSE_API_URL/PAYMENTS_ENABLED в .env.production; dev-переменные изолированы в .env.development.local',
    ],
  },
  {
    version: '1.7.0',
    date: '08.12.2026',
    ru: [
      'Премьера премиум-системы: триал 14 дней с промо-ценой 1490₽, пожизненная лицензия 1890₽',
      'Доска связей: зум колесом мыши (0.35–2.5×), панорама перетаскиванием, кнопки «+/−/вписать», масштабируемая точечная сетка и темизированная поверхность (бумажная в светлой теме, тёмная в тёмной), закреплённый служебный UI вне трансформации',
      'Экспорт и импорт FB2: родные сноски формата (body name="notes"), иллюстрации и обложка двоичными блоками, акты частями книги, сцены подзаголовками на своих местах; импорт глав, актов и сносок из .fb2 в текущую книгу',
      'Генеалогическое древо персонажей (премиум): режим «Древо» в реестре персонажей с автоматической раскладкой по поколениям; степень родства задаёт вертикальное расстояние предковых связей, братья и супруги размещаются в одном поколении; циклы родства обнаруживаются и подсвечиваются предупреждением с временным скрытием длинного ребра',
      'Цели письма (премиум): дневные, недельные и месячные цели по словам, символам или главам (глава засчитывается при 15000+ символах); прогресс накапливается только добавленным текстом — удаления не вычитают; тепловая карта активности за 26 недель, плитки прогресса и стопка тостов при выполнении целей',
      'Панель форматирования в редакторе сцен: жирный, курсив, упоминания, события, сноски, языковые зоны, подсветки и выравнивания прямо в карточке сцены на общих функциях lib/texttools; кнопка сцены исключена осознанно — вложенность сцен запрещена',
      'Матрица иллюстраций: коллекция в карточке сцены базовая, постановка в текст сцены премиум',
      'Шаблоны сюжета (премиум): четыре структуры — трёхактная, путь героя, детектив и история любви — одной кнопкой создают линию с готовыми битами по порядку; существующие линии не затрагиваются, повторное применение даёт имя с суффиксом «(2)»',
      'Списочный режим сюжета: сетка битов с переносом по рядам и перетаскиванием для перестановки порядка вместо обрезавшейся SVG-полосы; оверлеи всех секционных диалогов выведены через порталы, поэтому окна больше не зависят от анимаций вкладок',
      'Панель повторов в редакторе главы: повторяющиеся слова и формы в окнах 100 и 35 слов, диалогольные глаголы по леммам, одинаковые начала предложений подряд и смежные дубли с кнопкой удаления; встроенные офлайн-пакеты синонимов и замен для частых слов',
      'Настраиваемые поля персонажей (премиум): собственные поля проекта с типами «текст», «заметка» и «число», управление списком полей из досье и реестра, складные группы досье с перестановкой секций и сохранением порядка на книгу',
      'Карта мира (премиум): гексагональный рельеф с восемью биомами и процедурной основой по зерну, кисть рельефа, регионы-полигоны, метки с привязкой к местам книги, дороги, слои, полноэкранный режим с панелями управления и экспорт PNG по имени книги',
      'Слияние и разделение сцен: несколько сцен главы объединяются в одну с сохранением порядка и всех маркеров, большая сцена делится кликом по тексту на две части; заметки доски идей можно собрать в сцену выбранной главы; операции создают снимок для отката и не накручивают цели',
      'Админский промокод для тестов и разработки: без срока и лимита, постоянная активация',
    ],
    internal: [
      'Личный кабинет с управлением устройствами и кодами активации',
      'Двухступенчатые флаги: LICENSE_NET (видимость премиума) и PAYMENTS_ENABLED (кнопка оплаты), переключение без правок кода',
      'Админ-тумблер «Вид: Премиум / Обычный» для контроля отображения после обновлений',
      'Офлайн-политика heartbeat: раз в 7 дней + при появлении сети, отсутствие связи не отключает оплаченный премиум',
      'Оплата премиума через ЮKassa: чек 54-ФЗ, возврат 14 дней, ключ в кабинете',
      'Промокоды на скидку до 100%: создание в админке, применение при оплате, бесплатная активация по промокоду без платежа',
      'Серверные гейты облачного резерва (cloudPremiumOk), чистка маркеров погибших сцен, двухступенчатые флаги лицензионного контура',
      'A personal cabinet with device and activation-code management',
      'Two-step build flags: LICENSE_NET (premium visibility) and PAYMENTS_ENABLED (payment button), switched without code changes',
      'Admin toggle "View: Premium / Regular" to control what users see after updates',
      'Offline heartbeat policy: once every 7 days and whenever the network returns; lost connectivity never disables a paid premium',
      'Premium payments via YooKassa: 54-FZ receipt, 14-day refund, key in the cabinet',
      'Discount promo codes up to 100%: created in the admin panel, applied at checkout, free activation by promo code without a payment',
      'Server side gates for cloud backup (cloudPremiumOk), marker sweeps for dead scenes, two-step license-contour flags',
    ],
    en: [
      'Premium system premiere: a 14-day trial with a promo price of 1490₽, a lifetime license for 1890₽',
      'Character board: mouse-wheel zoom (0.35–2.5×), drag panning, +/−/fit buttons, a scalable dot grid and a themed surface (paper in light theme, dark in dark theme), pinned service UI outside the transform',
      'FB2 export and import: native format footnotes (body name="notes"), illustrations and cover as binary blocks, acts as book parts, scenes as subtitles in place; import of chapters, acts and footnotes from .fb2 into the current book',
      'Character family tree (premium): a "Tree" mode in the characters registry with automatic generation layout; the kinship degree sets the vertical distance of ancestor links, siblings and spouses share a generation; kinship cycles are detected and highlighted with a warning that temporarily hides the long edge',
      'Writing goals (premium): daily, weekly and monthly targets in words, characters or chapters (a chapter counts at 15000+ characters); progress accumulates from added text only — deletions do not subtract; a 26-week activity heatmap, progress tiles and a toast stack on goal completion',
      'A formatting toolbar in the scene editor: bold, italic, mentions, events, footnotes, language zones, highlights and alignment right in the scene card, built on the shared lib/texttools functions; the scene button is deliberately excluded since scene nesting is forbidden',
      'Illustration matrix: the scene-card collection is a base feature, placing it into the scene text is premium',
      'Plot templates (premium): four structures — three-act, the hero\'s journey, detective and love story — create a line with ready-made beats in order with one click; existing lines stay untouched, and applying the same template again yields a name with a "(2)" suffix',
      'Plot list mode: a beat grid with row wrapping and drag-to-reorder instead of the clipped SVG strip; all section dialog overlays are portaled, so windows no longer depend on tab animations',
      'A repeats panel in the chapter editor: repeated words and forms in 100- and 35-word windows, dialogue verbs by lemma, consecutive identical sentence openings and adjacent duplicates with a remove button; built-in offline synonym and replacement packs for frequent words',
      'Custom character fields (premium): project-owned fields of text, note and number types, field list management from the dossier and the registry, collapsible dossier groups with section reordering saved per book',
      'World map (premium): hex terrain with eight biomes and a seeded procedural base, terrain brush, polygon regions, labels linked to the book places, roads, layers, fullscreen mode with control panels and PNG export named after the book',
      'Scene merge and split: several scenes of a chapter merge into one preserving order and all markers, a large scene splits into two parts at a click in the text; idea-board notes can be gathered into a scene of a chosen chapter; operations create a snapshot for undo and do not inflate goals',
      'Admin promo code for testing and development: no expiry, no usage limit, permanent activation',
    ],
  },
  {
    version: '1.6.11',
    date: '03.11.2026',
    ru: [
      'Иллюстрации сцен (премиум): блок «Иллюстрации» в карточке сцены с загрузкой, подписью, выравниванием и шириной; премиум-кнопка с иконкой картинки на панели редактора вставляет маркер [img:id] в курсор; предпросмотр и режим чтения рисуют фигуру с подписью и выбранным выравниванием',
      'Сноски: кнопка с верхним индексом ставит маркер после выделенного слова или фразы и сразу открывает окошко текста; автонумерация по порядку маркеров в главе, список сносок в конце предпросмотра и чтения; экспорт DOCX получает настоящие сноски Word со сквозной нумерацией',
      'Окошко текста сноски центрировано по экрану и не требует прокрутки при нескольких открытых главах; осиротевшие сноски вычищаются при сохранении главы, удаление сноски убирает маркер из текста',
    ],
    en: [
      'Scene illustrations (premium): an "Illustrations" block in the scene card with upload, caption, alignment and width; the premium image button in the editor toolbar inserts an [img:id] marker at the cursor; preview and reading mode render a figure with caption and chosen alignment',
      'Footnotes: the superscript button places the marker after the selected word or phrase and immediately opens the text window; numbering follows marker order in the chapter, a numbered list appears at the end of preview and reading; DOCX export gets real Word footnotes with document-wide numbering',
      'The footnote text window is centered on screen and needs no scrolling with several chapters open; orphaned footnotes are swept on chapter save, deleting a footnote removes its marker from the text',
    ],
  },
  {
    version: '1.6.10',
    date: '27.10.2026',
    ru: [
      'Облачный резерв : секция «Облачный резерв» в настройках одной кнопкой находит установленные клиенты — Яндекс Диск, Dropbox, OneDrive, Google Drive — по стандартным папкам и маркерным файлам; выгрузка пакует книгу в .wvproj и кладёт в папку клиента (latest.wvproj плюс последние пять версионных копий); нестандартные папки добавляются вручную; на паспорте книги — галочка включения в резерв и кнопка «Выгрузить сейчас» со статусом',
      'Иллюстрации сцен : блок «Иллюстрации сцены» в карточке сцены — загрузка с подписью, выравниванием и шириной; премиум-кнопка панели редактора вставляет метку [img:…] в курсор через диалог с миниатюрами сцен главы; предпросмотр и режим чтения рисуют иллюстрацию с подписью и выравниванием',
      'Безопасность иллюстраций: удаление изображения вычищает его метки из текста глав, удаление сцены каскадно уносит её изображения; картинки ресайзятся на клиенте до сохранения, чтобы база не раздувалась',
    ],
    en: [
      'Cloud backup : the "Cloud backup" section in settings detects installed sync clients — Yandex Disk, Dropbox, OneDrive, Google Drive — with one button by their default folders and marker files; an upload packs the book into .wvproj and places it into the client folder (latest.wvproj plus the last five versioned copies); custom folders are added manually; the passport carries an include-checkbox and an "Upload now" button with status',
      'Scene illustrations : the "Scene illustrations" block in the scene card — upload with caption, alignment and width; the premium toolbar button inserts an [img:…] marker at the cursor via a dialog with scene thumbnails; preview and reading mode render the illustration with its caption and alignment',
      'Illustration safety: deleting an image sweeps its markers from chapter texts, deleting a scene cascades its images; pictures are resized client-side before storage so the database stays lean',
    ],
  },
  {
    version: '1.6.9',
    date: '25.10.2026',
    ru: [
      'Главная: кнопка «Новая книга» теперь есть и в виде «Плитки» — в строке сортировки и видов рядом с переключателями; плюс-слот полки и окно создания с предпросмотром корешка и обложки сохранены',
      'Экспорт DOCX: восстановлены параграфы титульного блока (название стилем Title, аннотация и синопсис), потерявшиеся за комментариями-плейсхолдерами, — четыре галочки паспорта снова работают',
    ],
    en: [
      'Home page: the "New book" button now works in the tiles view too — it sits in the sort/view row next to the toggles; the shelf plus slot and the creation window with spine/cover preview stay as they were',
      'DOCX export: the title-block paragraphs (Title-styled book title, annotation and synopsis) lost behind placeholder comments are restored — the four passport checkboxes work again',
    ],
  },
  {
    version: '1.6.8',
    date: '23.10.2026',
    ru: [
      'Резервные снимки книги: каждая книга держит бэклог последних 10 состояний — снимок создаётся при сохранении главы (не чаще раза в 10 минут), перед удалением главы и вручную кнопкой «Снимок сейчас»',
      'Восстановление из снимка: кнопка «Снимки книги» в шапке раздела «Главы» открывает список с датами и метками; восстановление возвращает главы, их порядок, акты и структуру книги, пересинхронизируя сцены, упоминания и события; восстановление не расходует текущий бэклог',
      'Предпросмотр, режим чтения и все экспорты снова чисто снимают служебные метки: парсер меток переписан на посимвольный сканер без регулярных выражений, нечувствительный к повреждениям шаблонов, групп захвата и перемешанным веткам',
    ],
    en: [
      'Book backup snapshots: every book keeps its own backlog of the last 10 states — a snapshot is created on chapter save (at most once per 10 minutes), before a chapter delete and manually via "Snapshot now"',
      'Snapshot restore: the "Book snapshots" button in the chapters header opens the list with dates and labels; restoring brings back chapters, their order, acts and the book structure with scenes, mentions and events re-synced; restoring never spends the current backlog',
      'Preview, reading mode and all exports strip service markers cleanly again: the marker parser is rewritten as a character-by-character scanner without regular expressions, immune to pattern damage, capture-group drift and shuffled branches',  
    ],
  },
  {
    version: '1.6.7',
    date: '22.10.2026',
    ru: [
      'Состав серии (премиум): души персонажей на уровне цикла — кнопка «Из состава серии…» в разделе персонажей вводит героя в книгу серии одним кликом с копией досье и портрета; чип «также в: …» на карточках альбома и доски; блок «В серии» в досье с воплощениями по книгам, звездой канона и отвязкой; правки дубля в одной книге не затрагивают остальные',
      'Панель зон языка: кнопка словарной зоны с иконкой языков ставит и снимает общую зону [lng]…[/lng] одним нажатием, премиальная кнопка с земным шаром открывает меню выбора словаря для выделенной зоны или зоны под курсором, чип слева показывает текущий язык реплики; кнопка одиночного слова ушла из панели — маркер [~ключ] по-прежнему работает в тексте и копируется чипом с карточки словаря',
      'Паспорт книги: указатель серии держит выбранное значение сразу после выбора и больше не прыгает в «вне серии», пока сохранение догоняет интерфейс',
      'Рейка сайдбара стала минимальной: логотип, кнопка «Домой» и нижние профиль/настройки/помощь вместо аватарок книг с буквами; на главной строка сортировки собрана в компактный блок справа, текст селекта виден целиком',
    ],
    en: [
      'Series cast (premium): character souls at the cycle level — the "From the series cast…" button in the characters section brings a hero into a series book in one click with a copy of the dossier and portrait; "also in: …" chips on album and board cards; an "In the series" block in the dossier lists the incarnations across cycle books with the canon star and unlink; editing a double in one book never touches the others',
      'Language zone toolbar: the dictionary-zone button with the languages icon sets and removes the common zone [lng]…[/lng] in one press, the premium globe button opens a dictionary-pick menu for the selected zone or the zone under the cursor, and a chip on the left shows the current language of the line; the single-word button left the toolbar — the [~key] marker still works in text and copies from the dictionary card chip',
      'Book passport: the series picker keeps the chosen value immediately after selection and no longer jumps to "no series" while the save round-trip catches up with the interface',
      'The sidebar rail is minimal now: logo, the Home button and the bottom profile/settings/help instead of letter avatars of books; on the home page the sort row is a compact block on the right with the select text fully visible',
    ],
  },
  {
    version: '1.6.6',
    date: '19.10.2026',
    ru: [
      'Мульти-словарь (премиум): группы словарей с именами и цветами в разделе Словарь, именованные языковые зоны [lang:slug]…[/lang] с подстановкой только по своей группе; десять цветов палитры выбираются образцами, переименование группы переписывает маркеры по главам, удаление возвращает записи в общий словарь',
      'Лечение линтера и разделитель сцен: служебные маркеры маскируются пробелами той же длины — пунктуация и грамматика больше не видят швов [sc:] и внутренностей меток, офсеты ошибок остаются точными; курсив ужесточён и больше не ест разделитель `***`, который теперь превращается в центрированный `* * *` в предпросмотре, чтении и DOCX',
      'Экспорт в Markdown: третья точка выгрузки рукописи — файл .md с YAML front matter по галочкам паспорта, актами `#`, главами `##`, живым форматированием и подстановкой словаря; кнопка на паспорте книги и в разделе Глав рядом с DOCX',
      'Оглавление справки разложено по девяти тематическим группам с капительными заголовками и волосяными разделителями; групповые заголовки стоят и внутри потока статей, а статьи о мульти-словаре, экспорте в Markdown и чистых счётчиках профиля приведены к текущему поведению',
    ],
    en: [
      'Multi-dictionary (premium): dictionary groups with names and colors in the Dictionary section, named language zones [lang:slug]…[/lang] substituting only from their own group; ten palette colors picked by swatches, renaming a group rewrites the markers across chapters, deleting returns entries to the common dictionary',
      'Linter fix and scene separator: service markers are masked with spaces of the same length — punctuation and grammar no longer see [sc:] seams or marker internals, error offsets stay exact; italics tightened so they no longer consume `***`, which now renders as a centered `* * *` in preview, reading mode and DOCX',
      'Markdown export: a third manuscript output — a .md file with YAML front matter following the passport checkboxes, acts as `#`, chapters as `##`, live formatting and dictionary substitution; a button on the book passport and in the Chapters section next to DOCX',
      'The help contents is divided into nine thematic groups with caps headings and hairline dividers; group headings also stand inside the article flow, and the multi-dictionary, Markdown export and profile articles are updated to current behavior',
    ],
  },
  {
    version: '1.6.5',
    date: '15.10.2026',
    ru: [
      'Профиль автора: страница «Профиль» с именем, псевдонимами и жанрами, планом подписки со статусом «В разработке» и панелью активности с чистыми счётчиками — слова, книги, серии, персонажи, события и сцены; вход из настроек и сайдбара',
      'Имя автора на паспорте книги: крупная витрина выбранного имени сверху, выбор из настоящего имени и псевдонимов профиля внизу и четвёртая галочка экспорта DOCX — курсивная строка автора на титуле',
      'Справка стала журналом: липкое оглавление слева с подсветкой читаемой статьи, серифные заголовки и волосяные разделители справа; все статьи обоих языков попадают в навигацию автоматически',
    ],
    en: [
      'Author profile: a "Profile" page with name, pen names and genres, a subscription plan marked "In development" and an activity panel of pure counters — words, books, series, characters, events and scenes; entries from Settings and the sidebar',
      'Author name on the book passport: a large showcase of the chosen name on top, a pick from the profile real name and pen names below, and a fourth DOCX export checkbox — an italic author line on the title page',
      'The help is now a magazine: a sticky contents on the left highlights the article you are reading, serif headings and hairline dividers on the right; every article in both languages enters the navigation automatically',
    ],
  },
  {
    version: '1.6.4',
    date: '14.10.2026',
    ru: [
      'Раздел персонажей стал альбомом полароидных карточек: наклон и смещение как у фотографий на столе, поиск, дубликат и удаление прямо с карточки',
      'Режим «Доска»: пробковая доска со снимками на кнопках-пинах, цветными нитями от кнопки к кнопке и легендой отношений; карточки перетаскиваются с запоминанием раскладки, доска растягивается за ручку, а режим «Связать персонажей» протягивает новую нить в два клика через диалог типа связи',
      'Карточка персонажа открывается полноэкранным досье: липкая шапка с сохранением, вкладки, пунктирные поля демографии, деталей личности и внешности; портрет сбоку со стоковой заглушкой по полу, создание сразу приводит на страницу нового героя',
      'Связи стали симметричными: одна запись видна обоим персонажам в списках и облаках отношений; односторонние связи помечены стрелками',
      'Сюжет получил режим «Холст»: карточки битов с названием, описанием, участниками и главой перетаскиваются по пунктирному полотну, связи тянутся от точек на четырёх сторонах карточки, двойной клик создаёт бит, а биты без линии собираются в группу «Биты вне линий» в списке',
    ],
    en: [
      'The characters section is now an album of polaroid cards: tilt and offset like photos on a desk, search, duplicate and delete right from the card',
      'A "Board" view: a cork board with photos on push-pins, colored threads from pin to pin and a relationship legend; cards drag with a remembered layout, the board stretches by its handle, and a "Connect characters" mode draws a new thread in two clicks through a bond-type dialog',
      'The character card opens as a fullscreen dossier: a sticky header with save, tabs, dotted fields for demographics, personality details and appearance; a side portrait with a gender-based stock placeholder, and creation lands straight on the new character page',
      'Relationships are now symmetric: a single record is visible to both characters in lists and relation clouds; one-way bonds are marked with arrows',
      'The plot gains a "Canvas" mode: beat cards with title, description, participants and chapter drag across a dotted canvas, links stretch from dots on four card sides, a double-click creates a beat, and line-less beats gather in a "Beats outside lines" group in the list view',
    ],
  },
    {
    version: '1.6.3',
    date: '13.10.2026',
    ru: [
      'Окно «Что нового» снова открывается при обновлении и не теряется между запусками десктопа с разными портами',
      'В паспорте книги серию можно создать на месте, не возвращаясь к окну создания',
      'В «О программе» имя разработчика стало ссылкой на сайт',
      'Корешки на полке стали стройнее: ширина растёт по корню из объёма, толстые тома больше не выглядят энциклопедиями',
      'Метаданные экспорта DOCX стали тремя независимыми галочками — название, аннотация, синопсис — по умолчанию выключенными',
      'Проект переносится одним файлом: «Скачать .wvproj» в паспорте книги и «Импорт .wvproj» на главной — архив со всеми главами, персонажами, таймлайном и словарём возвращается копией книги без коллизий; эта же основа послужит будущей облачной синхронизации',
      'Раздел персонажей стал альбомом полароидных карточек: наклон и смещение как у фотографий на столе, поиск, дубликат и удаление прямо с карточки',
      'Режим «Доска»: пробковая доска со снимками на кнопках-пинах, цветными нитями от кнопки к кнопке и легендой отношений; карточки перетаскиваются мышью с запоминанием раскладки, высоту доски можно растянуть за ручку, двойной клик по ручке возвращает авто-высоту',
      'Карточка персонажа открывается полноэкранным досье: липкая шапка с сохранением, вкладки, пунктирные поля демографии, деталей личности и внешности; портрет сбоку со стоковой заглушкой по полу, а создание сразу приводит на страницу нового героя',  
    ],
    en: [
      'The "What’s new" window opens again on upgrades and no longer gets lost between desktop launches on different ports',
      'A series can now be created right in the book passport, without returning to the creation window',
      'The developer name in "About" is now a clickable link to the site',
      'Shelf spines are slimmer: width grows by the square root of volume, so hefty volumes no longer look like encyclopedias',
      'DOCX export metadata is now three independent checkboxes — title, annotation, synopsis — all off by default',
      'A project travels in a single file: "Download .wvproj" in the book passport and "Import .wvproj" on the home page — the archive with all chapters, characters, timeline and dictionary returns as a collision-free book copy; the same foundation will power future cloud sync',
      'The characters section is now an album of polaroid cards: tilt and offset like photos on a desk, search, duplicate and delete right from the card',
      'A "Board" view: a cork board with photos on push-pins, colored threads from pin to pin and a relationship legend; cards drag with the mouse and remember their layout, the board stretches by its bottom handle, and a double-click on the handle resets to auto height',
      'The character card opens as a fullscreen dossier: a sticky header with save, tabs, dotted fields for demographics, personality details and appearance; a side portrait with a gender-based stock placeholder, and creation lands straight on the new character page',
    ],
  },
  {
    version: '1.6.2',
    date: '11.10.2026',
    ru: [
      'События создаются сами: метка [#Название] при сохранении главы добавляет событие в таймлайн, если его ещё нет, — по тому же принципу, по которому границы сцен создают сцены',
      'Метки событий и названия хранятся по-человечески, с пробелами; старые подчёркивания исправлены автоматически, снятие зоны в редакторе вычищает их из текста',
      'Таймлайн стал синопсисом: карточка события показывает дату, название, тег, авторское описание, главу и участников чипами; запасной текст главы приходит без сырых маркеров',
      'Редактор стабилен на циклах «обернуть / снять зону события»: выделение восстанавливается точно, автосохранение не зависает',
    ],
    en: [
      'Events create themselves: a [#Name] mark adds the event to the timeline on chapter save when it does not exist yet — the same way scene boundaries create scenes',
      'Event marks and names are stored human-readably, with spaces; legacy underscores are fixed automatically, and unwrapping a zone in the editor cleans them from the text',
      'The timeline reads as a synopsis: an event card shows the date, name, tag, author description, chapter and participants as chips; the fallback chapter sentence arrives without raw markup',
      'The editor stays stable across wrap/unwrap event-zone cycles: the selection restores precisely and autosave never hangs',
    ],
  },
  {
    version: '1.6.1',
    date: '10.10.2026',
    ru: [
      'Словарь полностью переработан: видимые ошибки при пустых полях, мгновенный поиск, счётчики использований маркеров [~ключ] по главам и инлайн-редактирование без модалок',
      'Языковые зоны: выделите речь в [lng]…[/lng] — в предпросмотре, чтении и экспорте слова внутри автоматически заменяются на термины словаря с сохранением регистра',
      'Подготовлена основа премиум-функции: группы словарей с именованными зонами ([lang:эльфийский]…[/lang]) для нескольких языков в одной книге',
    ],
    en: [
      'Dictionary fully reworked: visible errors on empty fields, instant search, usage counters of [~key] marks across chapters, and inline editing without modals',
      'Language zones: wrap speech in [lng]…[/lng] — in preview, reading and export, the words inside automatically become dictionary terms with case preserved',
      'Foundation for a premium feature laid: dictionary groups with named zones ([lang:Elvish]…[/lang]) for several languages in one book',
    ],
  }, 
  {
    version: '1.6.0',
    date: '09.10.2026',
    ru: [
      'Выбор языка при первом запуске: полноэкранный гейт с двумя плитками до интерфейса; выбор запоминается и меняется в настройках',
      'Анимированный экран запуска: логотип, «печатающееся» имя и чернильная роспись с пульсом ожидания вместо технической заглушки',
      'Книжная полка на «Моих книгах»: корешки с толщиной по объёму, цветом по палитре или статусу, значком статуса и орнаментом стиля; виды и сортировка; окно создания книги с живым предпросмотром, жанрами, серией (существующей или новой) и палитрой цветов',
      'Доска идей на главной: липкие заметки с созданием через попап, восемью цветами бумаги, авто-высотой по тексту, булавками и перетаскиванием',
      'Нижняя панель разделов книги и автосворачивание сайдбара в рейку при уходе с паспорта книги (отключается в настройках)',
      'Настройки в едином стиле: группы строк с подсказками; выпадающие списки шрифтов показывают каждый шрифт его собственным начертанием',
      'Надёжность обновлений: приложение само достраивает схему базы при старте — новые поля книг и таблица заметок появляются на любых старых базах без ручных действий',
    ],
    en: [
      'Language choice on first launch: a fullscreen gate with two tiles before the interface; the choice is remembered and changeable in settings',
      'Animated startup screen: logo, a "typing" name and an ink signature with a waiting pulse instead of the technical placeholder',
      'Book shelf on "My Books": spines with volume-based thickness, palette or status color, status icon and style ornament; views and sorting; the creation window with live preview, genres, series (existing or new) and a color palette',
      'Idea board on the home page: sticky notes created via a popup, eight paper colors, auto-height by text, pins and dragging',
      'Bottom section bar on book pages and sidebar auto-collapse to the rail when leaving the book passport (disableable in settings)',
      'Settings in a unified style: grouped rows with hints; font dropdowns render every font in its own typeface',
      'Update reliability: the app extends the database schema on startup — new book columns and the notes table appear on any old database without manual steps',
    ],
  },
  {
    version: '1.5.5',
    date: '07.10.2026',
    ru: [
      'Сворачивание сайдбара в рейку 60 px: кнопка-стрелка, аватарки книг с тултипами, иконки настроек и помощи; состояние запоминается, рабочая область расширяется синхронно с шириной полотна страницы',
      'Динамические мозаичные сетки в «Локациях», «Мире» и «Персонажах»: карточки естественной высоты, две колонки, три при свёрнутой панели и одна на узких окнах; в карточке локации изображение стало одиночным',
      'Док справок справа от редактора: клик по имени или метке события в предпросмотре закрепляет карточку; у персонажа редактируемые описание, решения и арка с автосохранением, у события дата и описание',
      'Карточки дока переставляются перетаскиванием за ручку, закрываются крестиком и ведут в свой раздел; zen-режим док скрывает',
    ],
    en: [
      'Sidebar collapses to a 60 px rail: arrow toggle, book avatars with tooltips, settings and help icons; the state is remembered and the working area grows together with the page canvas width',
      'Dynamic masonry grids in Locations, World and Characters: natural-height cards, two columns, three with the collapsed panel and one on narrow windows; the location card now shows a single image',
      'Reference dock to the right of the editor: clicking a name or an event mark in the preview pins a card; characters offer editable description, decisions and arc with autosave, events show date and description',
      'Dock cards reorder by dragging their grip handle, close with the cross and link to their section; zen mode hides the dock',
    ],
  },
  {
    version: '1.5.4',
    date: '06.10.2026',
    ru: [
      'Надёжность запуска: увеличен запас ожидания локального сервера после обновления — приложение доживает холодный старт и антивирусное сканирование первого запуска вместо экрана ошибки',
      'Грамматический слой линтера: повторы слов подряд («решил решил»), разрывы слитных форм пробелом («по чувствовал») и дефисом («по-смотреть», «об-катать») с автоправкой; словарь и пунктуационная панель работают как прежде',
      'Карточка персонажа стала вкладочной: Анкета, Связи, Упоминания (компактные строки с заметками состояния и постраничным показом), Сцены и присутствие, Облако связей — высота страницы больше не растёт от объёма книги',
      'Облако связей персонажа: звезда вокруг героя с подписями на линиях (заметка отношения, тип связи, вес ×N), перетаскивание узлов мышью с запоминанием раскладки и кнопкой сброса, клик по узлу открывает карточку соседа',
    ],
    en: [
      'Startup reliability: the wait budget for the local server after an update is increased — the app survives cold start and first-run antivirus scanning instead of showing the failure screen',
      'Grammar layer of the linter: back-to-back word repeats ("решил решил"), split joined forms with a space ("по чувствовал") and with a hyphen ("по-смотреть", "об-катать"), all with auto-fix; the dictionary and the punctuation panel work as before',
      'The character card is now tabbed: Profile, Relations, Mentions (compact rows with state notes and paged display), Scenes & presence, Relations cloud — page height no longer grows with the book',
      'Per-character relations cloud: a star around the hero with labels on the lines (relation note, connection type, weight ×N), mouse-draggable nodes with a remembered layout and a reset button, clicking a node opens that character card',
    ],
  },
  {
    version: '1.5.3',
    date: '05.10.2026',
    ru: [
      'Типографское тире: двойной дефис -- в тексте глав и сцен заменяется в предпросмотре, режиме чтения и DOCX на тире из настроек (– среднее или — длинное); одиночный дефис остаётся собой',
      'Поглавный экспорт: кнопка в панели редактора сохраняет DOCX только текущей главы (название + текст), имя файла берётся из заголовка главы',
      'Статистика книги: раскрывающийся блок на паспорте — главы, сцены, слова, знаки, авторские листы и книжные страницы со сносками о стандартах, а также счётчики персонажей, локаций и записей о мире',
      'Версия приложения продублирована внизу сайдбара: установленный релиз виден без открытия настроек',
    ],
    en: [
      'Typographic dash: a double hyphen -- in chapter and scene text is replaced in preview, reading mode and DOCX with the dash chosen in settings (– en dash or — em dash); a single hyphen stays a hyphen',
      'Per-chapter export: a toolbar button in the editor saves a DOCX of the current chapter only (title + text), named after the chapter heading',
      'Book statistics: a collapsible block on the passport — chapters, scenes, words, characters, author sheets and book pages with footnotes about the standards, plus counts of characters, locations and world entries',
      'The app version is duplicated at the bottom of the sidebar: the installed release is visible without opening settings',
    ],
  },
  {
    version: '1.5.2',
    date: '02.10.2026',
    ru: [
      'Защита от несохранённых изменений: перед переходом между разделами, закрытием вкладки в веб-версии и закрытием окна в десктопной приложение спрашивает «Сохранить изменения?»; «Сохранить и перейти» сохраняет текст глав и отправляет грязные формы, затем переходит',
      'Кнопки маркеров стали тумблерами: повторное нажатие сцены, цвета или события на том же выделении снимает метки вместо наслоения; сцены не могут пересекаться — приложение предупреждает собственным диалогом «Предупреждение» вместо системного окна',
      'Вложенные подсветки разных цветов рисуются непрерывно: внутренний фрагмент своим цветом, внешний после него продолжается до своего закрытия',
      'Установщик стал мастером с выбором папки установки для новых установок; уже установленные копии обновляются на месте, удаление приложения не трогает книги',
    ],
    en: [
      'Unsaved-changes protection: before switching sections, closing a web tab or closing the desktop window the app asks "Save changes?"; "Save and continue" saves chapter text and submits dirty forms, then navigates',
      'Marker buttons became toggles: pressing scene, color or event again on the same selection removes the markers instead of stacking; scenes cannot overlap — the app warns with its own "Warning" dialog instead of a system box',
      'Nested highlights of different colors render continuously: the inner fragment glows in its color and the outer one resumes after it until its closing marker',
      'The installer is now a wizard with an installation folder choice for fresh installs; existing copies update in place, and uninstalling never touches books',
    ],
  },
  {
    version: '1.5.1',
    date: '02.10.2026',
    ru: [
      'Технический выпуск вместо отозванной 1.5.0: автообновление переведено на полные пакеты без дельт, кэш рендерера сбрасывается при смене версии — разделы книг после обновления больше не отдают 404',
      'Окно «Что нового» в десктопной версии хранит просмотренную версию в данных приложения, а не в localStorage, и показывается после обновления стабильно',
    ],
    en: [
      'Technical release replacing the withdrawn 1.5.0: auto-update switched to full packages without deltas, renderer cache resets on version change — book sections no longer 404 after an update',
      'The "What\'s new" window in the desktop build stores the seen version in app data instead of localStorage and reliably appears after updates',
    ],
  },
  {
    version: '1.5.0',
    date: '02.10.2026',
    ru: [
      'Сцены: парные метки [sc:]…[/sc] с явными началом и концом, вкладка «Сцены» рядом с «Сюжетом» с карточками: текст сцены редактируется синхронно с главой, чипы персонажей, переход к месту в тексте, полный предпросмотр как в редакторе',
      'Цветовые метки ключевых моментов [hl=N]…[/hl]: шесть цветов в редакторе и карточках сцен, подсветка в предпросмотре и режиме чтения, в экспорт метки не попадают',
      'Карточка персонажа: поштучные строки упоминаний с контекстом и полем состояния (заметки переживают правки глав), список сцен персонажа с переходом, тепловая карта с двумя статистиками — присутствие в главах и в сценах, построчно по всем главам',
      'Раздел «Мир»: режим «Облако» — облако тегов с размером и жирностью по числу записей и цветом из палитры, записки по клику на тег, модальное окно редактирования записи',
      'Сайдбар вернул брендовый блок: логотип в светлом круге, название и подзаголовок, подпись о локальном хранении внизу',
    ],
    en: [
      'Scenes: pair markers [sc:]…[/sc] with explicit start and end, a "Scenes" tab next to "Plot" with cards: scene text editable in sync with the chapter, character chips, jump to the place in text, the same rich preview as the editor',
      'Color highlights of key moments [hl=N]…[/hl]: six colors in the editor and scene cards, glow in preview and reading mode, stripped in export',
      'Character card: per-occurrence mention rows with context and a state note (notes survive chapter edits), the character\'s scene list with jumps, a two-stat heat map — presence in chapters and in scenes, row per chapter',
      'The World section gains a "Cloud" mode: a tag cloud sized and weighted by entry count and colored by the palette, notes on tag click, a modal window for entry editing',
      'The sidebar brand block is back: logo in a light circle, name and tagline, local-storage footnote at the bottom',
    ],
  },
  {
    version: '1.4.0',
    date: '28.09.2026',
    ru: [
      'Облако связей стало кластерным: острова-кластеры с пунктирными контурами и подписями, изоляция кластера кликом, легенда кластеров; палитры в настройках (тёплая, дальтоник-безопасная, моно-контрастная) перекрашивают облако и карту сюжета одинаково',
      'События стали якорями: метка [#…] ставится по выделению с авто-подчёркиваниями, неизвестное событие создаётся из редактора в один клик с пустыми датами и авто-главой, чипы глав в таймлайне открывают текст ровно на месте метки, приложение подсвечивает конфликты книжных дат и порядка глав',
      'Пунктуационный линтер в редакторе: список проблем с переходом и точечными или массовыми автоправками; стили кавычек (ёлочки, лапки, английские) в настройках и кнопка нормализации пар кавычек',
      'Экспорт DOCX по методике Word: каждый абзац автора — абзац документа с интервалом после 8 пт; подчёркивания меток событий в текст не попадают',
      'Режим чтения открывается полноэкранным, с закреплённой шапкой и загрузкой глав по требованию',
    ],
    en: [
      'The relationship cloud is now clustered: clustered islands with dashed hulls and labels, click-to-isolate, cluster legend; settings palettes (warm, color-blind safe, mono contrast) recolor the cloud and the story map consistently',
      'Events became anchors: the [#…] marker wraps a selection with auto-underscores, an unknown event is created from the editor in one click with empty dates and an auto-chapter, timeline chapter chips open the text exactly at the mark, and the app flags conflicts between book dates and chapter order',
      'Punctuation linter in the editor: an issue list with jump and single or bulk auto-fixes; quote styles (guillemets, laps, English) in settings with a pair-normalization button',
      'DOCX export follows the Word methodology: every author paragraph is a document paragraph with 8 pt after; underscores from event markers never reach the text',
      'Reading mode opens fullscreen with a pinned header and on-demand chapter loading',
    ],
  },
  {
    version: '1.3.5',
    date: '27.09.2026',
    ru: [
      'Технический перевыпуск отозванной 1.3.4: исправлен крах запуска приложения (дубликат объявления модуля в главном процессе); данные книг не затрагивались',
    ],
    en: [
      'Technical re-release of the withdrawn 1.3.4: fixed app launch crash (duplicate module declaration in the main process); book data was never affected',
    ],
  },
    {
    version: '1.3.4',
    date: '27.09.2026',
    ru: [
      'После обновления при первом запуске открывается окно «Что нового» со списком изменений с вашей прошлой версии; полная история обновлений — в «Настройки → О программе → Лог обновлений»',
      'Скачивание изображений: кнопка в полноэкранном просмотре любой картинки и рядом с обложкой на паспорте книги; файл сохраняется под именем сущности',
      'Проверка орфографии в редакторе: подчёркивания ошибок, варианты исправления по правому клику, «Добавить в словарь» с запоминанием между запусками',
      'Заметное ускорение на больших книгах: обложки один раз нормализуются, страницы и обновления не тянут лишний вес',
      'Справка обновлена целиком: все разделы версий 1.3.x в FAQ, включая словарь мира, сюжет с картой, заметки, группы книг и импорт',
    ],
    en: [
      'After an update, the first launch opens a "What\'s new" window listing changes since your previous version; the full update history lives in Settings → About → Changelog',
      'Image download: a button in the fullscreen view of any image and next to the cover on the book passport; the file is saved under the entity name',
      'Spell checking in the editor: misspell underlines, fix suggestions on right-click, "Add to dictionary" persisted across launches',
      'Noticeable speedup on large books: covers are normalized once, pages and refreshes no longer carry extra weight',
      'Help fully refreshed: all 1.3.x sections in the FAQ, including the world dictionary, plot map, notes, book groups and import',
    ],
  },
  {
    version: '1.3.3',
    date: '25.09.2026',
    ru: [
      'Словарь мира: пары «слово книги ↔ черновое слово», формы слов и метки [~ключ] кнопкой с иконкой языков; подстановка в предпросмотре, режиме чтения и экспорте DOCX с переносом регистра',
      'Сюжет: пересечения линий через общие биты («также в: …»), привязка существующих битов, карта с нитями персонажей и событий, панорама, зум и полный экран',
      'Кнопки меток [@…], [#…], [~…] стали переключателями: повторное нажатие снимает метку',
      'Безопасная миграция таблицы битов: обновление со старых версий больше не требует ручных действий и не теряет данные',
    ],
    en: [
      'World dictionary: "book word ↔ draft word" pairs, word forms, [~key] marker via the languages-icon button; substitution in preview, reading mode and DOCX export with case transfer',
      'Plot: line intersections via shared beats ("also in: …"), linking existing beats, map with character and event threads, pan, zoom and fullscreen',
      'The [@…], [#…], [~…] toolbar buttons are toggles: pressing again removes the marker',
      'Safe beats-table migration: updates from older versions no longer require manual steps and lose no data',
    ],
  },
  {
    version: '1.3.2',
    date: '25.09.2026',
    ru: ['Первая публикация словаря и пересечений сюжетных линий (заменена исправленной 1.3.3)'],
    en: ['First release of the dictionary and storyline intersections (superseded by 1.3.3)'],
  },
  {
    version: '1.3.1',
    date: '24.09.2026',
    ru: [
      'Заметки: рабочий журнал книги — типы, чекбокс «Готово», изображения; виды «список» и «доска» со свободным перетаскиванием карточек',
      'Сюжетные линии и биты со связями с главами и событиями таймлайна',
      'Три группы книг («Задумки», «В работе», «Архив») на главной и трёхуровневый сайдбар, архив серии одной кнопкой',
      'Импорт DOCX: новая книга с разбивкой на главы по H1/H2 и обложкой с первой страницы; дозагрузка глав в существующую книгу',
    ],
    en: [
      'Notes: the book working journal — types, a Done checkbox, images; list and board views with free card dragging',
      'Storylines and beats linked to chapters and timeline events',
      'Three book groups (Ideas, In progress, Archive) on the home page and a three-level sidebar, series archiving with one button',
      'DOCX import: a new book split by H1/H2 headings with the cover from the first page; appending chapters to an existing book',
    ],
  },
  {
    version: '1.3.0',
    date: '23.09.2026',
    ru: [
      'Режим чтения книги на весь экран с навигацией по главам и стрелками',
      'Счётчик слов и знаков выделения в редакторе',
      'Тумблер титульного блока в экспорте DOCX (настройка каждой книги)',
      'Сворачиваемые группы серий и блок «Без серии» на главной',
    ],
    en: [
      'Fullscreen reading mode with chapter navigation and arrows',
      'Selection word and character counters in the editor',
      'Title-block toggle for DOCX export (per-book setting)',
      'Collapsible series groups and the "Standalone" block on the home page',
    ],
  },
  {
    version: '1.2.0',
    date: '10.09.2026',
    ru: [
      'Акты и произвольная структура книги (перемещение актов блоками)',
      'Дзен-режим редактора и поиск по книге с переходом к совпадениям',
      'Автообновление приложения через GitHub Releases',
    ],
    en: [
      'Acts and free book structure (moving acts as blocks)',
      'Editor zen mode and book-wide search with match navigation',
      'App auto-update via GitHub Releases',
    ],
  },
]

export function cmpVersions(a: string, b: string): number {
  const pa = a.split('.').map((n) => parseInt(n, 10) || 0)
  const pb = b.split('.').map((n) => parseInt(n, 10) || 0)
  const len = Math.max(pa.length, pb.length)
  for (let i = 0; i < len; i++) {
    const da = pa[i] ?? 0
    const db = pb[i] ?? 0
    if (da !== db) return da < db ? -1 : 1
  }
  return 0
}

export function entriesBetween(oldV: string, newV: string): ChangeEntry[] {
  return CHANGELOG.filter((e) => cmpVersions(e.version, oldV) > 0 && cmpVersions(e.version, newV) <= 0)
}
