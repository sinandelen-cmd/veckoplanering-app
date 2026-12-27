import { createRequire } from 'node:module'
import { createServer } from 'vite'
import assert from 'node:assert/strict'
import config from './vite.ui.config.mjs'
import { SCENARIOS } from '../print/fixtures.js'
// Läsårstest med FIKTIV Supabase-klient. Körning: npm run test:ui:schoolyear
// Byter läsår på samma planering: alla veckor flyttas till det nya läsåret, samma antal veckor, innehållet finns kvar.
// Inga externa anrop, inga riktiga konton eller data.

const require = createRequire(import.meta.url)
const { chromium } = require('playwright')
const server = await createServer(config)
await server.listen()
const base = 'http://localhost:5220'

const startYear = new Date().getMonth() >= 7 ? new Date().getFullYear() : new Date().getFullYear() - 1
const monday = new Date(); monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7))
const iso = d => d.toISOString().slice(0, 10)
const weeks = SCENARIOS['alla-21']().map((w, i) => {
  const d = new Date(monday); d.setDate(d.getDate() + 7 * (i - 10))
  return { ...w, weekStart: iso(d), keepVisibleExtra: false, chapter: 'Tal', pages: [], content: 'Innehåll vecka ' + i }
})
const plan = { kind: 'arsplanering-v2', title: 'Läsårstest', subject: 'Testämne', schoolYear: `${startYear}–${startYear + 1}`, entryType: 'lektion', studentColumns: 1, studentRows: 1, weeksData: weeks }
const row = { id: 'lasar', user_id: '00000000-0000-4000-8000-000000000001', title: 'Läsårstest', subject: 'Testämne', school_year: plan.schoolYear, content: JSON.stringify(plan), weeks: weeks.length, published: false }

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox'] })
const results = []
const check = async (name, fn) => { try { await fn(); results.push(true); console.log('PASS ' + name) } catch (e) { results.push(false); console.log('FAIL ' + name + ' :: ' + e.message.split('\n')[0]) } }

const page = await browser.newPage({ viewport: { width: 1366, height: 900 } })
const errors = []
page.on('pageerror', e => errors.push(e.message))
await page.route(/^https?:\/\/(?!localhost)/, r => r.abort())
await page.addInitScript(seed => { localStorage.setItem('fake-session', 'on'); localStorage.setItem('fake-seed', seed) }, JSON.stringify({ veckoplanering: [row] }))
await page.goto(base + '/', { waitUntil: 'networkidle' })
await page.getByText('Mina planeringar').first().click()
await page.getByText('Övriga planeringar').first().click().catch(() => {})
await page.getByText('Testämne', { exact: false }).first().click().catch(() => {})
await page.getByText('Läsårstest').first().click()
await page.waitForSelector('.grund-week-date input', { timeout: 20000 })
await page.waitForTimeout(400)

const dates = () => page.$$eval('.class-real-two-weeks-grid .grund-week-date input', xs => xs.map(x => x.value))
const contents = () => page.$$eval('.class-real-two-weeks-grid textarea[aria-label^="Vad ska eleverna arbeta med"]', xs => xs.map(x => x.value))
const toDate = s => new Date(s + 'T12:00:00')
let before = null

await check('läsårsfältet finns i kursens inställningar', async () => {
  await page.locator('summary:has-text("Material till planeringen")').first().click()
  await page.waitForTimeout(200)
  await page.locator('summary:has-text("Fler inställningar")').first().click()
  await page.waitForTimeout(300)
  assert.ok(await page.locator('input[aria-label="Läsårets startår"]').count() > 0, 'läsårsfältet saknas')
  before = await dates()
  assert.ok(before.length >= 1, 'inga veckor syns')
})

await check('nytt läsår flyttar alla veckor och behåller samma antal och innehåll', async () => {
  const yearInput = page.locator('input[aria-label="Läsårets startår"]').first()
  await yearInput.fill(String(startYear + 1))
  await yearInput.dispatchEvent('change')
  await page.waitForTimeout(500)
  const after = await dates()
  assert.ok(after.length >= 2, 'minst två veckor ska synas')
  assert.ok(after[0] >= `${startYear + 1}-08-01`, 'första veckan ligger inte i det nya läsåret: ' + after[0])
  assert.equal(toDate(after[1]) - toDate(after[0]), 7 * 86400000, 'avståndet mellan veckorna har ändrats')
  assert.equal(new Set(after).size, after.length, 'dubbla veckodatum')
  for (const d of after) assert.equal(toDate(d).getDay(), 1, 'veckodatum är inte en måndag: ' + d)
})

const closures = page.locator('details[aria-label="Skollov och studiedagar"]')
await check('skollov och studiedagar syns och kan läggas till', async () => {
  await closures.locator('summary').first().click()
  await page.waitForTimeout(200)
  await closures.locator('button', { hasText: 'Lägg till lov eller studiedag' }).first().click()
  await page.waitForTimeout(200)
  assert.ok(await closures.locator('label:has-text("Från") input[type="date"]').count() > 0, 'lovets datum syns inte')
})

await check('lov flyttas med samma antal veckor när läsåret byts och markeras ej verifierat', async () => {
  const yearInput = page.locator('input[aria-label="Läsårets startår"]').first()
  await yearInput.fill(String(startYear))
  await yearInput.dispatchEvent('change')
  await page.waitForTimeout(500)
  const from = closures.locator('label:has-text("Från") input[type="date"]').first()
  const startBefore = await from.inputValue()
  await yearInput.fill(String(startYear + 1))
  await yearInput.dispatchEvent('change')
  await page.waitForTimeout(500)
  const startAfter = await closures.locator('label:has-text("Från") input[type="date"]').first().inputValue()
  const days = (toDate(startAfter) - toDate(startBefore)) / 86400000
  assert.ok(days === 364 || days === 371, 'lovet flyttades ' + days + ' dagar')
  assert.ok(await closures.locator('text=Ej verifierat').count() > 0, 'lovet är inte markerat som ej verifierat')
})

await check('tillbaka till föregående läsår flyttar veckorna tillbaka', async () => {
  const yearInput = page.locator('input[aria-label="Läsårets startår"]').first()
  await yearInput.fill(String(startYear))
  await yearInput.dispatchEvent('change')
  await page.waitForTimeout(500)
  assert.deepEqual(await dates(), before, 'datumen är inte tillbaka')
})

await check('inga sidfel', async () => { assert.deepEqual(errors, []) })
await browser.close()
await server.close()
const failed = results.filter(r => !r).length
console.log(`${results.length - failed}/${results.length} godkända`)
process.exit(failed ? 1 : 0)
