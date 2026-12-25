// Inget moment i grundplaneringen ska missas i en klass, oavsett schema. FIKTIV data. Körning: npm run test:schedule
import assert from 'node:assert/strict'
import { buildClassSchedule } from '../src/classScheduleUtils.js'

const lesson = (day, topic) => ({ name: 'Lektion', day, topics: [{ name: topic, pages: [], assignments: [], links: [] }] })
const topicsOf = slots => slots.map(s => s.lesson.topics?.[0]?.name).filter(Boolean)
const plan = (lessons, weekStart = '2026-08-24') => ({ startDate: '2026-08-17', weeksData: [{ weekStart, weekNumber: 35, lessons }] })
const three = [lesson('Måndag', 'Bråk'), lesson('Onsdag', 'Procent'), lesson('Fredag', 'Negativa tal')]
const cases = [
  ['klass med färre dagar än grunden: alla moment syns', () => {
    const slots = buildClassSchedule(plan(three), { name: '8A', startDate: '2026-08-17', days: ['Måndag'] })
    assert.deepEqual(topicsOf(slots).sort(), ['Bråk', 'Negativa tal', 'Procent'])
  }],
  ['klass med fler dagar än grunden: inga extra moment, inga dubbletter', () => {
    const slots = buildClassSchedule(plan(three), { name: '8A', startDate: '2026-08-17', days: ['Måndag', 'Tisdag', 'Onsdag', 'Torsdag', 'Fredag'] })
    assert.deepEqual(topicsOf(slots).sort(), ['Bråk', 'Negativa tal', 'Procent'])
    assert.equal(slots.filter(s => s.extraLesson).length, 0)
  }],
  ['extra moment markeras och får sin egen veckodag', () => {
    const slots = buildClassSchedule(plan(three), { name: '8A', startDate: '2026-08-17', days: ['Måndag'] })
    const extra = slots.filter(s => s.extraLesson)
    assert.equal(extra.length, 2)
    assert.deepEqual(extra.map(s => s.day).sort(), ['Fredag', 'Onsdag'])
  }],
  ['grundlektion utan veckodag visas också', () => {
    const slots = buildClassSchedule(plan([{ name: 'Lektion 1', topics: [{ name: 'Utan dag', pages: [], assignments: [], links: [] }] }]), { name: '8A', startDate: '2026-08-17', days: ['Onsdag'] })
    assert.ok(topicsOf(slots).includes('Utan dag'))
  }],
  ['tom klass (inga dagar): alla grundmoment visas ändå', () => {
    const slots = buildClassSchedule(plan(three), { name: '8A', startDate: '2026-08-17', days: [] })
    assert.deepEqual(topicsOf(slots).sort(), ['Bråk', 'Negativa tal', 'Procent'])
  }],
]
let ok = 0
for (const [name, fn] of cases) { try { fn(); ok++; console.log('PASS', name) } catch (e) { console.log('FAIL', name, '::', e.message.split('\n')[0]) } }
console.log(`${ok} av ${cases.length} godkända`)
if (ok !== cases.length) process.exitCode = 1
