import { FormModal, FormWeek, QuickRows, quickLines } from '../components/QuickForms'
import { MixModal, PassChips } from '../components/QuickMix'
import { formsOf } from '../lib/forms'
import { loadWatchReps, type Passage, type RepsFile, type WatchReps } from '../lib/reps'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react'
import { calm as noMotion } from '../lib/prefs'
import { addDays, isoDay, type AppData } from '../lib/data'
import type { RepoConfig } from '../lib/github'
import { demoOf } from '../lib/play'
import { geoOf, makeStats, type Card, type Dot, type Per, type Sel, type Stats as Engine, type StatsDB, type Tab } from '../lib/stats'
import { buildStatsDB, loadStatsExtra, type StatsExtra } from '../lib/statsData'
import { cls, kindOf, ls, lsSet, useViewport, box, type Box } from '../components/stage'
import { Ic, Roll, useTheme, type IconName } from '../components/ui'

/** Statistiques : une seule nuée de points (un jour, une série, un passage, une sortie) qui se range autrement à chaque onglet et chaque période. */

const TABS: [Tab, string][] = [['r', 'Régularité'], ['f', 'Force'], ['q', 'Quickies'], ['c', 'Course']]
const PERS: [Per, string][] = [['sc', 'Cette sem.'], ['sp', 'Sem. préc.'], ['4s', '4 sem.'], ['3m', '3 mois'], ['6m', '6 mois'], ['1a', '1 an'], ['2a', '2 ans'], ['all', 'Tout']]
const REG: [string, string, string][] = [['all', 'Tout', 'var(--t)'], ['strength', 'Muscu', 'var(--k-str)'], ['run', 'Course', 'var(--k-run)'], ['mobility', 'Mobilité', 'var(--k-mob)'], ['wod', 'WOD', 'var(--k-wod)'], ['other', 'Rameur', 'var(--k-oth)'], ['quick', 'Quickies', 'var(--k-qck)'], ['walk', 'Marche', 'var(--k-wlk)']]
const RUNS: [string, string, string][] = [['pc', 'Allure', 'min par km'], ['ec', 'Économie', 'm par battement'], ['hr', 'Cœur', 'bpm en moyenne'], ['mn', 'Durée', 'minutes'], ['x', 'Allure à cœur égal', 'allure selon le cœur']]
const QCOL: Record<string, string> = { all: 'var(--t)', pompes: 'var(--k-qck)', squats: 'var(--k-sqt)', pont: 'var(--k-mob)', fentes: 'var(--k-run)', burpees: 'var(--k-rhr)', situps: 'var(--k-oth)', autres: 'var(--k-wlk)' }
// une couleur par famille de points ; l'ordre est celui du dessin
const COL: [string, string][] = [
  ['bg', 'var(--c2)'], ['wld', 'color-mix(in srgb,var(--k-wlk) 55%,var(--c1))'], ['wlk', 'var(--k-wlk)'], ['std', 'color-mix(in srgb,var(--k-str) 42%,var(--c1))'], ['str', 'var(--k-str)'], ['wod', 'var(--k-wod)'],
  ['rud', 'color-mix(in srgb,var(--k-run) 60%,#0B1E4A)'], ['run', 'var(--k-run)'], ['rul', 'color-mix(in srgb,var(--k-run) 45%,#fff)'], ['mob', 'var(--k-mob)'], ['oth', 'var(--k-oth)'], ['qck', 'var(--k-qck)'],
  ...Object.entries(QCOL).filter(([k]) => k !== 'all').map(([k, c]): [string, string] => ['q_' + k, c]),
]
const HDR: Record<string, [string, string]> = { all: ['Ton année, jour par jour', 'Un rond par jour, un cercle par activité. Le plus grand est celle qui a duré le plus longtemps.'], strength: ['Muscu', 'Renforcement et séances du plan.'], run: ['Course', 'Toutes tes sorties, dehors et sur tapis.'], mobility: ['Mobilité', 'Mobilité, étirements, Pilates et échauffements.'], wod: ['WOD', 'AMRAP, EMOM et autres circuits.'], other: ['Rameur', 'Les séances de rameur.'], quick: ['Quickies', 'Les jours où tu as fait des passages.'], walk: ['Marche', 'Les sorties avec Willow et les autres marches.'] }
const CDS: Record<string, string> = { pc: 'Minutes par kilomètre. Plus le point est haut, plus tu cours vite.', ec: 'Mètres parcourus à chaque battement de cœur. Plus c’est haut, mieux ton cœur suit.', hr: 'Fréquence cardiaque moyenne de chaque sortie.', mn: 'Durée de chaque sortie, en minutes.', x: 'À droite ton cœur bat plus vite, en haut tu cours plus vite. Plus un point est clair, plus il est récent.' }
const ICON: Record<string, IconName> = { cal: 'cal', clk: 'clock', paw: 'paw', chart: 'chart', star: 'star', yoga: 'yoga', dumb: 'dumb', heart: 'heart', pause: 'pause', up: 'up', flag: 'flag' }
const START: Sel = { v: 'r', per: '1a', r: 'all', f: 'bench', q: 'all', c: 'pc' }
// les étages : le premier porte toutes les couleurs, les suivants celles des activités empilées
const LAY: [string, string, number][] = [0, 1, 2, 3, 4, 5, 6].flatMap((z) => COL.filter(([k]) => !z || ['wld', 'str', 'wod', 'run', 'mob', 'oth', 'qck'].includes(k)).map(([k, c]): [string, string, number] => [`${z}${k}`, c, z]))
// espaces insécables devant les unités et la ponctuation double
const nb = (t: string) => t.replace(/ (?=[:;!?%]|(?:kg|h|min|bpm|reps|km|jours?|semaines?)\b)/g, '\u00a0').replace(/(\d\u00a0h) (?=\d)/g, '$1\u00a0').replace(/ × /g, '\u00a0×\u00a0')
const px = (x: number) => `${x.toFixed(1)}px`

// ---------- Disposition ----------

