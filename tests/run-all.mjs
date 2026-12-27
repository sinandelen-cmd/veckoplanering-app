// Kör hela testsviten i följd (fiktiv data, aldrig produktion). Stoppar inte vid första felet.
// Körs lokalt med: npm run test:all. I sandboxen: CHROMIUM_PATH=/opt/pw-browsers/chromium npm run test:all
import { spawnSync } from 'node:child_process'

const steps = [
  ['Lint', 'npm run -s lint'],
  ['Statisk kontroll', 'npm run -s check'],
  ['Bygg', 'npm run -s build'],
  ['Kontroller (npm test)', 'npm test'],
  ['Schema', 'npm run -s test:schedule'],
  ['UI (huvudtest)', 'npm run -s test:ui'],
  ['UI veckor', 'npm run -s test:ui:weeks'],
  ['UI layout', 'npm run -s test:ui:layout'],
  ['UI lektionsfält', 'npm run -s test:ui:lessonfields'],
  ['UI klassynk', 'npm run -s test:ui:class-sync'],
  ['UI ämnen', 'npm run -s test:ui:subjects'],
  ['Utskrift A4', 'npm run -s test:print'],
]

const results = []
for (const [name, cmd] of steps) {
  const started = Date.now()
  const r = spawnSync(cmd, { shell: true, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: process.env, maxBuffer: 64 * 1024 * 1024 })
  const seconds = Math.round((Date.now() - started) / 1000)
  const ok = r.status === 0
  results.push({ name, ok, seconds })
  console.log(`${ok ? 'GODKÄND' : 'MISSLYCKADES'}  ${name}  (${seconds} s)`)
  if (!ok) console.log(((r.stdout || '') + (r.stderr || '')).split('\n').filter(l => /FAIL|Error|fel|misslyckades/i.test(l)).slice(0, 8).join('\n'))
}
const failed = results.filter(r => !r.ok)
console.log(`\nSammanfattning: ${results.length - failed.length} av ${results.length} steg godkända`)
if (failed.length) { console.log('Misslyckade steg: ' + failed.map(f => f.name).join(', ')); process.exit(1) }
