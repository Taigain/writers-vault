export type PlotTemplateLang = 'ru' | 'en'

export type PlotTemplate = {
  id: string
  ru: { name: string; desc: string; beats: string[] }
  en: { name: string; desc: string; beats: string[] }
}

export const PLOT_TEMPLATES: PlotTemplate[] = [
  {
    id: 'three-act',
    ru: {
      name: 'Трёхактная структура',
      desc: 'Классическая драматургия: завязка, нарастание и развязка с двумя поворотными точками.',
      beats: [
        'Экспозиция',
        'Побуждающее событие',
        'Первая поворотная точка',
        'Рост напряжения',
        'Мидпойнт',
        'Кризис',
        'Кульминация',
        'Развязка',
      ],
    },
    en: {
      name: 'Three-act structure',
      desc: 'Classic dramaturgy: setup, rising action and resolution with two turning points.',
      beats: [
        'Exposition',
        'Inciting incident',
        'First turning point',
        'Rising action',
        'Midpoint',
        'Crisis',
        'Climax',
        'Resolution',
      ],
    },
  },
  {
    id: 'hero',
    ru: {
      name: 'Путь героя',
      desc: 'Мономиф Кэмпбелла: двенадцать шагов от обычного мира до возвращения с эликсиром.',
      beats: [
        'Обычный мир',
        'Зов приключения',
        'Отказ от зова',
        'Встреча с наставником',
        'Пересечение порога',
        'Испытания и союзники',
        'Подход к пещере',
        'Главное испытание',
        'Награда',
        'Дорога назад',
        'Воскресение',
        'Возвращение с эликсиром',
      ],
    },
    en: {
      name: "The Hero's Journey",
      desc: "Campbell's monomyth: twelve steps from the ordinary world to the return with the elixir.",
      beats: [
        'Ordinary world',
        'Call to adventure',
        'Refusal of the call',
        'Meeting the mentor',
        'Crossing the threshold',
        'Tests, allies and enemies',
        'Approach to the inmost cave',
        'Ordeal',
        'Reward',
        'The road back',
        'Resurrection',
        'Return with the elixir',
      ],
    },
  },
  {
    id: 'detective',
    ru: {
      name: 'Детектив',
      desc: 'Сюжет расследования: преступление, улики, ложные следы и разоблачение.',
      beats: ['Преступление', 'Первые улики', 'Ложный след', 'Второе преступление', 'Разоблачение', 'Поимка'],
    },
    en: {
      name: 'Detective',
      desc: 'An investigation plot: the crime, the clues, the red herrings and the reveal.',
      beats: ['The crime', 'First clues', 'Red herring', 'Second crime', 'Reveal', 'Apprehension'],
    },
  },
  {
    id: 'romance',
    ru: {
      name: 'История любви',
      desc: 'Дуга романтической линии: встреча, притяжение, конфликт, разрыв и примирение.',
      beats: ['Встреча', 'Притяжение', 'Конфликт интересов', 'Точка невозврата', 'Разрыв', 'Примирение'],
    },
    en: {
      name: 'Love story',
      desc: 'The romantic arc: meeting, attraction, conflict, breakup and reconciliation.',
      beats: ['Meeting', 'Attraction', 'Conflict of interest', 'Point of no return', 'Breakup', 'Reconciliation'],
    },
  },
]

export function getPlotTemplate(id: string): PlotTemplate | null {
  return PLOT_TEMPLATES.find((tpl) => tpl.id === id) ?? null
}