function place(W: number, H0: number) {
  const kind = kindOf(W), none = box(0, 0, 0, 0)
  if (kind === 'desk') {
    const H = Math.max(H0, 720), T = 156, B = H - 20, big = W >= 1600, LW = big ? 300 : 244, RW = big ? 360 : 280, CX = 100 + LW + (big ? 28 : 20), CW = W - 20 - RW - (big ? 28 : 20) - CX
    const ch = Math.max(168, Math.round((B - T) * (big ? 0.277 : 0.3))), sh = B - T - 14 - ch
    return { kind, port: false, H, lst: box(100, T, LW, B - T), stg: box(CX, T, CW, sh), crd: box(CX, T + sh + 14, CW, ch), rgt: box(W - 32 - RW, T, RW + 24, B - T), pt: none }
  }
  if (kind === 'tab') {
    const port = W < 1000, H = Math.max(H0, port ? 900 : 700), x = port ? 20 : 272, y = port ? 200 : 84, cd = port ? 226 : 188, sh = H - y - 86 - cd
    return { kind, port, H, lst: port ? box(0, 142, W, 46) : box(20, 84, 236, H - 102), stg: box(x, y, W - x - 20, sh), pt: box(x, y + sh + 14, 248, 0), crd: box(x, y + sh + 68, W - x - 20, cd), rgt: none }
  }
  const H = Math.max(H0, 730), y = 162, sh = Math.min(470, H - y - 246)
  return { kind, port: false, H: Math.min(H, y + sh + 246), lst: box(0, 110, W, 46), stg: box(8, y, W - 16, sh), pt: box(12, y + sh + 8, W - 24, 0), crd: box(0, y + sh + 62, W, 178), rgt: none }
}

// ---------- La nuée : chaque point glisse de son ancienne place à la nouvelle ----------

function lerp(from: Dot[], to: Dot[], t: number): Dot[] {
  if (t >= 1) return to
  return to.map((b, i) => {
    const a = from[i] ?? b, q = Math.max(0, Math.min(1, (t - ((i * 37) % 100) / 100 * 0.3) / 0.7)), e = q < 0.5 ? 4 * q * q * q : 1 - (-2 * q + 2) ** 3 / 2
    return [a[0] + (b[0] - a[0]) * e, a[1] + (b[1] - a[1]) * e, a[2] + (b[2] - a[2]) * e, a[2] < 0.3 ? b[3] : b[2] < 0.3 || e < 0.5 ? a[3] : b[3], b[4], b[5], b[6]]
  })
}
function Cloud({ pts, moving }: { pts: Dot[]; moving: { current: boolean } }) {
  const paths = useRef<Record<string, SVGPathElement | null>>({}), st = useRef({ from: pts, to: pts, t: 1 })
  const draw = useCallback(() => {
    const s = st.current, B: Record<string, string[]> = {}
    for (const p of lerp(s.from, s.to, s.t)) { const r = p[2]; if (r < 0.3) continue; const R = r.toFixed(1), d = (2 * r).toFixed(1); (B[`${p[6] ?? 0}${p[3]}`] ??= []).push(`M${(p[0] - r).toFixed(1)} ${p[1].toFixed(1)}a${R} ${R} 0 1 0 ${d} 0a${R} ${R} 0 1 0 -${d} 0`) }
    LAY.forEach(([k]) => paths.current[k]?.setAttribute('d', B[k]?.join('') || 'M0 0'))
  }, [])
  useLayoutEffect(() => {
    const s = st.current
    if (s.to === pts) { draw(); return }
    s.from = lerp(s.from, s.to, s.t); s.to = pts; s.t = 0; moving.current = true
    let t0 = 0, r = 0
    const calm = noMotion()
    const f = (now: number) => { t0 = t0 || now; s.t = calm ? 1 : Math.min(1, (now - t0) / 1150); draw(); if (s.t < 1) r = requestAnimationFrame(f); else moving.current = false }
    draw(); r = requestAnimationFrame(f)
    return () => cancelAnimationFrame(r)
  }, [pts, draw, moving])
  const sw = Math.min(1.5, pts.reduce((m, p) => Math.max(m, p[2]), 0) * 0.055)
  return <>{LAY.map(([k, c, z]) => <path key={k} ref={(el) => { paths.current[k] = el }} style={z ? { fill: c, stroke: 'var(--c1)', strokeWidth: sw } : { fill: c }} />)}</>
}

// ---------- Petits morceaux ----------

const Seg = <K extends string>({ c, list, cur, onPick, style, label }: { c: string; list: [K, string][]; cur: K; onPick: (k: K) => void; style?: CSSProperties; label: string }) => (
  <div className={c} style={style} role="tablist" aria-label={label}><span className="sx-pil" style={{ transform: `translateX(${list.findIndex((x) => x[0] === cur) * 100}%)` }} />{list.map(([k, l]) => <button key={k} role="tab" aria-selected={cur === k} className={cls(cur === k && 'on')} onClick={() => onPick(k)}>{l}</button>)}</div>
)
/** Choix de période : la pastille suit la largeur de chaque libellé, la rangée défile quand la place manque. */
function PerTab({ cur, onPick, style }: { cur: Per; onPick: (p: Per) => void; style?: CSSProperties }) {
  const nav = useRef<HTMLDivElement>(null), [pill, setPill] = useState<{ left: number; width: number } | null>(null)
  useLayoutEffect(() => {
    const n = nav.current, put = () => { const a = n?.querySelector<HTMLElement>('.on'); if (a) setPill({ left: a.offsetLeft, width: a.offsetWidth }) }
    put()
    const a = n?.querySelector<HTMLElement>('.on')
    if (n && a) n.scrollTo({ left: a.offsetLeft - (n.clientWidth - a.offsetWidth) / 2, behavior: noMotion() ? 'auto' : 'smooth' })
    document.fonts?.ready.then(put).catch(() => {})
    const ro = new ResizeObserver(put); n?.querySelectorAll('button').forEach((x) => ro.observe(x))
    return () => ro.disconnect()
  }, [cur])
  return <div ref={nav} className="sx-ptab" style={style} role="tablist" aria-label="Période">{pill && <span className="sx-pil" style={pill} />}{PERS.map(([k, l]) => <button key={k} role="tab" aria-selected={cur === k} aria-label={k === 'sc' ? 'Semaine en cours' : k === 'sp' ? 'Semaine précédente' : l} className={cls(cur === k && 'on')} onClick={() => onPick(k)}>{l}</button>)}</div>
}
const Sdh = ({ i, children }: { i: IconName; children: ReactNode }) => <div className="mb-sdh"><Ic n={i} s={17} /><span>{children}</span></div>
const Big = ({ v, l }: { v: string; l: string }) => <div className="sx-big1"><b><Roll v={v} /></b><small>{l}</small></div>
const Kvs = ({ l }: { l: [string, string][] }) => <div>{l.map(([a, b]) => <div className="sx-kv" key={a}><span>{a}</span><b>{b}</b></div>)}</div>
function Demo({ k }: { k: string }) {
  const v = demoOf(k)
  return <div className="sx-dem">{v && <i key={k} style={{ backgroundImage: `url("${v.img}")` }}><video src={v.loop} poster={v.img} muted loop autoPlay playsInline /></i>}</div>
}
const CardView = ({ c, i }: { c: Card; i: number }) => (
  <article className="x" style={{ '--c': `var(--k-${c.c})`, animationDelay: `${80 + i * 70}ms` } as CSSProperties}><span className="sx-tile"><Ic n={ICON[c.i] ?? 'chart'} s={21} c="var(--c)" /></span><b>{nb(c.t)}</b><p>{nb(c.x)}</p></article>
)

