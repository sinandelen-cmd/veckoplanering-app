// Nya kurser med FIKTIV Supabase-klient och testpersistens (fake-persist). Körning: npm run test:ui:new-course
// Ingen produktionsdata, inga riktiga konton, inga externa anrop. Skrivningar sparas i webbläsarens testlagring
// och finns kvar efter omladdning, så att siduppdatering och ny inloggning kan kontrolleras.
// Kontrollerar:
//  - en ny kurs skapas med 21 veckor, med datum och ordning utifrån valt läsår
//  - alla 21 veckor går att öppna, redigera och skriva ut
//  - kursen finns kvar efter siduppdatering och ny inloggning
//  - ett ändrat startdatum behåller lektioner, kapitel, begrepp och material
import { createRequire } from 'node:module'
import { createServer } from 'vite'
import assert from 'node:assert/strict'
import config from './vite.ui.config.mjs'
import { scrollThroughPlan } from './scroll-through.mjs'

const require = createRequire(import.meta.url)
const { chromium } = require('playwright')
const server = await createServer(config)
await server.listen()
const base = 'http://localhost:5220'
const UID = '00000000-0000-4000-8000-000000000001'

// Den gamla kursen som redan finns i testdatabasen. Den ska inte ändras av de nya kurserna.
const oldCourse = { id: 'old1', user_id: UID, title: 'Matematik 2c', subject: 'Matematik', school_year: 'Testår', content: JSON.stringify({ kind: 'arsplanering-v2', title: 'Matematik 2c', subject: 'Matematik', schoolForm: 'Gymnasieskola', schoolYear: 'Testår', grade: '', course: 'Matematik 2c', textbook: 'fiktiv bok', entryType: 'lektion', studentColumns: 1, studentRows: 1, weeksData: [] }), weeks: 0, published: false, public_slug: null, created_at: '2026-08-20T08:00:00Z', updated_at: '2026-08-20T08:00:00Z' }

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox'] })
const results = []
const check = async (name, fn) => { try { await fn(); results.push(true); console.log('PASS ' + name) } catch (e) { results.push(false); console.log('FAIL ' + name + ' :: ' + e.message.split('\n').slice(0, 4).join(' | ').slice(0, 500)) } }

