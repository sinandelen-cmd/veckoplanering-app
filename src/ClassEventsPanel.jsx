import { useMemo, useState } from 'react'

// Namn på varje moment i grundens ordning, samma ordning som klassens schema använder.
function grundMomentLabels(weeks) {
  return (weeks || []).flatMap(week => (week.lessons || []).flatMap(lesson => (lesson.topics?.length ? lesson.topics : [null]).map(topic => topic?.name || lesson.name || 'Lektion')))
}
// Händelser i klassen: examination, studiedag och övningsuppgifter till prov. Tar en lektionsplats i valda klasser.
export default function ClassEventsPanel({ weeks, classGroups, onChangeClassGroups }) {
  const [type, setType] = useState('Examination')
  const [title, setTitle] = useState('')
  const [beforeMoment, setBeforeMoment] = useState('')
  const [beforeExam, setBeforeExam] = useState('')
  const [picked, setPicked] = useState([])
  const moments = useMemo(() => grundMomentLabels(weeks), [weeks])
  const exams = useMemo(() => {
    const seen = new Map()
    ;(classGroups || []).forEach(group => (group.events || []).forEach(event => { if (event.type === 'Examination' && !seen.has(event.id)) seen.set(event.id, event.title) }))
    return [...seen.entries()].map(([id, name]) => ({ id, name }))
  }, [classGroups])
  const togglePick = name => setPicked(current => current.includes(name) ? current.filter(item => item !== name) : [...current, name])
  const add = () => {
    if (!picked.length) return
    const event = { id: 'ev-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), type, title: title.trim() || type,
      ...(type === 'Övningsuppgifter' ? (beforeExam ? { beforeEventId: beforeExam } : {}) : (beforeMoment ? { before: Number(beforeMoment) } : {})) }
    onChangeClassGroups?.((classGroups || []).map(group => picked.includes(group.name) ? { ...group, events: [...(group.events || []), event] } : group))
    setTitle('')
  }
  const remove = (groupName, eventId) => onChangeClassGroups?.((classGroups || []).map(group => group.name === groupName ? { ...group, events: (group.events || []).filter(event => event.id !== eventId) } : group))
  const listed = (classGroups || []).flatMap(group => (group.events || []).map(event => ({ group: group.name, event })))
  return <div className="class-events-panel" style={{ border: '1px solid #cbd5dc', borderRadius: 10, padding: 12, margin: '12px 0', background: '#fff' }}>
    <strong>Händelser i klass</strong>
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'end', marginTop: 8 }}>
      <label>Typ<select value={type} onChange={e => setType(e.target.value)}><option value="Examination">Examination</option><option value="Studiedag">Studiedag</option><option value="Övningsuppgifter">Övningsuppgifter till prov</option></select></label>
      <label>Titel<input value={title} onChange={e => setTitle(e.target.value)} placeholder={type} /></label>
      {type !== 'Övningsuppgifter' && <label>Före moment<select value={beforeMoment} onChange={e => setBeforeMoment(e.target.value)}><option value="">Sist i planeringen</option>{moments.map((name, i) => <option key={i} value={i + 1}>{i + 1}. {name}</option>)}</select></label>}
      {type === 'Övningsuppgifter' && <label>Före prov<select value={beforeExam} onChange={e => setBeforeExam(e.target.value)}><option value="">Välj prov</option>{exams.map(exam => <option key={exam.id} value={exam.id}>{exam.name}</option>)}</select></label>}
    </div>
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 8 }} role="group" aria-label="Välj klasser">
      {(classGroups || []).map(group => <label key={group.name}><input type="checkbox" checked={picked.includes(group.name)} onChange={() => togglePick(group.name)} /> {group.name}</label>)}
    </div>
    <button type="button" className="secondary" style={{ marginTop: 8 }} disabled={!picked.length || (type === 'Övningsuppgifter' && !beforeExam)} onClick={add}>Lägg till i valda klasser</button>
    {listed.length > 0 && <ul style={{ marginTop: 10 }}>{listed.map(({ group, event }) => <li key={group + event.id}>{event.type}: {event.title}{event.before ? ` (före moment ${event.before})` : ''}{event.beforeEventId ? ' (före prov)' : ''} · {group} <button type="button" className="secondary" onClick={() => remove(group, event.id)}>Ta bort</button></li>)}</ul>}
  </div>
}