/** Titre, grands chiffres et repères de l'onglet affiché. */
function texts(E: Engine, db: StatsDB, s: Sel, wkm?: boolean) {
  const { dt, ML, YN, NOW, pc, RM, dd, pl, nf, f1, hr, hmn, avg, sum, day, trained } = E, D = E.days(...E.range(s.per)), F = E.force(s.f, s.per), R = E.runs(s.per), Q = E.qstats(s)
  // titre et grands chiffres
  let title = '', sub = '', bigs: [string, string][] = []
  if (s.v === 'r') {
    const k = s.r, d = k === 'all' ? D.filter(trained) : D.filter((i) => day(i)[k]), m = sum(d.flatMap((i) => (k === 'all' ? E.TRK : [k]).map((c) => day(i)[c] || 0)))
    title = k === 'all' && E.wkP(s.per) ? (s.per === 'sc' ? 'Ta semaine en cours' : 'Ta semaine précédente') : k === 'all' && s.per !== '1a' ? 'Tes journées, une par une' : HDR[k][0]; sub = HDR[k][1]; bigs = [[String(d.length), `jours sur ${D.length}`], [hr(m), 'au total']]
  } else if (s.v === 'f') {
    const L = F.ln, l = L[L.length - 1], p = F.m.pull; title = F.m.n
    sub = p ? 'Chaque point est une série, sa hauteur le nombre de reps. La ligne suit ta moyenne.' : 'Chaque point est une série : plus il est haut, plus c’est lourd. La ligne suit ton 1RM estimé.'
    if (!l && F.top) bigs = [[`${F.top[1]} × ${f1(F.top[2])} kg`, `meilleure série, ${dd(F.top[3])}`]]
    else if (l && p) bigs = [[f1(l[1]), `reps en moyenne, ${dd(l[0])}`], [f1(Math.max(...L.map((x) => x[1]))), 'ta meilleure moyenne']]
    else if (l) {
      const d = l[1] - L[0][1], x = F.S[F.S.length - 1][1].reduce((u, v) => (v[1] > u[1] ? v : u))
      bigs = [...(d > 1 ? [[`${Math.round(l[1])} kg`, `1RM estimé, ${dd(l[0])}`], [`+${Math.round(d)} kg`, `depuis le ${dd(L[0][0])}`]] : [[`${x[0]} × ${f1(x[1])} kg`, `dernière séance, ${dd(l[0])}`]]) as [string, string][], [`${Math.round(Math.max(...L.map((y) => y[1])))} kg`, '1RM estimé, au plus haut']]
    }
  } else if (s.v === 'q') {
    const ks = Q.ks, n = s.q !== 'all' ? E.nameQ(s.q).toLowerCase() : ks.size === 1 ? E.nameQ([...ks][0]).toLowerCase() : 'reps', g = Q.gk == null ? null : E.goalOn(NOW, Q.gk)
    title = s.q === 'all' ? 'Chaque passage, à son heure' : E.nameQ(s.q); sub = `En haut, l’heure de chaque passage. En bas, le total ${wkm ? 'de la semaine' : 'du jour'}${g == null ? ', tous mouvements confondus.' : wkm ? ` face à ${7 - db.off.length} jours à ${g}.` : ' face à l’objectif.'}`
    if (Q.tot) bigs = [[nf(Q.tot), `${n} sur la période`], [String(Q.L.length), Q.L.length > 1 ? 'passages' : 'passage']]
  } else {
    const Z = E.sameHeart(R), n = RM[s.c === 'x' ? 'pc' : s.c]; title = s.c === 'x' ? 'Allure à cœur égal' : n.n; sub = CDS[s.c]
    if (R.length) bigs = (s.c === 'pc' || s.c === 'x') && Z ? [[pc(Z.p0), `au km ${Z.h0}`], [pc(Z.p1), `${Z.h1}, même cœur`]] : s.c === 'mn' ? [[hmn(sum(R.map((r) => r[1]))), 'au total'], [`${Math.round(avg(R.map((r) => r[1])))} min`, 'par sortie']] : [[n.f(avg(R.map(n.g))), 'en moyenne'], [n.f(avg(R.slice(-5).map(n.g))), 'sur les 5 dernières']]
  }
  const lastDay = s.v === 'f' ? F.last?.[0] : s.v === 'c' ? db.runs[db.runs.length - 1]?.[0] : db.q[db.q.length - 1]?.[0], end = lastDay == null ? '' : dd(lastDay)
  const empty = lastDay == null ? 'Tes prochaines séances apparaîtront ici.' : `${s.v === 'f' ? 'Dernière séance' : s.v === 'c' ? 'Dernière sortie' : 'Dernier passage'} le ${end}${end.endsWith('.') ? '' : '.'} Choisis une période plus longue.`
  // repères de régularité
  const mm: Record<number, number> = {}, wk: Record<number, number> = {}; let gap = 0, c0 = 0
  D.forEach((i) => { const t = trained(i), d = dt(i), k = d.getUTCFullYear() * 12 + d.getUTCMonth(), w = E.mon0(i); if (t) mm[k] = (mm[k] || 0) + 1; c0 = t ? 0 : c0 + 1; gap = Math.max(gap, c0); wk[w] = (wk[w] || 0) + (t ? 1 : 0) })
  const mk = Object.keys(mm).map(Number).reduce((x, k) => (mm[k] > (mm[x] || 0) ? k : x), 0), wv = Object.values(wk)
  const reg: [string, string][] = [['Meilleur mois', mk ? `${ML[mk % 12]}${Math.floor(mk / 12) !== YN ? ` ${Math.floor(mk / 12)}` : ''}, ${pl(mm[mk], 'jour')}` : 'aucun'], ['Plus longue coupure', pl(gap, 'jour')], ['Semaines à 4 jours ou plus', `${wv.filter((x) => x >= 4).length} sur ${wv.length}`], ['Par semaine en moyenne', `${f1(avg(wv))} jours`]]
  if (E.wkP(s.per)) { const L = D.filter(trained), mins = (i: number) => sum(E.TRK.map((k) => day(i)[k] || 0)), bd = L.reduce((x, i) => (mins(i) > mins(x) ? i : x), L[0]); reg.splice(0, 4, ['Jours d’entraînement', `${L.length} sur ${D.length}`], ['Temps total', L.length ? hmn(sum(L.map(mins))) : 'aucun'], ['Par jour d’entraînement', L.length ? hmn(avg(L.map(mins))) : 'aucun'], ['Plus grosse journée', L.length ? `${E.JC[E.wd(bd)]} ${dd(bd)}, ${hmn(mins(bd))}` : 'aucune']) }
  // quickies
  const n = Object.keys(Q.T).length, w = (Q.full.length ? Q.full : Q.wk).length
  const quick: [string, string][] = [['Jours réussis', `${Q.ok.length} sur ${Q.goal.length}`], ['Meilleure série', pl(Q.st, 'jour')], ['Taille d’un passage', Q.L.length ? `${Math.round(avg(Q.L.map((q) => q[2])))} reps` : 'aucun']]
  // course
  const lo = R.length ? R.reduce((x, r) => (r[1] > x[1] ? r : x)) : null, fa = R.length ? R.reduce((x, r) => (RM.pc.g(r) < RM.pc.g(x) ? r : x)) : null
  const side = (o: number, l: string) => { const L = R.filter((r) => r[4] === o); return { n: L.length, big: { v: L.length ? pc(avg(L.map(RM.pc.g))) : 'aucune', l: L.length ? `au km ${l}, à ${Math.round(avg(L.map((r) => r[3])))} bpm` : `sortie ${l}` } } }
  const t0 = side(0, 'sur tapis'), t1 = side(1, 'dehors')
  return {
    title, sub, bigs, empty, reg, quick, Q, tapis: t0.big, dehors: t1.big,
    q1: { v: n ? nf(Q.W[Q.bw]) : '0', l: n ? `ta meilleure semaine, du ${dd(Q.bw)}` : 'meilleure semaine' }, q2: { v: n ? nf(Q.avgW) : '0', l: `en moyenne sur ${pl(w, 'semaine active', 'semaines actives')}` },
    q3: { v: n ? nf(Q.T[Q.bd]) : '0', l: n ? `ta plus grosse journée, le ${dd(Q.bd)}` : 'plus grosse journée' }, q4: { v: n ? nf(Q.tot / n) : '0', l: 'en moyenne, les jours où tu en fais' },
    run1: [['Sorties de 20 min et plus', String(R.length)], ['Temps couru', R.length ? hmn(sum(R.map((r) => r[1]))) : '0'], ['La plus longue', lo ? `${hmn(lo[1])}, ${dd(lo[0])}` : 'aucune']] as [string, string][],
    run2: [['La plus rapide', fa ? `${pc(RM.pc.g(fa))}, ${dd(fa[0])}` : 'aucune'], ['Sur tapis', pl(t0.n, 'sortie')], ['Dehors', pl(t1.n, 'sortie')]] as [string, string][],
  }
}