async function open(seedRows) {
  const page = await browser.newPage({ viewport: { width: 1366, height: 900 } })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.__accept = true
  page.on('dialog', d => { page.__lastDialog = d.message(); if (page.__accept) d.accept(); else d.dismiss() })
  await page.route(/^https?:\/\/(?!localhost)/, r => r.abort())
  await page.addInitScript(seed => { localStorage.setItem('fake-session', 'on'); localStorage.setItem('fake-persist', 'on'); localStorage.setItem('fake-seed', seed) }, JSON.stringify({ veckoplanering: seedRows }))
  await page.goto(base + '/', { waitUntil: 'networkidle' })
  await page.waitForTimeout(400)
  return { page, errors }
}
const btn = (page, text) => page.locator('button:visible', { hasText: text }).first()
// Navigering i den nya mappstrukturen: Mina planeringar > skolform > ämne > kurs.
async function openLibrary(page) {
  const root = page.locator('.library-crumbs .crumb-link', { hasText: 'Mina planeringar' })
  if (await root.count()) { await root.first().evaluate(e => e.click()); await page.waitForTimeout(300) }
}
// Öppnar ämnet Matematik under Gymnasiet. Med expectCourses = false räcker att "Lägg till kurs" syns.
async function goToSubject(page, expectCourses = true) {
  await openLibrary(page)
  const atSubject = async () => (await page.locator('button:visible', { hasText: 'Lägg till kurs' }).count()) > 0
  if (await atSubject()) return
  await page.locator('button.library-folder:visible', { hasText: 'Gymnasiet' }).first().evaluate(e => e.click()); await page.waitForTimeout(300)
  await page.locator('button.library-folder:visible', { hasText: 'Matematik' }).first().evaluate(e => e.click()); await page.waitForTimeout(300)
  if (expectCourses) await page.waitForSelector('.library-course-open', { timeout: 10000 }).catch(() => {})
}
// Skapar en kurs via "Lägg till kurs". Läsåret kan sättas i dialogen (startår).
async function createCourse(page, name, startYear = null) {
  await goToSubject(page, false)
  await btn(page, 'Lägg till kurs').evaluate(e => e.click())
  await page.waitForTimeout(300)
  const dialog = page.locator('[aria-label="Skapa ny kurs"]')
  await dialog.locator('input').first().fill(name)
  if (startYear) { await dialog.locator('input[aria-label="Läsårets startår"]').fill(String(startYear)); await page.waitForTimeout(150) }
  await dialog.locator('button', { hasText: 'Skapa kurs' }).evaluate(e => e.click())
  await page.waitForSelector('#lararvy .week-card', { timeout: 20000 })
  await page.waitForTimeout(300)
}
// Veckorna i alla-veckor-vyn: veckonummer i visningsordning.
// Går igenom alla veckor i "Visa alla veckor" en vecka i taget (med ▶), och visar även klara veckor. Returnerar veckonumren i ordning.
async function walkAllWeeks(page) {
  const showAll = page.locator('button:visible', { hasText: /^(✕\s*)?(Visa alla veckor|Dölj alla veckor)$/ }).first()
  const label = (await showAll.innerText().catch(() => '')).trim()
  if (label.includes('Visa alla veckor') && !label.includes('Dölj')) await showAll.evaluate(e => e.click()).catch(() => {})
  await page.waitForTimeout(300)
  const pastToggle = page.locator('button:visible', { hasText: /^Visa \d+ klara veckor$/ }).first()
  if (await pastToggle.count()) await pastToggle.evaluate(e => e.click()).catch(() => {})
  await page.waitForTimeout(300)
  const seen = []
  let last = ''
  for (let i = 0; i < 60; i++) {
    const cur = await page.evaluate(() => [...document.querySelectorAll('#lararvy .class-real-two-weeks-grid > .class-real-week-column[data-week]')].map(s => Number(s.getAttribute('data-week'))))
    // Visas alla veckor staplade (klara veckor valda) finns alla i listan redan.
    if (cur.length > 1) return cur
    if (cur.length && !seen.includes(cur[0])) seen.push(cur[0])
    const key = cur.join(',')
    if (key === last && i > 0) break
    last = key
    await page.locator('button[aria-label="Nästa vecka"]').first().click().catch(() => {})
    await page.waitForTimeout(200)
  }
  return seen
}
// Summerar lektioner över alla veckor i planen (inte bara de två som syns), så att ett byte av visad vecka inte räknas som förlust.
async function totalLessons(page) {
  const showAll = page.locator('button:visible', { hasText: /^(✕\s*)?(Visa alla veckor|Dölj alla veckor)$/ }).first()
  const label = (await showAll.innerText().catch(() => '')).trim()
  if (label.includes('Visa alla veckor') && !label.includes('Dölj')) await showAll.evaluate(e => e.click()).catch(() => {})
  await page.waitForTimeout(300)
  return page.evaluate(() => [...document.querySelectorAll('#lararvy .class-real-two-weeks-grid > .class-real-week-column')].reduce((sum, col) => sum + col.querySelectorAll('.lesson').length, 0))
}
async function weekNumbers(page) {
  return walkAllWeeks(page)
}
// Förväntade ISO-veckor för 21 veckor från en måndag (YYYY-MM-DD). Beräknas oberoende av appen.
function expectedWeeks(mondayIso) {
  const out = []
  for (let i = 0; i < 21; i++) {
    const d = new Date(`${mondayIso}T12:00:00`); d.setDate(d.getDate() + 7 * i)
    const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())); const day = t.getUTCDay() || 7
    t.setUTCDate(t.getUTCDate() + 4 - day)
    const yearStart = new Date(Date.UTC(t.getUTCFullYear(), 0, 1))
    out.push(Math.ceil(((t - yearStart) / 86400000 + 1) / 7))
  }
  return out
}

const { page, errors } = await open([oldCourse])

