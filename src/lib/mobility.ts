import raw from '../data/mobility.json'
import { readJsonWithSha, writeJson, type RepoConfig } from './github'

export interface MobMove {
  id: string
  name: string
  en: string | null
  kind: 'dyn' | 'stat' | 'mass'
  sides: boolean
  zones: string[]
  garmin: string
  garminName: string | null
  yt: string | null
  vid?: string | null // vidéo 3D MoveKit quand il n'y a pas de vidéo GOWOD
  img?: string[] // 2 images de la bibliothèque quand il n'y a pas de vidéo
  url: string | null
  eq: string[] | null
  why: string
  how: string[]
  avoid: string[]
}
/** s : durée choisie par côté (protocoles perso) ; prio 1 = essentiel, gardé dans les versions courtes. */
export interface ProtoStep { id: string; prio?: number; s?: number }
export interface Protocol {
  id: string
  type: 'activation' | 'recuperation' | 'classique' | 'perso' | 'flow' | 'bobo'
  title: string
  sub?: string
  note?: string
  sport?: string
  guest?: boolean // protocole d'une autre personne : ses séances n'entrent pas dans le Journal
  steps: ProtoStep[]
}
export interface GowodExtra { id: string; name: string; zones: string[]; eq: string[]; yt: string | null; url: string }
export interface Clip { id: string; title: string }
export interface LibMob { id: string; name: string; en: string; img: string[]; yt: string | null; how: string[]; zones: string[] }

const data = raw as unknown as { moves: Record<string, MobMove>; protocols: Protocol[]; gowod: GowodExtra[]; clips: Clip[]; lib: LibMob[] }
export const MOVES = data.moves
export const PROTOCOLS = data.protocols
export const GOWOD_EXTRA = data.gowod
export const CLIPS = data.clips
export const LIB_MOB = data.lib

export const DURATIONS = [3, 8, 15, 22] as const
export type Minutes = (typeof DURATIONS)[number]

export const MOB_ZONES = ['Chevilles', 'Mollets', 'Hanches', 'Fessiers', 'Adducteurs', 'Ischios', 'Quadriceps', 'Bas du dos', 'Thoracique', 'Épaules', 'Pectoraux', 'Poignets', 'Cou']

export const KIND_FR: Record<MobMove['kind'], string> = { dyn: 'Dynamique', stat: 'Maintien', mass: 'Rouleau' }

/** Grande image d'un mouvement (la petite sert de secours le temps du chargement), et vignette. */
export const thumbOf = (m?: MobMove) => (m?.yt ? ytThumb(m.yt) : m?.img?.at(-1) ?? null)
export const bigOf = (m?: MobMove) => (m?.yt ? `https://i.ytimg.com/vi/${m.yt}/maxresdefault.jpg` : m?.img?.at(-1) ?? null)
export const ownTimes = (p: Protocol) => p.steps.some((s) => s.s)

/** Matériel, lu dans la fiche. */
export function gearOf(m: MobMove): string[] {
  const t = m.how.join(' ').toLowerCase(), out: string[] = []
  if (/rouleau/.test(t)) out.push('rouleau')
  if (/balle/.test(t)) out.push('balle')
  if (/élastique/.test(t) && !/plus dur : élastique/.test(t)) out.push('élastique')
  if (/bâton/.test(t)) out.push('bâton')
  if (/caisse|\bbanc\b/.test(t)) out.push('caisse ou banc')
  if (/kettlebell/.test(t)) out.push('kettlebell')
  if (/ballon/.test(t)) out.push('ballon de gym')
  if (/disque de glisse/.test(t)) out.push('disque de glisse')
  if (/coussin/.test(t)) out.push('coussin')
  if (/pistolet/.test(t)) out.push('pistolet de massage')
  return out
}

export const TYPE_FR: Record<Protocol['type'], string> = { activation: 'Activation', recuperation: 'Récupération', classique: 'Flow classique', perso: 'Mon protocole', flow: 'Flow', bobo: 'Bobo' }

