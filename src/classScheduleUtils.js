export const DAYS = ['Måndag', 'Tisdag', 'Onsdag', 'Torsdag', 'Fredag']
export const DAY_SHORT = ['Mån', 'Tis', 'Ons', 'Tors', 'Fre']
export const iso = date => [date.getFullYear(), String(date.getMonth()+1).padStart(2,'0'), String(date.getDate()).padStart(2,'0')].join('-')
export const monday = value => {
  const date = new Date((value || iso(new Date())) + 'T12:00:00')
  if (Number.isNaN(date.getTime())) return new Date()
  date.setDate(date.getDate() - ((date.getDay()+6)%7))
  return date
}
export const nextDate = (start, offset) => { const d = new Date(start); d.setDate(d.getDate()+offset); return d }
export const describe = lesson => (lesson?.topics || []).map(topic => {
  const parts = [topic.name, topic.pagesLabel, topic.assignmentsLabel, ...(topic.pages || []), ...(topic.assignments || [])]
  return parts.filter(Boolean).join(' · ')
}).filter(Boolean).join('; ') || lesson?.name || 'Lektion utan innehåll'

// Varje moment (uppgiftsrad i en grundlektion) är en enhet. Klassen tar momenten i ordning över veckorna,
// så att ett extra moment i en lektion flyttar allt efter det ett steg. En lektion utan moment räknas som en enhet.
export function unitsOf(lesson, sourceIndex, sourceWeekStart) {
  const topics = Array.isArray(lesson?.topics) ? lesson.topics : []
  if (!topics.length) return [{ item: lesson, sourceIndex, topicIndex: -1, sourceWeekStart }]
  return topics.map((topic, topicIndex) => ({ item: { ...lesson, topics: [topic] }, sourceIndex, topicIndex, sourceWeekStart }))
}

// Klassens händelser (examination, studiedag, övningsuppgifter till prov) tar en lektionsplats i klassen.
// Händelsen placeras före grundens moment med nummer "before" (grundens ordning), eller före provet "beforeEventId".
// Händelser tar aldrig bort ett moment från grunden: momenten skjuts en plats.
export const EVENT_TYPES = ['Examination', 'Studiedag', 'Övningsuppgifter']

export function buildClassSchedule(plan, group, { includeHiddenWeeks = false } = {}) {
  const days = Array.isArray(group.days) ? group.days : []
  const extraSlots = Array.isArray(group.extraSlots) ? group.extraSlots : []
  const cancelled = new Set(Array.isArray(group.cancelledDates) ? group.cancelledDates : [])
  const closures = Array.isArray(group.schoolClosures) ? group.schoolClosures : []
  const events = Array.isArray(group.events) ? group.events : []
  const firstDate = group.startDate || plan.startDate || ''
  const dayKey = item => item?.day || item?.name
  const weeks = (plan.weeksData || []).filter(week => week?.weekStart && (!week.hidden || includeHiddenWeeks))

  // 1. Alla moment i grundens ordning, över veckorna.
  let unitCounter = 0
  const sequence = []
  weeks.forEach(week => {
    const source = Array.isArray(week.lessons) ? week.lessons : []
    source.forEach((lesson, sourceIndex) => {
      unitsOf(lesson, sourceIndex, week.weekStart).forEach(entry => sequence.push({ ...entry, globalIndex: ++unitCounter }))
    })
  })
  // 2. Händelser läggs in i följden. Övningsuppgifter till ett prov läggs före provet.
  const placed = []
  events.filter(event => !event.beforeEventId).forEach(event => placed.push(event))
  const insertEvent = (event, index) => {
    const entry = { event: true, eventId: event.id, eventType: event.type, title: event.title || event.type, item: { name: event.type, topics: [{ name: event.title || event.type, pages: [], assignments: [], links: [] }] }, sourceIndex: -1, topicIndex: -1, sourceWeekStart: null }
    sequence.splice(index < 0 ? sequence.length : index, 0, entry)
  }
  placed.forEach(event => {
    const at = event.before ? sequence.findIndex(entry => entry.globalIndex === Number(event.before)) : -1
    insertEvent(event, at)
  })
  events.filter(event => event.beforeEventId).forEach(event => {
    const at = sequence.findIndex(entry => entry.eventId === event.beforeEventId)
    insertEvent(event, at)
  })

  // 3. Varje vecka fyller sina lektionsplatser ur följden.
  const out = []
  let lessonNumber = 0
  let lastWeek = null
  weeks.forEach(week => {
    lastWeek = week
    const mondayDate = monday(week.weekStart)
    for (let offset = 0; offset < 5; offset++) {
      const date = nextDate(mondayDate, offset)
      const dateKey = iso(date)
      const day = DAYS[offset]
      if ((firstDate && dateKey < firstDate) || cancelled.has(dateKey)) continue
      const closure = closures.find(event => dateKey >= event.startDate && dateKey <= (event.endDate || event.startDate))
      if (closure && closure.type !== 'Halvdag') continue
      const scheduledCount = days.filter(d => d === day).length + extraSlots.filter(slot => slot.date === dateKey).length
      const count = closure?.type === 'Halvdag' ? Math.max(0,scheduledCount - Math.max(1,Number(closure.cancelledLessons)||1)) : scheduledCount
      for (let n = 0; n < count; n++) {
        const entry = sequence.length ? sequence.shift() : null
        lessonNumber++
        const lesson = entry ? entry.item : {name:'Lektion '+(n+1),topics:[]}
        out.push({date:dateKey,day,slot:n+1,time:group.lessonTimes?.[day]?.[n] || '',lesson:group.overrides?.[String(lessonNumber-1)]?.lesson || lesson,weekNumber:week.weekNumber,weekTitle:week.title,weekStart:week.weekStart,index:out.length,lessonNumber,override:group.overrides?.[String(lessonNumber-1)] || null,sourceLessonIndex:entry && !entry.event ? entry.sourceIndex : -1,sourceTopicIndex:entry && !entry.event ? entry.topicIndex : -1,sourceWeekStart:entry && !entry.event ? entry.sourceWeekStart : week.weekStart,momentIndex:entry && !entry.event ? entry.globalIndex : 0,eventId:entry?.eventId || null,eventType:entry?.eventType || null})
      }
    }
  })
  // Det som fortfarande väntar efter sista veckan visas som extra i sista veckan, så att inget missas.
  if (lastWeek && sequence.length) {
    const mondayDate = monday(lastWeek.weekStart)
    sequence.forEach(entry => {
      const day = DAYS.includes(dayKey(entry.item)) ? dayKey(entry.item) : DAYS[0]
      const date = iso(nextDate(mondayDate, DAYS.indexOf(day)))
      lessonNumber++
      out.push({date,day,slot:0,time:'',lesson:group.overrides?.[String(lessonNumber-1)]?.lesson || entry.item,weekNumber:lastWeek.weekNumber,weekTitle:lastWeek.title,weekStart:lastWeek.weekStart,index:out.length,lessonNumber,override:group.overrides?.[String(lessonNumber-1)] || null,sourceLessonIndex:entry.event ? -1 : entry.sourceIndex,sourceTopicIndex:entry.event ? -1 : entry.topicIndex,sourceWeekStart:entry.event ? null : entry.sourceWeekStart,momentIndex:entry.event ? 0 : entry.globalIndex,eventId:entry.eventId || null,eventType:entry.eventType || null,extraLesson:true})
    })
  }
  // Momenten räknas i grundens ordning. momentTotal är antalet moment i hela planen.
  out.forEach(item => { item.momentTotal = unitCounter })
  return out
}