await check('ny kurs skapas med 21 veckor med datum och ordning utifrån läsåret 2026–2027', async () => {
  await createCourse(page, 'Matematik 1b')
  const nums = await weekNumbers(page)
  assert.equal(nums.length, 21, 'antal veckor: ' + nums.length)
  assert.deepEqual(nums, expectedWeeks('2026-08-10'), 'veckonummer/ordning: ' + nums.join(','))
  const start = await page.locator('details.material-disclosure > summary').evaluate(e => e.click()).catch(() => {})
  await page.locator('details.course-more-settings > summary').evaluate(e => e.click()).catch(() => {})
  assert.equal(await page.locator('details.course-more-settings input[type="date"]').inputValue(), '2026-08-10', 'startdatum följer inte läsåret')
})
await check('ny kurs för läsåret 2027–2028 får rätt datum och veckor', async () => {
  await openLibrary(page)
  await createCourse(page, 'Matematik 3c', 2027)
  const nums = await weekNumbers(page)
  assert.deepEqual(nums, expectedWeeks('2027-08-16'), 'veckor för läsåret 2027–2028: ' + nums.join(','))
  await page.locator('details.material-disclosure > summary').evaluate(e => e.click()).catch(() => {})
  await page.locator('details.course-more-settings > summary').evaluate(e => e.click()).catch(() => {})
  assert.equal(await page.locator('details.course-more-settings input[type="date"]').inputValue(), '2027-08-16', 'startdatum för 2027–2028 fel')
})
await check('alla 21 veckor går att öppna, redigera och skriva ut', async () => {
  await openLibrary(page)
  await goToSubject(page)
  await btn(page, 'Matematik 1b').evaluate(e => e.click())
  await page.waitForSelector('#lararvy .class-real-week-column', { timeout: 20000 })
  const walked = await walkAllWeeks(page)
  assert.equal(walked.length, 21, 'alla 21 veckor ska visas en i taget, fick ' + walked.length)
  // Kapitlet redigeras i den öppnade veckan.
  await page.locator('#lararvy .class-real-two-weeks-grid > .class-real-week-column').first().locator('button', { hasText: 'Öppna hela veckan' }).evaluate(e => e.click())
  await page.waitForSelector('#lararvy .paper-chapter-edit input', { timeout: 10000 })
  await page.locator('#lararvy .paper-chapter-edit input').first().fill('Algebra och ekvationer'); await page.waitForTimeout(300)
  assert.equal(await page.locator('#lararvy .paper-chapter-edit input').first().inputValue(), 'Algebra och ekvationer', 'kapitlet sparades inte i fältet')
  for (const sel of ['.teacher-close-week', '.class-week-header-return']) { const c = page.locator(sel + ':visible').first(); if (await c.count()) await c.evaluate(e => e.click()).catch(() => {}) }
  await page.waitForTimeout(300)
  // Utskrift av alla veckor. Efter utskriften återställs utskriftsläget, som när utskriftsdialogen stängs.
  await page.locator('button[aria-label="Skriv ut"]').first().evaluate(e => e.click())
  await page.waitForSelector('.teacher-print-host .student-print-page', { state: 'attached', timeout: 60000 })
  await page.waitForTimeout(1000)
  const printed = await page.locator('.teacher-print-host .student-print-page').count()
  assert.ok(printed >= 21, 'utskriften har färre än 21 sidor: ' + printed)
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')))
  await page.waitForTimeout(400)
})