// ---------- Page ----------

export function Stats({ config, data }: { config: RepoConfig; data: AppData }) {
  const [extra, setExtra] = useState<StatsExtra | null>(null), [err, setErr] = useState(false)
  useEffect(() => { let ok = true; loadStatsExtra(config).then((x) => ok && setExtra(x)).catch(() => ok && setErr(true)); return () => { ok = false } }, [config, data])
  const db = useMemo(() => (extra ? buildStatsDB(data, extra) : null), [data, extra])
  if (err) return <div className="notice err">Impossible de lire l'historique des mouvements. Vérifie la connexion, puis recharge la page.</div>
  if (!extra) return <div className="muted">Chargement des statistiques…</div>
  if (!db) return <div className="empty">Aucune activité pour l'instant.</div>
  return <Board db={db} data={data} config={config} reps={extra.reps} onReps={(reps) => setExtra({ ...extra, reps })} />
}

function Board({ db, data, config, reps, onReps }: { db: StatsDB; data: AppData; config: RepoConfig; reps: RepsFile; onReps: (f: RepsFile) => void }) {
  // variantes des Quickies : ce qui a été fait ces 7 derniers jours, et le choix du moment
  const today = isoDay(new Date()), [watch, setWatch] = useState<WatchReps>({}), [form, setForm] = useState<string | null>(null), [mix, setMix] = useState<Passage | null>(null)
  useEffect(() => { let ok = true; loadWatchReps(config, data, isoDay(addDays(new Date(), -7)), reps).then((w) => ok && setWatch(w)).catch(() => {}); return () => { ok = false } }, [config, data]) // eslint-disable-line react-hooks/exhaustive-deps
  const { w: W, h: H } = useViewport(), P = useMemo(() => place(W, H), [W, H]), desk = P.kind === 'desk', ph = P.kind === 'ph'
  const E: Engine = useMemo(() => makeStats(db, geoOf(P.kind, P.stg.width, P.stg.height)), [db, P.kind, P.stg.width, P.stg.height]), G = useMemo(() => geoOf(P.kind, P.stg.width, P.stg.height), [P.kind, P.stg.width, P.stg.height])
  const [theme, toggleTheme] = useTheme()
  const [s, setS] = useState<Sel>(() => { const x = { ...START, ...ls<Partial<Sel>>('hf.stats', {}) }; return { ...x, f: db.mv[x.f] ? x.f : 'bench', q: x.q === 'all' || db.q.some((q) => q[3] === x.q) ? x.q : 'all' } })
  const [bt, setBt] = useState<'a' | 'b' | 'c'>('a'), [h, setH] = useState<number | null>(null), moving = useRef(false), strip = useRef<HTMLDivElement>(null)
  const go = (n: Partial<Sel>) => { setH(null); setS((x) => ({ ...x, ...n })) }
  useEffect(() => { lsSet('hf.stats', s) }, [s])
  useEffect(() => { setH(null) }, [E])
  // sur iPhone, changer d'onglet ramène aux cartes
  useEffect(() => { strip.current?.scrollTo({ left: 0, behavior: 'smooth' }) }, [s.v])

  const S = useMemo(() => E.scene(s), [E, s]), key = `${s.v}-${s.per}-${s[s.v]}`
  // l'ancienne courbe s'efface pendant que la nouvelle se trace
  const [lines, setLines] = useState<{ k: string; d: string }[]>([])
  useEffect(() => { setLines((l) => [...l.filter((x) => x.k !== key).slice(-1), { k: key, d: S.line }]) }, [S, key])

  const [a, b] = E.range(s.per), { dd, pl, nf, f1, hr, avg, sum, day, trained, NOW } = E
  const T = useMemo(() => texts(E, db, s, S.wkm), [E, db, s, S.wkm])
  const cards = useMemo(() => E.cards(s), [E, s])
  const rng = `du ${dd(a)} au ${dd(b)}`

  const onPoint = (e: MouseEvent<HTMLElement>) => {
    if (moving.current) return
    const r = e.currentTarget.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, near = desk ? 420 : 900
    let q: number | null = null, m = Infinity
    S.pts.forEach((d, i) => { if (d[2] < 1 || !d[4]) return; const w = (d[0] - x) ** 2 + (d[1] - y) ** 2; if (w < m && w < Math.max(near, d[2] * d[2] * 1.4)) { m = w; q = i } })
    setH(q)
  }
  const pt = h == null ? null : S.pts[h]

  // ---- listes de gauche (pastilles sur iPhone et iPad en portrait)
  const D = E.days(a, b), mins = (k: string) => sum(D.map((i) => day(i)[k] || 0))
  const Q0 = E.quick({ ...s, q: 'all' }).all
  const list = (k: Tab, icon: IconName, t: string, c: ReactNode) => <section key={k} className={cls('sx-lv', s.v === k && 'on')} style={P.lst} aria-hidden={s.v !== k}>{desk && <Sdh i={icon}>{t}</Sdh>}{c}</section>
  const row = (tab: Tab, k: string, n: string, sub: string, val: string, color: string, off: boolean, th?: string) => (
    <button key={k} tabIndex={s.v === tab ? 0 : -1} aria-pressed={s[tab] === k} className={cls('sx-row', th && 'sx-mvr', tab === 'c' && 'sx-cr', s[tab] === k && 'on', off && 'off')} style={{ '--c': color } as CSSProperties}
      onClick={(e) => { if (tab === 'q' && off) return; if (s[tab] !== k) go({ [tab]: k }); if (!desk) e.currentTarget.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' }) }}>
      {th ? <span className="sx-th"><i style={{ backgroundImage: `url("${demoOf(th)?.img}")` }} /></span> : tab !== 'c' && <i className="sx-kk" />}<span className="sx-tx"><b>{n}</b><small>{sub}</small></span>{val && <em>{val}</em>}</button>
  )
  const lists = <>
    {list('r', 'cal', 'Activités', REG.map(([k, n, c]) => { const nd = k === 'all' ? D.filter(trained).length : D.filter((i) => day(i)[k]).length, m = k === 'all' ? sum(E.TRK.map(mins)) : mins(k); return row('r', k, n, nd ? hr(m) : 'rien sur la période', nd ? `${nd} j` : '', c, !nd) }))}
    {list('f', 'dumb', 'Mouvements', Object.entries(db.mv).map(([k, m]) => { const F = E.force(k, s.per), l = F.ln[F.ln.length - 1]; return row('f', k, m.n, l ? `${m.pull ? `${f1(l[1])} reps` : `${Math.round(Math.max(...F.ln.slice(-3).map((x) => x[1])))} kg`}, ${pl(F.S.length, 'séance')}` : F.S.length ? pl(F.S.length, 'séance') : 'rien sur la période', '', 'var(--k-str)', !F.S.length, m.vis) }))}
    {list('q', 'bolt', 'Mouvements', [['all', 'Tout'], ...db.moves].map(([k, n]) => { const L = k === 'all' ? Q0 : Q0.filter((q) => q[3] === k), t = E.qstats({ ...s, q: k }).tot; return row('q', k, n, L.length ? pl(L.length, 'passage') : t ? 'saisies à la main' : db.q.some((q) => q[3] === k) ? 'rien sur la période' : 'pas encore', t ? nf(t) : '', QCOL[k], !t) }))}
    {list('c', 'walk', 'Mesures', RUNS.map(([k, n, u]) => { const R = E.runs(s.per); return row('c', k, n, u, k === 'x' || !R.length ? '' : E.RM[k].f(avg(R.map(E.RM[k].g))), 'var(--k-run)', false) }))}
  </>

  // ---- graphique
  const legend = (c: string, on: boolean, l: [string, string][]) => <div className={cls('sx-lg sx-ov', c, on && 'on')}>{l.map(([n, k]) => <span key={n}><i style={{ background: k }} />{n}</span>)}</div>
  const has = new Set(E.quick(s).L.map((q) => q[3])), sess = Object.keys(T.Q.S).length > 0
  const lsess = sess ? [[s.q === 'pompes' || (has.size === 1 && has.has('pompes')) ? 'Pompes en séance' : 'En séance', 'var(--k-str)'] as [string, string]] : []
  const tipX = !pt ? 0 : ph ? Math.max(6, Math.min(G.W - 236, pt[0] - 110)) : pt[0] > G.W * 0.7 ? pt[0] - 270 : pt[0] + 18
  const pzw = S.pz ? Math.max(10, S.pz[1] - S.pz[0]) : 100, pzx = S.pz ? S.pz[0] : G.PX1 - 100
  const stage = (
    <section className="sx-stt" style={{ position: 'absolute', ...P.stg, background: 'var(--c1)', borderRadius: 26 }} aria-label={`${T.title}, ${rng}`} onClick={onPoint} onMouseMove={onPoint} onMouseLeave={desk ? () => setH(null) : undefined}>
      <div className={cls('sx-ov sx-mos', s.v === 'r' && 'on')}>
        {S.bl.map((m, i) => <div key={i} className={cls('sx-mo', S.bl.length > 12 && 'sm')} style={{ left: px(m[0]), top: px(m[1]), width: px(m[5]) }}><b>{m[2]}</b><span>{m[3]}</span><small>{m[4]}</small></div>)}
        {S.hd.map((x, i) => <span key={i} className="sx-wh" style={{ left: px(x[0]), top: px(x[1]) }}>{x[2]}</span>)}
      </div>
      <div className={cls('sx-ov sx-mos', s.v !== 'r' && !S.empty && 'on')}>
        {Array.from({ length: 6 }, (_, i) => { const g = S.yt[i]; return <div key={i} className="sx-gl sx-gy" style={{ width: G.PX1, transform: `translateY(${px(g ? g[0] : G.PY1)})`, opacity: g ? 1 : 0 }}><span>{g?.[1]}</span><hr /></div> })}
        {Array.from({ length: 12 }, (_, i) => { const g = S.xt[i]; return <div key={i} className="sx-gl sx-gx" style={{ transform: `translateX(${px(g ? g[0] : G.PX1)})`, opacity: g ? 1 : 0, top: s.v === 'q' ? G.by + 10 : G.PY1 + 25 - (ph ? 2 : 0) }}><span>{g?.[1]}</span></div> })}
      </div>
      <svg className="sx-lay" width={G.W} height={G.H} viewBox={`0 0 ${G.W} ${G.H}`} aria-hidden="true">
        <rect className={cls('sx-fd', S.pz && 'on')} x={pzx} y={G.PY0 - 14} width={pzw} height={G.PY1 - G.PY0 + 27} rx="16" fill="var(--m)" fillOpacity=".09" />
        <g key={key} className="sx-bars x" style={{ transformOrigin: `0 ${G.by}px` }}>{Object.entries(S.bars).map(([k, d]) => <path key={k} d={d} style={{ fill: k === 'sess' ? 'var(--k-str)' : QCOL[k] }} />)}</g>
        <line className={cls('sx-fd', S.goalY != null && 'on')} x1={G.PX0} x2={G.PX1} y1={S.goalY ?? G.by - 60} y2={S.goalY ?? G.by - 60} stroke="var(--t)" strokeWidth="1.5" strokeDasharray="4 6" opacity={S.goalY ? 0.7 : 0} />
        {lines.map((l) => l.d && <path key={l.k} className={cls('sx-tr', l.k === key && 'on')} style={{ '--lc': s.v === 'c' ? 'var(--k-run)' : 'var(--k-str)' } as CSSProperties} d={l.d} pathLength="1" />)}
        <Cloud pts={S.pts} moving={moving} />
        {pt && <circle cx={pt[0]} cy={pt[1]} r={pt[2] + 3} fill="none" stroke="var(--t)" strokeWidth="2.5" />}
      </svg>
      {S.pz && pzw >= 54 && <div className="sx-pzt sx-fd on" style={{ left: pzx, width: pzw, top: (G.PY0 + G.PY1) / 2 - 24 }}><b>Pause course</b>{pzw > 110 && <span>depuis le {S.pz[2]}</span>}</div>}
      <span className={cls('sx-gll sx-fd', S.goalY != null && 'on')} style={{ top: S.goalY ?? G.by - 60 }}>{S.goalT}</span>
      <div className="sx-hd"><div className="sx-swp x" key={key}>{!desk && <span className="sx-tag">{rng}</span>}<h2>{T.title}</h2><p>{T.sub}</p></div><span style={{ flex: 1 }} /><div className="sx-bigs sx-swp x" key={`b${key}`}>{T.bigs.map(([v, l]) => <span key={l}><b>{v}</b><small>{l}</small></span>)}</div></div>
      <div className={cls('sx-emp sx-fd', S.empty && 'on')}><b>Rien sur cette période</b><span>{T.empty}</span></div>
      {legend('', s.v === 'r', REG.slice(1).map((x) => [x[1], x[2]]))}
      {legend('sx-lgq', s.v === 'q', [...db.moves.filter(([k]) => has.has(k)).map(([k, n]): [string, string] => [n, QCOL[k]]), ...lsess])}
      {legend('sx-lgt', s.v === 'c' && s.c !== 'x', [['tapis', 'var(--k-run)'], ['dehors', 'var(--k-qck)']])}
      <div className="sx-ptip" role="status" style={{ left: tipX, top: pt ? Math.max(8, pt[1] - 62) : 0, opacity: pt ? 1 : 0 }}>{pt && <><small>{E.JC[E.wd(pt[5])]} {dd(pt[5])}</small><b>{pt[4]}</b></>}</div>
    </section>
  )

  // ---- chiffres
  const w7 = [0, 0, 0, 0, 0, 0, 0]; D.forEach((i) => { if (s.r === 'all' ? trained(i) : day(i)[s.r]) w7[E.wd(i)]++ })
  const wm = Math.max(...w7, 1), bh = ph ? 66 : 90
  const b7 = <div className="sx-b7">{w7.map((n, i) => <div key={i}><span>{n}</span><i className={cls(n === wm && 'on')} style={{ height: Math.max(4, (n / wm) * bh) }} /><small>{'LMMJVSD'[i]}</small></div>)}</div>
  let wst = 0; for (let i = NOW - 1; i >= 0 && day(i).walk; i--) wst++
  const wil = <div className="sx-wil">{E.days(Math.max(0, NOW - 99), NOW).map((i, j) => <i key={i} className={cls(!!day(i).walk && 'y')} style={{ transitionDelay: `${j * 6}ms` }} />)}</div>
  const willow = <div className="sx-two"><Big v={`${nf(sum(D.map((i) => db.wkm[i])))} km`} l="marchés sur la période" /><Big v={hr(mins('walk'))} l={pl(D.filter((i) => day(i).walk).length, 'jour')} /></div>
  const rec = (k: string) => { const m = db.mv[k], t = E.force(k, s.per).top; return <div key={k} className={cls('sx-rec', s.f === k && 'on', !t && 'off')}><span>{m.n}</span><b>{t ? (m.pull ? `${t[1]} reps` : `${t[1]} × ${f1(t[2])} kg`) : 'aucune'}</b><small>{t ? dd(t[3]).replace(/ (\d\d)(\d\d)$/, ' $2') : ''}</small></div> }
  const goal = data.profile?.goals.find((g) => g.metric === 'strictPullUps'), g0 = goal?.currentValue ?? 0, g1 = goal?.targetValue ?? 5
  const keys = Object.keys(db.mv), sl = <div className="sx-sl">{['Matin', 'Après-midi', 'Soir'].map((l, i) => <div key={l}><span>{l}</span><u><i style={{ width: `${(T.Q.slot[i] / Math.max(...T.Q.slot, 1)) * 100}%` }} /></u><b>{T.Q.slot[i]}</b></div>)}</div>
  const visF = <Demo k={db.mv[s.f].vis} />, terrain = <div className="sx-two"><Big {...T.tapis} /><Big {...T.dehors} /></div>
  const q12 = <div className="sx-two"><Big {...T.q1} /><Big {...T.q2} /></div>, q34 = <div className="sx-two"><Big {...T.q3} /><Big {...T.q4} /></div>

  const week = (part?: 'a' | 'b') => <FormWeek key={s.q + part} part={part} f={reps} passes={watch.passes ?? []} move={s.q} color={QCOL[s.q]} onPick={() => setForm(s.q)} />
  const forms = formsOf(s.q).length ? week() : <QuickRows f={reps} list={quickLines(reps, watch, today)} onPick={setForm} />
  const chips = <PassChips f={reps} passes={watch.passes ?? []} moves={formsOf(s.q).length ? [s.q] : quickLines(reps, watch, today).map((q) => q.k)} today={today} onPick={setMix} />
  const pick = mix ? <MixModal config={config} f={reps} passes={watch.passes ?? []} start={mix} onClose={() => setMix(null)} onDone={onReps} /> : form && <FormModal config={config} f={reps} move={form} today={today} onClose={() => setForm(null)} onDone={onReps} />

  if (desk) {
    const pp = db.mv.pull.s[db.mv.pull.s.length - 1]
    const R: Record<Tab, ReactNode> = {
      r: <><Sdh i="cal">Tes jours préférés</Sdh>{b7}<Sdh i="paw">Avec Willow</Sdh>{willow}{wil}<span className="mb-hint">Les 100 derniers jours. {pl(wst, 'jour')} d’affilée jusqu’à hier.</span><Sdh i="star">Repères</Sdh><Kvs l={T.reg} /></>,
      f: <>{visF}<Sdh i="star">Meilleures séries de la période</Sdh><div>{keys.map(rec)}</div><Sdh i="flag">Objectif tractions</Sdh><div className="sx-two"><Big v={`${g0} sur ${g1}`} l="tractions strictes" />{pp && <Big v={pp[1].map((x) => x[0]).join(', ')} l={`à l’élastique, le ${dd(pp[0])}`} />}</div><div className="sx-g5" style={{ gridTemplateColumns: `repeat(${g1},1fr)` }}>{Array.from({ length: g1 }, (_, i) => <i key={i} className={cls(i < g0 && 'on')} />)}</div></>,
      q: <>{forms}<Sdh i="bolt">Tes passages du jour</Sdh>{chips}<Sdh i="cal">Par semaine</Sdh>{q12}<Sdh i="bolt">Par jour</Sdh>{q34}<Kvs l={T.quick} /><Sdh i="clock">Quand tu les fais</Sdh>{sl}</>,
      c: <><Demo k="run" /><Sdh i="star">Repères</Sdh><Kvs l={[...T.run1, ...T.run2]} /><Sdh i="heart">Tapis ou dehors</Sdh>{terrain}<span className="mb-hint">Le tapis flatte l’allure. Pour comparer deux sorties, compare le même terrain.</span></>,
    }
    return (
      <div className={cls('mb-root sx mb-desk', P.H > H && 'mb-scroll')}><div className="mb-in" style={{ height: P.H }}>
        <div className="mb-ttl0"><h1>Statistiques</h1><Seg c="sx-vtab" label="Vue" list={TABS} cur={s.v} onPick={(v) => go({ v })} style={{ width: 536 }} /><span style={{ flex: 1 }} /><span className="sx-rng">{rng}</span><PerTab cur={s.per} onPick={(per) => go({ per })} /></div>
        {lists}{stage}
        <section className="sx-crd" key={key} style={{ position: 'absolute', ...P.crd }}>{cards.map((c, i) => <CardView key={c.t} c={c} i={i} />)}</section>
        {TABS.map(([k]) => <section key={k} className={cls('sx-rv', s.v === k && 'on')} style={P.rgt} aria-hidden={s.v !== k}>{(s.v === k || k === 'r') && R[k]}</section>)}
        {pick}
      </div></div>
    )
  }

  // ---- iPad et iPhone : les mêmes chiffres, en trois colonnes ou en cartes à faire glisser
  const bx = (t: string, c: ReactNode, v?: boolean) => (ph ? <div key={t} className={cls('sx-pc', v && 'vd')}>{!v && <h4>{t}</h4>}{c}</div> : <div key={t}>{c}</div>)
  const strict = <div className="sx-rec"><span>Tractions strictes</span><b>{g0} sur {g1}</b><small>objectif</small></div>
  const DT: Record<Tab, ReactNode> = {
    r: <>{bx('Tes jours préférés', b7)}{bx('Avec Willow', <>{willow}{wil}{!ph && <span className="mb-hint">Les 100 derniers jours, {pl(wst, 'jour')} d’affilée.</span>}</>)}{bx('Repères', <Kvs l={T.reg} />)}</>,
    f: <>{bx('Démo', visF, true)}{ph ? <>{bx('Meilleures séries', keys.slice(0, 5).map(rec))}{bx('Meilleures séries, suite', <>{keys.slice(5).map(rec)}{strict}</>)}</> : <div className="sx-rec2"><div>{keys.slice(0, 5).map(rec)}</div><div>{keys.slice(5).map(rec)}{strict}</div></div>}</>,
    q: ph ? <>{bx('Par semaine et par jour', <div className="sx-stk">{q12}{q34}</div>)}{bx('Repères', <Kvs l={T.quick} />)}{bx('Quand tu les fais', sl)}</> : <>{bx('Par semaine et par jour', <div className="sx-stk">{q12}{q34}</div>)}{bx('Repères', <Kvs l={T.quick} />)}{bx('Quand tu les fais', sl)}</>,
    c: <>{bx('Repères', <Kvs l={T.run1} />)}{bx('Terrain', <Kvs l={T.run2} />)}{bx('Tapis ou dehors', <>{terrain}<span className="mb-hint" style={{ display: 'block', marginTop: 14 }}>Le tapis flatte l’allure. Compare toujours le même terrain.</span></>)}</>,
  }
  const crds = cards.map((c, i) => <CardView key={`${key}${c.t}`} c={c} i={i} />), dts = TABS.map(([k]) => <div key={k} className={cls('sx-dt3', s.v === k && 'on')}>{s.v === k && DT[k]}</div>)
  const wide = P.kind === 'tab' && !P.port, vw = ph ? W - 24 : wide ? (W >= 1140 ? 408 : 344) : Math.round((W - 52) * 0.52), pw = ph ? W - 24 : wide ? (W >= 1140 ? 368 : 308) : W - 52 - vw
  const at = (b2: Partial<Box>): CSSProperties => ({ position: 'absolute', ...b2 })
  const b3 = bt === 'c' && s.v !== 'q' ? 'b' : bt
  const vt = <Seg c="sx-vtab" label="Vue" list={TABS} cur={s.v} onPick={(v) => go({ v })} style={ph ? at({ left: 12, top: 60, width: vw }) : wide ? { width: vw } : at({ left: 20, top: 82, width: vw })} />
  const pt2 = <PerTab cur={s.per} onPick={(per) => go({ per })} style={ph ? at({ left: 12, top: P.pt.top, width: pw }) : wide ? { width: pw } : at({ left: 32 + vw, top: 82, width: pw })} />
  return (
    <div className={cls('mb-root sx mb-dev', `mb-${P.kind}`, P.port && 'mb-port', P.H > H && 'mb-scroll')}><div className="mb-in" style={{ height: P.H }}>
      <div className="sx-dh" style={ph ? { top: 8 } : undefined}><a href="#resume" className="sx-dbt" aria-label="Retour à l'accueil"><Ic n="left" s={20} w={2.2} /></a><h1>Statistiques</h1>{wide && vt}{!ph && <span style={{ flex: 1 }} />}{wide && pt2}
        <button className="sx-dbt" onClick={toggleTheme} aria-label={theme === 'dark' ? 'Passer en mode clair' : 'Passer en mode sombre'}><Ic n={theme === 'dark' ? 'sun' : 'moon'} s={18} /></button></div>
      {!wide && vt}{lists}{stage}{!wide && pt2}
      {ph ? <div className="sx-stw" ref={strip} style={P.crd}>{s.v === 'q' && (formsOf(s.q).length ? <>{bx('Ta variante', week('a'))}{bx('Tes 7 derniers jours', week('b'))}</> : quickLines(reps, watch, today).map((q) => bx(`${q.label} du jour`, <QuickRows f={reps} list={[q]} onPick={setForm} />)))}{s.v === 'q' && bx('Tes passages du jour', chips)}<div className="sx-crd">{crds}</div>{dts}</div> : <>
        <Seg c="sx-btab" label="Résumé" list={s.v === 'q' ? [['a', 'En clair'], ['b', 'En chiffres'], ['c', 'Variantes']] : [['a', 'En clair'], ['b', 'En chiffres']]} cur={b3} onPick={setBt} style={P.pt.width ? { left: P.pt.left, top: P.pt.top, width: P.pt.width } : undefined} />
        <div className={cls('sx-pnl l', b3 === 'a' && 'on')} style={P.crd} aria-hidden={b3 !== 'a'}><div className="sx-crd">{crds}</div></div><div className={cls('sx-pnl', b3 === 'b' && 'on')} style={P.crd} aria-hidden={b3 !== 'b'}>{dts}</div>{s.v === 'q' && <div className={cls('sx-pnl qf-tab', b3 === 'c' && 'on')} style={P.crd} aria-hidden={b3 !== 'c'}>{forms}{chips}</div>}</>}
      {pick}
    </div></div>
  )

}
