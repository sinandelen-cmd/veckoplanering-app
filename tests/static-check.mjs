import fs from 'node:fs'
import assert from 'node:assert/strict'
const app = fs.readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8')
const printSource = fs.readFileSync(new URL('../src/printFit.js', import.meta.url), 'utf8')
const css = fs.readFileSync(new URL('../src/App.css', import.meta.url), 'utf8')
const sql = fs.readFileSync(new URL('../supabase-migration.sql', import.meta.url), 'utf8')
const wrangler = fs.readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8')
assert.match(app, /sanitizeForStudents/)
assert.match(app, /function sanitizeForStudents\(plan\)/)
assert.match(app, /weeksData: sourceWeeks/)
assert.match(app, /!week\.hidden/)
assert.match(app, /published_content/)
assert.match(app, /rpc\('get_public_annual_plan'/)
assert.doesNotMatch(app, /eq\('published', true\).*eq\('public_slug'/s)
assert.match(sql, /create table if not exists public\.veckoplanering/)
assert.match(sql, /published_content text/)
assert.match(sql, /security definer/)
assert.match(sql, /revoke all on function public\.get_public_annual_plan/)
assert.match(sql, /drop policy if exists "Public can view published annual plans"/)
assert.match(wrangler, /"pages_build_output_dir"\s*:\s*"\.\/dist"/)
assert.doesNotMatch(wrangler, /"assets"|"previews"/)
assert.match(fs.readFileSync(new URL('../public/_redirects', import.meta.url), 'utf8'), /^\/\*\s+\/index\.html\s+200/m)
// Regression checks for the student view and publication safety.
assert.match(app, /const pageSize = Math\.min\(6, columns \* rows\)/)
assert.match(app, /\? studentWeeks\s*:/)
assert.match(app, /const printGroups = singlePrintWeek \? \[\{ weeks: studentWeeks\.filter\(week => week\.weekStart === singlePrintWeek\) \}\] : \(activeFit\?\.groups \|\| studentWeeks\.map\(week => \(\{ weeks: \[week\], flow: false \}\)\)\)/)
// Långa veckor får brytas mellan lektioner, aldrig avsiktligt mitt i en lektion.
assert.match(css, /\.student-print-page \.student-week-card,[\s\S]*?break-inside: auto !important/)
assert.match(css, /\.student-print-page \.lesson \{[\s\S]*?break-inside: avoid-page !important/)
assert.match(css, /\.student-print-page \.lesson-heading \{[\s\S]*?break-after: avoid-page !important/)
assert.match(app, /printWeekStart=\{singlePrintWeek\}/)
assert.match(app, /printWeekStart \? studentWeeks\.filter\(week => week\.weekStart === printWeekStart\)/)
assert.doesNotMatch(app, /className="print-single-week"/)
assert.match(app, /window\.addEventListener\('afterprint', clearPrintSelection\)/)
assert.match(app, /printGroups\[printPage\]\?\.weeks/)
assert.match(app, /function isoWeekYear\(dateString\)/)
assert.match(app, /weekStart \|\| `number-\$\{other\.weekNumber\}`/)
assert.match(app, /\.sort\(\(a, b\) => \(a\.weekStart \|\| ''\)\.localeCompare\(b\.weekStart \|\| ''\)\)/)
assert.match(app, /const keepPublished = !publish && databasePublished/)
assert.match(app, /\.select\('published,public_slug'\)/)
assert.match(app, /publishedPayload = publish \? sanitizeForStudents\(payload\) : null/)
assert.match(app, /JSON\.stringify\(latestPlanRef\.current\) === savedPlanRef\.current/)
// Draft saves must not overwrite the snapshot students currently see.
assert.match(app, /\.\.\.\(publish \|\| !selectedId \? publicationFields\(publish, false, slug, publishedPayload\) : \{\}\)/)
assert.match(app, /const publishedPayload = publish \? sanitizeForStudents\(payload\) : null/)
assert.match(app, /if \(busy\) return\s+if \(plan\.legacyFormat\)[^\n]*\s+if \(!String\(plan\.title/)
// Äldre planeringar (veckoplaneringar m.fl.) sparas aldrig över från appen.
assert.match(app, /äldre format och sparas inte över/)
assert.match(app, /\.eq\('id', row\.id\)\.eq\('user_id', session\.user\.id\)\.select\('id'\)\.single\(\)/)
assert.doesNotMatch(app, /max="52"/)
// Execute the pure date/week functions against real year-boundary examples.
const extractFunction = (name, nextMarker) => {
  const start = app.indexOf(`function ${name}(`)
  assert.ok(start >= 0, `Missing function: ${name}`)
  const end = app.indexOf(nextMarker, start)
  assert.ok(end > start, `Missing end marker for ${name}`)
  return app.slice(start, end)
}
const calendarWeekNumber = new Function(extractFunction('calendarWeekNumber', 'const MONTH_PASTELS') + '; return calendarWeekNumber')()
const isoWeekYear = new Function(extractFunction('isoWeekYear', 'function ImportantDatesForWeek') + '; return isoWeekYear')()
for (const [date, number, year] of [
  ['2026-12-28', 53, 2026],
  ['2027-01-01', 53, 2026],
  ['2027-01-04', 1, 2027],
  ['2028-01-03', 1, 2028],
  ['2029-12-31', 1, 2030],
]) {
  assert.equal(calendarWeekNumber(date), number, `Wrong ISO week for ${date}`)
  assert.equal(isoWeekYear(date), year, `Wrong ISO week year for ${date}`)
}
// Run the same pagination arithmetic as the student view with boundary sizes.
for (const [columns, rows, expected] of [[3, 2, 6], [2, 2, 4], [1, 2, 2], [3, 99, 6]]) {
  const clampedColumns = Math.max(1, Math.min(3, columns))
  const clampedRows = Math.max(1, Math.min(Math.floor(6 / clampedColumns), rows))
  const pageSize = Math.min(6, clampedColumns * clampedRows)
  assert.equal(pageSize, expected)
  const weekIds = Array.from({ length: 13 }, (_, i) => i + 1)
  const pages = Math.ceil(weekIds.length / pageSize)
  const actual = Array.from({ length: pages }, (_, page) => weekIds.slice(page * pageSize, (page + 1) * pageSize)).flat()
  assert.deepEqual(actual, weekIds, 'Pagination must neither duplicate nor skip weeks')
}
// Automatisk programuppdatering: ingen manuell notis, ingen bekräftelseknapp, ingen service worker.
const appVersion = fs.readFileSync(new URL('../src/appVersion.js', import.meta.url), 'utf8')
const weeklyApp = fs.readFileSync(new URL('../src/weekly/App.jsx', import.meta.url), 'utf8')
const viteConfig = fs.readFileSync(new URL('../vite.config.js', import.meta.url), 'utf8')
const headers = fs.readFileSync(new URL('../public/_headers', import.meta.url), 'utf8')
const allSource = [app, weeklyApp, appVersion, fs.readFileSync(new URL('../src/main.jsx', import.meta.url), 'utf8')].join('\n')
assert.equal(fs.existsSync(new URL('../src/UpdateNotices.jsx', import.meta.url)), false, 'Den manuella notisfunktionen ska vara borttagen')
assert.doesNotMatch(allSource, /UpdateNotices|Bekräfta och ladda om|Skicka senaste programuppdateringen|app_update_/)
assert.doesNotMatch(allSource, /serviceWorker|navigator\.serviceWorker|caches\.open/, 'Ingen service worker eller egen cache ska användas')
assert.match(appVersion, /export function startAutoUpdate\(\)/)
assert.match(appVersion, /fetch\(`\$\{VERSION_URL\}\?t=\$\{Date\.now\(\)\}`, \{ cache: 'no-store' \}\)/)
assert.match(appVersion, /if \(!pendingBuildId \|\| hasUnsavedWork\(\)\) return/, 'Ingen omladdning får ske med osparat arbete')
assert.match(appVersion, /readGuard\(\) === pendingBuildId/, 'Loopskydd saknas')
assert.match(app, /setUnsavedWork\('arsplanering', isDirty \|\| busy\)/)
assert.match(weeklyApp, /setUnsavedWork\('veckoplanering', hasUnsaved\)/)
assert.match(viteConfig, /__APP_BUILD_ID__/)
assert.match(viteConfig, /fileName: 'version\.json'/)
assert.match(headers, /\/version\.json\n\s+Cache-Control: no-store/)
assert.match(headers, /\/index\.html\n\s+Cache-Control: no-cache/)
assert.match(headers, /\/veckoplanering\.html\n\s+Cache-Control: no-cache/)
// A4-utskrift: utskriftssidorna ska vara aktiva och mätningen ska använda samma utskriftsregler.
assert.match(app, /const UTSKRIFT_AKTIV = true/)
assert.match(app, /\{UTSKRIFT_AKTIV && printPage === null && studentWeeks\.length > 0 && <div className="student-print-pages">/)
assert.match(app, /className="a4-measure" ref=\{measureRef\}/)
assert.match(fs.readFileSync(new URL('../src/printFit.js', import.meta.url), 'utf8'), /const A4_CONTENT_MM = 297 - 2 \* 9/)
assert.match(fs.readFileSync(new URL('../src/printFit.js', import.meta.url), 'utf8'), /export const MIN_PRINT_SCALE = 0\.5/)
assert.doesNotMatch(app, /\{AVSTANGD_GRANSSNITT && printPage === null && studentWeeks/)
// Osparat arbete i veckoplaneringen: ifyllt formulär (även utan titel) och öppen redigering skyddas mot automatisk omladdning.
assert.match(weeklyApp, /const formHasContent = Boolean\(titel\.trim\(\)\)/)
assert.match(weeklyApp, /Object\.values\(innehall\)\.some/)
assert.match(weeklyApp, /setUnsavedWork\('veckoplanering', hasUnsaved\)/)
console.log('Static security/routing checks: OK')

// Lovförslag får inte dupliceras efter att läraren har flyttat datumet.
assert.match(app, /suggestionKey: `\$\{name\}-\$\{start\.slice\(0, 4\)\}`/)
assert.match(app, /old\.suggestionKey === item\.suggestionKey/)
// Utskriften använder hela veckogrupper och ska inte döljas för hjälpmedel.
assert.match(app, /printGroups\[printPage\]\?\.weeks/)
assert.doesNotMatch(app, /className="student-print-pages" aria-hidden="true"/)

assert.match(app, /student-print-spacious/)
assert.match(css, /student-print-page\.student-print-spacious/)
assert.match(css, /break-inside: avoid-page !important/)

const municipalitiesSource = fs.readFileSync(new URL('../src/swedishMunicipalities.js', import.meta.url), 'utf8')
const countyBlocks = [...municipalitiesSource.matchAll(new RegExp('"[^"]+ län": \\[([\\s\\S]*?)\\]', 'g'))]
assert.equal(countyBlocks.length, 21, 'Sverige ska ha 21 län')
assert.equal(countyBlocks.reduce((sum, [, block]) => sum + [...block.matchAll(/"[^"]+"/g)].length, 0), 290, 'Sverige ska ha 290 kommuner')
assert.match(municipalitiesSource, /"Håbo"/)
assert.match(municipalitiesSource, /"Ängelholm"/)

const nationalExams = fs.readFileSync(new URL('../src/nationalExams.js', import.meta.url), 'utf8')
assert.match(app, /nationalExamsForPlan\(plan\)/)
assert.match(app, /nationalExams=\{nationalExamsForPlan\(plan\)\}/)
assert.ok(app.includes('🔒 Nationellt prov:'))
assert.match(nationalExams, /2027-03-17/)
assert.match(nationalExams, /2027-05-14/)
assert.match(nationalExams, /locked:true/)

assert.match(app, /verified: false, name: name/)
assert.match(app, /checked=\{item.verified === true\}/)
assert.match(app, /Skolledigt \(ej verifierat\)/)

assert.match(app, /startDate: e\.target\.value, verified: false/)
assert.match(app, /endDate: e\.target\.value, verified: false/)
assert.match(app, /toIsoDate\(date\) === value/)

assert.doesNotMatch(app, /JSON\.stringify\(week\)\.length/)


assert.match(app, /weekContentScore = week =>/)
assert.match(app, /topic\.links\?\.length \|\| 0/)

assert.match(app, /week\.lessons\.filter\(lesson => lesson && typeof lesson === 'object'\)/)
assert.match(app, /lesson\.topics\.filter\(topic => topic && typeof topic === 'object'\)/)

assert.match(app, /parsed\.username \|\| parsed\.password/)
assert.match(app, /host === 'drive\.google\.com'/)
assert.match(app, /host\.endsWith\('\.sharepoint\.com'\)/)
assert.match(app, /week\.links\.filter\(v => typeof v === 'string' && resourceInfo\(v\)\)\.map\(v => v\.trim\(\)\)/)

assert.match(app, /publish && !automatic && !sanitizeForStudents\(\{ \.\.\.plan, weeksData: weeks \}\)\.weeksData\.length/)
assert.match(app, /Det finns inga synliga veckor att publicera/)

assert.match(app, /if \(selectedId\) \{\s*const \{ data: existing, error: lookupError \}/)
assert.match(app, /const slug = publish \? \(databaseSlug \|\| buildSlug\(plan\)\)/)
assert.match(app, /\.\.\.\(publish \|\| !selectedId \? publicationFields/)

assert.match(app, /publish && weeks\.some\(week => week && !week\.hidden && !validSchoolClosure/)
assert.match(app, /En synlig vecka saknar giltigt startdatum/)

assert.match(app, /function isSchoolYear2026_27\(value\)/)
assert.match(app, /!isSchoolYear2026_27\(plan\.schoolYear\)/)
assert.match(app, /Nationella prov – Skolverkets datum 2026\/27/)
assert.match(app, /kontrollerat 17 oktober 2026/)

assert.match(app, /Kontrollera aktuella provdatum hos Skolverket/)

const { NATIONAL_EXAMS_2026_27, NATIONAL_EXAM_PERIODS_2026_27 } = await import('../src/nationalExams.js')
const officialFixedDates = {
  '6': ['2027-04-19', '2027-04-21', '2027-04-27', '2027-04-29', '2027-05-11', '2027-05-13'],
  '9': ['2027-03-17', '2027-03-19', '2027-04-13', '2027-04-15', '2027-04-20', '2027-04-28', '2027-05-04', '2027-05-12', '2027-05-14'],
}
for (const [grade, dates] of Object.entries(officialFixedDates)) {
  assert.deepEqual(NATIONAL_EXAMS_2026_27.filter(item => item.grade === grade).map(item => item.date).sort(), dates)
  assert.ok(NATIONAL_EXAMS_2026_27.filter(item => item.grade === grade).every(item => item.startTime === (grade === '9' ? '09:00' : null)))
}
assert.ok(NATIONAL_EXAM_PERIODS_2026_27.some(item => item.grade === '3' && item.start === '2027-03-15' && item.end === '2027-05-21'))
assert.ok(NATIONAL_EXAM_PERIODS_2026_27.filter(item => ['6', '9'].includes(item.grade)).every(item => item.start === '2026-11-02' && item.end === '2026-12-04'))
assert.match(css, /overflow-wrap: anywhere/)

const isSchoolYear2026_27 = new Function(extractFunction('isSchoolYear2026_27', 'function nationalExamsForPlan') + '; return isSchoolYear2026_27')()
for (const value of ['2026/2027', '2026–2027', '2026-2027', '2026/27', '26/27', 'HT26–VT27', ' HT 26 - VT 27 ']) {
  assert.equal(isSchoolYear2026_27(value), true, `Läsår ska accepteras: ${value}`)
}
for (const value of ['2025/2027', '2026/2028', '2026/2027 extra', '2026-2027-2028', '', null]) {
  assert.equal(isSchoolYear2026_27(value), false, `Felaktigt läsår ska avvisas: ${value}`)
}

const nationalExamsForPlan = new Function(
  'NATIONAL_EXAMS_2026_27',
  extractFunction('isSchoolYear2026_27', 'function nationalExamsForPlan') +
  '\n' + extractFunction('nationalExamsForPlan', 'function CalendarWeekThumbnail') +
  '; return nationalExamsForPlan'
)(NATIONAL_EXAMS_2026_27)
assert.equal(nationalExamsForPlan({ schoolForm: 'grundskola', schoolYear: '2026/27', grade: '6', subject: 'Matematik' }).length, 2)
assert.equal(nationalExamsForPlan({ schoolForm: 'grundskola', schoolYear: 'HT26–VT27', grade: '9', subject: 'Engelska' }).length, 2)
for (const plan of [
  { schoolForm: 'gymnasium', schoolYear: '2026/27', grade: '9' },
  { schoolForm: 'grundskola', schoolYear: '2025/26', grade: '9' },
  { schoolForm: 'grundskola', schoolYear: '2026/27', grade: '7' },
]) assert.deepEqual(nationalExamsForPlan(plan), [], 'Nationella prov får inte visas för fel planering')

const sanitizeForStudentsRuntime = new Function(
  'displayWeeks', 'makeWeeks', 'resourceInfo', 'validSchoolClosure', 'toIsoDate',
  extractFunction('sanitizeForStudents', 'function ResourceIcon') + '; return sanitizeForStudents'
)(
  plan => plan.weeksData,
  () => [],
  url => {
    try {
      const parsed = new URL(String(url || '').trim())
      return ['http:', 'https:'].includes(parsed.protocol) && !parsed.username && !parsed.password
        ? { label: 'Webblänk' } : null
    } catch { return null }
  },
  item => Boolean(item?.name && item?.startDate && item?.endDate && item.startDate <= item.endDate),
  date => { const d = new Date(date); return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-') }
)
const studentFixture = {
  title: 'Testplan', subject: 'Matematik', entryType: 'lektion',
  teacherNotes: 'HEMLIG LÄRARNOTERING',
  schoolClosures: [{ name: 'Privat planeringsdag' }],
  weeksData: [
    { weekStart: '2027-01-04', weekNumber: 1, title: 'Nyår', content: 'Synligt',
      teacherNotes: 'ENDAST LÄRARE', links: ['https://example.com/fil', 'javascript:alert(1)'],
      lessons: [{ name: 'Lektion', topics: [{ name: 'Tal', links: ['https://example.org', 'ftp://example.org'] }] }] },
    { weekStart: '2026-12-28', weekNumber: 53, title: 'Dold', hidden: true, content: 'DOLT INNEHÅLL' },
    { weekStart: '2026-12-21', weekNumber: 52, title: 'Julvecka', content: 'Synlig' },
  ],
}
const sanitized = sanitizeForStudentsRuntime(studentFixture)
assert.deepEqual(sanitized.weeksData.map(week => week.weekStart), ['2026-12-21', '2027-01-04'])
assert.equal(sanitized.weeksData[1].links.length, 1)
assert.equal(sanitized.weeksData[1].lessons[0].topics[0].links.length, 1)
const publicJson = JSON.stringify(sanitized)
for (const secret of ['HEMLIG LÄRARNOTERING', 'ENDAST LÄRARE', 'Privat planeringsdag', 'DOLT INNEHÅLL', 'javascript:alert', 'ftp://']) {
  assert.equal(publicJson.includes(secret), false, 'Elevversionen får inte innehålla: ' + secret)
}
assert.equal(studentFixture.weeksData[0].links.length, 2, 'Publicering får inte ändra lärarens data')

// Ny A4-planering: en vecka per sida, 50 % golv, delning på lektioner (ingen packning av flera veckor).
assert.match(printSource, /export const MIN_PRINT_SCALE = 0\.5/)
assert.match(printSource, /planPrintGroups/)
assert.match(printSource, /section\.lesson\[data-lesson-index\]/)
assert.match(printSource, /chunkLabel: count > 1/)
assert.doesNotMatch(printSource, /groupStudentWeeksForPrint|PRINT_GAP|textLength/)

// A4-kontrakt: stående format, en kolumn och minst 10 pt även för importerat innehåll.
assert.match(css, /@page\s*\{\s*size:\s*A4 portrait/)
assert.match(css, /\.student-print-page\s+\*\s*\{\s*font-size:\s*10pt\s*!important/)
assert.match(css, /\.student-print-page\s+\.lessons,[\s\S]*?grid-template-columns:\s*minmax\(0,\s*1fr\)\s*!important/)
assert.match(css, /\.student-print-page\s+\.topic-cell span[\s\S]*?overflow:\s*visible\s*!important/)
assert.doesNotMatch(app, /className="print-single-week"/)


// Regression: specifik stil för uppgiftstext ska inte vara mindre än 10 pt.
assert.match(css, /font-size: 10pt !important;/)

assert.equal((app.match(/className="print-resource-url"/g) || []).length, 2, 'Både vecko- och lektionslänkar ska skriva ut URL')
assert.match(css, /\.print-resource-url \{ display: none; \}/)
assert.match(css, /\.student-print-page \.print-resource-url \{[\s\S]*?font-size: 10pt !important/)


/* Regression för de verkliga A4-felen: rätt vald vecka, långa veckor och testdata. */
assert.match(app, /printWeekStart=\{singlePrintWeek\}/, 'Utskriftsvyn ska få den valda veckan')
assert.match(app, /printWeekStart \? studentWeeks\.filter\(week => week\.weekStart === printWeekStart\)/, 'Utskriftsvyn ska filtrera på valt veckodatum')
assert.doesNotMatch(app, /<div className="a4-demo-controls">/)
assert.match(css, /\.student-print-page \.lesson \{\s*display: block !important;\s*break-inside: avoid-page !important;/, 'Lektioner ska inte delas vid A4-utskrift')
assert.match(css, /\.student-print-page \.student-week-card,[\s\S]*?break-inside: auto !important;/, 'Långa veckor måste kunna fortsätta på nästa sida')
assert.doesNotMatch(css, /\.student-print-page \.topic-cell span\s*\{[^}]*font-size:\s*8pt\s*!important;/, 'Sid- och uppgiftsrutor får inte använda 8 pt')

assert.match(app, /const \[teacherTab, setTeacherTab\] = useState\("bibliotek"\)/, "Efter inloggning ska Mina planeringar (mapparna) visas direkt, utan startsidan")
for (const tab of ['arsplan', 'elevvy', 'mina']) {
  assert.match(app, new RegExp('teacherTab !== "' + tab + '"'), 'Lärarflik saknas: ' + tab)
}
assert.match(css, /\.teacher-tab-panel\[hidden\] \{ display: none !important; \}/)
assert.match(app, /if \(id === 'elevvy'\) \{ setPreviewStudents\(true\); setCalendarOpen\(false\) \}/)
assert.doesNotMatch(app, /className="teacher-tabs"/, 'Dubbla lärarflikar får inte finnas')
assert.doesNotMatch(app, /<strong>Sparstatus:<\/strong>/, 'Sparstatus ska inte upprepas')
assert.match(app, /setTeacherTab\('arsplan'\); setCalendarOpen\(false\); setEditingClassView\(className \|\| ""\); setPreviewStudents\(false\); setA4Demo\(false\); setStatus\(className \?/, 'Sparad planering ska öppna rätt klassvy och nollställa A4-demot')

// Huvudmenyn ska undvika dubblering av Mina planeringar på startsidan.
const nav = fs.readFileSync(new URL('../src/Navigation.jsx', import.meta.url), 'utf8')
assert.match(nav, /planning-unified-navigation/)
assert.doesNotMatch(nav, /<button[^\n]*Mina planeringar/, "Mina planeringar ska öppnas via startsidans mapp, inte dubbleras i huvudmenyn")
assert.match(app, /className="library-course-open" disabled=\{busy\} onClick=\{\(\) => loadPlan\(item\.row\)\}/, 'Biblioteket ska visa sparade kurser som kan öppnas')
assert.match(app, /className="danger" disabled=\{busy\} onClick=\{\(\) => deletePlan\(item\.row\)\}/, 'Arkiverade kurser ska kunna raderas permanent från arkivet')
assert.match(app, /plans=\{plans\.filter\(row => !parseContent\(row\.content\)\?\.archived\)\}/)
assert.match(app, /onOpenPlan=\{loadPlan\}/)
assert.match(css, /\.planning-layout/)

assert.doesNotMatch(nav, /sidebar-link[^\n]*>Lärarvy/)
assert.match(nav, /planning-unified-navigation/)
assert.match(app, /Kalendermatris/)
assert.match(app, /Elevvy/)
assert.match(app, /Redigera och importera underlag/)

// Tillfälligt A4-demoinnehåll får inte följa med när läraren byter planering.
assert.match(app, /setTeacherTab\('arsplan'\); setCalendarOpen\(false\); setEditingClassView\(className \|\| ""\); setPreviewStudents\(false\); setA4Demo\(false\); setStatus\(className \?/, 'Sparad planering ska öppna klassvyn och nollställa A4-demot')
assert.match(app, /setTeacherTab\('arsplan'\); setCalendarOpen\(false\); setEditingClassView\(className \|\| ""\); setPreviewStudents\(false\); setA4Demo\(false\); setStatus\(className \?/, 'Sparad planering ska öppna klassvyn och nollställa A4-demot')


assert.match(app, /onClick=\{\(\) => loadPlan\(item\.row\)\}/, 'Sparade kurser ska kunna öppnas från mappträdet')
assert.match(app, /showArchive \? .*Visa aktiva.*Arkiv/, "Arkivet ska vara åtkomligt inne i planeringstavlan")
assert.match(app, /async function setArchived\(row, archived\)/)

assert.match(app, /const openExample = kind =>/)
assert.match(app, /startDate: '2026-10-12', weeks: 1/)
assert.match(app, /setSelectedId\(null\)/)

assert.match(app, /function publicDemoWeek42\(\)/)
assert.match(app, /\/elev\/demo-vecka-42/)
assert.match(app, /setStudentPlan\(publicDemoWeek42\(\)\)/)

assert.match(app, /className="reference-calendar"/)
assert.match(app, /className="reference-calendar-grid"/)
assert.match(app, /className="reference-calendar-lesson-body"/)

// Kollegieinbjudan skjuts upp till en separat release utan databasmigrationer.
assert.match(app, /AVSTANGD_GRANSSNITT && teacherTab === "new" && shareOpen/)
assert.match(app, /teacherTab === "new" && <div className="topbar-share-actions">/)
assert.match(app, /onClick=\{\(\) => supabase\.auth\.signOut\(\)\}>Logga ut/)
assert.doesNotMatch(sql, /create or replace function public\.create_plan_share_invite/)
assert.doesNotMatch(sql, /create or replace function public\.claim_plan_share_invite/)

// Elevvyn ska vara en sammanhängande läsvy utan utskriftsknappar eller sidbläddring.
assert.match(app, /function ImportantDatesForWeek/)
assert.match(app, /<ImportantDatesForWeek week=\{week\} plan=\{plan\}/)
assert.match(app, /schoolClosures: Array\.isArray\(plan\?\.schoolClosures\)/)
assert.doesNotMatch(app, /<nav className="student-pager"/)
assert.doesNotMatch(app, /<div className="a4-demo-controls">/)

assert.match(app, /function ImportantDatesForWeek/)

assert.match(css, /#lararvy \.reference-calendar-grid\{[^}]*grid-template-columns:70px repeat\(5/)

assert.match(app, /className="reference-calendar-weeknumber"/)
assert.match(app, /onDeleteWeek=\{weekStart =>/)
assert.match(app, /Vill du radera vecka/)

assert.match(app, /Kontroll före publicering/)
assert.match(app, /currentStudentWeekStart = mondayOf\(new Date\(\)\)/)
assert.match(app, /const currentStudentWeek = studentWeeks\.find\(week => week\.weekStart === currentStudentWeekStart\)/)
assert.match(css, /\.publication-readiness/)

assert.match(app, /Ingen synlig vecka har innehåll/)
assert.match(app, /📅 Viktiga datum/)
assert.match(app, /Rätta startdatum på synliga veckor/)

assert.match(app, /if \(publish && !automatic && !window\.confirm\(/)
assert.match(app, /Synliga veckor:/)
assert.match(app, /Dolda veckor:/)

// En tom veckolista från serverns automatiska publiceringsfilter får aldrig ersättas med en ny vecka.
assert.match(app, /const sourceWeeks = Array\.isArray\(plan\?\.weeksData\) \?/)
assert.match(app, /autoReleaseWeeks: plan\?\.autoReleaseWeeks === true/)
assert.match(app, /supports_automatic_week_release/)

// Release använder befintligt databasschema och stoppar automatiskt veckosläpp
// om servern ännu saknar stödet. SQL uppgraderas separat efter granskning.
assert.equal((sql.match(/create or replace function public\.get_public_annual_plan\(/g) || []).length, 1)
assert.match(app, /supabase\.rpc\('supports_automatic_week_release'\)/)
assert.match(app, /if \(releaseError \|\| releaseSupported !== true\)/)

// Datumintervall ska alltid visas för elever, inte bara vid utskrift.
assert.match(app, /<span>\{studentWeekDateRange\(week\.weekStart\)\}<\/span>/)
assert.doesNotMatch(app, /printPage !== null && <span>\{studentWeekDateRange/)

assert.match(app, /Ingen vecka är publicerad för elever ännu/)
assert.match(app, /Nästa vecka visas automatiskt/)

const approvalSql = fs.readFileSync(new URL('../supabase/migrations/20261019_teacher_approval.sql', import.meta.url), 'utf8')
assert.match(approvalSql, /alter table public\.teacher_access enable row level security/)
assert.match(approvalSql, /revoke update,delete on public\.teacher_access from authenticated/)
assert.match(approvalSql, /if auth\.uid\(\) is distinct from/)
assert.match(approvalSql, /status='approved'/)
assert.match(approvalSql, /approved teachers select/)
assert.match(approvalSql, /approved teachers insert/)
assert.match(approvalSql, /approved teachers update/)
assert.match(approvalSql, /approved teachers delete/)
assert.match(app, /access !== 'approved'/)
assert.match(app, /admin_review_teacher_request/)
assert.match(app, /admin_list_teacher_accounts/, 'Administratören ska kunna lista lärarkonton')
