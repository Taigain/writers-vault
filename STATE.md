# Writer's Vault — операционное состояние
Обновлено: 03.11.2026 (фиксация №20). Точка правды перед релизом 1.6.11.

## Выпущено
- ≤ 1.6.6: ядро и линии словаря/линтера/экспортов (см. прежние фиксации, содержание не менялось).
- 1.6.7: состав серии за премиум-гейтом, финальная панель зон, оптимистичный указатель серии,
  минимальная рейка, компактная сортировка главной.
- 1.6.8: резервные снимки книги (бэклог 10, троттлинг 10 минут, ручной чекпоинт, снимок перед
  удалением главы, восстановление с пересинком), посимвольный сканер меток без регулярок.
- 1.6.9: хотфикс — кнопка «Новая книга» в плиточном виде главной; титульный блок DOCX живыми
  параграфами (Title, курсивная аннотация, синопсис) вместо плейсхолдеров.
- 1.6.10: облачный резерв C1 (если публиковался отдельной версией; иначе пункт живёт в 1.6.11).

## Рабочий набор 1.6.11 (реализовано, ждёт релиза)
1. Облачный резерв C1 (если не ушёл в 1.6.10): model CloudTarget + Book.cloudBackup; MIGRATIONS += 2;
   lib/cloudScan.ts (детектор: YandexDisk по папке профиля, Dropbox по %APPDATA%\Dropbox\info.json,
   OneDrive по переменным окружения и папкам профиля, Google Drive по папке профиля); экшены
   detectCloudClients/getCloudTargets/addCloudTarget/removeCloudTarget/setBookCloudBackup/
   cloudBackupBook (packBook → атомарная запись stamp.wvproj + latest.wvproj в WriterVault/<slug>,
   prune 5 версий, lastRunAt/lastStatus по цели); components/CloudBackupSection.tsx в настройках и
   CloudUploadButton.tsx на паспорте; премиум-ключ cloudSync (visible hidden), серверный гейт
   cloudPremiumOk; i18n cld* (префикс cl* занят окном истории обновлений — не занимать).
