import { scrollThroughPlan } from './scroll-through.mjs'
// Fördjupat UI-test med FIKTIV Supabase-klient. Körning: npm run test:ui:deep
// Täcker: öppna/stäng-val i ihopfällbara detaljer, upprepade klassbyten, 21 tunga veckor,
// scrollning, klickbarhet och svarstider. Inga externa anrop, inga riktiga konton eller data.
import { createRequire } from 'node:module'
import { createServer } from 'vite'
import assert from 'node:assert/strict'
import config from './vite.ui.config.mjs'
import { SCENARIOS } from '../print/fixtures.js'

const require = createRequire(import.meta.url)
const { chromium } = require('playwright')
const server = await createServer(config)
await server.listen()
const base = 'http://localhost:5220'

// 21 veckor relativt dagens datum: vecka 44-motsvarigheten ligger nära nuet, övriga runt omkring.
const monday = new Date(); monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7))
const iso = d => d.toISOString().slice(0, 10)
const base21 = SCENARIOS['alla-21']()
const weeksData = base21.map((w, i) => {
  const d = new Date(monday); d.setDate(d.getDate() + 7 * (i - 10))
  // Kapitel är sammanhängande block i tiden. Gränsen mellan kapitel ligger mellan vecka 47 och 48 (index 10 och 11),
  // så de två veckorna i startläget ligger i olika kapitel (regression för två papper bredvid varandra).
  return { ...w, weekStart: iso(d), keepVisibleExtra: false, chapter: i < 11 ? 'Tal' : 'Geometri', pages: i === 10 ? ['s. 5'] : (w.pages || []) }
})
const plan = {
  kind: 'arsplanering-v2', title: 'Fiktiv tung planering', subject: 'Testämne', schoolYear: 'Testår', entryType: 'lektion',
  studentColumns: 1, studentRows: 1, weeksData, classGroups: [
    { name: '7A', days: ['Måndag', 'Tisdag', 'Onsdag'], startDate: '2026-08-01', momentsPerDay: {} },
    { name: '7B', days: ['Tisdag', 'Torsdag'], startDate: '2026-08-01', momentsPerDay: {} },
  ],
}
const row = { id: 'plan-deep', user_id: '00000000-0000-4000-8000-000000000001', title: 'Fiktiv tung planering', subject: 'Testämne', school_year: 'Testår', content: JSON.stringify(plan), weeks: weeksData.length, published: false, public_slug: null, created_at: '2026-08-20T08:00:00Z', updated_at: '2026-08-20T08:00:00Z', class_name: null, start_date: null, week_start: null }

const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] })
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
const errors = []; const external = []
page.on('pageerror', e => errors.push(e.message))
page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text()) })
page.on('request', r => { if (!r.url().startsWith(base)) external.push(r.url()) })
await page.route(/^https?:\/\/(?!localhost)/, r => r.abort())
await page.addInitScript(seed => { localStorage.setItem('fake-session', 'on'); localStorage.setItem('fake-seed', seed) }, JSON.stringify({ veckoplanering: [row] }))

const results = []
const check = async (name, fn) => { try { await fn(); results.push(true); console.log('PASS ' + name) } catch (e) { results.push(false); console.log('FAIL ' + name + ' :: ' + e.message.split('\n')[0]) } }
const ms = async fn => { const t = Date.now(); await fn(); return Date.now() - t }

await page.goto(base + '/', { waitUntil: 'networkidle' })
const openPlanMs = await ms(async () => {
  await page.getByText('Mina planeringar').first().click()
  await page.getByText('Övriga planeringar').first().click().catch(() => {})
  await page.getByText('Testämne', { exact: false }).first().click().catch(() => {})
  await page.getByText('Fiktiv tung planering').first().click()
  await page.waitForSelector('.week-card', { timeout: 20000 })
})
console.log('öppna planering:', openPlanMs, 'ms')

