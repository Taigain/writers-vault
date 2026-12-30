import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'

type LicState = {
  kind: 'free' | 'pro' | 'trial'
  trialEndsAt: string | null
  isAdmin: boolean
  adminView: 'premium' | 'free'
  licenseKey: string | null
}

/** Загружает реальную функцию usePremium из LicenseProvider.tsx с подменой useContext(liceCtx). */
function loadUsePremium(premiumModule: Record<string, unknown>, getCtx: () => unknown) {
  const src = readFileSync('components/LicenseProvider.tsx', 'utf8')
  const compiled = ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
  }).outputText

  const mockReact = {
    createContext: () => ({}),
    useContext: () => getCtx(),
    useCallback: (fn: unknown) => fn,
    useEffect: () => {},
    useRef: (v: unknown) => ({ current: v }),
    useState: (v: unknown) => [v, () => {}],
  }
  const customRequire = (id: string): unknown => {
    if (id === 'react') return mockReact
    if (id === 'react/jsx-runtime') return { jsx: () => ({}), jsxs: () => ({}), Fragment: 'Fragment' }
    if (id === '@/lib/premium') return premiumModule
    if (id === './LicenseDialog') return { default: () => null }
    if (id === '@/lib/licenseClient') return { readCache: () => null }
    return {}
  }
  const mod = { exports: {} as Record<string, unknown> }
  new Function('require', 'exports', 'module', compiled)(customRequire, mod.exports, mod)
  return mod.exports.usePremium as (key: string) => { shown: boolean; unlocked: boolean; open: () => void }
}

// Константы lib/premium.ts вычисляются при импорте — загружаем 3 независимых экземпляра с разными env.
const origEnv = { ...process.env }
const baseState: LicState = { kind: 'free', trialEndsAt: null, isAdmin: false, adminView: 'premium', licenseKey: null }

function makeCtx(state: Partial<LicState> = {}) {
  let openCalls = 0
  const s: LicState = { ...baseState, ...state }
  const ctx = { state: s, open: () => { openCalls += 1 } }
  return { ctx, openCount: () => openCalls }
}

