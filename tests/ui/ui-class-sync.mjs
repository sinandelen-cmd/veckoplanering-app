// Grund till klass: ett moment, sida och uppgift som läggs till i grundplaneringen ska synas i klassen (8A). FIKTIV data.
// Körning: npm run test:ui:class-sync
import { createRequire } from 'node:module'
import { createServer } from 'vite'
import assert from 'node:assert/strict'
import config from './vite.ui.config.mjs'
const require = createRequire(import.meta.url)
const { chromium } = require('playwright')
const server = await createServer(config)
await server.listen()
const monday = '2026-08-17'
const weeksFor = (moments) => Array.from({ length: 21 }, (_, i) => {
  const d = new Date(monday + 'T12:00:00'); d.setDate(d.getDate() + 7 * i)
  const weekStart = d.toISOString().slice(0, 10)
  const lessons = i === 1 ? [
    { name: 'Lektion 1', day: 'Måndag', topics: moments.map(m => ({ name: m.name, pages: m.pages, assignments: m.assignments, links: [] })) },
    { name: 'Lektion 2', day: 'Onsdag', topics: [{ name: 'Negativa tal', pages: ['30'], assignments: ['Uppgift 4'], links: [] }] },
  ] : []
  return { weekNumber: i + 1, weekStart, title: '', content: '', chapter: i === 1 ? 'Bråk' : '', lessons, pages: [], assignments: [], links: [] }
})
const makePlan = moments => ({ kind: 'arsplanering-v2', title: 'Synk-test', subject: 'Matematik', course: 'Synk-test kurs', schoolForm: 'Grundskola', schoolYear: 'Testår', entryType: 'lektion', studentColumns: 1, studentRows: 1, lessonsPerWeek: 3, startDate: monday, weeksData: weeksFor(moments), classGroups: [{ name: '8A', startDate: monday, days: ['Måndag', 'Onsdag', 'Fredag'] }] })
const rowFor = moments => ({ id: 'synk', user_id: '00000000-0000-4000-8000-000000000001', title: 'Synk-test kurs', subject: 'Matematik', school_year: 'Testår', content: JSON.stringify(makePlan(moments)), weeks: 21, published: false, public_slug: null, created_at: '2026-08-20T08:00:00Z' })
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox'] })
// Klassvyn visar en vecka i taget. Bläddra bakåt med "Föregående vecka" tills momentet "Bråk och decimaltal" syns.
async function walkToMoment(page) {
  const hasMoment = () => page.evaluate(() => [...document.querySelectorAll('input,textarea')].some(e => e.value === 'Bråk och decimaltal'))
  for (let i = 0; i < 60 && !(await hasMoment()); i++) {
    const back = page.locator('button[aria-label="Föregående vecka"]').first()
    if (!(await back.isEnabled().catch(() => false))) break
    await back.evaluate(e => e.click())
    await page.waitForTimeout(150)
  }
  await page.waitForTimeout(300)
}
async function openClassWeek(moments, label) {
  const page = await browser.newPage({ viewport: { width: 1366, height: 900 }, deviceScaleFactor: 1 })
  const errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('dialog', d => d.accept())
  await page.route(/^https?:\/\/(?!localhost)/, r => r.abort())
  await page.addInitScript(seed => { localStorage.setItem('fake-session', 'on'); localStorage.setItem('fake-seed', seed) }, JSON.stringify({ veckoplanering: [rowFor(moments)] }))
  await page.goto('http://localhost:5220/', { waitUntil: 'networkidle' })
  await page.getByText('Mina planeringar').first().click()
  await page.locator('button.library-folder:visible', { hasText: 'Grundskola' }).first().evaluate(e => e.click()); await page.waitForTimeout(300)
  await page.locator('button.library-folder:visible', { hasText: 'Matematik' }).first().evaluate(e => e.click()); await page.waitForTimeout(300)
  await page.locator('button.library-course-open:visible').first().evaluate(e => e.click())
  await page.waitForSelector('.class-real-week-column', { timeout: 20000 })
  await page.locator('button', { hasText: /^8A$/ }).first().evaluate(e => e.click())
  await page.waitForTimeout(1500)
  await walkToMoment(page)
  const text = await page.evaluate(() => [...document.querySelectorAll('textarea, input')].map(e => e.value).filter(Boolean).join(' | '))
  await page.locator('text=Vecka 35').first().scrollIntoViewIfNeeded().catch(() => {})
  await page.screenshot({ path: `/tmp/claude-0/s/129638195650/scratchpad/final/synk-${label}.png` })
  await page.close()
  console.log('KLASS', label, text.slice(0, 500), errors.length ? 'FEL ' + errors[0] : '')
  return text
}
const before = await openClassWeek([{ name: 'Bråk och decimaltal', pages: ['12-14'], assignments: ['Uppgift 1-5'] }], 'fore')
const after = await openClassWeek([{ name: 'Bråk och decimaltal', pages: ['12-14'], assignments: ['Uppgift 1-5'] }, { name: 'Procent', pages: ['20-22'], assignments: ['Uppgift 6-9'] }], 'efter')
// Klass till grund: en ändring i klass 8A ska skrivas till grundplaneringen, inte till en klassöverskrivning.
async function editInClass() {
  const page = await browser.newPage({ viewport: { width: 1366, height: 900 }, deviceScaleFactor: 1 })
  const errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('dialog', d => d.accept())
  await page.route(/^https?:\/\/(?!localhost)/, r => r.abort())
  await page.addInitScript(seed => { localStorage.setItem('fake-session', 'on'); localStorage.setItem('fake-seed', seed) }, JSON.stringify({ veckoplanering: [rowFor([{ name: 'Bråk och decimaltal', pages: ['12-14'], assignments: ['Uppgift 1-5'] }])] }))
  await page.goto('http://localhost:5220/', { waitUntil: 'networkidle' })
  await page.getByText('Mina planeringar').first().click()
  await page.locator('button.library-folder:visible', { hasText: 'Grundskola' }).first().evaluate(e => e.click()); await page.waitForTimeout(300)
  await page.locator('button.library-folder:visible', { hasText: 'Matematik' }).first().evaluate(e => e.click()); await page.waitForTimeout(300)
  await page.locator('button.library-course-open:visible').first().evaluate(e => e.click())
  await page.waitForSelector('.class-real-week-column', { timeout: 20000 })
  await page.locator('button', { hasText: /^8A$/ }).first().evaluate(e => e.click())
  await page.waitForTimeout(1500)
  await walkToMoment(page)
  const idx = await page.evaluate(() => [...document.querySelectorAll('input,textarea')].findIndex(e => e.value === 'Bråk och decimaltal'))
  assert.ok(idx >= 0, 'momentet Bråk och decimaltal finns inte i klassvyn')
  await page.locator('input,textarea').nth(idx).fill('Bråk i klassen')
  await page.waitForTimeout(3500)
  const saved = await page.evaluate(() => JSON.parse(window.__fake.store.veckoplanering.find(r => r.id === 'synk').content))
  await page.close()
  return { saved, errors }
}
const edited = await editInClass()
const checks = [
  ['klass: ändring skrivs till grundplaneringen', () => assert.equal(edited.saved.weeksData[1].lessons[0].topics[0].name, 'Bråk i klassen')],
  ['klass: ingen klassöverskrivning skapas för ändringen', () => assert.equal(Object.keys(edited.saved.classGroups[0].overrides || {}).length, 0)],
  ['klass: inga sidfel', () => assert.deepEqual(edited.errors, [])],
  ['före: bråk syns i 8A', () => assert.match(before, /Bråk och decimaltal/)],
  ['efter: nytt moment Procent syns i 8A', () => assert.match(after, /Procent/)],
  ['efter: sidor för nytt moment syns', () => assert.match(after, /20-22/)],
  ['efter: uppgift för nytt moment syns', () => assert.match(after, /Uppgift 6-9/)],
]
let ok = 0
for (const [name, fn] of checks) { try { fn(); ok++; console.log('PASS', name) } catch (e) { console.log('FAIL', name, '::', e.message.split('\n')[0]) } }
console.log(`${ok} av ${checks.length} godkända`)
await browser.close(); await server.close()
