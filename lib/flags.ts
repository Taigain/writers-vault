/**
 * Флаги функций приложения.
 *
 * Инверсия анализа (№127): упоминания по формам карточки включены, автокаднидаты — выключены.
 *
 * ANALYSIS_MENTIONS_ENABLED — упоминания сущностей по формам имени из карточек (имя + варианты +
 * склонения + прозвища): подсветка в редакторе, сводка упоминаний в панели, поиск из карточки.
 * Газеттир строится сверху вниз из карточек (а не из текста) → корректные упоминания.
 *
 * ANALYSIS_CANDIDATES_ENABLED — bottom-up кандидаты в персонажи/места и предложения по карточке
 * (lib/textAnalysis.ts findCandidates/extractTemplates). Временно ОТКЛЮЧЕНЫ до редизайна:
 * качество распознавания на реальных рукописях не соответствует ожиданиям
 * (см. STATE, бэклог «Анализ текста v2 (post-1.7.4)»). Код и тесты сохранены для возврата.
 *
 * ANALYSIS_ENABLED — совместимый алиас «что-либо из анализа включено» (mentions или candidates).
 * Ручной выбор текста в персонажи/места (ChapterEditor selToEntity) от флагов НЕ зависит.
 */
export const ANALYSIS_MENTIONS_ENABLED = true
export const ANALYSIS_CANDIDATES_ENABLED = false
export const ANALYSIS_ENABLED = ANALYSIS_MENTIONS_ENABLED || ANALYSIS_CANDIDATES_ENABLED

/**
 * Карта мира v2 (фаза A — процедурный движок + слоистый рендер, lib/mapgen.ts + components/WorldMapV2.tsx).
 * По умолчанию ВЫКЛЮЧЕНА: раздел «Мир» показывает прежний WorldMap как есть.
 * При включении — WorldMapV2 (гейт Pro worldMap сохраняется). Включение после приёмки фаз A–D.
 */
export const MAP_V2_ENABLED = false