test('plotTemplates gate: матрица реального usePremium (pro/trial/admin/OPEN/dev → apply; free → locked+open; state1 → hidden)', async () => {
  try {
    process.env.NEXT_PUBLIC_LICENSE_API_URL = 'https://vault-api.taigadev.ru'
    process.env.NEXT_PUBLIC_PAYMENTS_ENABLED = '1'
    process.env.NEXT_PUBLIC_PREMIUM_OPEN = '0'
    const premUrl = (q: string) => new URL('../lib/premium.ts?' + q, import.meta.url).href
    const loadPrem = async (q: string): Promise<Record<string, unknown>> => import(premUrl(q)) as Promise<Record<string, unknown>>
    const netPrem = await loadPrem('pt-net=1')
    let ctxHolder = makeCtx()
    const callNetPremium = loadUsePremium(netPrem, () => ctxHolder.ctx)

    const decide = () => {
      const r = callNetPremium('plotTemplates')
      if (!r.shown) return 'hidden'
      if (r.unlocked) return 'apply'
      return 'locked+open'
    }

    const cases: { name: string; state: Partial<LicState>; expected: string }[] = [
      { name: 'pro', state: { kind: 'pro' }, expected: 'apply' },
      { name: 'trial активный', state: { kind: 'trial', trialEndsAt: new Date(Date.now() + 3 * 86400000).toISOString() }, expected: 'apply' },
      { name: 'trial истёкший', state: { kind: 'trial', trialEndsAt: new Date(Date.now() - 10000).toISOString() }, expected: 'locked+open' },
      { name: 'admin premium', state: { isAdmin: true, adminView: 'premium' }, expected: 'apply' },
      { name: 'admin free-view', state: { isAdmin: true, adminView: 'free' }, expected: 'locked+open' },
      { name: 'free + shown', state: { kind: 'free' }, expected: 'locked+open' },
    ]
    for (const c of cases) {
      ctxHolder = makeCtx(c.state)
      const got = decide()
      assert.equal(got, c.expected, c.name + ' → ' + got)
      if (got === 'locked+open') {
        // Клик по locked-кнопке зовёт open() из useLicense — штатный LicenseDialog, не мёртвый тост.
        callNetPremium('plotTemplates').open()
        assert.equal(ctxHolder.openCount(), 1, 'open() LicenseDialog вызван для ' + c.name)
      }
    }

    // OPEN (PREMIUM_OPEN=1) — всё открыто даже для free.
    process.env.NEXT_PUBLIC_PREMIUM_OPEN = '1'
    const openPrem = await loadPrem('pt-open=1')
    ctxHolder = makeCtx({ kind: 'free' })
    const openRes = loadUsePremium(openPrem, () => ctxHolder.ctx)('plotTemplates')
    assert.equal(openRes.unlocked && openRes.shown, true, 'OPEN → unlocked apply')

    // dev — также unlocked по конвенции.
    process.env.NEXT_PUBLIC_PREMIUM_OPEN = '0'
    Reflect.set(process.env, 'NODE_ENV', 'development')
    const devRes = loadUsePremium(netPrem, () => makeCtx({ kind: 'free' }).ctx)('plotTemplates')
    assert.equal(devRes.unlocked, true, 'dev → unlocked')

    // state1 (premium hidden: LICENSE_API_URL='off', OPEN=0, не dev) — модалка и кнопка скрыты.
    Reflect.set(process.env, 'NODE_ENV', 'test')
    process.env.NEXT_PUBLIC_LICENSE_API_URL = 'off'
    const state1Prem = await loadPrem('pt-state1=1')
    ctxHolder = makeCtx({ kind: 'pro' })
    const state1Res = loadUsePremium(state1Prem, () => ctxHolder.ctx)('plotTemplates')
    assert.equal(state1Res.shown, false, 'state1 → shown=false (hidden)')
    assert.equal(state1Res.unlocked, false, 'state1 → unlocked=false')
  } finally {
    process.env = { ...origEnv }
  }
})
test('plotTemplates markers: единый гейт в секции и модалке, серверный параллельный план удалён', () => {
  const section = readFileSync('components/StorylineSection.tsx', 'utf8')
  const dlg = readFileSync('components/PlotTemplateDialog.tsx', 'utf8')
  const actions = readFileSync('lib/actions.ts', 'utf8')
  const premium = readFileSync('lib/premium.ts', 'utf8')

  assert.ok(premium.includes("plotTemplates: { visible: 'public' }"), 'plotTemplates в PREMIUM_CATALOG public')

  assert.ok(section.includes("usePremium('plotTemplates')") && section.includes('open: openLicense'), 'секция: shown/unlocked/open из usePremium')
  assert.ok(section.includes('data-plot-templates="1"') && section.includes('data-plot-templates-locked="1"'), 'секция: обычная и locked кнопки')
  assert.ok(section.includes('{tplShown && tplOpen && ('), 'секция: модалка скрыта при !shown')
  assert.ok(!section.includes('usePlanStatus') && !section.includes('plan.isPro'), 'секция: нет параллельных проверок plan.isPro')

  assert.ok(dlg.includes("usePremium('plotTemplates')"), 'модалка: свой usePremium гейт')
  assert.ok(dlg.includes('if (!tplShown) return null'), 'модалка скрыта при state1')
  assert.ok(dlg.includes('data-plot-template-apply=') && dlg.includes('data-plot-template-locked='), 'кнопки apply и locked в модалке')
  assert.ok(!dlg.includes("t('licProRequired')"), 'модалка больше не выдаёт «Доступно в PRO» при ошибках')
  assert.ok(dlg.includes('ptApplyError'), 'ошибки применения → ptApplyError')
  assert.ok(dlg.includes('applyPlotTemplate('), 'штатный server action применения вызывается')
  assert.ok(!dlg.includes('usePlanStatus') && !dlg.includes('plan.isPro'), 'модалка: нет plan.isPro')

  // Server action applyPlotTemplate больше не проверяет локальную таблицу лицензий, но создаёт линию и биты.
  const i = actions.indexOf('export async function applyPlotTemplate')
  const j = actions.indexOf('export async function ', i + 30)
  const fnBody = actions.slice(i, j)
  assert.ok(fnBody.includes('applyPlotTemplate('), 'сигнатура applyPlotTemplate на месте')
  assert.ok(!fnBody.includes('plotTemplatesPremiumOk') && !fnBody.includes('getLicenseState') && !fnBody.includes("'no_premium'"), 'в теле action нет серверного плана/no_premium')
  assert.ok(!actions.includes('function plotTemplatesPremiumOk'), 'хелпер plotTemplatesPremiumOk удалён')
  assert.ok(fnBody.includes('prisma.storyline.create') && fnBody.includes('prisma.plotBeat.create') && fnBody.includes('prisma.beatLine.create'), 'создаёт новую линию и биты шаблона')
  assert.ok(!fnBody.includes('prisma.storyline.update'), 'существующие линии не изменяются')
})

test('plotTemplates release docs: 1.7.7 в package/appinfo/changelog с требуемой фразой RU/EN', async () => {
  const pkg = JSON.parse(readFileSync('package.json', 'utf8'))
  assert.equal(pkg.version, '1.7.7')
  const { APP_VERSION } = await import('../lib/appinfo.ts')
  assert.equal(APP_VERSION, '1.7.7')
  const { CHANGELOG } = await import('../lib/changelog.ts')
  assert.equal(CHANGELOG[0].version, '1.7.7')
  assert.ok(CHANGELOG[0].ru.some((x) => x.includes('Исправлено: шаблоны сюжета применяются в Pro-версии корректно')))
  assert.ok(CHANGELOG[0].en.some((x) => /plot templates/i.test(x) && /Pro/i.test(x)))
  const i18n = readFileSync('lib/i18n.ts', 'utf8')
  assert.ok(i18n.includes("ptApplyError: 'Не удалось применить шаблон. Попробуйте ещё раз.'") && i18n.includes("ptApplyError: 'Could not apply the template. Please try again.'"), 'ptApplyError RU/EN')
})
