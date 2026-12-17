/**
 * Сборка секций контекст-карточки персонажа (правая панель сплита).
 * Чистые функции без React: досье (непустые поля по группам), связи, упоминания, сцены, кастомные поля.
 */

export type PaneChar = {
  id: string
  name: string
  role: string
  bio: string
  appearance: string
  personality: string
  decisions: string
  arc: string
  aliases: string
  age: string
  gender: string
  birth: string
  race: string
  country: string
  language: string
  archetype: string
  goal: string
  conflict: string
  trauma: string
  obsession: string
  strengths: string
  weaknesses: string
  height: string
  weight: string
  build: string
  eyes: string
  hair: string
  clothing: string
  posture: string
  voice: string
}

export type PaneRelation = { id: string; characterId: string; relatedId: string; note: string }
export type PaneCharRef = { id: string; name: string }

export type PaneAnalytics = {
  mentions: { id: string; chapterId: string; chapterTitle: string; snippet: string }[]
  scenes: { id: string; title: string; chapterId: string; chapterTitle: string }[]
  withScenes: number
}

export type PaneCustomValue = { fieldId: string; label: string; kind: string; order: number; value: string }

export type DossierField = { key: string; labelKey: string; value: string; long: boolean }
export type DossierGroup = { key: 'main' | 'demographics' | 'personality' | 'appearance'; fields: DossierField[] }
export type PaneRelationRow = {
  id: string
  kind: 'mutual' | 'oneway'
  kindLabel: 'ccRelMutual' | 'ccRelOneway'
  relatedId: string
  name: string
  note: string
}
export type PaneMentionRow = { id: string; chapterId: string; chapterTitle: string; snippet: string }
export type PaneSceneRow = { id: string; title: string; chapterId: string; chapterTitle: string }
export type PaneCustomRow = { fieldId: string; label: string; value: string }

export type PaneSections = {
  dossier: DossierGroup[]
  relations: PaneRelationRow[]
  mentions: PaneMentionRow[]
  scenes: PaneSceneRow[]
  custom: PaneCustomRow[]
  customLocked: boolean
}

/** Лимиты секций панели. */
export const MENTIONS_LIMIT = 8
export const SCENES_LIMIT = 8

const MAIN: { key: keyof PaneChar; labelKey: string; long?: boolean }[] = [
  { key: 'bio', labelKey: 'ccBio', long: true },
  { key: 'appearance', labelKey: 'ccAppearance', long: true },
  { key: 'personality', labelKey: 'ccPersonality', long: true },
  { key: 'decisions', labelKey: 'ccDecisions', long: true },
  { key: 'arc', labelKey: 'ccArc', long: true },
]

const DEMOGRAPHICS: { key: keyof PaneChar; labelKey: string }[] = [
  { key: 'age', labelKey: 'cdAge' },
  { key: 'birth', labelKey: 'cdBirth' },
  { key: 'race', labelKey: 'cdRace' },
  { key: 'country', labelKey: 'cdCountry' },
  { key: 'language', labelKey: 'cdLanguage' },
]

const PERSONALITY: { key: keyof PaneChar; labelKey: string; long?: boolean }[] = [
  { key: 'archetype', labelKey: 'cdArchetype' },
  { key: 'goal', labelKey: 'cdGoal', long: true },
  { key: 'conflict', labelKey: 'cdConflict', long: true },
  { key: 'trauma', labelKey: 'cdTrauma', long: true },
  { key: 'obsession', labelKey: 'cdObsession', long: true },
  { key: 'strengths', labelKey: 'cdStrengths', long: true },
  { key: 'weaknesses', labelKey: 'cdWeaknesses', long: true },
]

const APPEARANCE: { key: keyof PaneChar; labelKey: string }[] = [
  { key: 'height', labelKey: 'cdHeight' },
  { key: 'weight', labelKey: 'cdWeight' },
  { key: 'build', labelKey: 'cdBuild' },
  { key: 'eyes', labelKey: 'cdEyes' },
  { key: 'hair', labelKey: 'cdHair' },
  { key: 'clothing', labelKey: 'cdClothing' },
  { key: 'posture', labelKey: 'cdPosture' },
  { key: 'voice', labelKey: 'cdVoice' },
]

const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : v == null ? '' : String(v).trim())

function group(
  key: DossierGroup['key'],
  spec: { key: keyof PaneChar; labelKey: string; long?: boolean }[],
  ch: PaneChar,
): DossierGroup {
  const fields: DossierField[] = []
  for (const f of spec) {
    const value = str(ch[f.key])
    if (!value) continue
    fields.push({ key: String(f.key), labelKey: f.labelKey, value, long: Boolean(f.long) || value.length > 48 })
  }
  return { key, fields }
}

/** Секции панели: досье (только непустые поля), связи, упоминания (до 8), сцены (до 8), кастомные. */
export function buildPaneSections(
  character: PaneChar,
  relations: PaneRelation[],
  allCharacters: PaneCharRef[],
  analytics: PaneAnalytics,
  customValues: PaneCustomValue[],
  proUnlocked: boolean,
): PaneSections {
  const nameById = new Map(allCharacters.map((c) => [c.id, c.name]))
  const own = relations.filter((r) => r.characterId === character.id || r.relatedId === character.id)
  const relRows: PaneRelationRow[] = own.map((r) => {
    const otherId = r.characterId === character.id ? r.relatedId : r.characterId
    const isOneway = (r.note ?? '').trim().startsWith('oneway')
    return {
      id: r.id,
      kind: isOneway ? 'oneway' : 'mutual',
      kindLabel: isOneway ? 'ccRelOneway' : 'ccRelMutual',
      relatedId: otherId,
      name: nameById.get(otherId) ?? otherId,
      note: (r.note ?? '').trim(),
    }
  })
  const mentions: PaneMentionRow[] = analytics.mentions
    .slice()
    .sort((a, b) => a.chapterTitle.localeCompare(b.chapterTitle))
    .slice(-MENTIONS_LIMIT)
    .map((m) => ({
      id: m.id,
      chapterId: m.chapterId,
      chapterTitle: m.chapterTitle,
      snippet: str(m.snippet).slice(0, 160),
    }))
  const scenes: PaneSceneRow[] = analytics.scenes.slice(0, SCENES_LIMIT).map((s) => ({
    id: s.id,
    title: str(s.title) || s.chapterTitle,
    chapterId: s.chapterId,
    chapterTitle: s.chapterTitle,
  }))
  const custom: PaneCustomRow[] = proUnlocked
    ? customValues
        .filter((c) => str(c.value).length > 0)
        .map((c) => ({ fieldId: c.fieldId, label: c.label, value: str(c.value) }))
    : []
  return {
    dossier: [
      group('main', MAIN, character),
      group('demographics', DEMOGRAPHICS, character),
      group('personality', PERSONALITY, character),
      group('appearance', APPEARANCE, character),
    ].filter((g) => g.fields.length > 0),
    relations: relRows,
    mentions,
    scenes,
    custom,
    customLocked: !proUnlocked,
  }
}
