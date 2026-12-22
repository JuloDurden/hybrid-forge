import { addDays, categorize, isoDay, parseDay, type AppData } from './data'
import { dailyFlow, PROTOCOLS, type Protocol } from './mobility'
import type { Instance, Kind } from './plans'

const byId = (id: string) => PROTOCOLS.find((p) => p.id === id)
const TITLES: Record<string, string> = {
  'act-course': 'Avant la course', 'act-bas': 'Avant le bas du corps', 'act-haut': 'Avant le haut du corps', 'act-wod': 'Avant un WOD',
  'rec-course': 'Après la course', 'rec-muscu': 'Après la muscu', 'rec-wod': 'Après un WOD', 'rec-soir': 'Détente du soir',
}
export const protoTitle = (p: Protocol) => TITLES[p.id] ?? p.title

export interface Pick { p: Protocol; why: string }

/** « Pour toi » : ce qui a été fait, ce qui arrive dans le plan et l'état du jour. Cinq protocoles au plus, le premier est le plus utile maintenant. */
export function forYou(data: AppData, all: Instance[], focus: string[], today: string, hour = new Date().getHours()): Pick[] {
  const out: Pick[] = []
  const add = (id: string, why: string) => { const p = byId(id); if (p && !out.some((x) => x.p.id === id)) out.push({ p, why }) }
  const rules = data.profile?.activityRules
  const done = (d: string) => data.activities.filter((a) => a.start.startsWith(d)).map((a) => categorize(a, rules))
  const day = (n: number) => isoDay(addDays(parseDay(today), n))
  const plan = (d: string) => all.filter((x) => x.date === d && !x.activity && (x.status === 'planned' || x.status === 'today' || x.status === 'moved'))
  const now = done(today), yest = done(day(-1)), next = plan(today)
  const AFTER: [string, string, string][] = [['run', 'rec-course', 'Après ta course du jour'], ['wod', 'rec-wod', 'Après ton WOD du jour'], ['strength', 'rec-muscu', 'Après ta séance de muscu']]
  AFTER.forEach(([c, id, w]) => { if (now.includes(c as never)) add(id, w) })
  const BEFORE: Partial<Record<Kind, string>> = { run: 'act-course', long: 'act-course', strength: 'act-bas', pull: 'act-haut', wod: 'act-wod' }
  for (const x of next) { const id = BEFORE[x.t.kind]; if (id) add(id, `Avant ta séance du jour : ${x.t.title}`) }
  // séance de mobilité inscrite au plan, dans la semaine
  const mob = all.find((x) => x.date >= today && x.date <= day(6) && !x.activity && x.t.mob)
  const plannedMob = () => mob?.t.mob && add(mob.t.mob.protocol, mob.date === today ? "Prévue aujourd'hui dans ton plan" : `Prévue ${parseDay(mob.date).toLocaleDateString('fr-FR', { weekday: 'long' })} dans ton plan`)
  if (mob?.date === today) plannedMob()
  if (!now.some((c) => c === 'run' || c === 'wod' || c === 'strength') && !next.some((x) => BEFORE[x.t.kind])) {
    if (yest.includes('run')) add('rec-course', "Repos aujourd'hui, au lendemain de ta course")
    else if (yest.includes('strength') || yest.includes('wod')) add('cl-dos', "Repos aujourd'hui, après ta séance d'hier")
    else if (hour < 12) add('cl-reveil', 'Pour démarrer la journée')
    else add('cl-dos', "Pas de séance aujourd'hui")
  }
  plannedMob()
  const PREP: Partial<Record<Kind, [string, string]>> = {
    pull: ['cl-epaules', 'Pour préparer tes tractions de demain'], run: ['cl-hanches', 'Pour préparer ta course de demain'], long: ['cl-hanches', 'Pour préparer ta sortie de demain'],
    strength: ['cl-squat', 'Pour préparer ta muscu de demain'], wod: ['cl-squat', 'Pour préparer ton WOD de demain'],
  }
  for (const x of plan(day(1))) { const v = PREP[x.t.kind]; if (v) add(...v) }
  const h = data.health[today]
  const low = h?.hrv != null && h.hrvBaseLow != null && h.hrv < h.hrvBaseLow
  if (low || hour >= 17) add('rec-soir', low ? 'Ta HRV est basse, coupe la journée en douceur' : 'Pour couper la journée en douceur')
  const flow = { p: { ...dailyFlow(today, focus), title: 'Flow du jour' }, why: focus.length ? `Le tirage du jour : ${focus.join(', ').toLowerCase()}` : 'Le tirage du jour, corps entier' }
  for (const id of ['cl-epaules', 'rec-soir', 'cl-bureau']) if (out.length < 4) add(id, byId(id)?.sub ?? '')
  return [...out.slice(0, 4), flow]
}
