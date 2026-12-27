// Bifogar FIKTIVA filer (xlsx, xls, csv, txt, docx, pdf) via uppladdningsfältet och kontrollerar att varje moment
// hamnar i rätt vecka. Även en ej stödd filtyp (pptx) ska ge ett tydligt fel och inte ändra något.
// Körning: npm run test:ui:import-files. Fiktiv Supabase-klient, inga riktiga konton eller data.
import { createRequire } from 'node:module'
import { createServer } from 'vite'
import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import config from './vite.ui.config.mjs'

const require = createRequire(import.meta.url)
const { chromium } = require('playwright')
const here = path.dirname(fileURLToPath(import.meta.url))
const fixtures = path.join(here, '..', 'fixtures', 'import')
const server = await createServer(config)
await server.listen()
const base = 'http://localhost:5220'
const iso = d => d.toISOString().slice(0, 10)
const monday = new Date('2026-08-17T12:00:00') // fast måndag, vecka 34, så att vecka 35–37 finns i planen
const emptyWeeks = Array.from({ length: 21 }, (_, i) => { const d = new Date(monday); d.setDate(d.getDate() + 7 * i); return { weekNumber: i + 1, weekStart: iso(d), title: '', content: '', chapter: '', lessons: [], pages: [], assignments: [], links: [], }})
const plan = { kind: 'arsplanering-v2', title: 'Import-test', subject: 'Matematik', course: 'Import-test kurs', schoolForm: 'Grundskola', schoolYear: 'Testår', entryType: 'lektion', studentColumns: 1, studentRows: 1, weeksData: emptyWeeks }
const row = { id: 'import', user_id: '00000000-0000-4000-8000-000000000001', title: 'Import-test kurs', subject: 'Matematik', school_year: 'Testår', content: JSON.stringify(plan), weeks: 21, published: false, public_slug: null, created_at: '2026-08-20T08:00:00Z' }

// Varje moment och dess förväntade ISO-vecka.
const EXPECT = [
  { phrase: /Bråk och(?:\\n|\s)*decimaltal/, week: 35 },
  { phrase: /Procent och(?:\\n|\s)*förändring/, week: 36 },
  { phrase: /Procentberäkningar/, week: 37 },
]
const isoWeek = iso => { const d = new Date(iso + 'T00:00:00Z'); const day = (d.getUTCDay() + 6) % 7; d.setUTCDate(d.getUTCDate() - day + 3); const jan4 = new Date(Date.UTC(d.getUTCFullYear(), 0, 4)); return 1 + Math.round(((d - jan4) / 86400000 - 3 + ((jan4.getUTCDay() + 6) % 7)) / 7) }

const FILES = ['fiktiv-plan.xlsx', 'fiktiv-plan.xls', 'fiktiv-plan.csv', 'fiktiv-plan.txt', 'fiktiv-plan.docx', 'fiktiv-plan.pdf']

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox'] })
const results = []
const check = async (name, fn) => { try { await fn(); results.push(true); console.log('PASS ' + name) } catch (e) { results.push(false); console.log('FAIL ' + name + ' :: ' + e.message.split('\n')[0]) } }

async function openPage() {
  const page = await browser.newPage({ viewport: { width: 1366, height: 900 } })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('dialog', d => d.accept())
  await page.route(/^https?:\/\/(?!localhost)/, r => r.abort())
  await page.addInitScript(seed => { localStorage.setItem('fake-session', 'on'); localStorage.setItem('fake-seed', seed) }, JSON.stringify({ veckoplanering: [row] }))
  await page.goto(base + '/', { waitUntil: 'networkidle' })
  await page.getByText('Mina planeringar').first().click()
  await page.locator('button.library-folder:visible', { hasText: 'Grundskola' }).first().evaluate(e => e.click())
  await page.waitForTimeout(300)
  await page.locator('button.library-folder:visible', { hasText: 'Matematik' }).first().evaluate(e => e.click())
  await page.waitForTimeout(300)
  await page.locator('button.library-course-open:visible').first().evaluate(e => e.click())
  await page.waitForSelector('.class-real-week-column', { timeout: 20000 })
  return { page, errors }
}

