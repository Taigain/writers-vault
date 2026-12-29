import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync, statSync } from 'node:fs'

const css = readFileSync('app/globals.css', 'utf8').replace(/\r\n/g, '\n')
const home = readFileSync('components/HomeView.tsx', 'utf8').replace(/\r\n/g, '\n')

function blockOf(src: string, selector: string): string {
  const i = src.indexOf(selector)
  assert.ok(i >= 0, 'селектор найден: ' + selector)
  const lineStart = src.lastIndexOf('\n', i) + 1
  const open = src.indexOf('{', i)
  const close = src.indexOf('}', open)
  return src.slice(lineStart, close + 1)
}

function grads90(src: string): string[] {
  const out: string[] = []
  const needle = 'linear-gradient(90deg,'
  let from = 0
  while (true) {
    const i = src.indexOf(needle, from)
    if (i < 0) break
    let depth = 0
    let end = i
    for (let k = i; k < src.length; k++) {
      if (src[k] === '(') depth++
      else if (src[k] === ')') {
        depth--
        if (depth === 0) {
          end = k
          break
        }
      }
    }
    out.push(src.slice(i, end + 1))
    from = end + 1
  }
  return out
}

function blockAll(src: string, selector: string): string {
  let out = ''
  let from = 0
  while (true) {
    const i = src.indexOf(selector, from)
    if (i < 0) break
    const lineStart = src.lastIndexOf('\n', i) + 1
    const open = src.indexOf('{', i)
    const close = src.indexOf('}', open)
    out += src.slice(lineStart, close + 1) + '\n'
    from = close + 1
  }
  return out
}

test('shelf plank: скругление 10px, end-grain торцы 12px, дерево и контактная тень', () => {
  const plank = blockOf(css, '\n.shelf-plank {')
  assert.ok(plank.includes('height: 26px') && plank.includes('border-radius: 10px'), 'height 26px и border-radius 10px')
  assert.ok(plank.includes("url('/shelf/wood.png')") && plank.includes('repeat-x') && plank.includes('auto 100%'), 'wood.png repeat-x auto 100%')
  assert.ok(css.includes('feTurbulence') && css.includes('data:image/svg+xml'), 'SVG fallback feTurbulence')

  const contact = blockOf(css, '.shelf-plank::before')
  assert.ok(contact.includes('height: 8px') && contact.includes('linear-gradient(180deg'), 'контактная тень 8px')

  const endGrain = blockOf(css, '.shelf-plank::after')
  assert.ok(endGrain.includes('12px') && endGrain.includes('linear-gradient('), 'торцы 12px градиентом')
  assert.ok(endGrain.includes('border-radius: inherit') && endGrain.includes('calc(100% - 12px)'), 'наследуемое скругление и оба торца')
  assert.ok(css.includes("url('/shelf/wood_dark.png')") && css.includes("url('/shelf/wood.png')"), 'wood_dark и wood на темах')
})

