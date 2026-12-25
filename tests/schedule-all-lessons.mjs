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
  ['klass med en lektion i veckan: alla fem grundlektioner kommer med under fem veckor', () => {
    const five = [lesson('Måndag','Lektion 1'), lesson('Tisdag','Lektion 2'), lesson('Onsdag','Lektion 3'), lesson('Torsdag','Lektion 4'), lesson('Fredag','Lektion 5')]
    const weeksData = [0,1,2,3,4].map(i => { const d = new Date('2026-08-24T12:00:00'); d.setDate(d.getDate()+7*i); return { weekNumber: 35+i, weekStart: d.toISOString().slice(0,10), lessons: i === 0 ? five : [] } })
    const slots = buildClassSchedule({ startDate: '2026-08-17', weeksData }, { name: 'T', startDate: '2026-08-17', days: ['Måndag'] })
    const perWeek = weeksData.map(w => slots.filter(s => s.weekStart === w.weekStart).map(s => s.lesson.topics?.[0]?.name).filter(Boolean))
    assert.deepEqual(perWeek.map(w => w.length), [1,1,1,1,1])
    assert.deepEqual(perWeek.flat(), ['Lektion 1','Lektion 2','Lektion 3','Lektion 4','Lektion 5'])
  }],
  ['väntande lektion visas i den vecka den tas, och skrivs tillbaka till sin grundvecka', () => {
    const weeksData = [{ weekStart: '2026-08-24', weekNumber: 35, lessons: [lesson('Måndag','A'), lesson('Tisdag','B')] }, { weekStart: '2026-08-31', weekNumber: 36, lessons: [] }]
    const slots = buildClassSchedule({ startDate: '2026-08-17', weeksData }, { name: 'T', startDate: '2026-08-17', days: ['Måndag'] })
    const second = slots.find(s => s.lesson.topics?.[0]?.name === 'B')
    assert.equal(second.weekStart, '2026-08-31')
    assert.equal(second.sourceWeekStart, '2026-08-24')
  }],
  ...[1, 2, 3, 4].map(n => [`klass med ${n} lektion${n > 1 ? 'er' : ''} i veckan: grundens fem lektioner kommer med i ordning, inget missas`, () => {
    // Grunden har fem lektioner i vecka 35 (A–E) och inget i de andra veckorna.
    const letters = ['A', 'B', 'C', 'D', 'E']
    const dayNames = ['Måndag', 'Tisdag', 'Onsdag', 'Torsdag', 'Fredag']
    const five = letters.map((l, i) => lesson(dayNames[i], l))
    const weeksData = [0, 1, 2, 3, 4].map(i => { const d = new Date('2026-08-24T12:00:00'); d.setDate(d.getDate() + 7 * i); return { weekNumber: 35 + i, weekStart: d.toISOString().slice(0, 10), lessons: i === 0 ? five : [] } })
    const days = dayNames.slice(0, n)
    const slots = buildClassSchedule({ startDate: '2026-08-17', weeksData }, { name: 'T', startDate: '2026-08-17', days })
    const perWeek = weeksData.map(w => slots.filter(s => s.weekStart === w.weekStart && s.lesson.topics?.[0]?.name).map(s => s.lesson.topics[0].name))
    // Varje vecka tar så många lektioner som klassen har i schemat, tills grunden är slut.
    const expectedCounts = []
    let left = 5
    for (let w = 0; w < 5; w++) { const take = Math.min(n, left); expectedCounts.push(take); left -= take }
    assert.deepEqual(perWeek.map(w => w.length), expectedCounts)
    assert.deepEqual(perWeek.flat(), letters)
    assert.equal(slots.filter(s => s.extraLesson).length, 0, 'inga lektioner ska behöva visas som extra')
  }]),
  ['moment flyttas: lektion 1 har A och B, klass med 1 moment i veckan får A, B, C, D, E i ordning', () => {
    const tp = n => ({ name: n, pages: [], assignments: [], links: [] })
    const weeksData = [0,1,2,3,4].map(i => { const d = new Date('2026-08-24T12:00:00'); d.setDate(d.getDate()+7*i); return { weekNumber: 35+i, weekStart: d.toISOString().slice(0,10), lessons: i === 0 ? [{name:'L1',day:'Måndag',topics:[tp('A'),tp('B')]},{name:'L2',day:'Tisdag',topics:[tp('C')]},{name:'L3',day:'Onsdag',topics:[tp('D')]},{name:'L4',day:'Torsdag',topics:[tp('E')]}] : [] } })
    const slots = buildClassSchedule({ startDate: '2026-08-17', weeksData }, { name: 'T', startDate: '2026-08-17', days: ['Måndag'] })
    const names = slots.map(s => s.lesson.topics?.[0]?.name).filter(Boolean)
    assert.deepEqual(names, ['A','B','C','D','E'])
  }],
  ['moment: ändring i ett moment skrivs bara över det momentet, övriga moment ligger kvar', () => {
    const tp = n => ({ name: n, pages: [], assignments: [], links: [] })
    const weeksData = [{ weekNumber: 35, weekStart: '2026-08-24', lessons: [{name:'L1',day:'Måndag',topics:[tp('A'),tp('B')]}] }]
    const slots = buildClassSchedule({ startDate: '2026-08-17', weeksData }, { name: 'T', startDate: '2026-08-17', days: ['Måndag','Tisdag'] })
    const second = slots.find(s => s.lesson.topics?.[0]?.name === 'B')
    assert.equal(second.sourceTopicIndex, 1)
    assert.equal(second.sourceLessonIndex, 0)
  }],
]
let ok = 0
for (const [name, fn] of cases) { try { fn(); ok++; console.log('PASS', name) } catch (e) { console.log('FAIL', name, '::', e.message.split('\n')[0]) } }
console.log(`${ok} av ${cases.length} godkända`)
if (ok !== cases.length) process.exitCode = 1
