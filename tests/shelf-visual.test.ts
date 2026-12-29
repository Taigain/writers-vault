import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync, statSync } from 'node:fs'

const css = readFileSync('app/globals.css', 'utf8').replace(/\r\n/g, '\n')
const home = readFileSync('components/HomeView.tsx', 'utf8').replace(/\r\n/g, '\n')

function blockOf(src: string, selector: string): string {
  const i = src.indexOf(selector)
  assert.ok(i >= 0, 'селектор найден: ' + selector)
  const open = src.indexOf('{', i)
  const close = src.indexOf('}', open)
  return src.slice(open, close + 1)
}

test('shelf plank: размер, дерево wood.png, тёмная тема wood_dark.png, контактная тень и SVG fallback', () => {
  const plank = blockOf(css, '\n.shelf-plank {')
  assert.ok(plank.includes('height: 26px'), 'высота доски ~26px')
  assert.ok(plank.includes("url('/shelf/wood.png')"), 'background из wood.png')
  assert.ok(plank.includes('repeat-x'), 'repeat-x для деревянной текстуры')
  assert.ok(plank.includes('auto 100%'), 'background-size auto 100%')
  assert.ok(plank.includes('var(--shelf-wood-fallback)'), 'подключён второй слой fallback')
  assert.ok(css.includes('feTurbulence'), 'procedural SVG fallback содержит feTurbulence')
  assert.ok(css.includes('data:image/svg+xml'), 'SVG fallback — встроенный data URI (работает без сети)')

  const contact = blockOf(css, '.shelf-plank::before')
  assert.ok(contact.includes('height: 8px'), 'контактная тень высотой 8px')
  assert.ok(contact.includes('linear-gradient(180deg, rgba(18, 12, 6, 0)'), 'тень от прозрачного к тёмному')

  assert.ok(css.includes("[data-theme='dark'] .shelf-plank") && css.includes("url('/shelf/wood_dark.png')"), 'dark → wood_dark.png')
  for (const theme of ['paper', 'ivory']) {
    assert.ok(css.includes(`[data-theme='${theme}'] .shelf-plank`), 'селектор темы ' + theme)
  }
  assert.ok(css.includes("[data-theme='dark'] {\n  --shelf-wood-base"), 'переменные темы dark через CSS vars')
})

test('book-spine: градиентный объём, торцы, тени, наклон, hover/focus и читаемость текста', () => {
  const sp = blockOf(css, '\n.book-spine {')
  assert.ok(sp.includes('linear-gradient(') && sp.includes('90deg'), 'фон — linear-gradient(90deg, ...)')
  for (const stop of ['0%', '16%', '45%', '60%', '100%']) assert.ok(sp.includes(stop), 'стоп градиента ' + stop)
  assert.ok(sp.includes('var(--spine-shade') && sp.includes('var(--spine-light') && sp.includes('--spine-base'), 'CSS-переменные цвета корешка')
  assert.ok(sp.includes('transform-origin: bottom center'), 'точка вращения снизу по центру')
  assert.ok(sp.includes('rotate(var(--tilt, 0deg))'), 'наклон через --tilt')
  assert.ok(sp.includes('transition: transform 120ms ease'), 'transition 120ms')

  const before = blockOf(css, '.book-spine::before')
  assert.ok(before.includes('height: 6px') && before.includes('skewX(-12deg)'), 'верхний торец 6px skewX(-12deg)')

  const after = blockOf(css, '.book-spine::after')
  assert.ok(after.includes('width: 5px') && after.includes('repeating-linear-gradient'), 'торец страниц 5px repeating-linear-gradient')

  const hover = blockOf(css, '.book-spine:hover {')
  assert.ok(hover.includes('translateY(-6px)') && hover.includes('rotate(0deg)'), 'hover translateY(-6px) и выпрямление')
  assert.ok(hover.includes('z-index: 6'), 'hover z-index выше')
  assert.ok(css.includes('.book-spine:focus-visible'), 'focus-стили для клавиатуры')

  const txt = blockOf(css, '.book-spine .spine-title,\n.book-spine .spine-mark {')
  assert.ok(txt.includes('z-index: 2'), 'текст и иконки поверх псевдоэлементов')
})

test('HomeView: ряды по 8, слот «+», data-маркеры, наклон hash(id), сохранение фильтров/видов/импорта', () => {
  assert.ok(home.includes('const SHELF_ROW_SIZE = 8'), 'группировка рядов по 8')
  assert.ok(home.includes('data-shelf-plank="1"') && home.includes('className="shelf-plank"'), 'data-shelf-plank на досках рядов')
  assert.ok(home.includes('data-book-spine="1"') && home.includes('spine book-spine'), 'data-book-spine на корешках')
  assert.ok(home.includes('function hashTilt(') && home.includes('- 1.2'), 'hashTilt с ±1.2 deg')
  assert.ok(home.includes('mixHex(bg, \'#ffffff\', 0.24)') && home.includes('mixHex(bg, \'#000000\', 0.28)'), 'тона блика и тени из цвета книги')
  assert.ok(!home.includes('background: bg,'), 'inline background убран, чтобы работал объёмный градиент')

  // Сохранены сортировка, переключатели видов, пустое состояние, импорт .wvproj/DOCX и модалка создания.
  assert.ok(home.includes("sort === 'genre'") && home.includes("sort === 'series'") && home.includes("sort === 'date'"), 'сортировка сохранена')
  assert.ok(home.includes('switchView') && home.includes("'wv-home-view'"), 'переключение видов и localStorage сохранены')
  assert.ok(home.includes('data-onb-empty="1"'), 'пустое состояние сохранено')
  assert.ok(home.includes('CreateBookModal') && home.includes('onImport') && home.includes('ImportProjectButton'), 'импорт и создание сохранены')
  assert.ok(home.includes('className="spine-add"'), 'плюс-слот сохранён')
})

test('ассеты полки существуют и являются валидными PNG', () => {
  for (const file of ['public/shelf/wood.png', 'public/shelf/wood_dark.png']) {
    assert.ok(existsSync(file), file + ' существует')
    assert.ok(statSync(file).size > 1000, file + ' непустой')
    const sig = readFileSync(file).subarray(0, 8)
    assert.deepEqual([...sig], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], file + ' PNG-сигнатура')
  }
})
