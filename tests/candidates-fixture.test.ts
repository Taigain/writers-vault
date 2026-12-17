import test from 'node:test'
import assert from 'node:assert/strict'
import { buildGazetteer, buildGazetteerLemmas, findCandidates, lemmaNominative, type GazEntity } from '../lib/textAnalysis.ts'
import {
  REJECT_CASES,
  REJECT_QUOTE_CASES,
  REJECT_REPLICA_CASES,
  ACCEPT_CONTEXT_CASES,
  NOT_PERSON_CASES,
  PERSON_CASES,
  REGISTERED_CASES,
  LEMMA_CASES,
  ALL_FIXTURE_CASES,
  type FixtureCase,
} from './fixtures/candidates.fixture.ts'

function runCase(c: FixtureCase) {
  const ents: GazEntity[] = (c.registered ?? []).map((r, i) => ({
    id: 'c' + i,
    type: r.type,
    name: r.name,
    aliases: [],
  }))
  const gz = buildGazetteer(ents)
  const lemmas = buildGazetteerLemmas(ents)
  const cands = findCandidates(c.text, gz, new Set(), lemmas)
  const norm = c.word.toLowerCase().replace(/ё/g, 'е')
  const hit = cands.find(
    (x) => x.text.toLowerCase().replace(/ё/g, 'е') === norm || (x.surfaces ?? []).some((s) => s.toLowerCase().replace(/ё/g, 'е') === norm),
  )
  return { hit, cands }
}

test('fixture: reject-set НЕ попадает в person (100%)', () => {
  const all = [...REJECT_CASES, ...REJECT_QUOTE_CASES, ...REJECT_REPLICA_CASES]
  const bad: string[] = []
  for (const c of all) {
    const { hit } = runCase(c)
    if (hit && hit.bucket === 'person') bad.push(c.word)
  }
  assert.deepEqual(bad, [], 'reject→person: ' + bad.join(', '))
})

test('fixture: person-set попадает в person (100%)', () => {
  const bad: string[] = []
  for (const c of [...PERSON_CASES, ...ACCEPT_CONTEXT_CASES]) {
    const { hit } = runCase(c)
    if (!hit || hit.bucket !== 'person') bad.push(c.word + '→' + (hit ? hit.bucket : 'none'))
  }
  assert.deepEqual(bad, [], 'person-missed: ' + bad.join(', '))
})

test('fixture: лемма-именительный (Федя, Ваня, Логика, Беляй, Земля, Марс)', () => {
  assert.equal(lemmaNominative('Федя', ['Федя']), 'федя')
  assert.equal(lemmaNominative('Ваня', ['Ваня']), 'ваня')
  assert.equal(lemmaNominative('Логика', ['Логика']), 'логика')
  assert.equal(lemmaNominative('Беляй', ['Беляй']), 'беляй')
  assert.equal(lemmaNominative('Земле', ['Земли', 'Земле']), 'земля')
  assert.equal(lemmaNominative('Марса', ['Марса']), 'марс')
})

test('fixture: не-имя-подобные — не person (place или reject)', () => {
  const bad: string[] = []
  const places: string[] = []
  for (const c of NOT_PERSON_CASES) {
    const { hit } = runCase(c)
    if (hit && hit.bucket === 'person') bad.push(c.word)
    if (hit && hit.bucket === 'place') places.push(c.word)
    if (c.expect === 'place' && (!hit || hit.bucket !== 'place')) bad.push(c.word + ' (ожидался place)')
  }
  assert.deepEqual(bad, [], 'wrong bucket: ' + bad.join(', '))
  assert.ok(places.includes('Земле'), 'Земле — place')
  assert.ok(places.includes('Земли'), 'Земли — place')
})

test('fixture: registered-lemma склонённые формы — не кандидаты вовсе', () => {
  const bad: string[] = []
  for (const c of REGISTERED_CASES) {
    const { hit } = runCase(c)
    if (hit) bad.push(c.word + '→' + hit.bucket)
  }
  assert.deepEqual(bad, [], 'registered leak: ' + bad.join(', '))
})

test('fixture: lemma-кейсы (Марса→марс, Земле→земля, Земли→земля)', () => {
  const bad: string[] = []
  for (const c of LEMMA_CASES) {
    const { hit } = runCase(c)
    if (c.expect === 'place') {
      if (!hit || hit.bucket !== 'place') bad.push(c.word + '→' + (hit ? hit.bucket : 'none'))
      if (c.lemma && hit && hit.lemma !== c.lemma) bad.push(c.word + ' lemma=' + hit.lemma + ' ожидалась ' + c.lemma)
    }
  }
  // Земли→земля (через группу)
  const zl = runCase({ word: 'Земли', expect: 'place', text: 'Он шёл по Земли. Потом по Земли снова.', lemma: 'земля' })
  if (!zl.hit || zl.hit.lemma !== 'земля') bad.push('Земли lemma=' + (zl.hit ? zl.hit.lemma : 'none'))
  const zl2 = runCase({ word: 'Земле', expect: 'place', text: 'На Земле жили. На Земле росли.', lemma: 'земля' })
  if (!zl2.hit || zl2.hit.lemma !== 'земля') bad.push('Земле lemma=' + (zl2.hit ? zl2.hit.lemma : 'none'))
  assert.deepEqual(bad, [], bad.join(', '))
})

test('fixture: сводка по всем кейсам (precision/recall)', () => {
  let ok = 0
  const fails: string[] = []
  for (const c of ALL_FIXTURE_CASES) {
    const { hit } = runCase(c)
    let pass = false
    if (c.expect === 'reject' || c.expect === 'none') pass = !hit || (c.expect === 'reject' ? hit.bucket === 'place' : false)
    else pass = !!hit && hit.bucket === c.expect
    if (pass) ok++
    else fails.push(c.word + ' expect=' + c.expect + ' got=' + (hit ? hit.bucket : 'none'))
  }
  const total = ALL_FIXTURE_CASES.length
  console.log(`[fixture] ${ok}/${total} (${((ok / total) * 100).toFixed(0)}%)`)
  assert.deepEqual(fails, [], fails.join('; '))
})
