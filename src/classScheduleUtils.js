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

export function buildClassSchedule(plan, group, { includeHiddenWeeks = false } = {}) {
  const days = Array.isArray(group.days) ? group.days : []
  const extraSlots = Array.isArray(group.extraSlots) ? group.extraSlots : []
  const cancelled = new Set(Array.isArray(group.cancelledDates) ? group.cancelledDates : [])
  const closures = Array.isArray(group.schoolClosures) ? group.schoolClosures : []
  const firstDate = group.startDate || plan.startDate || ''
  const dayKey = item => item?.day || item?.name
  const weeks = (plan.weeksData || []).filter(week => week?.weekStart && (!week.hidden || includeHiddenWeeks))
  let lessonNumber = 0
  let unitCounter = 0
  // Enheter som inte fick en plats i sin vecka väntar i kön och tas i nästa vecka.
  let carry = []
  const out = []
  let lastWeek = null
  weeks.forEach(week => {
    lastWeek = week
    const source = Array.isArray(week.lessons) ? week.lessons : []
    const mondayDate = monday(week.weekStart)
    const slots = []
    for (let offset = 0; offset < 5; offset++) {
      const date = nextDate(mondayDate, offset)
      const dateKey = iso(date)
      const day = DAYS[offset]
      if ((firstDate && dateKey < firstDate) || cancelled.has(dateKey)) continue
      const closure = closures.find(event => dateKey >= event.startDate && dateKey <= (event.endDate || event.startDate))
      if (closure && closure.type !== 'Halvdag') continue
      const scheduledCount = days.filter(d => d === day).length + extraSlots.filter(slot => slot.date === dateKey).length
      const count = closure?.type === 'Halvdag' ? Math.max(0,scheduledCount - Math.max(1,Number(closure.cancelledLessons)||1)) : scheduledCount
      for (let n = 0; n < count; n++) slots.push({date:dateKey,day,slot:n+1,time:group.lessonTimes?.[day]?.[n] || ''})
    }
    // Klassens platser fylls i grundens ordning, moment för moment över veckorna. Veckodagen styr inte vilket moment som kommer.
    const queue = [
      ...carry,
      ...source.flatMap((lesson, sourceIndex) => unitsOf(lesson, sourceIndex, week.weekStart)).map(entry => ({ ...entry, globalIndex: ++unitCounter })),
    ]
    slots.forEach((slot, index) => {
      const entry = queue.length ? queue.shift() : null
      lessonNumber++
      const lesson = entry ? entry.item : {name:'Lektion '+slot.slot,topics:[]}
      out.push({...slot,lesson:group.overrides?.[String(lessonNumber-1)]?.lesson || lesson,weekNumber:week.weekNumber,weekTitle:week.title,weekStart:week.weekStart,index,lessonNumber,override:group.overrides?.[String(lessonNumber-1)] || null,sourceLessonIndex:entry ? entry.sourceIndex : -1,sourceTopicIndex:entry ? entry.topicIndex : -1,sourceWeekStart:entry ? entry.sourceWeekStart : week.weekStart,momentIndex:entry ? entry.globalIndex : 0})
    })
    carry = queue
  })
  // Enheter som fortfarande väntar efter sista veckan visas som extra i sista veckan, så att inget missas.
  if (lastWeek && carry.length) {
    const mondayDate = monday(lastWeek.weekStart)
    carry.forEach(entry => {
      const day = DAYS.includes(dayKey(entry.item)) ? dayKey(entry.item) : DAYS[0]
      const date = iso(nextDate(mondayDate, DAYS.indexOf(day)))
      lessonNumber++
      out.push({date,day,slot:0,time:'',lesson:group.overrides?.[String(lessonNumber-1)]?.lesson || entry.item,weekNumber:lastWeek.weekNumber,weekTitle:lastWeek.title,weekStart:lastWeek.weekStart,index:out.length,lessonNumber,override:group.overrides?.[String(lessonNumber-1)] || null,sourceLessonIndex:entry.sourceIndex,sourceTopicIndex:entry.topicIndex,sourceWeekStart:entry.sourceWeekStart,extraLesson:true,momentIndex:entry.globalIndex})
    })
  }
  // Momenten räknas i grundens ordning. momentTotal är antalet moment i hela planen.
  out.forEach(item => { item.momentTotal = unitCounter })
  return out
}