2. Иллюстрации сцен I1: model SceneImage (sceneId Cascade, bookId, caption, align, widthPct, order,
   base64) + Scene.images; MIGRATIONS += 2; экшены getSceneImages/getBookSceneImages/
   createSceneImage/updateSceneImage/deleteSceneImage + sweepImageMarkers (чистка [img:id] из глав
   при удалении изображения и сцены); премиум-ключ inlineImages; components/InsertImageDialog.tsx +
   блок иллюстраций в карточке сцены; richtext: ветка сканера [img: + InlineRun.imgId; RichPreview:
   проп images и figure-рендер в RunView; i18n si* + siTb.
3. Сноски F1+F2: model Footnote (chapterId Cascade, text) + Chapter.footnotes; MIGRATIONS += 2;
   экшены createFootnote/updateFootnote/deleteFootnote (с вычисткой маркера)/getBookFootnotes;
   saveChapter sweep осиротевших сносок (deleteMany notIn маркеров контента); richtext: ветка сканера
   [fn: + InlineRun.fnId; RichPreview: props footnotes/onFootnote, fnOrder/fnNum, надстрочные номера
   и список .fn-list в конце, ОДНА карта пробегов с веткой fnId (RunView с images в else-ветке);
   ChapterEditor: кнопка Superscript, insertFootnote вставляет маркер в selectionEnd минус хвостовые
   пробелы выделения (норма: сноска после фразы), центрированное fixed-окошко текста (items-center,
   type=button, вне формы главы); ReadMode: fnMap через getBookFootnotes + проп footnotes;
   DOCX F2: FootnoteReferenceRun + объект footnotes в Document, сквозной fnSeq по документу,
   пропуск пустых текстов и висячих маркеров, поправка every(...&& !r.fnId) для строк только со
   сноской; i18n fn*.
4. Счёт миграций: 61 оператор в MIGRATIONS (55 после 1.6.8 + 2 cloud + 2 sceneimage + 2 footnote).

## Правила проекта
- Прежние правила ревизии 19 сохраняются (фоны, overflow, currentTarget, Promise<unknown>, MIGRATIONS,
  нормализация, APP_URL, премиум-реестр hidden + PREMIUM_LAUNCH false, portal-оверлеи, ResizeObserver,
  без Boxed String и плейсхолдеров, next/script, maskMarkers до правил, await ctx.params, RFC 5987,
  профиль без вех, порядок FAQ RU/EN, серверные гейты, id asc вместо createdAt, панель зон, минимальная
  рейка, событийные снимки без настроек, тихий saveChapter(noSnap) при восстановлении, сканер вместо
  регулярок для токенов, зонды только на время расследования).
- НОВОЕ: маркер сноски ставится ПОСЛЕ выделения (selectionEnd минус хвостовые пробелы); окошки
  редактирования сноски и подобные модалки центрируются по вьюпорту (fixed inset-0 items-center).
- НОВОЕ: префиксы ключей i18n проверяются на занятость до вставки среза (коллизия cl* → cld*).
- НОВОЕ: новые токены разметки ([img:, [fn:) добавляются веткой сканера в richtext И веткой в
  маршруте DOCX (TextRun/FootnoteReferenceRun/ImageRun по месту), иначе экспорт течёт литералами.
- НОВОЕ: облачные выгрузки атомарные (tmp + rename) и версионные (5 копий + latest), prune на стороне
  приложения; расписание и OAuth-адаптеры — следующие срезы, не обещать в справке.

## Не проверено после последних правок
- Релизный цикл 1.6.11: 61 миграция на старых базах; окно «Что нового» с пунктами 1.6.10/1.6.11.
- Markdown-сноски [^n] НЕ реализованы (lib/markdown.ts не тронут) — в MD маркеры [fn:id] текут
  литералами: известно, закрыто срезом F3, не рекламировать в справке.
- Иллюстрации сцен в DOCX/MD НЕ экспортируются (срез I2) — в DOCX маркеры [img:id] пропускаются
  молча, в MD текут литералами: не рекламировать.
- Облачное расписание и OAuth Яндекса не реализованы (срезы C2/C3).
- Прод-невидимость: cloudSync и inlineImages скрыты без PRO; fn* и снимки доступны всем.

## Хрупкие места (grep перед КАЖДЫМ релизом; прикрепления к чату могут содержать старые черновики!)
- lib/prisma.ts: MIGRATIONS = 61; runMigrations один раз в finally ensureSchema.
- app/api/export/[bookId]/route.ts: FootnoteReferenceRun + footnotes в Document + fnSeq/fnText;
  титульный блок живыми параграфами; НЕТ children.push с комментариями-плейсхолдерами; every-проверка
  строки учитывает r.fnId.
- components/RichPreview.tsx: ОДНА карта line.runs с веткой r.fnId (sup) и RunView с images в else;
  fnOrder/fnNum до рендера; .fn-list после абзацев; пропсы images/footnotes/onFootnote.
- lib/richtext.ts: InlineRun с imgId?/fnId?; ветки сканера [img: и [fn: с flush(); в объектных
  литералах НЕТ строк вида `fnId?: string,`; ALIGN_RE + isSeparatorLine + sep-блок на месте.
- components/ChapterEditor.tsx: insertFootnote с selectionEnd и trimEnd-поправкой; окошко сноски
  fixed inset-0 items-center, кнопки type=button, рендер вне формы главы; Superscript и ImageIcon в
  импорте; НЕТ мёртвого saveFn и неиспользуемого Globe2; предпросмотр с footnotes/onFootnote/images.
- components/ReadMode.tsx: fnMap + getBookFootnotes в openReader; RichPreview с footnotes (и images,
  если срез I1 подключён к чтению).
- lib/actions.ts: сносочные экшены + sweep в saveChapter; облачные экшены с cloudPremiumOk;
  image-экшены с imagesPremiumOk + sweepImageMarkers; react-импортов в шапке НЕТ.
- lib/cloudScan.ts существует; components/CloudBackupSection.tsx и CloudUploadButton.tsx встроены
  (настройки после редакторской группы, паспорт рядом с ExportButton).
- components/InsertImageDialog.tsx существует с пропсами chapterId/onClose/onInsert; блок
  иллюстраций в SceneSection под премиум-видимостью.
- lib/i18n.ts: cld*, si* + siTb, fn* на месте; дублей ключей нет (проверка Group-Object пустая);
  clTitle принадлежит окну истории обновлений.
- Прежний список: BookSnapshot/SNAPSHOT_*; scanner-порядок веток; MARKER_RE синхронен со сканером;
  SnapshotsButton в шапке глав; zm-wrap без хвоста-дубля; applyDictFull в предпросмотре и ReadMode;
  seriesPremiumOk; unlink orderBy id asc; SoulBlock/SerialCastDialog/чипы; HomeView селект-геометрия +
  кнопка плиток; SidebarNav рейка; BookPassport seriesSel; markdown.ts + export-md (await ctx.params,
  RFC 5987); WhatsNewModal; projectPack; LICENSE_PUB_B64 не плейсхолдер.

## Бэклог (после 1.6.11)
- F3: Markdown-сноски [^n] с определениями в конце главы.
- I2: иллюстрации сцен в DOCX (ImageRun + подписи) и политика для MD.
- C2: расписание облачного резерва (интервал-проверка по lastRunAt, глобальный тумблер + флаг книги).
- C3: OAuth-адаптер Яндекс Диска (localhost-callback, refresh, REST-загрузка и prune), шаблон для
  Google Drive/Dropbox; pull-восстановление из облака.
- Стадия E2: связи серии между душами (SeriesRelation UI) с серверным гейтом.
- Награды профиля; кнопки оплаты при PREMIUM_LAUNCH; счётчики зонных подстановок словаря; расширение
  .wvproj (board/canvas-координаты, BeatLink, DictGroup, seriesCharId, опционально снимки); облачная
  синхронизация срезы 2–4; мудборд; онбординг; управление сериями; стили корешков; счётчики BookBar;
  эстетический проход; Yandex Speller opt-in.

## Процедура релиза
Grep-чек-лист выше → changelog → FAQ → bump package.json + appinfo до 1.6.11 → db push
--skip-generate + generate → dist:win → коммит, тег, push → GH (setup + blockmap + latest.yml) →
контроль автообновления, премиум-невидимости cloudSync/inlineImages и чистоты сносок/иллюстраций
в предпросмотре, чтении и DOCX.