// Förhandsvisningsbygge med FIKTIV data. Byter ut src/supabase.js mot den fiktiva klienten
// (samma som UI-testerna), så att inget anropar produktionsdatabasen. Fiktiv planering läggs in i localStorage.
import uiConfig from '../ui/vite.ui.config.mjs'

const monday = '2026-08-17'
const tp = (name, pages, a) => ({ name, pages, assignments: a, links: [] })
const weeksFor = () => Array.from({ length: 21 }, (_, i) => {
  const d = new Date(monday + 'T12:00:00'); d.setDate(d.getDate() + 7 * i)
  const lessons = i === 1 ? [
    { name: 'Lektion', day: 'Måndag', topics: [tp('Bråk och decimaltal, lång rubrik som tar flera rader i rutan', ['s. 12-14'], ['Uppgift 1-5'])] },
    { name: 'Lektion', day: 'Tisdag', topics: [tp('Procent', ['s. 20'], ['Uppgift 6'])] },
  ] : []
  return { weekNumber: i + 1, weekStart: d.toISOString().slice(0, 10), title: '', content: '', chapter: '', lessons, pages: [], assignments: [], links: [] }
})
const plan = { kind: 'arsplanering-v2', title: 'Förhandsvisning', subject: 'Matematik', course: 'Fiktiv kurs', schoolForm: 'Grundskola', schoolYear: 'Testår', entryType: 'lektion', studentColumns: 1, studentRows: 1, lessonsPerWeek: 2, startDate: monday, weeksData: weeksFor(), classGroups: [] }
const row = { id: 'fiktiv-forhandsvisning', user_id: '00000000-0000-4000-8000-000000000001', title: 'Fiktiv kurs', subject: 'Matematik', school_year: 'Testår', content: JSON.stringify(plan), weeks: 21, published: false, public_slug: null, created_at: '2026-08-20T08:00:00Z' }
const seed = JSON.stringify({ veckoplanering: [row] })

export default {
  ...uiConfig,
  server: undefined,
  build: { outDir: 'dist-preview', emptyOutDir: true },
  plugins: [
    ...uiConfig.plugins,
    {
      name: 'preview-fake-seed',
      transformIndexHtml: html => html.replace('<head>', `<head><script>localStorage.setItem('fake-session','on');localStorage.setItem('fake-seed',${JSON.stringify(seed)});</script>`),
    },
  ],
}
