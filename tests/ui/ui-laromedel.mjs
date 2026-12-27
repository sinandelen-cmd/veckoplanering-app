// Egna läromedel i läromedelssökningen med FIKTIV Supabase-klient.
// Körning: npm run test:ui:laromedel
// Ingen produktionsdata, inga riktiga konton, inga externa anrop.
// Kontrollerar:
//  - ett läromedel som läraren redan sparat visas i förslagen vid "Lägg till kurs" i rätt ämne
//  - ett nytt läromedel som skrivs in sparas på kontot när kursen skapas, och kursen skapas
import { createRequire } from 'node:module'
import { createServer } from 'vite'
import assert from 'node:assert/strict'
import config from './vite.ui.config.mjs'

const require = createRequire(import.meta.url)
const { chromium } = require('playwright')
const server = await createServer(config)
await server.listen()
const base = 'http://localhost:5220'
const UID = '00000000-0000-4000-8000-000000000001'
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox'] })
const results = []
const check = async (name, fn) => { try { await fn(); results.push(true); console.log('PASS ' + name) } catch (e) { results.push(false); console.log('FAIL ' + name + ' :: ' + e.message.split('\n').slice(0, 4).join(' | ')) } }

const course = { id: 'gy1', user_id: UID, title: 'Matematik 1a', subject: 'Matematik', school_year: '2026–2027', content: JSON.stringify({ kind: 'arsplanering-v2', title: 'Matematik 1a', subject: 'Matematik', course: 'Matematik 1a', schoolForm: 'gymnasiet', schoolYear: '2026–2027', weeksData: [] }), weeks: 0, published: false }
const ownBook = { id: 'own1', user_id: UID, title: 'Mitt eget Matematik 1a', subject: 'Matematik', school: 'Gymnasiet', publisher: '' }

const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } })
const page = await ctx.newPage()
await ctx.route(/^https?:\/\/(?!localhost)/, r => r.abort())
await ctx.addInitScript(s => { localStorage.setItem('fake-session', 'on'); localStorage.setItem('fake-persist', 'on'); localStorage.setItem('fake-seed', s) }, JSON.stringify({ veckoplanering: [course], laromedel: [ownBook] }))
await page.goto(base + '/', { waitUntil: 'networkidle' })
await page.waitForTimeout(400)

const btn = text => page.locator('button:visible', { hasText: text }).first()
async function subjectLevel() {
  await page.locator('button.library-folder:visible', { hasText: 'Gymnasiet' }).first().evaluate(e => e.click())
  await page.waitForTimeout(300)
  await page.locator('button.library-folder:visible', { hasText: 'Matematik' }).first().evaluate(e => e.click())
  await page.waitForTimeout(300)
}
async function openCourseDialog() {
  await subjectLevel()
  await btn('Lägg till kurs').evaluate(e => e.click())
  await page.waitForSelector('[aria-label="Skapa ny kurs"]', { timeout: 10000 })
  return page.locator('[aria-label="Skapa ny kurs"]')
}

await check('ett sparat eget läromedel visas i förslagen för rätt ämne', async () => {
  await openCourseDialog()
  const options = await page.locator('#create-course-textbooks option').evaluateAll(els => els.map(e => e.value))
  assert.ok(options.includes('Mitt eget Matematik 1a'), 'eget läromedel saknas i förslagen: ' + options.slice(0, 5).join(', '))
})

await check('ett nytt läromedel sparas på kontot när kursen skapas', async () => {
  await page.goto(base + '/', { waitUntil: 'networkidle' })
  await page.waitForTimeout(400)
  const dialog = await openCourseDialog()
  await dialog.locator('label', { hasText: 'Kursens namn' }).locator('input').fill('Matematik 1c')
  await dialog.locator('label', { hasText: 'Läromedel' }).locator('input').fill('Ny bok Testförlag')
  await dialog.locator('button', { hasText: 'Skapa kurs' }).evaluate(e => e.click())
  await page.waitForTimeout(1500)
  const stored = await page.evaluate(() => window.__fake.store.laromedel || [])
  assert.ok(stored.some(row => row.title === 'Ny bok Testförlag' && row.user_id === UID), 'läromedlet sparades inte på kontot')
  const plans = await page.evaluate(() => window.__fake.store.veckoplanering || [])
  assert.ok(plans.some(row => String(row.content).includes('Matematik 1c')), 'kursen skapades inte')
})

await browser.close()
await server.close()
const failed = results.filter(r => !r).length
console.log(failed ? `${failed} misslyckades` : `${results.length}/${results.length} godkända`)
process.exit(failed ? 1 : 0)