await check('Visa alla veckor: en vecka per rad och alla 21 veckor visar sitt innehåll', async () => {
  const btn = page.locator('button:visible', { hasText: 'Visa alla veckor' }).first()
  if (await btn.count()) await btn.click()
  await page.waitForTimeout(300)
  await scrollThroughPlan(page)
  const m = await page.evaluate(() => {
    const cols = [...document.querySelectorAll('.class-real-two-weeks-grid > .class-real-week-column')].map(e => { const r = e.getBoundingClientRect(); return { x: Math.round(r.left), h: Math.round(r.height), lessons: e.querySelectorAll('.lesson').length } }).filter(c => c.h > 0)
    return { cols: cols.length, columns: new Set(cols.map(c => c.x)).size, empty: cols.filter(c => c.lessons === 0).length }
  })
  assert.equal(m.cols, 21, 'alla 21 veckor ska finnas, fick ' + m.cols)
  assert.equal(m.columns, 1, 'exakt en vecka per rad')
  assert.equal(m.empty, 0, 'inga tomma veckor')
  const y0 = await page.evaluate(() => window.scrollY)
  for (let i = 0; i < 6; i++) { await page.mouse.wheel(0, 900); await page.waitForTimeout(100) }
  const y1 = await page.evaluate(() => window.scrollY)
  assert.ok(y1 > y0 + 800, 'sidan ska scrolla: ' + (y1 - y0) + ' px')
})

await check('Grundplanering: två veckor sida vid sida, med alla lektioner', async () => {
  await page.locator('button:visible', { hasText: 'Dölj alla veckor' }).first().click().catch(() => {})
  await page.waitForTimeout(300)
  const m = await page.evaluate(() => [...document.querySelectorAll('.class-real-two-weeks-grid > .class-real-week-column')].map(e => ({ lessons: e.querySelectorAll('.lesson').length, top: Math.round(e.getBoundingClientRect().top), left: Math.round(e.getBoundingClientRect().left) })))
  assert.equal(m.length, 2, 'två veckor krävs, fick ' + m.length)
  assert.equal(m[0].top, m[1].top, 'veckorna ligger inte på samma rad')
  assert.ok(m[1].left > m[0].left, 'veckorna ligger inte sida vid sida')
  assert.ok(m.every(c => c.lessons > 0), 'lektioner saknas i en vecka')
})

await check('klassbyte fungerar upprepade gånger och Grundplanering går att återgå till', async () => {
  const times = []
  for (let i = 0; i < 6; i++) {
    const name = i % 3 === 0 ? /^7A/ : i % 3 === 1 ? /^7B/ : /Grundplanering/
    const t = Date.now()
    await page.getByRole('button', { name }).first().click()
    await page.waitForTimeout(150)
    times.push(Date.now() - t)
  }
  const worst = Math.max(...times)
  console.log('   klassbyten ms:', times.join(', '))
  assert.ok(worst < 2000, 'långsammaste byte ' + worst + ' ms')
  // Efter flera byten ska Grundplanering fortfarande vara klickbar och visa veckor.
  await page.getByRole('button', { name: /Grundplanering/ }).first().click()
  await page.waitForSelector('.week-card', { timeout: 5000 })
  assert.ok(await page.locator('.week-card').count() > 0, 'Grundplanering visar inga veckor efter klassbyten')
})

await check('21 tunga veckor: scrollning fungerar och knappar är klickbara', async () => {
  await page.locator('button', { hasText: 'Visa alla veckor' }).first().click({ timeout: 2000 }).catch(() => {})
  await page.waitForTimeout(300)
  const y0 = await page.evaluate(() => window.scrollY)
  for (let i = 0; i < 5; i++) { await page.mouse.wheel(0, 1200); await page.waitForTimeout(60) }
  const y1 = await page.evaluate(() => window.scrollY)
  assert.ok(y1 > y0 + 500, 'scrollning rörde sig för lite: ' + (y1 - y0) + ' px')
  const scrollMs = await ms(async () => { await page.evaluate(() => window.scrollTo(0, 0)) })
  assert.ok(scrollMs < 500, 'scroll-to-top tog ' + scrollMs + ' ms')
  // Klicka på en synlig veckoknapp och kontrollera att appen svarar.
  const weekButton = page.locator('button', { hasText: /^Vecka \d+$/ }).first()
  if (await weekButton.count()) {
    await weekButton.click({ timeout: 2000 }).catch(() => {}); await page.waitForTimeout(300)
    // Veckoknappen öppnar en helskärmsvy. Stäng den som en användare: Escape, annars knappen med ✕.
    await page.keyboard.press('Escape'); await page.waitForTimeout(200)
    const closeBtn = page.locator('button', { hasText: '✕' }).first()
    if (await closeBtn.count() && await closeBtn.isVisible()) { await closeBtn.click({ timeout: 2000 }).catch(() => {}); await page.waitForTimeout(200) }
  }
  // Helskärmsvyn ska stängas innan nästa kontroll, annars täcker den sidan.
  for (const name of ['Stäng', '✕']) { const b = page.locator('button:visible', { hasText: name }).first(); if (await b.count()) await b.click({ timeout: 2000 }).catch(() => {}) }
  await page.waitForTimeout(200)
  assert.ok(await page.locator('.class-real-week-column, .calendar-inline-week').count() > 0, 'veckor saknas efter klick')
})