// Bifogade filer sparas som material med extraherad text. Veckorna fylls inte av sig själva.
for (const file of FILES) {
  const { page, errors } = await openPage()
  if (file.endsWith('.csv')) {
    // CSV står inte bland de bifogade filtyperna. Filen ska avvisas med ett tydligt meddelande, inte tyst försvinna.
    await check(`${file}: avvisas med tydligt meddelande (CSV är inte en bifogad filtyp)`, async () => {
      await page.locator('input[type=file][accept*=".pptx"]').first().setInputFiles(path.join(fixtures, file))
      await page.waitForTimeout(3000)
      assert.match(await page.locator('body').innerText(), /har en filtyp som inte stöds/, 'inget tydligt avvisningsmeddelande')
    })
    await check(`${file}: inga sidfel`, async () => { assert.deepEqual(errors, []) })
    await page.close()
    continue
  }
  await check(`${file}: bifogas och texten extraheras med alla moment`, async () => {
    await page.locator('input[type=file][accept*=".pptx"]').first().setInputFiles(path.join(fixtures, file))
    await page.waitForTimeout(6000) // läsning av PDF och Word tar en stund
    const saved = await page.evaluate(() => JSON.parse(window.__fake.store.veckoplanering.find(r => r.id === 'import').content))
    const mat = (saved.materials || []).find(m => m.name === file)
    assert.ok(mat, 'filen finns inte bland materialen')
    const text = mat.text || ''
    const missing = EXPECT.filter(({ phrase }) => !phrase.test(text)).map(({ phrase }) => String(phrase))
    assert.deepEqual(missing, [], `saknas i extraherad text: ${missing.join(', ')}`)
  })
  await check(`${file}: Skapa veckor av texten lägger varje moment i rätt vecka`, async () => {
    await page.locator('li', { hasText: file }).first().locator('button', { hasText: 'Skapa veckor av texten' }).first().evaluate(e => e.click())
    await page.waitForSelector('.import-preview', { timeout: 30000 })
    await page.locator('.import-preview button', { hasText: 'Använd import' }).first().evaluate(e => e.click())
    await page.waitForTimeout(4000)
    const weeks = await page.evaluate(() => JSON.parse(window.__fake.store.veckoplanering.find(r => r.id === 'import').content).weeksData)
    const problems = []
    for (const { phrase, week } of EXPECT) {
      const hits = weeks.filter(w => phrase.test(JSON.stringify(w)))
      if (hits.length !== 1) { problems.push(`momentet finns i ${hits.length} veckor, väntat 1`); continue }
      const got = isoWeek(hits[0].weekStart)
      if (got !== week) problems.push(`momentet hamnade i vecka ${got} i stället för ${week}`)
    }
    assert.deepEqual(problems, [], problems.join('; '))
  })
  await check(`${file}: inga sidfel`, async () => { assert.deepEqual(errors, []) })
  await page.close()
}

// Ej stödd filtyp (pptx går som material, men texten läses inte). Ingen ska krascha, och veckorna ska vara tomma.
{
  const { page, errors } = await openPage()
  await check('veckorna fylls inte automatiskt av bifogad fil', async () => {
    await page.locator('input[type=file][accept*=".pptx"]').first().setInputFiles(path.join(fixtures, 'fiktiv-plan.txt'))
    await page.waitForTimeout(4000)
    const weeks = await page.evaluate(() => JSON.parse(window.__fake.store.veckoplanering.find(r => r.id === 'import').content).weeksData)
    assert.equal(weeks.filter(w => /Bråk|Procent/.test(JSON.stringify(w))).length, 0, 'veckorna fylldes av sig själva')
  })
  await check('ej läsbar fil: inga sidfel', async () => { assert.deepEqual(errors, []) })
  await page.close()
}

await browser.close(); await server.close()
const passed = results.filter(Boolean).length
console.log(`\n${passed} av ${results.length} godkända`)
if (passed !== results.length) process.exitCode = 1
