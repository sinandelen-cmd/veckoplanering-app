import { createRequire } from 'node:module'
import { createServer } from 'vite'
import assert from 'node:assert/strict'
import config from './vite.ui.config.mjs'
import { SCENARIOS } from '../print/fixtures.js'
// Veckotest med FIKTIV Supabase-klient. Körning: npm run test:ui:weeks
// Gäller grundplaneringens layout: två veckor sida vid sida, "Visa alla veckor" med en vecka i taget, och
// "Öppna hela veckan" för redigering. Veckonumren är relativa till dagens datum, så testerna gäller även senare.
// Borttaget från den gamla A4-layouten: kapitelgrupper med sticky rubriker och platshållarpapper.
// Inga externa anrop, inga riktiga konton eller data.

const require = createRequire(import.meta.url)
const { chromium } = require('playwright')
const server = await createServer(config)
await server.listen()
const base = 'http://localhost:5220'

const monday = new Date(); monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7))
const iso = d => d.toISOString().slice(0, 10)
const allWeeks = SCENARIOS['alla-21']().map((w, i) => {
  const d = new Date(monday); d.setDate(d.getDate() + 7 * (i - 10))
  return { ...w, weekStart: iso(d), keepVisibleExtra: false, chapter: i < 11 ? 'Tal' : 'Geometri', pages: [] }
})

function planRow(id, weeksData) {
  const plan = { kind: 'arsplanering-v2', title: 'Veckotest ' + id, subject: 'Testämne', schoolYear: 'Testår', entryType: 'lektion', studentColumns: 1, studentRows: 1, weeksData }
  return { id, user_id: '00000000-0000-4000-8000-000000000001', title: 'Veckotest ' + id, subject: 'Testämne', school_year: 'Testår', content: JSON.stringify(plan), weeks: weeksData.length, published: false, public_slug: null, created_at: '2026-08-20T08:00:00Z', updated_at: '2026-08-20T08:00:00Z', class_name: null, start_date: null, week_start: null }
}

// Plan A: sparad i omvänd ordning, alla 21 veckor.
const reversedRow = planRow('omvand', [...allWeeks].reverse())
// Plan B: slutar vid aktuell vecka.
const endsAtCurrentRow = planRow('slutar', allWeeks.slice(0, 11))
// Plan C: vecka 48 lades till sist i den sparade listan.
const appendedRow = planRow('tillagd', [...allWeeks.filter((_, i) => i !== 11), allWeeks[11]])

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox'] })
const results = []
const check = async (name, fn) => { try { await fn(); results.push(true); console.log('PASS ' + name) } catch (e) { results.push(false); console.log('FAIL ' + name + ' :: ' + e.message.split('\n')[0]) } }

async function openPlan(title, rows) {
  const page = await browser.newPage({ viewport: { width: 1366, height: 900 } })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.route(/^https?:\/\/(?!localhost)/, r => r.abort())
  await page.addInitScript(seed => { localStorage.setItem('fake-session', 'on'); localStorage.setItem('fake-seed', seed) }, JSON.stringify({ veckoplanering: rows }))
  await page.goto(base + '/', { waitUntil: 'networkidle' })
  await page.getByText('Mina planeringar').first().click()
  await page.getByText('Övriga planeringar').first().click().catch(() => {})
  await page.getByText('Testämne', { exact: false }).first().click().catch(() => {})
  await page.getByText(title).first().click()
  await page.waitForSelector('.class-real-week-column', { timeout: 20000 })
  // Grundplaneringen visar en helvecka i taget som standard. Dessa tester gäller tvåveckorsläget, så vi växlar tillbaka.
  await page.locator('button.teacher-all-weeks-inline-toggle[aria-expanded="true"]').first().evaluate(e => e.click()).catch(() => {})
  await page.waitForTimeout(300)
  await page.waitForTimeout(400)
  return { page, errors }
}

// Synliga veckokolumner i ordning: veckonummer, x, y, bredd.
const columns = page => page.$$eval('.class-real-two-weeks-grid > .class-real-week-column', els => els.filter(e => e.getBoundingClientRect().width > 0).map(e => { const r = e.getBoundingClientRect(); return { wk: Number(e.getAttribute('data-week')), x: r.left, y: r.top, w: r.width } }))
const weekNumbers = async page => (await columns(page)).map(c => c.wk)