test('cloth default: один мягкий блик, зерно .9/.06 multiply, вертикальный износ, без металлических полос', () => {
  const cloth = blockOf(css, "[data-shelf-material='cloth'] .book-spine,\n")
  assert.ok(css.includes("baseFrequency='.9'") && css.includes("opacity='.06'"), 'зерно ткани .9 и opacity .06')
  assert.ok(cloth.includes('multiply'), 'режим multiply для зерна')
  assert.ok(cloth.includes('linear-gradient(180deg, rgba(0, 0, 0, 0.16) 0%, transparent 7%, transparent 93%, rgba(0, 0, 0, 0.2) 100%)'), 'вертикальный износ')
  assert.ok(cloth.includes('border-radius: 3px'), 'радиус 3px')
  assert.ok(blockOf(css, '\n.book-spine {').includes('inset 1px 0 0') && blockOf(css, '\n.book-spine {').includes('inset -1px 0 0'), 'inset-тени 1px')
  assert.ok(home.includes('<SpineDeco st={b.spineStyle') || home.includes('material !== \'paper\' && <SpineDeco'), 'SpineDeco сохранён')

  const grads = grads90(cloth)
  assert.equal(grads.length, 1, 'один горизонтальный градиент в cloth')
  const g = grads[0]
  for (const stop of ['0%', '12%', '50%', '88%', '100%']) assert.ok(g.includes(stop), 'стоп ' + stop)
  assert.equal((g.match(/var\(--spine-light\)/g) || []).length, 1, 'один блик в градиенте cloth')
  assert.ok(!g.includes('16%') && !g.includes('60%'), 'без двух ярких полос 16%/60%')
  assert.ok(home.includes("mixHex(bg, '#ffffff', 0.06)") && home.includes("mixHex(bg, '#000000', 0.1)"), 'тон cloth -10%/+6%')
})
test('торец страниц: в покое скрыт, hover 6px, paper 3px; материалы leather/paper и переключатель', () => {
  const after = blockOf(css, '.book-spine::after')
  assert.ok(after.includes('width: 0') && after.includes('opacity: 0'), 'покой width 0 / opacity 0')
  assert.ok(after.includes('#efe7d8') && after.includes('repeating-linear-gradient'), 'крем #efe7d8 и линии')
  assert.ok(after.includes('z-index: -1') && after.includes('border-radius: 0 2px 2px 0'), 'z-index -1 и радиус')

  const hoverAfter = blockAll(css, '.book-spine:hover::after') + blockAll(css, '.book-spine:focus-visible::after')
  assert.ok(hoverAfter.includes('width: 6px') && hoverAfter.includes('opacity: 1'), 'hover кромка 6px')
  assert.ok(hoverAfter.includes("[data-shelf-material='cloth']") && hoverAfter.includes("[data-shelf-material='leather']"), 'у cloth и leather')
  assert.ok(blockOf(css, '\n.book-spine:hover {').includes('translateY(-6px)'), 'подъём -6px')

  const paperAfter = blockOf(css, "[data-shelf-material='paper'] .book-spine::after")
  assert.ok(paperAfter.includes('width: 3px') && paperAfter.includes('opacity: 1'), 'paper кромка 3px постоянно')

  const leather = blockOf(css, "[data-shelf-material='leather'] .book-spine {")
  assert.ok(leather.includes('45%') && css.includes("baseFrequency='.5'") && css.includes("opacity='.09'"), 'кожа 45% и зерно .5/.09')
  assert.ok(home.includes("mixHex(bg, '#000000', 0.16)"), 'кожа -16%')
  assert.ok(blockOf(css, "[data-shelf-material='leather'] .book-spine .spine-title").includes('0 1px 0 rgba(255, 255, 255, 0.12), 0 -1px 0 rgba(0, 0, 0, 0.35)'), 'тиснение')

  assert.ok(blockOf(css, "[data-shelf-material='paper'] .book-spine {").includes('border-radius: 4px'), 'paper радиус 4px')
  assert.ok(home.includes("material !== 'paper' && <SpineDeco"), 'paper без хабов')
  assert.ok(home.includes("material === 'paper' ? mixHex(bg, '#ffffff', 0.14)"), 'paper base светлее')

  assert.ok(home.includes('data-shelf-material={material}') && home.includes('data-shelf-material-select="1"'), 'data-shelf-material и select')
  assert.ok(home.includes("localStorage.setItem('wv-shelf-material'") && home.includes("localStorage.getItem('wv-shelf-material')"), 'persist wv-shelf-material')
  const i18n = readFileSync('lib/i18n.ts', 'utf8')
  assert.ok(i18n.includes("shelfMaterial: 'Материал'") && i18n.includes("shelfMaterial: 'Material'"), 'i18n shelfMaterial RU/EN')
  assert.ok(i18n.includes("shelfMatCloth: 'Ткань'") && i18n.includes("shelfMatPaper: 'Paperback'"), 'i18n материалов')
  assert.ok(css.includes("[data-theme='light']") && home.includes('isDark(baseBg)') && css.includes('[data-theme=\'dark\'] .book-spine:hover'), 'темы/контраст/hover dark')
})

test('ряды по 8, слот «+», вид/сортировка/импорт и ассеты сохранены', () => {
  assert.ok(home.includes('const SHELF_ROW_SIZE = 8') && home.includes('data-shelf-plank="1"') && home.includes('data-book-spine="1"'), 'ряды и маркеры')
  assert.ok(home.includes('function hashTilt(') && home.includes('className="spine-add"'), 'наклон и слот «+»')
  assert.ok(home.includes('switchView') && home.includes('data-onb-empty="1"') && home.includes('ImportProjectButton') && home.includes('CreateBookModal'), 'виды/сортировка/импорт')
  for (const file of ['public/shelf/wood.png', 'public/shelf/wood_dark.png']) {
    assert.ok(existsSync(file) && statSync(file).size > 1000, file + ' на месте')
    assert.deepEqual([...readFileSync(file).subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 'PNG ' + file)
  }
})

