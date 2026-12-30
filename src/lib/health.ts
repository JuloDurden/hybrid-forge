import { categorize, isoDay, parseDay, addDays, type Activity, type AppData, type HealthDay } from './data'
import { deloadWeek, isLight, lighten, type Instance, type PlanT } from './plans'
import type { Feel } from './sessions'

// ---------- Repères ----------

export type MetKey = 'hrv' | 'rhr' | 'slp' | 'bb' | 'rdy' | 'str'
export interface Met { k: MetKey; f: keyof HealthDay; m: number; n: string; u: string; c: string; good: 1 | -1; icon: 'wave' | 'heart' | 'moon' | 'battery' | 'gauge' | 'spark'; d: string }
export const METS: Met[] = [
  { k: 'hrv', f: 'hrv', m: 1, n: 'HRV', u: 'ms', c: 'var(--c-hrv)', good: 1, icon: 'wave', d: 'Variabilité cardiaque pendant la nuit. Plus elle est haute, mieux tu as récupéré.' },
  { k: 'rhr', f: 'rhr', m: 1, n: 'FC de repos', u: 'bpm', c: 'var(--c-rhr)', good: -1, icon: 'heart', d: 'Ton pouls au repos. Quelques battements de plus que d’habitude signalent de la fatigue, du stress ou un virus.' },
  { k: 'slp', f: 'sleepS', m: 1 / 3600, n: 'Sommeil', u: '', c: 'var(--c-slp)', good: 1, icon: 'moon', d: 'Durée réellement dormie chaque nuit.' },
  { k: 'bb', f: 'bbChange', m: 1, n: 'Recharge de nuit', u: 'pts', c: 'var(--c-bb)', good: 1, icon: 'battery', d: 'Points de Body Battery regagnés pendant la nuit.' },
  { k: 'rdy', f: 'readiness', m: 1, n: 'Forme', u: '/ 100', c: 'var(--c-rdy)', good: 1, icon: 'gauge', d: 'Score Training Readiness de la 965 : sommeil, HRV, charge et récupération réunis.' },
  { k: 'str', f: 'stressAvg', m: 1, n: 'Stress', u: '/ 100', c: 'var(--c-str)', good: -1, icon: 'spark', d: 'Niveau moyen sur la journée.' },
]
export const hm = (h: number) => { const m = Math.round(h * 60); return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` }
export const fmtMet = (k: MetKey, v: number) => (k === 'slp' ? hm(v) : String(Math.round(v)))

type Num = number | null
export interface Series { v: Num[]; a: Num[]; lo: Num[] | null; hi: Num[] | null; first: number }
export type P = 7 | 28 | 91
export const PERIODS: { n: P; l: string; prev: string }[] = [{ n: 7, l: '7 jours', prev: 'aux 7 jours d’avant' }, { n: 28, l: '4 semaines', prev: 'aux 4 semaines d’avant' }, { n: 91, l: '3 mois', prev: 'aux 3 mois d’avant' }]

const nums = (a: (number | null | undefined)[]) => a.filter((x): x is number => x != null)
export const mean = (a: (number | null | undefined)[]): Num => { const v = nums(a); return v.length ? v.reduce((t, x) => t + x, 0) / v.length : null }
const sd = (a: number[]) => { const m = mean(a) ?? 0; return Math.sqrt(a.reduce((t, x) => t + (x - m) ** 2, 0) / (a.length || 1)) }

export const JOURS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche']
export const JS = ['lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.', 'dim.']
export const L1 = 'LMMJVSD'
export const MOIS = ['janv.', 'févr.', 'mars', 'avril', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.']
export const wd = (d: string) => (parseDay(d).getDay() + 6) % 7
const dn = (d: string) => { const n = Number(d.slice(8)); return n === 1 ? '1er' : String(n) }
export const dayLong = (d: string) => `${JS[wd(d)]} ${dn(d)} ${MOIS[Number(d.slice(5, 7)) - 1]}`
export const dayMid = (d: string) => `${dn(d)} ${MOIS[Number(d.slice(5, 7)) - 1]}`
/** Heure de coucher en minutes après 18 h (un coucher après minuit reste après un coucher à 23 h). */
export const bedMin = (t: string) => (Number(t.slice(0, 2)) * 60 + Number(t.slice(3)) + 360) % 1440
export const clock = (m: number) => { const x = (Math.round(m) + 1080) % 1440; return `${Math.floor(x / 60)} h ${String(x % 60).padStart(2, '0')}` }

/** Tout ce que la page Santé calcule une fois pour toutes. */
export function buildHealth(data: AppData) {
  const known = Object.keys(data.health).filter((d) => data.health[d].sleepS != null || data.health[d].hrv != null || data.health[d].steps != null).sort()
  const days: string[] = []
  if (known.length) for (let d = parseDay(known[0]); isoDay(d) <= known[known.length - 1]; d = addDays(d, 1)) days.push(isoDay(d))
  const H = days.map((d) => data.health[d] ?? ({} as HealthDay))
  const get = (f: keyof HealthDay, m = 1) => H.map((h) => { const v = h[f]; return typeof v === 'number' ? v * m : null })
  const N = days.length
  const db = {} as Record<MetKey, Series>
  for (const m of METS) {
    const v = get(m.f, m.m)
    const a = v.map((_, i) => mean(v.slice(Math.max(0, i - 6), i + 1)))
    let lo: Num[] | null, hi: Num[] | null
    if (m.k === 'hrv') { lo = get('hrvBaseLow'); hi = get('hrvBaseHigh') } else {
      // ta normale : moyenne ± écart-type des 3 mois qui précèdent les 4 dernières semaines
      const all = nums(v)
      if (all.length < 45) { lo = hi = null } else {
        lo = []; hi = []
        for (let i = 0; i < N; i++) {
          let w = nums(v.slice(Math.max(0, i - 118), Math.max(0, i - 28)))
          if (w.length < 30) w = all.slice(0, 30)
          const mu = mean(w)!, s = sd(w)
          lo.push(mu - s); hi.push(mu + s)
        }
      }
    }
    db[m.k] = { v, a, lo, hi, first: Math.max(0, v.findIndex((x) => x != null)) }
  }
  const idx = new Map(days.map((d, i) => [d, i]))
  const load = days.map(() => 0)
  const isSession = (a: Activity) => { const c = categorize(a, data.profile?.activityRules); return c !== 'walk' && c !== 'quick' && c !== 'warmup' && (a.durationS ?? 0) >= 900 }
  const sessDay = days.map(() => false), walkS = days.map(() => 0)
  for (const a of data.activities) {
    const i = idx.get(a.start.slice(0, 10))
    if (i == null) continue
    const walk = categorize(a, data.profile?.activityRules) === 'walk'
    if (walk) walkS[i] += a.durationS ?? 0
    else load[i] += a.load ?? 0
    if (isSession(a)) sessDay[i] = true
  }
  return { days, H, N, db, load, sessDay, walkS, isSession }
}
export type Health = ReturnType<typeof buildHealth>

export const last = (s: Num[] | null) => (s ? [...s].reverse().find((x) => x != null) ?? null : null)
/** Moyenne d'un champ sur n jours ; skip = jours ignorés à la fin (1 = sans la journée en cours). */
export const avgF = (h: Health, f: keyof HealthDay, n: number, off = 0, skip = 0, m = 1): Num => {
  const e = h.N - skip - off
  const v = nums(h.H.slice(Math.max(0, e - n), Math.max(0, e)).map((x) => { const y = x[f]; return typeof y === 'number' ? y : null }))
  return v.length >= Math.min(n, 5) ? (v.reduce((t, x) => t + x, 0) / v.length) * m : null
}
const sumA = (a: number[], n: number, off: number, N: number) => a.slice(Math.max(0, N - 1 - off - n), Math.max(0, N - 1 - off)).reduce((t, x) => t + x, 0)

/** Où se situe ta moyenne sur 7 jours par rapport à ta normale. */
export function metState(h: Health, m: Met): { s: 'g' | 'b' | 'n'; l: string } {
  const q = h.db[m.k], a = last(q.a), lo = last(q.lo), hi = last(q.hi)
  if (a == null || lo == null || hi == null) return { s: 'n', l: 'pas encore de normale' }
  if (a < lo) return { s: m.good > 0 ? 'b' : 'g', l: 'sous ta normale' }
  if (a > hi) return { s: m.good > 0 ? 'g' : 'b', l: 'au-dessus de ta normale' }
  return { s: 'g', l: 'dans ta normale' }
}

/** Nuits connues (coucher et lever), plus récentes en dernier. */
export const nights = (h: Health, n: number) => h.days.map((d, i) => ({ d, i, a: h.H[i].bedAt, b: h.H[i].upAt })).slice(-n).filter((x): x is { d: string; i: number; a: string; b: string } => !!x.a && !!x.b)

/** Recharge moyenne selon la durée de la nuit. */
export function rechargeBySleep(h: Health) {
  const g = (lo: number, hi: number) => { const v = nums(h.H.filter((x) => x.sleepS && x.sleepS / 3600 >= lo && x.sleepS / 3600 < hi).map((x) => x.bbChange)); return { v: mean(v) ?? 0, n: v.length } }
  return { short: g(0, 6.5), mid: g(6.5, 7.5), long: g(7.5, 24) }
}
/** Durée moyenne par soir de coucher (0 = lundi soir), sur n jours. */
export function sleepByEvening(h: Health, n = 91) {
  return Array.from({ length: 7 }, (_, e) => mean(h.days.map((d, i) => ({ d, s: h.H[i].sleepS })).slice(-n).filter((x) => wd(x.d) === (e + 1) % 7).map((x) => x.s)) ?? 0).map((x) => x / 3600)
}

// ---------- Conseils ----------

export type Tone = 'g' | 'w' | 'b'
export interface Fig { v: string; u?: string; l: string; d?: string; t?: 'g' | 'b' | 'e' }
export type Act = { k: 'follow'; id: string } | { k: 'light'; list: Instance[]; label: string } | { k: 'summary' } | { k: 'link'; href: string; label: string } | null
export type Viz = 'rhrGauge' | 'hrv7' | 'bed' | 'steps' | 'rdy' | 'hrv28' | 'nights28' | 'sessions' | 'rhr91' | 'hrv91' | 'evenings' | 'vo2' | 'stress7' | 'sleep7' | 'walk'
export interface Advice { tone: Tone; state: string; figs: Fig[]; title: string; text: string; why: string; act: Act; viz: Viz }
export interface Report { title: string; sub: string; form: Num; cards: [Advice, Advice, Advice, Advice] }

const fr = (n: number, d = 0) => n.toLocaleString('fr-FR', { maximumFractionDigits: d })
const pl = (n: number, s: string, p = `${s}s`) => `${n} ${n > 1 ? p : s}`

export function advise(h: Health, n: P, ctx: { data: AppData; feel: Record<string, Feel>; plan: Instance[]; planT?: PlanT | null }): Report {
  const { data, feel, plan } = ctx
  const A = (f: keyof HealthDay, off = 0, m = 1) => avgF(h, f, n, off, 0, m)
  const today = isoDay(new Date())
  const coming = plan.filter((x) => (x.status === 'planned' || x.status === 'today') && !x.rehab && x.t.wod && x.t.kind !== 'mobility' && !x.ov?.mobility)
  // semaine en cours : allégée par le plan lui-même ?
  const sunday = isoDay(addDays(new Date(), 6 - wd(today)))
  const planned = (x: Instance) => deloadWeek(ctx.planT, x.week.n)
  const deload = plan.some((x) => !x.rehab && planned(x) && x.date <= sunday && x.date >= isoDay(addDays(new Date(), -wd(today))))
  const fig = (f: keyof HealthDay, l: string, u: string, good: 1 | -1 | 0, o: { m?: number; fm?: (x: number) => string; du?: string; quiet?: number } = {}): Fig => {
    const a = A(f, 0, o.m), b = A(f, n, o.m)
    return a == null ? { v: '–', l } : figN(o.fm ? o.fm(a) : fr(a), u, l, b == null ? null : Math.round(a) - Math.round(b), o.du ?? u, good, o.quiet)
  }
  const figN = (v: string, u: string, l: string, d: number | null, du: string, good: number, quiet = 0): Fig => ({
    v, u, l, d: d == null ? undefined : d === 0 ? 'stable' : `${d > 0 ? '+' : '−'}${Math.abs(d)} ${du}`.trim(), t: !d || !good || Math.abs(d) < quiet ? 'e' : d * good > 0 ? 'g' : 'b',
  })

  // --- état général de la récupération ---
  const hrv7 = last(h.db.hrv.a), hrvLo = last(h.db.hrv.lo)
  const low = hrv7 != null && hrvLo != null && hrv7 < hrvLo
  const rhr7 = last(h.db.rhr.a), rhrLo = last(h.db.rhr.lo), rhrHi = last(h.db.rhr.hi)
  const rhrUp = rhr7 != null && rhrHi != null && rhr7 > rhrHi
  const diff = (f: keyof HealthDay, m = 1) => { const a = A(f, 0, m), b = A(f, n, m); return a == null || b == null ? 0 : a - b }
  const dH = diff('hrv'), dR = diff('rhr'), dF = diff('readiness'), dB = diff('bbChange'), dS = diff('sleepS', 1 / 60)
  const moves = [dH >= 1 ? 1 : dH <= -1 ? -1 : 0, dR <= -1 ? 1 : dR >= 1 ? -1 : 0, dF >= 3 ? 1 : dF <= -3 ? -1 : 0, dB >= 3 ? 1 : dB <= -3 ? -1 : 0]
  const up = moves.filter((x) => x > 0).length, down = moves.filter((x) => x < 0).length
  const better = up >= 2 && up > down, worse = down >= 2 && down > up
  const ses = sumA(h.sessDay.map(Number), n, 0, h.N), sesP = sumA(h.sessDay.map(Number), n, n, h.N)
  const walkH = sumA(h.walkS, n, 0, h.N) / 3600, walkP = sumA(h.walkS, n, n, h.N) / 3600
  /** la HRV a-t-elle baissé pendant 4 semaines presque sans séance ? */
  let calmDrop: string | null = null
  if (n === 91) for (let i = Math.max(0, h.N - 91); i + 27 < h.N; i++) {
    const x = h.db.hrv.a[i], y = h.db.hrv.a[i + 27]
    if (x != null && y != null && x - y >= 2 && h.sessDay.slice(i, i + 28).filter(Boolean).length <= 2) calmDrop = MOIS[Number(h.days[i + 14].slice(5, 7)) - 1]
  }
  // mêmes arrondis que les chiffres des cartes
  const rd = (f: keyof HealthDay) => Math.round(A(f) ?? 0) - Math.round(A(f, n) ?? 0)
  const parts = [[dF, 'forme', 'points', 3, 'readiness'], [dH, 'HRV', 'ms', 1, 'hrv'], [dR, 'FC de repos', 'bpm', 1, 'rhr'], [dB, 'recharge de nuit', 'points', 3, 'bbChange']] as const
  const changed = parts.filter(([d, , , q, f]) => Math.abs(d) >= q && rd(f) !== 0).map(([, l, u, , f]) => `${l} ${rd(f) > 0 ? '+' : '−'}${Math.abs(rd(f))} ${u}`)
  const cmp = changed.length ? `Par rapport ${PERIODS.find((x) => x.n === n)!.prev} : ${changed.slice(0, 3).join(', ')}. ` : `Peu de changement par rapport ${PERIODS.find((x) => x.n === n)!.prev}. `
  let title: string, sub = cmp
  if (low && better) { title = 'Ça remonte doucement, reste léger encore un peu'; sub += 'Ta HRV reste sous ta normale : ce n’est pas encore le moment d’accélérer.' }
  else if (worse && n === 91) { title = 'Ta récupération baisse sur trois mois'; sub += calmDrop ? 'La baisse a continué pendant une période presque sans séance : l’entraînement seul ne l’explique pas.' : dS > -10 ? 'Ton sommeil tient bon, il ne suffit donc pas à l’expliquer.' : 'Tu dors aussi moins qu’avant : commence par là.' }
  else if (worse && n === 28 && ses - sesP >= 4) { title = 'Tu as bien repris, laisse ton corps suivre'; sub += `Tu es passé de ${sesP} à ${pl(ses, 'jour')} de séance : ${deload ? 'la semaine allégée de ton plan tombe bien' : 'une semaine plus calme tomberait bien'}.` }
  else if (worse) { title = low ? 'Ta récupération recule, lève le pied' : 'Ta récupération fléchit, garde un œil dessus'; sub += low ? 'Ta HRV est sous ta normale : garde des séances légères quelques jours.' : 'Tu restes dans ta normale, rien d’inquiétant pour l’instant.' }
  else if (low) { title = 'Ta récupération reste basse'; sub += 'Garde des séances légères tant que ta HRV n’est pas revenue dans ta normale.' }
  else if (better) { title = 'Tu récupères bien, tu peux avancer'; sub += 'Ta HRV est dans ta normale : suis ton plan comme prévu.' }
  else { title = 'Tu es dans ta normale, continue comme ça'; sub += 'Rien ne demande de changer ton plan.' }

  // --- 1. état général ---
  const gen = ((): Advice => {
    const figs = [fig('readiness', 'forme', '/ 100', 1, { du: 'pts' }), fig('rhr', 'FC de repos', 'bpm', -1)]
    const norm = rhrLo != null && rhrHi != null ? `ta normale va de ${Math.round(rhrLo)} à ${Math.round(rhrHi)}` : ''
    if (n === 7) {
      if (rhrUp) return { tone: 'w', state: 'à surveiller', figs, viz: 'rhrGauge', title: 'Regarde ta FC de repos au réveil', act: { k: 'follow', id: 'rhr' },
        text: `Elle est à **${Math.round(rhr7!)} bpm**, ${norm}. Si elle monte encore de **5 battements** ou si tu te sens malade, prends un jour de repos complet.`,
        why: 'Une FC de repos plus haute que d’habitude accompagne souvent la fatigue, le stress ou un début d’infection. La règle compare ta moyenne sur 7 jours à ta normale des mois précédents.' }
      const s7 = last(h.db.str.a), sHi = last(h.db.str.hi)
      if (s7 != null && sHi != null && s7 > sHi) return { tone: 'w', state: 'tendu', figs, viz: 'stress7', title: 'Prends cinq minutes de calme par jour', act: { k: 'link', href: '#mobilite', label: 'Voir les protocoles' },
        text: `Ton stress moyen est à **${Math.round(s7)}**, plus haut que d’habitude. Une respiration lente ou un protocole de récupération en fin de journée suffit pour couper.`,
        why: 'La montre déduit le stress de ta variabilité cardiaque pendant la journée. La règle compare tes 7 derniers jours à ta normale.' }
      return { tone: 'g', state: 'normal', figs, viz: 'rhrGauge', title: 'Rien à signaler, garde ton rythme', act: { k: 'follow', id: 'rhr' },
        text: rhr7 != null ? `Ta FC de repos est à **${Math.round(rhr7)} bpm**${norm ? `, ${norm}` : ''}. C’est le premier repère à regarder si tu te sens moins bien.` : 'Tes mesures arrivent avec la prochaine synchro.',
        why: 'Aucun repère ne sort de ta normale sur les 7 derniers jours.' }
    }
    if (n === 28) {
      const recent = data.activities.filter((a) => h.isSession(a) && a.start.slice(0, 10) > h.days[Math.max(0, h.N - 29)])
      const rated = recent.filter((a) => feel[String(a.id)]?.rpe != null || plan.some((x) => x.activity?.id === a.id)) // séance du plan non notée : normale, 5 sur 10
      if (recent.length >= 4 && rated.length < recent.length / 2) return { tone: worse || rhrUp ? 'w' : 'g', state: worse || rhrUp ? 'à surveiller' : 'normal', figs, viz: 'rdy', title: 'Note ton ressenti après chaque séance', act: { k: 'follow', id: 'feel' },
        text: `**${pl(rated.length, 'séance')} sur ${recent.length}** ${rated.length > 1 ? 'ont' : 'a'} une note d’effort. Avec quelques semaines de notes, tu verras si une même séance te coûte plus que d’habitude.`,
        why: 'Les capteurs ne voient pas tout. Un effort noté en hausse pour une charge égale est un signe de fatigue facile à repérer. La note se met dans le Journal, sur la fiche de la séance.' }
      if (rhrUp || worse) return { tone: 'w', state: 'à surveiller', figs, viz: 'rdy', title: 'Garde un œil sur ta forme', act: { k: 'follow', id: 'rhr' },
        text: `Ta forme moyenne est à **${fr(A('readiness') ?? 0)}** ce mois-ci. Si elle ne remonte pas d’ici deux semaines, regarde le bilan sur 3 mois.`, why: 'La règle se déclenche quand au moins deux repères de récupération reculent d’un mois à l’autre.' }
      return { tone: 'g', state: 'normal', figs, viz: 'rdy', title: 'Ton mois est équilibré', act: { k: 'link', href: '#sante/recuperation', label: 'Voir mes repères' },
        text: 'Forme et FC de repos restent proches du mois d’avant. Tu peux garder la même organisation.', why: 'Aucun repère n’a reculé nettement par rapport aux 4 semaines précédentes.' }
    }
    // 3 mois : HRV basse et FC de repos haute ensemble, 4 semaines sur les 6 dernières
    let both = 0
    for (let i = Math.max(0, h.N - 42); i < h.N; i++) { const a = h.db.hrv.a[i], lo = h.db.hrv.lo?.[i], b = h.db.rhr.a[i], hi = h.db.rhr.hi?.[i]; if (a != null && lo != null && b != null && hi != null && a < lo && b > hi) both++ }
    if (both >= 28) return { tone: 'b', state: 'à vérifier', figs, viz: 'rhr91', title: 'Parles-en à ton médecin si ça dure', act: { k: 'summary' },
      text: `Ta HRV est basse et ta FC de repos haute **${both} jours sur les 42 derniers**. Stress, infection ou fatigue de fond peuvent jouer, une montre ne peut pas trancher. Si rien ne remonte sous un mois, ou plus tôt si tu te sens fatigué, prends rendez-vous.`,
      why: 'La règle se déclenche quand HRV et FC de repos sortent ensemble de ta normale pendant au moins 4 semaines sur 6. Le résumé reprend tes chiffres sur une page, à montrer au médecin.' }
    if (worse) return { tone: 'w', state: 'à surveiller', figs, viz: 'rhr91', title: 'Garde un œil sur la tendance', act: { k: 'follow', id: 'rhr' },
      text: 'Tes repères reculent sur trois mois, sans sortir durablement de ta normale. Des semaines plus légères et des nuits régulières suffisent souvent à inverser la pente.', why: 'Au moins deux repères reculent par rapport aux 3 mois précédents, mais pas assez longtemps pour t’envoyer vers un médecin.' }
    return { tone: 'g', state: 'solide', figs, viz: 'rhr91', title: 'Ta base est solide', act: { k: 'link', href: '#sante/recuperation', label: 'Voir mes repères' }, text: 'Forme et FC de repos sont stables ou en progrès sur trois mois. Continue sur cette lancée.', why: 'Aucun repère n’a reculé nettement par rapport aux 3 mois précédents.' }
  })()

  // --- 2. récupération ---
  const rec = ((): Advice => {
    const figs = [fig('hrv', 'HRV', 'ms', 1), fig('bbChange', 'recharge de nuit', 'pts', 1)]
    const viz: Viz = n === 7 ? 'hrv7' : n === 28 ? 'hrv28' : 'hrv91'
    const why = 'Ta HRV moyenne sur 7 jours est sous ta fourchette Garmin. Les études sur l’entraînement guidé par la HRV baissent l’intensité ces jours-là, pour un résultat au moins équivalent.'
    if (n === 7) {
      const nx = coming[0]
      const when = !nx ? '' : nx.date === today ? 'du jour' : nx.date === isoDay(addDays(new Date(), 1)) ? 'de demain' : `de ${JOURS[wd(nx.date)]}`
      const tone: Tone = better ? 'w' : low ? 'b' : 'g', state = low ? (better ? 'en progrès' : 'basse') : 'bonne'
      if (low && nx && planned(nx)) return { tone, state, figs, viz, why, title: 'Suis ta semaine allégée comme écrite', act: { k: 'link', href: '#plan', label: 'Voir le plan' }, text: `Ton plan prévoit justement une semaine allégée : **« ${nx.t.title} »** ${when} est déjà réduite. N’ajoute rien, même si tu te sens bien.` }
      if (low && nx && isLight(nx)) return { tone, state, figs, viz, why, title: `Ta séance ${when} est déjà allégée`, act: { k: 'link', href: '#plan', label: 'Voir le plan' }, text: `« ${nx.t.title} » est réglée pour ta forme du moment. Reste dans l’effort prévu, même si tu te sens bien.` }
      const l = nx ? lighten(nx) : null
      if (low && nx && l) return { tone, state, figs, viz, why, title: `Allège ta séance ${when}`, act: { k: 'light', list: [nx], label: 'Alléger la séance' }, text: `« ${nx.t.title} » reste au plan, avec **${l.what}**. Échauffement et retour au calme ne changent pas.` }
      if (low) return { tone, state, figs, viz, why, title: 'Privilégie la mobilité cette semaine', act: { k: 'link', href: '#mobilite', label: 'Choisir un protocole' }, text: 'Dix à quinze minutes de mobilité les jours sans séance entretiennent le corps sans le fatiguer.' }
      return { tone: 'g', state, figs, viz, title: nx ? `Fais ta séance ${when} comme prévu` : 'Tu es prêt pour ta prochaine séance', act: { k: 'link', href: '#plan', label: 'Voir le plan' }, text: nx ? `« ${nx.t.title} » peut se faire à l’intensité écrite : ta HRV est dans ta normale.` : 'Ta HRV est dans ta normale.', why: 'Ta HRV moyenne sur 7 jours est dans ta fourchette Garmin.' }
    }
    if (n === 28) {
      let lowDays = 0
      for (let i = Math.max(0, h.N - 28); i < h.N; i++) { const a = h.db.hrv.a[i], lo = h.db.hrv.lo?.[i]; if (a != null && lo != null && a < lo) lowDays++ }
      if (lowDays >= 14 && ses >= 6) {
        if (deload) return { tone: 'b', state: 'basse', figs, viz, title: 'Ta semaine allégée tombe bien', act: { k: 'link', href: '#plan', label: 'Voir le plan' }, text: `Ta HRV est restée sous ta normale **${lowDays} jours sur 28**. Ton plan prévoit justement une semaine plus légère : suis-la telle quelle, sans rien ajouter.`, why: 'Plus de la moitié du mois sous ta fourchette Garmin, avec des séances régulières. Le plan en cours est déjà en semaine allégée, il n’y a donc rien à réduire de plus.' }
        const week = coming.filter((x) => x.date <= isoDay(addDays(new Date(), 6)))
        const todo = week.filter((x) => lighten(x))
        const w = `Ta HRV est restée sous ta normale **${lowDays} jours sur 28**. `
        const y = 'Plus de la moitié du mois sous ta normale, avec des séances régulières. Alléger une semaine de temps en temps est un usage courant en musculation.'
        if (!todo.length && week.some(isLight)) return { tone: 'b', state: 'basse', figs, viz, why: y, title: 'Ta semaine est allégée', act: { k: 'link', href: '#plan', label: 'Voir le plan' }, text: `${w}Tes prochaines séances sont déjà réduites. Reprends le rythme normal la semaine suivante.` }
        if (todo.length) return { tone: 'b', state: 'basse', figs, viz, why: y, title: 'Fais une semaine allégée', act: { k: 'light', list: todo, label: 'Alléger la semaine' }, text: `${w}Garde tes séances en réduisant la partie principale : **${pl(todo.length, 'séance concernée', 'séances concernées')}** d’ici 7 jours. Reprends ensuite le rythme normal.` }
      }
      if (lowDays >= 14) return { tone: 'w', state: 'basse', figs, viz, title: 'Garde un mois tranquille', act: { k: 'follow', id: 'hrv14' }, text: `Ta HRV est restée sous ta normale **${lowDays} jours sur 28**. Attends qu’elle remonte avant d’ajouter des séances.`, why: 'La règle compte les jours où ta moyenne sur 7 jours passe sous ta fourchette Garmin.' }
      return { tone: 'g', state: 'bonne', figs, viz, title: 'Tu encaisses bien ce rythme', act: { k: 'link', href: '#plan', label: 'Voir le plan' }, text: `Ta HRV est restée dans ta normale la plus grande partie du mois, avec **${pl(ses, 'jour')} de séance**.`, why: 'Moins de la moitié du mois sous ta fourchette Garmin.' }
    }
    const st = stableDays(h)
    if (st < 14) return { tone: worse ? 'b' : 'w', state: worse ? 'en baisse' : 'à consolider', figs, viz, title: 'Attends deux semaines stables avant de pousser', act: { k: 'follow', id: 'hrv14' },
      text: `Ta HRV est dans ta normale depuis **${pl(st, 'jour')} sur 14**. À 14, tu pourras remettre des efforts plus longs ou plus intenses.`, why: 'Deux semaines évitent de se fier à une seule bonne nuit. C’est un réglage prudent de l’app, pas une norme médicale.' }
    return { tone: 'g', state: 'stable', figs, viz, title: 'Tu peux remettre de l’intensité', act: { k: 'link', href: '#wod', label: 'Créer un WOD' }, text: `Ta HRV tient dans ta normale depuis **${st} jours**. Ajoute un effort plus soutenu par semaine, pas plus au début.`, why: 'La règle attend 14 jours d’affilée dans ta fourchette Garmin. C’est un réglage prudent de l’app, pas une norme médicale.' }
  })()

  // --- 3. sommeil ---
  const slp = ((): Advice => {
    const score = fig('sleepScore', 'score', '/ 100', 1, { du: 'pts', quiet: 2 })
    const dur = fig('sleepS', 'par nuit', '', 1, { m: 1 / 60, fm: (x) => hm(x / 60), du: 'min', quiet: 10 })
    const avg = A('sleepS', 0, 1 / 3600) ?? 0
    const N = nights(h, 7)
    if (n === 7) {
      const t = bedTarget(h)
      if (t != null && N.length >= 5) {
        const late = N.filter((x) => bedMin(x.a) > t + 30), ok = N.filter((x) => bedMin(x.a) <= t)
        const b1 = mean(late.map((x) => h.H[x.i].bbChange)), b0 = mean(N.filter((x) => !late.includes(x)).map((x) => h.H[x.i].bbChange))
        if (late.length && late.length <= 2 && b1 != null && b0 != null && b0 - b1 >= 5) return { tone: 'g', state: avg >= 7 ? 'bon' : 'court', figs: [dur, score], viz: 'bed', title: `Garde ton coucher avant ${clock(t)}`, act: { k: 'follow', id: 'bed' },
          text: `Tu l’as fait **${pl(ok.length, 'nuit')} sur ${N.length}**. ${late.length > 1 ? 'Tes nuits tardives t’ont' : `La nuit tardive (${clock(bedMin(late[0].a))}) t’a`} rendu **${Math.round(b1)} points** de Body Battery, contre ${Math.round(b0)} en moyenne les autres.`,
          why: 'La règle compare tes heures de coucher et ta recharge, nuit par nuit. Sur une seule semaine c’est un indice, pas une preuve. L’heure visée vient de ton coucher habituel des 4 dernières semaines.' }
        if (late.length >= 3) return { tone: 'w', state: 'irrégulier', figs: [dur, score], viz: 'bed', title: 'Rapproche tes heures de coucher', act: { k: 'follow', id: 'bed' },
          text: `**${late.length} nuits sur ${N.length}** ont commencé plus de 30 minutes après ton heure habituelle. Vise un coucher avant **${clock(t)}**, week-end compris.`, why: 'Un coucher régulier aide à mieux dormir. L’heure visée vient de ton coucher habituel des 4 dernières semaines.' }
      }
      if (avg && avg < 7) return { tone: 'w', state: 'court', figs: [dur, score], viz: 'sleep7', title: `Ajoute ${Math.max(15, Math.round((7 - avg) * 4) * 15)} minutes de sommeil`, act: { k: 'follow', id: 'sleep7' }, text: `Tu dors **${hm(avg)}** en moyenne. Avance un peu ton coucher, ton lever est souvent plus difficile à bouger.`, why: 'Les spécialistes américains du sommeil (AASM) recommandent au moins 7 heures par nuit à l’âge adulte.' }
      return { tone: 'g', state: 'bon', figs: [dur, score], viz: N.length >= 5 ? 'bed' : 'sleep7', title: 'Tes nuits sont bonnes, garde le cap', act: { k: 'follow', id: 'sleep7' }, text: avg ? `**${hm(avg)}** en moyenne cette semaine, avec des couchers réguliers.` : 'Tes nuits arrivent avec la prochaine synchro.', why: 'Durée moyenne d’au moins 7 heures et pas de coucher nettement plus tardif que d’habitude.' }
    }
    const n7 = (off: number) => h.H.slice(Math.max(0, h.N - n - off), h.N - off).filter((x) => (x.sleepS ?? 0) >= 25200).length
    if (n === 28) {
      const g = rechargeBySleep(h), miss = 28 - n7(0), gain = Math.round(g.long.v) - Math.round(g.short.v)
      const figs = [dur, figN(String(n7(0)), 'sur 28', 'nuits de 7 h ou plus', n7(0) - n7(28), '', 1)]
      if (miss >= 8) return { tone: miss >= 14 ? 'w' : 'g', state: miss >= 14 ? 'court' : 'correct', figs, viz: 'nights28', title: 'Vise 7 h 30 de sommeil', act: { k: 'follow', id: 'sleep7' },
        text: `Encore **${miss} nuits** sous les 7 heures ce mois-ci.${gain >= 5 && g.long.n >= 10 && g.short.n >= 10 ? ` Tes nuits de plus de 7 h 30 te rendent **${Math.round(g.long.v)} points** de Body Battery, contre ${Math.round(g.short.v)} sous 6 h 30.` : ''}`,
        why: 'Les spécialistes américains du sommeil (AASM) recommandent au moins 7 heures par nuit à l’âge adulte. L’écart de recharge vient de tes propres nuits.' }
      return { tone: 'g', state: 'bon', figs, viz: 'nights28', title: 'Tu dors assez, garde ce rythme', act: { k: 'follow', id: 'sleep7' }, text: `**${n7(0)} nuits sur 28** ont dépassé les 7 heures.`, why: 'Les spécialistes américains du sommeil (AASM) recommandent au moins 7 heures par nuit à l’âge adulte.' }
    }
    const ev = sleepByEvening(h), lo = ev.indexOf(Math.min(...ev)), others = mean(ev.filter((_, i) => i !== lo)) ?? 0, gap = Math.round(((others - ev[lo]) * 60) / 15) * 15
    if (gap >= 30) return { tone: avg >= 7 ? 'g' : 'w', state: Math.abs(dS) < 15 ? 'stable' : dS > 0 ? 'en progrès' : 'en baisse', figs: [dur, score], viz: 'evenings', title: `Couche-toi plus tôt le ${JOURS[lo]}`, act: { k: 'follow', id: `eve${lo}` },
      text: `C’est ta nuit la plus courte, **${hm(ev[lo])}** en moyenne. À réveil égal, te coucher **${gap >= 60 ? 'une heure' : `${gap} minutes`} plus tôt** la ramènerait au niveau des autres.`, why: 'La règle compare la durée moyenne de tes nuits selon le soir, sur 3 mois, et signale un soir nettement plus court.' }
    return { tone: avg >= 7 ? 'g' : 'w', state: avg >= 7 ? 'stable' : 'court', figs: [dur, score], viz: 'evenings', title: avg >= 7 ? 'Tes nuits sont régulières' : 'Gagne un peu de sommeil chaque soir', act: { k: 'follow', id: 'sleep7' }, text: `**${hm(avg)}** en moyenne, sans soir nettement plus court que les autres.`, why: 'La règle compare la durée moyenne de tes nuits selon le soir, sur 3 mois.' }
  })()

  // --- 4. activité ---
  const act = ((): Advice => {
    const fSes = figN(String(ses), '', ses > 1 ? 'jours de séance' : 'jour de séance', ses - sesP, '', 0)
    const fWalk = figN(hm(walkH), '', 'de marche', Math.round(walkH) - Math.round(walkP), 'h', 1, 3)
    if (n === 7) {
      const st = avgF(h, 'steps', 7, 0, 1), sp = avgF(h, 'steps', 7, 7, 1)
      const figs = [figN(st == null ? '–' : fr(st), '', 'pas par jour', st != null && sp != null ? Math.round((st - sp) / 100) * 100 : null, '', 1, 500), fSes]
      const L3 = h.H.slice(-4, -1).filter((x) => x.steps != null && x.stepsGoal)
      const miss = L3.length ? L3.reduce((t, x) => t + x.stepsGoal! - x.steps!, 0) / L3.length : 0
      if (miss >= 800) return { tone: 'w', state: 'un peu court', figs, viz: 'steps', title: 'Allonge une balade avec Willow', act: { k: 'follow', id: 'steps' },
        text: `Il t’a manqué environ **${fr(Math.round(miss / 100) * 100)} pas par jour** sur les 3 derniers jours. **${Math.max(10, Math.round(miss / 500) * 5)} minutes** de marche en plus suffisent, sans fatiguer davantage.`, why: 'La règle compare tes pas à ton objectif Garmin du jour, à environ 100 pas par minute de marche.' }
      const im = nums(h.H.slice(-8, -1).map((x) => x.intensityMin)).reduce((t, x) => t + x, 0), goal = last(h.H.map((x) => x.intensityGoal ?? null)) ?? 150
      if (im < goal) return { tone: 'w', state: 'un peu court', figs, viz: 'steps', title: 'Accélère le pas sur deux balades', act: { k: 'follow', id: 'walk' }, text: `**${im} minutes intensives** sur 7 jours pour un objectif de ${goal}. Marcher d’un bon pas compte.`, why: 'L’OMS conseille 150 à 300 minutes d’activité modérée par semaine.' }
      return { tone: 'g', state: 'bonne', figs, viz: 'steps', title: 'Ton activité est bonne, garde ce rythme', act: { k: 'follow', id: 'steps' }, text: `**${im} minutes intensives** sur 7 jours, pour un objectif de ${goal}.`, why: 'L’OMS conseille 150 à 300 minutes d’activité modérée par semaine.' }
    }
    if (n === 28) {
      const figs = [fSes, fWalk]
      const why = `L’OMS conseille 150 à 300 minutes d’activité modérée par semaine et du renforcement au moins 2 jours.${ses >= 8 && walkH * 15 >= 150 ? ' Tu y es déjà.' : ''}`
      if (ses < 8) return { tone: 'w', state: 'à relancer', figs, viz: 'sessions', title: 'Cale deux séances par semaine', act: { k: 'link', href: '#plan', label: 'Voir le plan' }, text: `**${pl(ses, 'jour')} de séance** en 4 semaines. Deux séances courtes par semaine valent mieux qu’une grosse de temps en temps.`, why }
      if (low) return { tone: 'g', state: 'bonne', figs, viz: 'sessions', title: 'Garde ce rythme, sans en rajouter', act: { k: 'follow', id: 'rhythm' }, text: `**${pl(ses, 'jour')} de séance** et tes marches suffisent. Attends que ta HRV revienne dans ta normale avant d’ajouter des efforts soutenus.`, why }
      const lb = data.status.loadBalance
      if (lb && lb.monthlyLoadAerobicHigh < lb.monthlyLoadAerobicHighTargetMin) return { tone: 'g', state: 'bonne', figs, viz: 'sessions', title: 'Ajoute un effort soutenu par semaine', act: { k: 'link', href: '#wod', label: 'Créer un WOD' }, text: `Il manque de l’effort soutenu : **${fr(lb.monthlyLoadAerobicHigh)}** pour une cible de ${lb.monthlyLoadAerobicHighTargetMin} à ${lb.monthlyLoadAerobicHighTargetMax}. Un WOD long par semaine suffit pour commencer.`, why: 'La règle compare ta charge du mois aux cibles de Garmin, et ne s’active que si ta HRV est dans ta normale.' }
      return { tone: 'g', state: 'bonne', figs, viz: 'sessions', title: 'Ton rythme est bon', act: { k: 'follow', id: 'rhythm' }, text: `**${pl(ses, 'jour')} de séance** en 4 semaines, avec des efforts variés.`, why }
    }
    const perW = walkH / 13, v = vo2(h, data), lowV = v.length ? Math.min(...v.map((x) => x.v)) : null, now = v.length ? v[v.length - 1].v : null
    const rise = lowV != null && now != null && now - lowV >= 1
    if (perW >= 2.5) return { tone: 'g', state: 'solide', figs: [fSes, fWalk], viz: v.length > 3 ? 'vo2' : 'walk', title: 'Garde tes marches, c’est ton socle', act: { k: 'follow', id: 'walk' },
      text: `Tu marches environ **${hm(perW)}** par semaine.${rise ? ` Ta VO2max est remontée de **${fr(lowV!, 1)} à ${fr(now!, 1)}**.` : ''}`, why: 'L’OMS conseille 150 à 300 minutes d’activité modérée par semaine. Ta VO2max est une estimation de la montre : la tendance compte plus que le chiffre.' }
    return { tone: 'w', state: 'à étoffer', figs: [fSes, fWalk], viz: 'walk', title: 'Marche un peu plus chaque semaine', act: { k: 'follow', id: 'walk' }, text: `Environ **${hm(perW)}** de marche par semaine. Vise 2 h 30, en plusieurs fois.`, why: 'L’OMS conseille 150 à 300 minutes d’activité modérée par semaine.' }
  })()

  return { title, sub, form: A('readiness'), cards: [gen, rec, slp, act] }
}

/** Jours d'affilée (jusqu'à aujourd'hui) avec la HRV moyenne dans ta normale. */
export function stableDays(h: Health) {
  let k = 0
  for (let i = h.N - 1; i >= 0; i--) { const a = h.db.hrv.a[i], lo = h.db.hrv.lo?.[i]; if (a == null || lo == null || a < lo) break; k++ }
  return k
}
/** Heure de coucher visée : ton coucher médian des 4 dernières semaines, arrondi au quart d'heure suivant. */
export function bedTarget(h: Health): number | null {
  const v = nights(h, 28).map((x) => bedMin(x.a)).sort((a, b) => a - b)
  return v.length >= 5 ? Math.ceil(v[Math.floor(v.length / 2)] / 15) * 15 : null
}
export function vo2(h: Health, data: AppData, n = 91) {
  const m = new Map<string, number[]>()
  for (const a of data.activities) if (a.vo2max) { const d = a.start.slice(0, 10); m.set(d, [...(m.get(d) ?? []), a.vo2max]) }
  if (data.status.vo2max && data.status.vo2maxDate) m.set(data.status.vo2maxDate, [data.status.vo2max])
  const from = Math.max(0, h.N - n)
  return [...m].map(([d, v]) => ({ d, i: h.days.indexOf(d) - from, v: mean(v)! })).filter((x) => x.i >= 0).sort((a, b) => a.i - b.i)
}

// ---------- Conseils suivis ----------

export const FOLLOW_PATH = 'data/health/follow.json'
export interface Follow { ids: string[] }
export const DEFAULT_FOLLOW: Follow = { ids: ['bed', 'sleep7', 'steps'] }
export interface Track { id: string; l: string; dom: 0 | 1 | 2 | 3; v: boolean[]; n?: number; of?: number }

/** Progression d'un conseil suivi, calculée toute seule à partir des mesures. */
export function track(id: string, h: Health, data: AppData, feel: Record<string, Feel>): Track | null {
  const l7 = h.H.slice(-7)
  if (id === 'bed') { const t = bedTarget(h); return t == null ? null : { id, dom: 2, l: `Coucher avant ${clock(t)}`, v: nights(h, 7).map((x) => bedMin(x.a) <= t) } }
  if (id === 'sleep7') return { id, dom: 2, l: 'Nuits de 7 h ou plus', v: l7.filter((x) => x.sleepS).map((x) => x.sleepS! >= 25200) }
  if (id === 'steps') return { id, dom: 3, l: 'Objectif de pas', v: h.H.slice(-8, -1).filter((x) => x.steps != null && x.stepsGoal).map((x) => x.steps! >= x.stepsGoal!) }
  if (id === 'rhr') { const hi = last(h.db.rhr.hi); return hi == null ? null : { id, dom: 0, l: 'FC de repos dans ta normale', v: l7.filter((x) => x.rhr).map((x) => x.rhr! <= hi) } }
  if (id === 'hrv14') { const s = Math.min(14, stableDays(h)); return { id, dom: 1, l: 'HRV stable avant de pousser', v: Array.from({ length: 14 }, (_, i) => i < s) } }
  if (id === 'feel') return { id, dom: 0, l: 'Séances avec ressenti noté', v: data.activities.filter(h.isSession).slice(0, 7).reverse().map((a) => feel[String(a.id)]?.rpe != null) }
  if (id === 'walk') return { id, dom: 3, l: 'Semaines à 2 h 30 de marche', v: [3, 2, 1, 0].map((k) => sumA(h.walkS, 7, k * 7, h.N) >= 9000) }
  if (id === 'rhythm') return { id, dom: 3, l: 'Semaines à 3 ou 4 séances', v: [3, 2, 1, 0].map((k) => { const s = sumA(h.sessDay.map(Number), 7, k * 7, h.N); return s >= 3 && s <= 4 }) }
  if (/^eve\d$/.test(id)) { const e = Number(id[3]); return { id, dom: 2, l: `7 h de sommeil le ${JOURS[e]} soir`, v: h.days.map((d, i) => ({ d, s: h.H[i].sleepS })).filter((x) => x.s && wd(x.d) === (e + 1) % 7).slice(-4).map((x) => x.s! >= 25200) } }
  return null
}