export const ytThumb = (id: string | null | undefined) => (id ? `https://i.ytimg.com/vi/${id}/mqdefault.jpg` : null)

/** Étape jouable : un mouvement, un côté éventuel, une durée. */
export interface PlayStep { move: MobMove; side: 'G' | 'D' | null; seconds: number; i?: number }

const TRANSITION = 10 // se placer entre deux mouvements (aussi sur la montre)
/** Durée spéciale : les temps réglés à la main dans un protocole perso. */
export const OWN = 0
export const BASE: Record<MobMove['kind'], number> = { dyn: 40, stat: 45, mass: 45 }
const r5 = (n: number) => Math.max(20, Math.round(n / 5) * 5)

/** Coût en secondes d'un mouvement avec une durée par côté donnée. */
const cost = (m: MobMove, s: number) => (m.sides ? 2 : 1) * (s + TRANSITION)

/** Choisit et dose les mouvements pour tenir la durée cible (3, 8, 15 ou 22 min). */
export function fitToDuration(steps: ProtoStep[], minutes: number, exclude?: Set<string>): PlayStep[] {
  if (minutes === OWN) return steps.flatMap((s, i) => { const m = MOVES[s.id]; return !m ? [] : (m.sides ? ['G', 'D'] as const : [null]).map((side) => ({ move: m, side, seconds: s.s ?? BASE[m.kind], i })) })
  const target = minutes * 60
  const ordered = steps
    .map((s, i) => ({ m: MOVES[s.id], prio: s.prio ?? 1, i, b: s.s ?? BASE[MOVES[s.id]?.kind ?? 'dyn'] }))
    .filter((x) => x.m && !(exclude && (exclude.has(x.m.id) || (x.m.garmin !== 'WARM_UP/WARM_UP' && exclude.has(x.m.garmin)))))
  // on ajoute par priorité croissante jusqu'à couvrir ~90 % de la cible avec les durées de base
  const byPrio = [...ordered].sort((a, b) => a.prio - b.prio || a.i - b.i)
  const chosen: typeof ordered = []
  let total = 0
  for (const x of byPrio) {
    const c = cost(x.m, x.b)
    if (chosen.length >= 2 && total + c > target * 1.08) continue
    chosen.push(x)
    total += c
    if (total >= target * 0.9) break
  }
  chosen.sort((a, b) => a.i - b.i)
  // mise à l'échelle des durées pour coller à la cible
  const fixed = chosen.reduce((s, x) => s + (x.m.sides ? 2 : 1) * TRANSITION, 0)
  const work = chosen.reduce((s, x) => s + (x.m.sides ? 2 : 1) * x.b, 0)
  const k = Math.min(3, Math.max(0.5, (target - fixed) / Math.max(1, work)))
  const out: PlayStep[] = []
  for (const x of chosen) {
    const sec = Math.min(150, r5(x.b * k))
    if (x.m.sides) out.push({ move: x.m, side: 'G', seconds: sec, i: x.i }, { move: x.m, side: 'D', seconds: sec, i: x.i })
    else out.push({ move: x.m, side: null, seconds: sec, i: x.i })
  }
  // ajustement fin : on retire 5 s aux étapes les plus longues tant qu'on dépasse la cible
  let guard = 200
  while (totalSeconds(out) > target + 10 && guard--) {
    const longest = out.reduce((a, b) => (b.seconds > a.seconds ? b : a))
    if (longest.seconds <= 20) break
    const id = longest.move.id
    out.forEach((s) => { if (s.move.id === id) s.seconds -= 5 })
  }
  return out
}

export const totalSeconds = (p: PlayStep[]) => p.reduce((s, x) => s + x.seconds + TRANSITION, 0)
export const TRANSITION_S = TRANSITION

// ---------- Flow quotidien personnalisé ----------

function seeded(seed: string) {
  let h = 2166136261
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  return () => {
    h ^= h << 13; h ^= h >>> 17; h ^= h << 5
    return ((h >>> 0) % 10000) / 10000
  }
}

