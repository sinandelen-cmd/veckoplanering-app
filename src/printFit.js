// A4-anpassning för elevutskriften: en vecka per stående A4-sida.
// Veckor mäts i en dold container med samma utskriftsregler som utskriften, och varje lektion mäts separat.
// Regler:
// 1) Ryms veckan på sin sida behålls full textstorlek.
// 2) Ryms den inte krymps hela veckan proportionellt tills den ryms. Ingen text döljs eller delas över sidor.

export const A4_CONTENT_MM = 297 - 2 * 9 // @page-marginal 9 mm
export const PRINT_SAFETY_MM = 8
export const LESSON_GAP_MM = 2
const WEEKDAYS = ['Måndag', 'Tisdag', 'Onsdag', 'Torsdag', 'Fredag']

const RULE_ID = 'a4-measure-rules'
const MEASURE_CLASS = 'a4-measure'
const mmToPx = mm => (mm * 96) / 25.4

// Splittar en selektorlista på kommatecken utanför parenteser, t.ex. :is(a, b).
function splitSelectors(text) {
  const parts = []
  let depth = 0
  let current = ''
  for (const char of text) {
    if (char === '(' || char === '[') depth++
    if (char === ')' || char === ']') depth--
    if (char === ',' && depth === 0) { parts.push(current.trim()); current = '' }
    else current += char
  }
  if (current.trim()) parts.push(current.trim())
  return parts
}

// Kopierar utskriftsreglerna till en stilmall som bara gäller inne i mätcontainern.
// Samma CSS används då för mätning och för utskrift, så att höjderna stämmer.
export function installMeasureRules() {
  if (typeof document === 'undefined' || document.getElementById(RULE_ID)) return
  const lines = []
  for (const sheet of Array.from(document.styleSheets)) {
    let rules
    try { rules = sheet.cssRules } catch { continue }
    for (const rule of Array.from(rules)) {
      // CSSMediaRule (4) med utskriftsvillkor. Bara vanliga stilregler kopieras, inte @page.
      if (rule.type !== 4 || !/print/i.test(rule.media?.mediaText || '')) continue
      for (const inner of Array.from(rule.cssRules)) {
        if (inner.type !== 1) continue
        // Regler som börjar med #lararvy gäller även i utskriften. Mätcontainern ligger inne i #lararvy,
        // så prefixet måste sättas efter #lararvy, annars matchar regeln aldrig i mätningen.
        const selectors = splitSelectors(inner.selectorText).map(selector => selector.startsWith('#lararvy ')
          ? `#lararvy .${MEASURE_CLASS} ${selector.slice('#lararvy '.length)}`
          : `.${MEASURE_CLASS} ${selector}`)
        lines.push(`${selectors.join(', ')} { ${inner.style.cssText} }`)
      }
    }
  }
  const style = document.createElement('style')
  style.id = RULE_ID
  style.textContent = lines.join('\n')
  document.head.appendChild(style)
}

// Totalhöjd för varje vecka och höjd för varje lektion (nycklad på lektionens index i veckan).
export function measureWeeks(container) {
  const measurements = new Map()
  container.querySelectorAll('[data-print-week]').forEach(element => {
    const lessons = new Map()
    element.querySelectorAll('section.lesson[data-lesson-index]').forEach(lesson => {
      lessons.set(Number(lesson.getAttribute('data-lesson-index')), lesson.getBoundingClientRect().height)
    })
    // Veckans rubrik utan innehåll: det som återstår på varje del efter den första.
    const minimalHeader = [...element.querySelectorAll('.student-header, .student-week-top, .chapter-heading, .student-week-card > h3')]
      .reduce((sum, node) => sum + node.getBoundingClientRect().height, 0)
    measurements.set(element.getAttribute('data-print-week'), { total: element.getBoundingClientRect().height, lessons, minimalHeader })
  })
  return measurements
}

// Planerar exakt en A4-sida per vecka. En vecka delas aldrig över flera sidor, oavsett hur mycket innehåll den har.
// Får veckan inte plats i full textstorlek förminskas hela veckan proportionellt tills den ryms på sidan.
// Returnerar null om mätningen inte gick att göra (t.ex. dold flik), då används en enkel fallback.
export function planPrintGroups(weeks, measurements) {
  if (!weeks.length || ![...measurements.values()].some(item => item.total > 0)) return null
  const available = mmToPx(A4_CONTENT_MM - PRINT_SAFETY_MM)
  const groups = []
  const scales = {}
  const notices = []
  weeks.forEach(week => {
    const key = week.weekStart
    const measured = measurements.get(key)
    const total = measured?.total || available
    const fitScale = total <= available || !measured ? 1 : available / total
    scales[key] = fitScale
    groups.push({ weeks: [fitScale < 1 ? { ...week, printScale: fitScale, printBox: total * fitScale } : week], flow: false })
    if (fitScale < 1) notices.push({ weekStart: key, scale: fitScale, fits: true, pages: 1 })
  })
  return { groups, scales, notices }
}
