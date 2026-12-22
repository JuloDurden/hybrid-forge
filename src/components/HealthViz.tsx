import type { ReactNode } from 'react'
import { categorize, type AppData } from '../lib/data'
import { avgF, bedMin, bedTarget, clock, dayLong, hm, L1, last, mean, METS, nights, sleepByEvening, vo2, wd, type Health, type MetKey, type Viz } from '../lib/health'
import { useSize } from './ui'

type Num = number | null
/** Cadre SVG à la largeur réelle de son conteneur : les textes gardent leur taille. */
export function Fit({ h, label, children, className }: { h: number; label: string; className?: string; children: (w: number) => ReactNode }) {
  const [ref, { w }] = useSize<HTMLDivElement>()
  return <div ref={ref} className={className} style={{ height: h, minWidth: 0 }}>{w > 0 && <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={label} style={{ display: 'block', overflow: 'visible' }}>{children(w)}</svg>}</div>
}

const HT = 104
function Line({ h, k, n, label }: { h: Health; k: MetKey; n: number; label: string }) {
  const q = h.db[k], raw = (n <= 7 ? q.v : q.a).slice(-n), lo = q.lo?.slice(-n) ?? [], hi = q.hi?.slice(-n) ?? []
  const all = [...raw, ...lo, ...hi].filter((x): x is number => x != null)
  if (all.length < 2) return <Empty />
  let mn = Math.min(...all), mx = Math.max(...all)
  const p = (mx - mn) * 0.06 || 1; mn -= p; mx += p
  return (
    <Fit h={HT} label={label}>{(w) => {
      const X = (i: number) => 4 + (i / (n - 1)) * (w - 12), Y = (v: number) => HT - ((v - mn) / (mx - mn)) * HT
      const pt = (a: Num[]) => a.map((v, i) => [i, v] as const).filter((x): x is readonly [number, number] => x[1] != null).map(([i, v]) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`)
      const P = pt(raw), e = P[P.length - 1]?.split(',')
      return <>
        {pt(lo).length > 1 && <polygon points={[...pt(lo), ...pt(hi).reverse()].join(' ')} fill="var(--d)" fillOpacity=".2" />}
        <polyline className="drw" pathLength={1} points={P.join(' ')} fill="none" stroke="var(--d)" strokeWidth="3.5" strokeLinejoin="round" strokeLinecap="round" />
        {n <= 7 && P.slice(0, -1).map((x) => <circle key={x} cx={x.split(',')[0]} cy={x.split(',')[1]} r="3" fill="var(--d)" />)}
        {e && <circle cx={e[0]} cy={e[1]} r="6" fill="var(--d)" stroke="var(--surface)" strokeWidth="3" />}
      </>
    }}</Fit>
  )
}
const Empty = () => <div style={{ height: HT, display: 'grid', placeItems: 'center', fontSize: 13, color: 'var(--muted)' }}>Pas encore assez de mesures</div>

function RhrGauge({ h }: { h: Health }) {
  const v = last(h.db.rhr.a), lo = last(h.db.rhr.lo), hi = last(h.db.rhr.hi)
  if (v == null || lo == null || hi == null) return <Empty />
  const a = Math.floor((Math.min(lo, v) - 5) / 5) * 5, b = Math.ceil((Math.max(hi, v) + 5) / 5) * 5
  const ticks = Array.from({ length: (b - a) / 5 + 1 }, (_, i) => a + i * 5)
  return (
    <Fit h={HT} label="FC de repos face à ta normale">{(w) => {
      const X = (q: number) => 6 + ((q - a) / (b - a)) * (w - 12)
      return <>
        <rect x="0" y="50" width={w} height="20" rx="10" fill="var(--d)" fillOpacity=".14" />
        <rect x={X(lo)} y="50" width={X(hi) - X(lo)} height="20" rx="10" fill="var(--wc-gn)" fillOpacity=".55" />
        {Math.abs(X(v) - (X(lo) + X(hi)) / 2) > 48 && <text x={(X(lo) + X(hi)) / 2} y="38" textAnchor="middle" fontSize="12" fontWeight="600" fill="var(--muted)">ta normale</text>}
        <g className="pop"><rect x={X(v) - 5} y="42" width="10" height="36" rx="5" fill="var(--d)" stroke="var(--surface)" strokeWidth="2" /><text x={X(v)} y="28" textAnchor="middle" fontSize="14" fontWeight="600" fill="var(--text)">toi</text></g>
        {ticks.map((q) => <text key={q} x={X(q)} y="92" textAnchor="middle" fontSize="12" fill="var(--muted)">{q}</text>)}
      </>
    }}</Fit>
  )
}

function Bars({ vals, labs, label, goal, on, tx }: { vals: number[]; labs: string[]; label: string; goal?: (number | null)[]; on?: boolean[]; tx?: string[] }) {
  if (!vals.length) return <Empty />
  const h = HT - 20, mx = (Math.max(...vals, ...(goal ?? []).map((g) => g ?? 0)) || 1) * (tx ? 1.2 : 1.05)
  return (
    <Fit h={HT} label={label}>{(w) => {
      const st = w / vals.length, bw = Math.min(38, st * 0.62)
      return vals.map((v, i) => {
        const x = i * st + (st - bw) / 2, b = Math.max(4, (v / mx) * h), g = goal?.[i]
        return <g key={i}>
          <rect className="grw" style={{ animationDelay: `${i * 45}ms` }} x={x} y={h - b} width={bw} height={b} rx={Math.min(7, b / 2)} fill="var(--d)" fillOpacity={!on || on[i] ? 1 : 0.35} />
          <text x={x + bw / 2} y={HT - 2} textAnchor="middle" fontSize="12" fill="var(--muted)">{labs[i]}</text>
          {g ? <line x1={x - 3} x2={x + bw + 3} y1={h - (g / mx) * h} y2={h - (g / mx) * h} stroke="var(--text)" strokeWidth="2" strokeLinecap="round" /> : null}
          {tx && <text x={x + bw / 2} y={h - b - 6} textAnchor="middle" fontSize="13" fontWeight="600" fill="var(--text)">{tx[i]}</text>}
        </g>
      })
    }}</Fit>
  )
}

function Bed({ h }: { h: Health }) {
  const N = nights(h, 7), t = bedTarget(h)
  if (!N.length) return <Empty />
  const wake = (x: { a: string; b: string }) => bedMin(x.b)
  const mn = Math.min(...N.map((x) => bedMin(x.a)), t ?? 1e9) - 10, mx = Math.max(...N.map(wake)) + 5, H = HT - 20
  return (
    <Fit h={HT} label="Heures de coucher et de lever des dernières nuits">{(w) => {
      const st = w / N.length, bw = Math.min(26, st - 14), Y = (q: number) => ((q - mn) / (mx - mn)) * H
      return <>
        {t != null && <line x1="0" x2={w} y1={Y(t)} y2={Y(t)} stroke="var(--text)" strokeWidth="1.5" strokeDasharray="3 5" opacity=".7" />}
        {N.map((x, i) => <g key={x.d}><rect className="grw t" style={{ animationDelay: `${i * 45}ms` }} x={i * st + (st - bw) / 2} y={Y(bedMin(x.a))} width={bw} height={Math.max(4, Y(wake(x)) - Y(bedMin(x.a)))} rx="8" fill="var(--d)" fillOpacity={t == null || bedMin(x.a) <= t ? 1 : 0.35}><title>{`${x.a} → ${x.b}`}</title></rect>
          <text x={i * st + st / 2} y={HT - 2} textAnchor="middle" fontSize="12" fill="var(--muted)">{L1[(wd(x.d) + 6) % 7]}</text></g>)}
      </>
    }}</Fit>
  )
}

function NightDots({ h }: { h: Health }) {
  const S = h.days.map((d, i) => ({ d, s: h.H[i].sleepS })).slice(-28)
  return <Fit h={HT} label="Nuits de 7 heures ou plus sur 28">{(w) => S.map((x, i) => <rect key={x.d} className="pop" style={{ animationDelay: `${i * 14}ms` }} x={(i % 7) * ((w + 4) / 7)} y={Math.floor(i / 7) * 26.6} width={(w + 4) / 7 - 4} height="22" rx="7" fill="var(--d)" fillOpacity={(x.s ?? 0) >= 25200 ? 1 : 0.22}><title>{`${dayLong(x.d)} : ${x.s ? hm(x.s / 3600) : 'pas de mesure'}`}</title></rect>)}</Fit>
}

function Vo2({ h, data }: { h: Health; data: AppData }) {
  const p = vo2(h, data)
  if (p.length < 2) return <Empty />
  const lo = Math.min(...p.map((x) => x.v)) - 0.4, hi = Math.max(...p.map((x) => x.v)) + 0.4
  return <Fit h={HT} label="VO2max sur 3 mois">{(w) => {
    const X = (i: number) => 4 + (i / 90) * (w - 12), Y = (v: number) => 92 - ((v - lo) / (hi - lo)) * 84
    const ln = `M${X(p[0].i)} ${Y(p[0].v)}` + p.slice(1).map((x) => `H${X(x.i)}V${Y(x.v)}`).join(''), e = p[p.length - 1]
    return <><path d={`${ln}V100H${X(p[0].i)}Z`} fill="var(--d)" fillOpacity=".16" /><path className="drw" pathLength={1} d={ln} fill="none" stroke="var(--d)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" /><circle cx={X(e.i)} cy={Y(e.v)} r="6" fill="var(--d)" stroke="var(--surface)" strokeWidth="3" /></>
  }}</Fit>
}

/** Le petit graphique qui illustre un conseil, et sa légende. */
export function AdviceViz({ v, h, data }: { v: Viz; h: Health; data: AppData }) {
  const wk = (f: (i: number) => number) => [3, 2, 1, 0].map((k) => { let t = 0; for (let i = h.N - 1 - (k + 1) * 7; i < h.N - 1 - k * 7; i++) if (i >= 0) t += f(i); return t })
  const W = ['W-3', 'W-2', 'W-1', 'W']
  const D = h.days.slice(-8, -1).map((d) => L1[wd(d)]), H7 = h.H.slice(-8, -1)
  const [g, cap] = ((): [ReactNode, string] => {
    switch (v) {
      case 'rhrGauge': return [<RhrGauge h={h} />, 'FC de repos moyenne, en bpm']
      case 'hrv7': return [<Line h={h} k="hrv" n={7} label="HRV des 7 dernières nuits" />, 'HRV de chaque nuit, ta normale en fond']
      case 'hrv28': return [<Line h={h} k="hrv" n={28} label="HRV sur 4 semaines" />, 'HRV lissée, ta normale en fond']
      case 'hrv91': return [<Line h={h} k="hrv" n={91} label="HRV sur 3 mois" />, 'HRV lissée, ta normale en fond']
      case 'rdy': return [<Line h={h} k="rdy" n={28} label="Forme sur 4 semaines" />, 'Forme lissée, ta normale en fond']
      case 'rhr91': return [<Line h={h} k="rhr" n={91} label="FC de repos sur 3 mois" />, 'FC de repos lissée, ta normale en fond']
      case 'stress7': return [<Line h={h} k="str" n={7} label="Stress des 7 derniers jours" />, 'Stress moyen par jour, ta normale en fond']
      case 'bed': { const t = bedTarget(h); return [<Bed h={h} />, t == null ? 'Coucher et lever' : `Coucher et lever, repère à ${clock(t)}`] }
      case 'sleep7': return [<Line h={h} k="slp" n={7} label="Durée des 7 dernières nuits" />, 'Durée de chaque nuit, ta normale en fond']
      case 'nights28': return [<NightDots h={h} />, 'En vif, tes nuits de 7 h ou plus']
      case 'steps': return [<Bars vals={H7.map((x) => x.steps ?? 0)} goal={H7.map((x) => x.stepsGoal ?? null)} on={H7.map((x) => (x.steps ?? 0) >= (x.stepsGoal ?? 0))} labs={D} label="Pas par jour" />, 'Pas par jour, le trait est ton objectif']
      case 'sessions': { const s = wk((i) => Number(h.sessDay[i])); return [<Bars vals={s} tx={s.map(String)} labs={W} label="Jours de séance par semaine" />, 'Jours de séance par semaine'] }
      case 'walk': { const s = wk((i) => h.walkS[i] / 3600); return [<Bars vals={s} tx={s.map((x) => `${Math.floor(x)} h`)} labs={W} label="Marche par semaine" />, 'Heures de marche par semaine'] }
      case 'evenings': { const s = sleepByEvening(h), lo = s.indexOf(Math.min(...s)); return [<Bars vals={s} on={s.map((_, i) => i === lo)} labs={[...L1]} label="Durée de sommeil selon le soir" />, 'Durée moyenne selon le soir du coucher'] }
      case 'vo2': return [<Vo2 h={h} data={data} />, 'VO2max estimée, sur 3 mois']
    }
  })()
  return <>{g}<small>{cap}</small></>
}

/** Résumé d'une page à montrer au médecin. */
export function DoctorSummary({ h, data }: { h: Health; data: AppData }) {
  const last28 = h.H.slice(-28), ses = data.activities.filter((a) => categorize(a, data.profile?.activityRules) !== 'walk' && a.start.slice(0, 10) >= h.days[Math.max(0, h.N - 28)] && (a.durationS ?? 0) >= 900)
  const rows = METS.filter((m) => m.k !== 'bb' && m.k !== 'rdy').map((m) => {
    const f = (n: number, off = 0) => { const v = avgF(h, m.f, n, off, 0, m.m); return v == null ? '–' : `${m.k === 'slp' ? hm(v) : Math.round(v)} ${m.k === 'slp' ? '' : m.u}` }
    const lo = last(h.db[m.k].lo), hi = last(h.db[m.k].hi)
    return { m, a: f(7), b: f(28), c: f(91), n: lo == null || hi == null ? '–' : m.k === 'slp' ? `${hm(lo)} à ${hm(hi)}` : `${Math.round(lo)} à ${Math.round(hi)}` }
  })
  return (
    <div className="hs-doc">
      <p>Mesures d’une montre Garmin portée jour et nuit. Ce sont des estimations grand public, pas un examen. Relevé du {h.days[h.N - 1].split('-').reverse().join('/')}.</p>
      <table><thead><tr><th>Mesure</th><th>7 jours</th><th>4 semaines</th><th>3 mois</th><th>Valeurs habituelles</th></tr></thead>
        <tbody>{rows.map((r) => <tr key={r.m.k}><td>{r.m.k === 'hrv' ? 'Variabilité cardiaque nocturne' : r.m.k === 'rhr' ? 'Fréquence cardiaque de repos' : r.m.n}</td><td>{r.a}</td><td>{r.b}</td><td>{r.c}</td><td>{r.n}</td></tr>)}</tbody></table>
      <div className="hs-docg">
        <div style={{ ['--d' as string]: 'var(--c-rhr)' }}><b>FC de repos, 3 mois</b><Line h={h} k="rhr" n={91} label="FC de repos sur 3 mois" /></div>
        <div style={{ ['--d' as string]: 'var(--c-hrv)' }}><b>Variabilité cardiaque, 3 mois</b><Line h={h} k="hrv" n={91} label="HRV sur 3 mois" /></div>
      </div>
      <p>Courbes lissées sur 7 jours, valeurs habituelles en fond. Sur les 4 dernières semaines : {ses.length} séances de sport, {last28.filter((x) => (x.sleepS ?? 0) < 25200 && x.sleepS).length} nuits de moins de 7 heures{mean(last28.map((x) => x.resp)) ? `, ${mean(last28.map((x) => x.resp))!.toFixed(1).replace('.', ',')} respirations par minute la nuit` : ''}.</p>
    </div>
  )
}