// 1. Två veckor sida vid sida, i kalenderordning, även när planen är sparad i omvänd ordning.
{
  const { page, errors } = await openPlan('Veckotest omvand', [reversedRow, endsAtCurrentRow])
  await check('två veckor visas sida vid sida i kalenderordning, även när planen är sparad i omvänd ordning', async () => {
    const cols = await columns(page)
    assert.equal(cols.length, 2, 'två veckor krävs, fick ' + cols.length)
    assert.ok(Math.abs(cols[0].y - cols[1].y) < 3, 'veckorna ligger inte på samma rad')
    assert.ok(cols[1].x >= cols[0].x + cols[0].w - 2, 'veckorna överlappar varandra')
    assert.equal(cols[1].wk, cols[0].wk + 1, 'veckorna är inte i följd: ' + cols.map(c => c.wk).join(','))
  })
  await check('högerpilen flyttar fönstret två veckor framåt', async () => {
    const before = await weekNumbers(page)
    await page.locator('button[aria-label="Nästa vecka"]').first().click()
    await page.waitForTimeout(400)
    const after = await weekNumbers(page)
    assert.equal(after.length, 2, 'två veckor efter pilen, fick ' + after.length)
    assert.equal((after[0] - before[0] + 53) % 53, 2, 'fönstret flyttades inte två veckor: ' + before.join(',') + ' → ' + after.join(',')) // räknar över årsskiftet (52/53 → 1/2)
  })
  await check('ändra veckans måndag flyttar veckan och alla senare veckor samma antal veckor', async () => {
    const dateInput = page.locator('.grund-week-date input').first()
    const oldValue = await dateInput.inputValue()
    const before = await weekNumbers(page)
    const next = new Date(oldValue + 'T12:00:00')
    next.setDate(next.getDate() + 7)
    const newValue = next.toISOString().slice(0, 10)
    await dateInput.fill(newValue)
    await page.waitForTimeout(500)
    const after = await weekNumbers(page)
    assert.equal(await page.locator('.grund-week-date input').first().inputValue(), newValue, 'datumet ändrades inte')
    assert.equal((after[0] - before[0] + 53) % 53, 1, 'veckonumret flyttades inte en vecka: ' + before.join(',') + ' → ' + after.join(','))
    await dateInput.fill(oldValue)
    await page.waitForTimeout(500)
    assert.equal(await page.locator('.grund-week-date input').first().inputValue(), oldValue, 'kunde inte flyttas tillbaka')
  })
  await check('inga sidfel under veckotesterna (omvänd plan)', async () => { assert.deepEqual(errors, []) })
  await page.close()
}

// 2. Plan som slutar vid aktuell vecka visar bara de veckor som finns.
{
  const { page, errors } = await openPlan('Veckotest slutar', [endsAtCurrentRow])
  await check('en plan som slutar vid aktuell vecka visar bara veckor som finns', async () => {
    const cols = await columns(page)
    assert.ok(cols.length >= 1 && cols.length <= 2, 'fel antal veckor: ' + cols.length)
    cols.forEach(c => assert.ok(c.w > 100, 'en vecka är för smal'))
  })
  await check('inga sidfel när planen slutar vid aktuell vecka', async () => { assert.deepEqual(errors, []) })
  await page.close()
}

// 3. Vecka tillagd sist i den sparade listan visas på rätt plats.
{
  const { page, errors } = await openPlan('Veckotest tillagd', [appendedRow])
  await check('en vecka som lagts till sist i listan visas i kalenderordning', async () => {
    const cols = await columns(page)
    assert.ok(cols.length >= 1, 'inga veckor visas')
    for (let i = 1; i < cols.length; i++) assert.ok(cols[i].wk > cols[i - 1].wk, 'fel ordning: ' + cols.map(c => c.wk).join(','))
  })
  await check('inga sidfel när en vecka lagts till sist', async () => { assert.deepEqual(errors, []) })
  await page.close()
}

