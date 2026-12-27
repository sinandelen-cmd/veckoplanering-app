// Inklistrad planering från Excel, Word och PDF med FIKTIV Supabase-klient. Körning: npm run test:ui:paste-sources
// Kontrollerar att texten läses in, att förhandsgranskningen visas innan något skrivs, och att veckorna fylls i
// först när användaren väljer Använd import. Inga externa anrop, inga riktiga konton eller data.
import { createRequire } from 'node:module'
import { createServer } from 'vite'
import assert from 'node:assert/strict'
import config from './vite.ui.config.mjs'

const require = createRequire(import.meta.url)
const { chromium } = require('playwright')
const server = await createServer(config)
await server.listen()
const base = 'http://localhost:5220'

const iso = d => d.toISOString().slice(0, 10)
const monday = new Date('2026-08-17T12:00:00') // fast måndag, vecka 34, så att vecka 35–37 finns i planen
const emptyWeeks = Array.from({ length: 21 }, (_, i) => { const d = new Date(monday); d.setDate(d.getDate() + 7 * i); return { weekNumber: i + 1, weekStart: iso(d), title: '', content: '', chapter: '', lessons: [], pages: [], assignments: [], links: [], keepVisibleExtra: false } })
const plan = { kind: 'arsplanering-v2', title: 'Paste-test', subject: 'Matematik', course: 'Paste-test kurs', schoolForm: 'Grundskola', schoolYear: 'Testår', entryType: 'lektion', studentColumns: 1, studentRows: 1, weeksData: emptyWeeks }
const row = { id: 'paste', user_id: '00000000-0000-4000-8000-000000000001', title: 'Paste-test kurs', subject: 'Matematik', school_year: 'Testår', content: JSON.stringify(plan), weeks: 21, published: false, public_slug: null, created_at: '2026-08-20T08:00:00Z', updated_at: '2026-08-20T08:00:00Z', class_name: null, start_date: null, week_start: null }

// Tre källor. Excel: tabbseparerat. Word: stycken med rubriker. PDF: text som kopierats med oregelbundna radbrytningar.
const SOURCES = [
  { name: 'Excel', text: 'Vecka\tMoment\tSidor\n35\tBråk och decimaltal\ts. 12-14\n36\tProcent och förändring\ts. 20-22\n' },
  { name: 'Word', text: 'Vecka 35\nBråk och decimaltal\nUppgift 1-5\n\nVecka 36\nProcent och förändring\nUppgift 6-9\n' },
  { name: 'PDF', text: 'Vecka 35 Bråk och\ndecimaltal s. 12-14\nVecka 36 Procent och\nförändring s. 20-22' },
]

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox'] })
const results = []
const check = async (name, fn) => { try { await fn(); results.push(true); console.log('PASS ' + name) } catch (e) { results.push(false); console.log('FAIL ' + name + ' :: ' + e.message.split('\n')[0]) } }

for (const src of SOURCES) {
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

  await check(`${src.name}: förhandsgranskning visas innan veckorna skrivs`, async () => {
    await page.locator('details.material-disclosure summary').first().click()
    await page.locator('.material-paste textarea').first().fill(src.text)
    await page.locator('button', { hasText: 'Skapa veckor av inklistrad text' }).first().evaluate(e => e.click())
    await page.waitForSelector('.import-preview', { timeout: 10000 })
    assert.match(await page.locator('.import-preview').innerText(), /Inget har ändrats ännu/, 'förhandsgranskningen säger inte att inget ändrats')
    assert.equal(await page.locator('.material-paste textarea').first().inputValue(), src.text, 'originaltexten försvann')
  })

  await check(`${src.name}: Använd import fyller i veckorna med texten`, async () => {
    await page.locator('.import-preview button', { hasText: 'Använd import' }).first().evaluate(e => e.click())
    await page.waitForTimeout(500)
    await page.locator('button', { hasText: 'Visa alla veckor' }).first().evaluate(e => e.click()).catch(() => {})
    await page.waitForTimeout(400)
    // Importerade moment och sidor ligger i textrutor, och innerText tar inte med dem. Läs därför rutornas värden.
    const values = (await page.evaluate(() => [...document.querySelectorAll('#lararvy textarea, #lararvy input')].map(e => e.value))).join('\n')
    assert.match(values, /Bråk och\s*decimaltal/, 'importen fyllde inte i texten om bråk')
    assert.match(values, /Procent och\s*förändring/, 'importen fyllde inte i texten om procent')
  })

  await check(`${src.name}: varje moment hamnar i rätt vecka`, async () => {
    // Läser den sparade planeringen (testklienten), eftersom vecka 35 och 36 inte nödvändigtvis syns i standardvyn.
    await page.waitForTimeout(4000)
    const saved = await page.evaluate(() => { const row = window.__fake.store.veckoplanering.find(r => r.id === 'paste'); return JSON.parse(row.content) })
    // Varje import ska ge två olika veckor: bråk i den första, procent i den andra, och bråk aldrig i samma vecka som procent.
    const bråk = saved.weeksData.filter(w => /Bråk och(?:\\n|\s)*decimaltal/.test(JSON.stringify(w)))
    const procent = saved.weeksData.filter(w => /Procent och(?:\\n|\s)*förändring/.test(JSON.stringify(w)))
    assert.equal(bråk.length, 1, `bråk ligger i ${bråk.length} veckor, väntat 1`)
    assert.equal(procent.length, 1, `procent ligger i ${procent.length} veckor, väntat 1`)
    assert.notEqual(bråk[0], procent[0], 'bråk och procent hamnade i samma vecka')
    // Veckonumret i texten (35 för bråk) ska stämma med veckans måndag i planeringen.
    const isoWeek = iso => { const d = new Date(iso + 'T00:00:00Z'); const day = (d.getUTCDay() + 6) % 7; d.setUTCDate(d.getUTCDate() - day + 3); const jan4 = new Date(Date.UTC(d.getUTCFullYear(), 0, 4)); return 1 + Math.round(((d - jan4) / 86400000 - 3 + ((jan4.getUTCDay() + 6) % 7)) / 7) }
    assert.equal(isoWeek(bråk[0].weekStart), 35, `bråk hamnade i vecka ${isoWeek(bråk[0].weekStart)} i stället för 35`)
    assert.equal(isoWeek(procent[0].weekStart), 36, `procent hamnade i vecka ${isoWeek(procent[0].weekStart)} i stället för 36`)
  })

  await check(`${src.name}: inga sidfel`, async () => { assert.deepEqual(errors, []) })
  await page.close()
}

await browser.close(); await server.close()
const passed = results.filter(Boolean).length
console.log(`\n${passed} av ${results.length} godkända`)
if (passed !== results.length) process.exitCode = 1
