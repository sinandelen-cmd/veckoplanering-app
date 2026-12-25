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

export function buildClassSchedule(plan, group, { includeHiddenWeeks = false } = {}) {
  const days = Array.isArray(group.days) ? group.days : []
  const extraSlots = Array.isArray(group.extraSlots) ? group.extraSlots : []
  const cancelled = new Set(Array.isArray(group.cancelledDates) ? group.cancelledDates : [])
  const closures = Array.isArray(group.schoolClosures) ? group.schoolClosures : []
  const firstDate = group.startDate || plan.startDate || ''
  const dayKey = item => item?.day || item?.name
  const weeks = (plan.weeksData || []).filter(week => week?.weekStart && (!week.hidden || includeHiddenWeeks))
  let lessonNumber = 0
  // Grundlektioner som inte fick en plats i sin vecka väntar i kön och tas i nästa vecka med en ledig plats.
  // Så går en klass med få lektioner i veckan igenom hela grundplaneringen. Inget missas.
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
    // Lektioner med veckodag placeras på samma veckodag i klassen när det går. Äldre planeringar utan veckodag placeras i ordning.
    const hasDayKeys = source.some(item => DAYS.includes(dayKey(item)))
    const queue = [
      ...carry.map(entry => ({ ...entry, carried: true })),
      ...source.map((item, sourceIndex) => ({ item, sourceIndex, sourceWeekStart: week.weekStart, carried: false })),
    ]
    slots.forEach((slot, index) => {
      // Ordning: väntande lektion med samma veckodag, sedan lektion med samma veckodag i den här veckan,
      // sedan äldsta väntande lektion. Utan veckodagar tar platsen den första väntande i tur och ordning.
      let pick = hasDayKeys ? queue.findIndex(entry => entry.carried && dayKey(entry.item) === slot.day) : -1
      if (pick < 0 && hasDayKeys) pick = queue.findIndex(entry => !entry.carried && dayKey(entry.item) === slot.day)
      if (pick < 0) pick = queue.findIndex(entry => entry.carried)
      if (pick < 0 && !hasDayKeys && queue.length) pick = 0
      const entry = pick >= 0 ? queue.splice(pick, 1)[0] : null
      lessonNumber++
      const lesson = entry ? entry.item : {name:'Lektion '+slot.slot,topics:[]}
      out.push({...slot,lesson:group.overrides?.[String(lessonNumber-1)]?.lesson || lesson,weekNumber:week.weekNumber,weekTitle:week.title,weekStart:week.weekStart,index,lessonNumber,override:group.overrides?.[String(lessonNumber-1)] || null,sourceLessonIndex:entry ? entry.sourceIndex : -1,sourceWeekStart:entry ? entry.sourceWeekStart : week.weekStart})
    })
    carry = queue
  })
  // Lektioner som fortfarande väntar efter sista veckan visas som extra i sista veckan, så att inget missas.
  if (lastWeek && carry.length) {
    const mondayDate = monday(lastWeek.weekStart)
    carry.forEach(entry => {
      const day = DAYS.includes(dayKey(entry.item)) ? dayKey(entry.item) : DAYS[0]
      const date = iso(nextDate(mondayDate, DAYS.indexOf(day)))
      lessonNumber++
      out.push({date,day,slot:0,time:'',lesson:group.overrides?.[String(lessonNumber-1)]?.lesson || entry.item,weekNumber:lastWeek.weekNumber,weekTitle:lastWeek.title,weekStart:lastWeek.weekStart,index:out.length,lessonNumber,override:group.overrides?.[String(lessonNumber-1)] || null,sourceLessonIndex:entry.sourceIndex,sourceWeekStart:entry.sourceWeekStart,extraLesson:true})
    })
  }
  return out
}