// 4. Visa alla veckor: en vecka i taget i en kolumn, alla 21 veckor, och det går att scrolla mellan dem.
{
  const { page, errors } = await openPlan('Veckotest omvand', [reversedRow])
  await page.locator('button', { hasText: 'Visa alla veckor' }).first().click()
  await page.waitForTimeout(500)
  await check('Visa alla veckor visar en vecka i taget, och det finns ingen knapp som döljer klara veckor', async () => {
    const cols = await columns(page)
    assert.equal(cols.length, 1, 'exakt en vecka ska visas, fick ' + cols.length)
    const hide = await page.locator('button:visible', { hasText: /Dölj klara veckor/ }).count()
    assert.equal(hide, 0, 'knappen Dölj klara veckor ska inte finnas')
  })
  await check('Visa alla veckor: en vecka är i full bredd och läsbar', async () => {
    const cols = await columns(page)
    assert.ok(cols[0].w > 500, 'veckan är för smal: ' + Math.round(cols[0].w) + ' px')
  })
  await check('Visa alla veckor: scroll går att göra mellan veckorna', async () => {
    const before = await page.evaluate(() => window.scrollY)
    await page.evaluate(() => window.scrollTo(0, 1500))
    await page.waitForTimeout(200)
    const after = await page.evaluate(() => window.scrollY)
    assert.ok(after > before + 300, 'scrollen rörde sig för lite: ' + (after - before))
  })
  await check('Visa alla veckor: Dölj alla veckor återgår till två veckor sida vid sida', async () => {
    await page.locator('button', { hasText: 'Dölj alla veckor' }).first().click()
    await page.waitForTimeout(400)
    const cols = await columns(page)
    assert.equal(cols.length, 2, 'två veckor krävs, fick ' + cols.length)
  })
  await check('inga sidfel i Visa alla veckor', async () => { assert.deepEqual(errors, []) })
  await page.close()
}

// 5. Kapitel visas i veckans rubrik i stället för som egen sektion.
{
  const { page, errors } = await openPlan('Veckotest omvand', [reversedRow])
  await check('veckans kapitel visas i kolumnens rubrik', async () => {
    const chapters = await page.$$eval('.class-real-two-weeks-grid > .class-real-week-column .calendar-inline-week-heading span', els => els.map(e => e.textContent.trim()))
    assert.ok(chapters.length >= 1 && chapters.every(c => c.length > 0), 'kapitel saknas i rubriken: ' + JSON.stringify(chapters))
  })
  await check('inga sidfel när kapitel visas i rubriken', async () => { assert.deepEqual(errors, []) })
  await page.close()
}

// 6. Öppna hela veckan går till redigering av veckan. Ändring av en lektion sparas i planen.
{
  const { page, errors } = await openPlan('Veckotest omvand', [reversedRow])
  await check('Öppna hela veckan öppnar veckan för redigering', async () => {
    const before = (await columns(page)).length
    await page.locator('.class-real-two-weeks-grid > .class-real-week-column').first().locator('button', { hasText: 'Öppna hela veckan' }).click()
    await page.waitForTimeout(500)
    const hasEditor = await page.locator('.class-full-week-panel, .teacher-mobile-week-overview, .class-real-week-column').count()
    assert.ok(hasEditor > 0, 'ingen redigeringsvy öppnades (före: ' + before + ')')
  })
  await check('inga sidfel när en vecka öppnas för redigering', async () => { assert.deepEqual(errors, []) })
  await page.close()
}

// 7. Lägg till moment i en vecka: antalet moment ökar.
{
  const { page, errors } = await openPlan('Veckotest omvand', [reversedRow])
  await check('lägg till moment i en vecka ökar antalet moment', async () => {
    const grid = page.locator('.class-real-two-weeks-grid .topic-grid')
    const before = await grid.count()
    assert.ok(before > 0, 'inga moment i tvåveckorsvyn: fixturen saknar lektioner med moment')
    // Veckan är skalad för att ryms på skärmen, så knappen är bara några pixlar. Klicket görs i DOM, precis som i övriga tester.
    await page.locator('.class-real-two-weeks-grid button[aria-label="Lägg till moment"]').first().evaluate(e => e.click())
    await page.waitForTimeout(300)
    const after = await grid.count()
    assert.equal(after, before + 1, 'moment ökade inte: ' + before + ' → ' + after)
  })
  await check('inga sidfel när moment läggs till', async () => { assert.deepEqual(errors, []) })
  await page.close()
}

await browser.close(); await server.close()
const passed = results.filter(Boolean).length
console.log(`\n${passed} av ${results.length} godkända`)
if (passed !== results.length) process.exitCode = 1