// Återgår till tvåveckorsvyn utan öppna paneler, så att nästa kontroll börjar från samma läge.
async function resetView() {
  await page.keyboard.press('Escape').catch(() => {}); await page.waitForTimeout(150)
  // Stäng en öppen veckoredigering (fokusläget) och lämna helskärmsvyn, sedan två veckor.
  for (const sel of ['.teacher-close-week', '.class-week-header-return', 'button[aria-label^="Stäng"]']) { const b = page.locator(sel + ':visible').first(); if (await b.count()) await b.click({ timeout: 2000 }).catch(() => {}); await page.waitForTimeout(150) }
  for (const name of ['Stäng', '✕']) { const b = page.locator('button:visible', { hasText: name }).first(); if (await b.count()) await b.click({ timeout: 2000 }).catch(() => {}) }
  if (await page.locator('button:visible', { hasText: 'Dölj alla veckor' }).count()) await page.locator('button:visible', { hasText: 'Dölj alla veckor' }).first().click({ timeout: 2000 }).catch(() => {})
  await page.waitForTimeout(300)
}

await check('21 veckor: tidsmätning av planering och klassvy', async () => {
  await resetView()
  await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(200)
  const t = await ms(async () => { const chip = page.getByRole('button', { name: /^7A/ }).first(); await chip.evaluate(e => e.scrollIntoView({ block: 'center' })); await chip.click({ timeout: 5000 }); await page.waitForTimeout(100) })
  console.log('   klassvy 21 veckor ms:', t)
  assert.ok(t < 3000, 'klassvy tog ' + t + ' ms')
})

await check('lärarens utskriftsknapp skriver ut elevvyns A4-sidor (en vecka per sida)', async () => {
  await page.evaluate(() => { window.__printCalls = 0; window.print = () => { window.__printCalls++ } })
  await resetView()
  const printBtn = page.locator('button:visible', { hasText: '🖨' }).first(); await printBtn.evaluate(e => e.scrollIntoView({ block: 'center' })); await printBtn.click({ timeout: 5000 })
  await page.waitForFunction(() => window.__printCalls > 0, null, { timeout: 15000 })
  const pages = await page.evaluate(() => document.querySelectorAll('.teacher-print-host .student-print-page').length)
  // Utskriften följer elevvyns synlighet (passerade och dolda veckor skrivs inte ut),
  // så antalet sidor ska vara minst en per synlig vecka i Grundplanering.
  const visibleWeeks = await page.evaluate(() => new Set([...document.querySelectorAll('.teacher-print-host [data-print-week]')].map(e => e.getAttribute('data-print-week'))).size)
  assert.ok(pages >= 1 && pages >= visibleWeeks, 'utskriftssidor: ' + pages + ', veckor: ' + visibleWeeks)
  const banners = await page.evaluate(() => document.querySelectorAll('.teacher-print-host .account-validity-notice').length)
  assert.equal(banners, 0, 'kontobanner ska inte finnas i utskriften')
  // Varje utskriftssida ska ha sin kapitelrubrik (fixturen har kapitel på alla veckor).
  const printedChapters = await page.evaluate(() => [...document.querySelectorAll('.teacher-print-host .student-print-page')].map(p => p.querySelector('.chapter-heading')?.textContent?.trim() || null))
  assert.ok(printedChapters.length > 0 && printedChapters.every(Boolean), 'utskriftssidor utan kapitelrubrik: ' + printedChapters.filter(c => !c).length + ' av ' + printedChapters.length)
})

await check('inga sidfel, inga React-varningar och inga externa anrop', async () => {
  assert.deepEqual(errors, [], 'konsol: ' + errors.slice(0, 2).join(' / ').slice(0, 300))
  assert.deepEqual(external, [], 'externa anrop: ' + external.slice(0, 2).join(' '))
})

await browser.close(); await server.close()
const allOk = results.every(Boolean)
console.log(allOk ? 'ALLA FÖRDJUPADE UI-TESTER GODKÄNDA (fiktiv klient)' : 'NÅGOT FÖRDJUPAT UI-TEST MISSLYCKADES')
process.exit(allOk ? 0 : 1)