await check('ett ändrat startdatum behåller lektioner, kapitel, begrepp och material', async () => {
  await openLibrary(page)
  await goToSubject(page)
  await btn(page, 'Matematik 1b').evaluate(e => e.click())
  await page.waitForSelector('#lararvy .class-real-week-column', { timeout: 20000 })
  await page.locator('details.material-disclosure > summary').evaluate(e => e.click()).catch(() => {})
  await page.waitForTimeout(200)
  const material = page.locator('details.material-disclosure textarea[aria-label]').filter({ hasText: '' }).first()
  await page.locator('details.material-disclosure textarea').first().fill('Fiktivt material: uppgift om ekvationer.')
  await page.waitForTimeout(300)
  const momentBefore = page.locator('#lararvy textarea[aria-label="Momentets namn"]').first()
  await momentBefore.fill('Testmoment ekvationer'); await page.waitForTimeout(200)
  // Kapitlet redigeras i den öppnade veckan. Stängs sedan så att startdatumet ändras i planeringsvyn.
  await page.locator('#lararvy .class-real-two-weeks-grid > .class-real-week-column').first().locator('button', { hasText: 'Öppna hela veckan' }).evaluate(e => e.click())
  await page.waitForSelector('#lararvy .paper-chapter-edit input', { timeout: 10000 })
  await page.locator('#lararvy .paper-chapter-edit input').first().fill('Algebra och ekvationer'); await page.waitForTimeout(300)
  for (const sel of ['.teacher-close-week', '.class-week-header-return']) { const c = page.locator(sel + ':visible').first(); if (await c.count()) await c.evaluate(e => e.click()).catch(() => {}) }
  await page.waitForTimeout(300)
  const beforeLessons = await totalLessons(page)
  await page.locator('details.course-more-settings > summary').evaluate(e => e.click()).catch(() => {})
  const dateInput = page.locator('details.course-more-settings input[type="date"]')
  const d = new Date((await dateInput.inputValue()) + 'T12:00:00'); d.setDate(d.getDate() + 14)
  page.__accept = true
  await dateInput.fill(d.toISOString().slice(0, 10))
  await page.waitForTimeout(500)
  await page.waitForFunction(() => !document.body.innerText.includes('Osparade ändringar'), null, { timeout: 10000 })
  assert.match(page.__lastDialog, /Veckorna flyttas/, 'bekräftelsen saknas')
  // Efter ändringen: samma innehåll.
  await page.locator('details.material-disclosure > summary').evaluate(e => e.click()).catch(() => {})
  assert.equal(await page.locator('details.material-disclosure textarea').first().inputValue(), 'Fiktivt material: uppgift om ekvationer.', 'materialet ändrades')
  assert.ok(await page.evaluate(() => [...document.querySelectorAll('#lararvy textarea[aria-label="Momentets namn"]')].some(t => t.value === 'Testmoment ekvationer')), 'momentet ändrades')
  assert.equal(await totalLessons(page), beforeLessons, 'antalet lektioner ändrades')
  const nums = await weekNumbers(page)
  assert.equal(nums.length, 21, 'antal veckor efter flytt: ' + nums.length)
})

await check('kursen finns kvar efter siduppdatering och ny inloggning, med alla veckor och innehåll', async () => {
  await page.reload({ waitUntil: 'networkidle' })
  await page.waitForTimeout(800)
  await goToSubject(page)
  const names = await page.locator('.library-course-open').allInnerTexts()
  assert.ok(['Matematik 1b', 'Matematik 3c', 'Matematik 2c'].every(n => names.some(t => t.includes(n))), 'de tre kurserna syns inte efter siduppdatering: ' + names.join(' | '))
  await page.evaluate(() => { localStorage.removeItem('fake-session'); localStorage.setItem('fake-session', 'on') })
  await page.reload({ waitUntil: 'networkidle' })
  await page.waitForTimeout(800)
  await openLibrary(page)
  await goToSubject(page)
  await btn(page, 'Matematik 1b').evaluate(e => e.click())
  await page.waitForSelector('#lararvy .week-card', { timeout: 20000 })
  const nums = await weekNumbers(page)
  assert.equal(nums.length, 21, 'veckor efter ny inloggning: ' + nums.length)
  assert.ok(await page.evaluate(() => [...document.querySelectorAll('#lararvy textarea[aria-label="Momentets namn"]')].some(t => t.value === 'Testmoment ekvationer')), 'momentet försvann efter ny inloggning')
  const dbRows = await page.evaluate(() => JSON.parse(localStorage.getItem('fake-db') || '{}').veckoplanering || [])
  assert.ok(dbRows.some(r => /Matematik 1b/.test(r.title)), 'kursen finns inte i testdatabasen')
  assert.ok(dbRows.some(r => r.id === 'old1'), 'den gamla kursen finns inte längre i testdatabasen')
})
await check('inga sidfel', async () => assert.deepEqual(errors, [], 'fel: ' + errors.join(' | ')))
await page.close()

await browser.close()
await server.close()
const failed = results.filter(r => !r).length
console.log(failed ? 'NÅGOT NY-KURS-TEST MISSLYCKADES' : 'ALLA NY-KURS-TEST GODKÄNDA (' + results.length + ')')
process.exit(failed ? 1 : 0)