/** Flow du jour : mouvements des zones prioritaires, tirés au sort par la date, dynamiques d'abord puis maintiens. */
export function dailyFlow(day: string, focus: string[]): Protocol {
  const rnd = seeded(day + focus.join(','))
  const pool = Object.values(MOVES).filter((m) => !focus.length ? !m.zones.includes('Périnée') : m.zones.some((z) => focus.includes(z)))
  const shuffled = pool.map((m) => ({ m, r: rnd() })).sort((a, b) => a.r - b.r).map((x) => x.m)
  const order = { dyn: 0, stat: 1, mass: 2 }
  const pick = shuffled.slice(0, 12)
  pick.sort((a, b) => order[a.kind] - order[b.kind])
  return {
    id: 'flow-' + day, type: 'flow', title: 'Flow quotidien', sub: focus.join(', ') || 'Corps entier',
    steps: pick.map((m, i) => ({ id: m.id, prio: i < 4 ? 1 : i < 8 ? 2 : 3 })),
  }
}

export function zoneFlow(zone: string): Protocol {
  const pool = Object.values(MOVES).filter((m) => m.zones.includes(zone))
  const order = { dyn: 0, stat: 1, mass: 2 }
  pool.sort((a, b) => order[a.kind] - order[b.kind] || a.zones.indexOf(zone) - b.zones.indexOf(zone))
  return { id: 'zone-' + zone, type: 'flow', title: zone, sub: `${pool.length} mouvements`, steps: pool.map((m, i) => ({ id: m.id, prio: i < 4 ? 1 : i < 7 ? 2 : 3 })) }
}

// ---------- Mes protocoles (repo privé) ----------

export const PERSO_PATH = 'data/mobility/protocols.json'
export interface PersoFile { protocols: Protocol[] }

export async function loadPerso(c: RepoConfig) {
  return readJsonWithSha<PersoFile>(c, PERSO_PATH, { protocols: [] })
}
export async function savePerso(c: RepoConfig, f: PersoFile, sha: string | null, msg: string) {
  return writeJson(c, PERSO_PATH, f, sha, msg)
}

// ---------- Séances faites dans l'app (repo privé) ----------

export const LOG_PATH = 'data/mobility/log.json'
export type MobFeel = 'raide' | 'pareil' | 'souple'
export interface MobLog { id: string; start: string; protocol: string; title: string; seconds: number; moves: number; zones: string[]; feel?: MobFeel }
export interface MobLogFile { sessions: MobLog[] }
export const loadLog = (c: RepoConfig) => readJsonWithSha<MobLogFile>(c, LOG_PATH, { sessions: [] })
export async function saveLog(c: RepoConfig, x: MobLog) {
  // relu juste avant d'écrire : l'iPhone et le PC partagent le même fichier
  const { data: f, sha } = await loadLog(c)
  await writeJson(c, LOG_PATH, { sessions: [...f.sessions.filter((s) => s.id !== x.id), x].sort((a, b) => a.start.localeCompare(b.start)) }, sha, `mobilité: séance ${x.title}`)
}

/** Ouvre la page Mobilité sur un protocole depuis un autre écran. */
let pending: { action: 'show' | 'edit' | 'copy' | 'new'; p?: Protocol; minutes?: number } | null = null
export const openMobility = (x: NonNullable<typeof pending>) => { pending = x; window.location.hash = 'mobilite' }
export const takePending = () => { const x = pending; pending = null; return x }

// ---------- Envoi vers la montre ----------

export async function sendToGarmin(c: RepoConfig, name: string, date: string, steps: PlayStep[]) {
  const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)
  const payload = {
    name: `Mobilité · ${name}`,
    date,
    steps: steps.map((s) => ({ garmin: s.move.garmin, seconds: s.seconds, label: s.move.name + (s.side ? ` (${s.side === 'G' ? 'gauche' : 'droite'})` : '') })),
  }
  await writeJson(c, `outbox/mobility/${stamp}.json`, payload, null, `mobilité: envoi ${name}`)
}

export const fmtMin = (s: number) => {
  const m = Math.round(s / 60)
  return `${m} min`
}
