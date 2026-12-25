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
  let lessonNumber = 0
  // Varje klass använder innehållet från rätt grundvecka.
  // Klassens lektionsinnehåll ska kunna fortsätta över veckogränser.
  return (plan.weeksData || []).flatMap(week => {
    if (!week?.weekStart || (week.hidden && !includeHiddenWeeks)) return []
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
    // Lektioner placeras på rätt veckodag: klassens första lektion på måndag får grundplanens första måndagslektion.
    // Äldre planeringar utan veckodag placeras i ordning, som tidigare.
    const dayKey = item => item?.day || item?.name
    const hasDayKeys = source.some(item => DAYS.includes(dayKey(item)))
    const mapped = slots.map((slot, index) => {
      const lesson = hasDayKeys
        ? (source.filter(item => dayKey(item) === slot.day)[slot.slot - 1] || {name:'Lektion '+slot.slot,topics:[]})
        : (source[index] || {name:'Lektion '+(index+1),topics:[]})
      lessonNumber++
      // Vilken grundlektion platsen hämtar sitt innehåll från. Redigering i klassen skrivs tillbaka dit.
      const sameDay = hasDayKeys ? source.map((item, i) => ({ item, i })).filter(entry => dayKey(entry.item) === slot.day) : null
      const sourceLessonIndex = hasDayKeys ? (sameDay[slot.slot - 1]?.i ?? -1) : (index < source.length ? index : -1)
      return {...slot,lesson:group.overrides?.[String(lessonNumber-1)]?.lesson || lesson,weekNumber:week.weekNumber,weekTitle:week.title,weekStart:week.weekStart,index,lessonNumber,override:group.overrides?.[String(lessonNumber-1)] || null,sourceLessonIndex}
    })
    // Inget moment i grundplaneringen ska missas: grundlektioner som inte fick en plats i klassens schema visas ändå,
    // på sin egen veckodag, markerade som extra.
    const usedSources = new Set(mapped.map(item => item.sourceLessonIndex))
    const extras = []
    source.forEach((item, sourceIndex) => {
      if (usedSources.has(sourceIndex)) return
      const day = DAYS.includes(dayKey(item)) ? dayKey(item) : DAYS[0]
      const date = iso(nextDate(mondayDate, DAYS.indexOf(day)))
      lessonNumber++
      extras.push({date,day,slot:0,time:'',lesson:group.overrides?.[String(lessonNumber-1)]?.lesson || item,weekNumber:week.weekNumber,weekTitle:week.title,weekStart:week.weekStart,index:mapped.length+extras.length,lessonNumber,override:group.overrides?.[String(lessonNumber-1)] || null,sourceLessonIndex:sourceIndex,extraLesson:true})
    })
    return [...mapped, ...extras]
  })
}

