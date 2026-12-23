import { useEffect, useMemo, useRef, useState } from 'react'
import { calm } from '../lib/prefs'
import { Fit } from '../components/HealthViz'
import { Ic } from '../components/ui'
import { addDays, isoDay, mondayOf, parseDay, type AppData } from '../lib/data'
import { advise, avgF, dayLong, dayMid, fmtMet, hm, JS, last, METS, metState, MOIS, type Health, type Met, type MetKey, wd } from '../lib/health'
import { Big, dv, SideHead, Slide } from './Health'

type Per = 'w' | 'pw' | 7 | 28 | 91 | 182 | 0
const PERS: { k: Per; l: string }[] = [{ k: 'w', l: 'Semaine en cours' }, { k: 'pw', l: 'Semaine précédente' }, { k: 7, l: '7 jours' }, { k: 28, l: '4 semaines' }, { k: 91, l: '3 mois' }, { k: 182, l: '6 mois' }, { k: 0, l: 'Tout' }]
const NP = 168, PH = 226 // points par courbe : même nombre partout, pour passer en douceur d'une courbe à l'autre
const PHASE = { awake: 'var(--s-awake)', rem: 'var(--s-rem)', light: 'var(--s-light)', deep: 'var(--s-deep)' }

const fill = (a: (number | null)[]) => { let p = a.find((x) => x != null) ?? 0; return a.map((x) => (x == null ? p : (p = x))) }
interface Px { r: number[]; a: number[]; lo: number[]; hi: number[]; ld: number[]; g: number[] }

function scene(h: Health, m: MetKey, per: Per) {
  const d = h.db[m], wk = per === 'w' || per === 'pw', mon = isoDay(addDays(mondayOf(new Date()), per === 'pw' ? -7 : 0)), sun = isoDay(addDays(parseDay(mon), 6))
  // la semaine en cours s'arrête au dernier jour connu ; s'il n'y en a pas encore, on montre ce dernier jour
  const w0 = h.days.findIndex((x) => x >= mon), w1 = h.days.filter((x) => x <= sun).length
  const E = wk ? Math.max(1, w1) : h.N, avail = h.N - d.first, n = wk ? Math.max(1, w0 < 0 ? 1 : E - w0) : Math.max(2, Math.min(Number(per) || avail, avail)), s = E - n
  const v = fill(d.v.slice(s, E)), a = fill(d.a.slice(s, E)), lo = d.lo ? fill(d.lo.slice(s, E)) : null, hi = d.hi ? fill(d.hi.slice(s, E)) : null
  const known = d.v.slice(s, E).filter((x): x is number => x != null), avg = known.length ? known.reduce((t, x) => t + x, 0) / known.length : null
  const all = [...v, ...(lo ?? []), ...(hi ?? [])]
  let mn = Math.min(...all), mx = Math.max(...all)
  const pad = (mx - mn) * 0.08 || 1; mn -= pad; mx += pad
  const st = [0.25, 0.5, 1, 2, 5, 10, 20, 25, 50].find((x) => x >= (mx - mn) / 3) ?? 50
  const g0 = Math.ceil(mn / st) * st
  const grid = [0, 1, 2, 3].map((i) => g0 + i * st).map((g) => (g <= mx ? g : null))
  const y = (x: number) => PH - ((x - mn) / (mx - mn)) * PH
  const smp = (arr: number[]) => Array.from({ length: NP }, (_, i) => { const q = (i / (NP - 1)) * (n - 1), k = Math.floor(q); return y(arr[k] + ((arr[k + 1] ?? arr[k]) - arr[k]) * (q - k)) })
  const bin = n > 35 ? 7 : 1, nb = Math.ceil(n / bin), sums: number[] = []
  for (let b = 0; b < nb; b++) { const e = E - (nb - 1 - b) * bin; sums.push(h.load.slice(Math.max(s, e - bin), e).reduce((t, z) => t + z, 0)) }
  const lm = Math.max(...sums, 1), w = NP / nb
  const ld = Array.from({ length: NP }, (_, i) => { const b = Math.min(nb - 1, Math.floor(i / w)); return i - b * w > w - Math.max(1.2, w * 0.18) ? 0 : (sums[b] / lm) * 40 })
  const mid = Array.from({ length: NP }, () => PH / 2)
  return { n, s, wk, avg, v, a, lo, hi, y, grid, px: { r: smp(v), a: smp(a), lo: lo ? smp(lo) : mid, hi: hi ? smp(hi) : mid, ld, g: grid.map((g) => (g == null ? -60 : y(g))) } as Px }
}

const Spark = ({ v, c }: { v: (number | null)[]; c: string }) => {
  const p = v.slice(-28).filter((x): x is number => x != null)
  if (p.length < 2) return <span />
  const lo = Math.min(...p), hi = Math.max(...p), q = p.map((x, i) => [2 + (i * 88) / (p.length - 1), 30 - ((x - lo) / (hi - lo || 1)) * 26]), e = q[q.length - 1]
  return <svg width="94" height="34" viewBox="0 0 94 34" aria-hidden="true"><polyline points={q.map((x) => x.join(',')).join(' ')} fill="none" stroke={c} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" opacity=".75" /><circle cx={e[0]} cy={e[1]} r="3.5" fill={c} /></svg>
}

export function RecoveryView({ data, h }: { data: AppData; h: Health }) {
  const [met, setMet] = useState<MetKey>('hrv')
  const [per, setPer] = useState<Per>(91)
  const sum = useMemo(() => advise(h, 28, { data, feel: {}, plan: [] }), [h, data])
  const ready = last(h.db.rdy.v)
  const mood = ready == null ? null : ready >= 75 ? { l: 'Bonne forme ce matin', c: 'var(--wc-gn)', i: 'check' as const } : ready >= 50 ? { l: 'Forme moyenne ce matin', c: 'var(--wc-am)', i: 'warn' as const } : { l: 'Forme basse ce matin', c: 'var(--wc-am)', i: 'warn' as const }
  const C = 2 * Math.PI * 50
  return (
    <div className="hs-rec">
      <aside className="hs-side">
        <SideHead icon="gauge">Repères</SideHead>
        <div className="hs-mets">{METS.map((m, i) => {
          const s = metState(h, m), v = last(h.db[m.k].v)
          return <button key={m.k} className={`hs-met${met === m.k ? ' on' : ''}`} aria-pressed={met === m.k} style={dv(m.c, { animationDelay: `${80 + i * 45}ms` })} onClick={() => setMet(m.k)}>
            <span className="n"><Ic n={m.icon} s={15} c={m.c} />{m.n}</span><span className="v"><b>{v == null ? '–' : fmtMet(m.k, v)}</b><small>{m.u}</small></span><Spark v={h.db[m.k].v} c={m.c} /><span className={`s ${s.s}`}><i />{s.l}</span>
          </button>
        })}</div>
        <span className="hint" style={{ marginTop: 'auto' }}>Valeur de la nuit ou du jour, courbe des 4 dernières semaines. L’état compare ta moyenne sur 7 jours à ta normale.</span>
      </aside>
      <div className="hs-mid">
        <section className="hs-card hs-verdict">
          <svg width="124" height="124" viewBox="0 0 124 124" role="img" aria-label={`Forme du jour : ${ready ?? 'inconnue'} sur 100`}><circle cx="62" cy="62" r="50" fill="none" stroke="var(--surface-2)" strokeWidth="11" />{ready != null && <circle className="ring" cx="62" cy="62" r="50" fill="none" stroke="var(--c-rdy)" strokeWidth="11" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - ready / 100)} transform="rotate(-90 62 62)" />}<text x="62" y="66" textAnchor="middle" fontSize="34" fontWeight="600" fill="var(--text)">{ready ?? '–'}</text><text x="62" y="83" textAnchor="middle" fontSize="12" fill="var(--muted)">sur 100</text></svg>
          <div className="tx">{mood && <span className="mood" style={{ color: mood.c }}><Ic n={mood.i} s={15} c={mood.c} />{mood.l}</span>}<h2>{sum.title}</h2><p className="ax">{sum.sub} <a href="#sante/conseils">Voir les conseils</a></p></div>
        </section>
        <MetChart h={h} met={met} per={per} setPer={setPer} />
        <Nights h={h} />
      </div>
      <Night data={data} h={h} />
    </div>
  )
}

function MetChart({ h, met, per, setPer }: { h: Health; met: MetKey; per: Per; setPer: (p: Per) => void }) {
  const M = METS.find((x) => x.k === met) as Met
  const sc = useMemo(() => scene(h, met, per), [h, met, per])
  const [px, setPx] = useState<Px>(sc.px)
  const cur = useRef(px)
  const [hov, setHov] = useState<number | null>(null)
  useEffect(() => {
    const from = cur.current, to = sc.px, t0 = performance.now()
    let r = 0
    if (calm()) { cur.current = to; setPx(to); return }
    const f = (t: number) => {
      const k = Math.min(1, Math.max(0, (t - t0) / 650)), e = 1 - (1 - k) ** 3
      const nx = Object.fromEntries((Object.keys(to) as (keyof Px)[]).map((q) => [q, to[q].map((y, i) => from[q][i] + (y - from[q][i]) * e)])) as unknown as Px
      cur.current = nx; setPx(nx)
      if (k < 1) r = requestAnimationFrame(f)
    }
    r = requestAnimationFrame(f)
    return () => cancelAnimationFrame(r)
  }, [sc])
  const u = met === 'slp' ? '' : ` ${M.u}`, L = 44, i = hov == null ? null : Math.min(hov, sc.n - 1)
  const lo = sc.lo?.[sc.n - 1], hi = sc.hi?.[sc.n - 1]
  return (
    <section className="hs-card hs-chart" style={dv(M.c)}>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 20 }}><div key={met} className="hs-fade" style={{ flex: 1 }}><h3 style={{ fontSize: 24 }}>{M.n}</h3><span style={{ fontSize: 14, color: 'var(--muted)', lineHeight: 1.4 }}>{M.d}</span></div><Slide items={PERS} value={per} onPick={(p) => { setHov(null); setPer(p) }} label="Période de la courbe" className="in" /></div>
      <div className="hs-row"><Big v={sc.wk ? (sc.avg == null ? '–' : fmtMet(met, sc.avg) + u) : fmtMet(met, sc.a[sc.n - 1]) + u} l={per === 'w' ? 'en moyenne cette semaine' : per === 'pw' ? 'en moyenne la semaine précédente' : 'ces 7 derniers jours'} c={M.c} /><Big v={lo == null || hi == null ? 'à venir' : met === 'slp' ? `${hm(lo)} à ${hm(hi)}` : `${Math.round(lo)} à ${Math.round(hi)}${u}`} l="ta normale" /><span style={{ flex: 1 }} />
        <div className="hs-leg"><span><i className="ln" />moyenne sur 7 jours</span><span><i className="ln th" />{met === 'str' || met === 'rdy' ? 'chaque jour' : 'chaque nuit'}</span><span><i className="bx" style={{ opacity: 0.3 }} />ta normale</span><span><i className="bx" style={{ background: 'var(--muted)', opacity: 0.45 }} />charge d’entraînement</span></div></div>
      <div style={{ position: 'relative' }}>
        <Fit h={PH + 80} label={`${M.n} : évolution`}>{(w) => {
          const X = (k: number) => L + (k / (NP - 1)) * (w - L), path = (a: number[]) => 'M' + a.map((y, k) => `${X(k).toFixed(1)} ${y.toFixed(1)}`).join('L'), base = PH + 56
          const xi = (k: number) => L + (k / Math.max(1, sc.n - 1)) * (w - L)
          return <g onMouseMove={(e) => { const r = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect(); setHov(Math.max(0, Math.min(sc.n - 1, Math.round(((e.clientX - r.left - L) / (w - L)) * (sc.n - 1))))) }} onMouseLeave={() => setHov(null)}>
            <rect x="0" y="0" width={w} height={PH + 60} fill="transparent" />
            {px.g.map((y, k) => <g key={k} style={{ opacity: sc.grid[k] == null ? 0 : 1, transition: 'opacity .3s' }}><line x1={L} x2={w} y1={y} y2={y} stroke="var(--border)" /><text x={L - 10} y={y + 4} textAnchor="end" fontSize="12" fill="var(--muted)">{sc.grid[k] == null ? '' : met === 'slp' ? hm(sc.grid[k]!).replace(' h 00', ' h') : sc.grid[k]}</text></g>)}
            {sc.lo && <path d={`${path(px.hi)}L${px.lo.map((y, k) => `${X(k).toFixed(1)} ${y.toFixed(1)}`).reverse().join('L')}Z`} fill="var(--d)" fillOpacity=".13" />}
            <path d={path(px.r)} fill="none" stroke="var(--d)" strokeWidth="1.5" strokeLinejoin="round" opacity=".42" />
            <path d={path(px.a)} fill="none" stroke="var(--d)" strokeWidth="3.5" strokeLinejoin="round" strokeLinecap="round" />
            <path d={`M${L} ${base}` + px.ld.map((q, k) => { const a = L + (k / NP) * (w - L), b = L + ((k + 1) / NP) * (w - L); return `L${a.toFixed(1)} ${(base - q).toFixed(1)}L${b.toFixed(1)} ${(base - q).toFixed(1)}` }).join('') + `L${w} ${base}Z`} fill="var(--muted)" fillOpacity=".45" />
            <text x={L - 10} y={PH + 52} textAnchor="end" fontSize="11" fill="var(--muted)">Effort</text>
            {Array.from({ length: sc.wk ? sc.n : 5 }, (_, k) => k).map((k, _, A) => { const z = Math.max(1, A.length - 1); return <text key={k} x={L + ((w - L) * k) / z} y={PH + 76} textAnchor={k === 0 ? 'start' : k === z ? 'end' : 'middle'} fontSize="12" fill="var(--muted)">{sc.wk ? `${JS[wd(h.days[sc.s + k])]} ${Number(h.days[sc.s + k].slice(8))}` : dayMid(h.days[sc.s + Math.round(((sc.n - 1) * k) / z)])}</text> })}
            {i != null && <><line x1={xi(i)} x2={xi(i)} y1="0" y2={base} stroke="var(--text)" /><circle cx={xi(i)} cy={sc.y(sc.v[i])} r="5" fill="var(--d)" stroke="var(--surface)" strokeWidth="2" /></>}
          </g>
        }}</Fit>
        <div className="hs-tip" style={{ opacity: i == null ? 0 : 1, left: `clamp(0px, calc(${L}px + (100% - ${L}px) * ${(i ?? 0) / Math.max(1, sc.n - 1)} + ${(i ?? 0) / Math.max(1, sc.n - 1) > 0.8 ? -170 : 14}px), 100%)` }}>
          <small>{i == null ? '' : dayLong(h.days[sc.s + i])}</small><b>{i == null ? '' : h.db[met].v[sc.s + i] == null ? 'pas de mesure' : fmtMet(met, sc.v[i]) + u}</b><small>{i == null ? '' : sc.lo && sc.hi ? `normale ${fmtMet(met, sc.lo[i])} à ${fmtMet(met, sc.hi[i])}` : `moyenne ${fmtMet(met, sc.a[i])}`}</small>
        </div>
      </div>
    </section>
  )
}

function Nights({ h }: { h: Health }) {
  const S = h.days.map((d, i) => ({ d, x: h.H[i] })).slice(-28), known = S.filter((s) => s.x.sleepS), H = 128
  const avg = avgF(h, 'sleepS', 28)
  const mx = Math.max(9, ...known.map((s) => s.x.sleepS! / 3600)) + 0.3
  return (
    <section className="hs-card" style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 14 }}><h3 style={{ fontSize: 20 }}>Tes nuits</h3><span style={{ fontSize: 14, color: 'var(--muted)' }}>4 dernières semaines</span><span style={{ flex: 1 }} /><div className="hs-leg">{([['Profond', 'deep'], ['Léger', 'light'], ['Paradoxal', 'rem']] as const).map(([l, k]) => <span key={k}><i className="bx" style={{ background: PHASE[k] }} />{l}</span>)}</div></div>
      <div style={{ display: 'flex', gap: 28, alignItems: 'center' }}>
        <div style={{ flex: 1, minWidth: 0 }}><Fit h={H + 24} label="Phases de sommeil des 28 dernières nuits">{(w) => {
          const st = (w - 40) / 28, bw = Math.min(26, st * 0.76), y7 = H - (7 / mx) * H
          return <>{S.map((s, i) => {
            const dp = (s.x.deepS ?? 0) / 3600, rm = (s.x.remS ?? 0) / 3600, li = Math.max(0, (s.x.sleepS ?? 0) / 3600 - dp - rm), x = 40 + i * st
            let y = H
            return <g key={s.d}><g className="hs-bar" style={{ animationDelay: `${200 + i * 18}ms` }}><title>{`${dayLong(s.d)} : ${s.x.sleepS ? hm(s.x.sleepS / 3600) : 'pas de mesure'}`}</title>{([[dp, 'deep'], [li, 'light'], [rm, 'rem']] as const).map(([v, k]) => { const q = (v / mx) * H; y -= q; return q > 0 ? <rect key={k} x={x} y={y + 1} width={bw} height={Math.max(1, q - 2)} rx="4" fill={PHASE[k]} /> : null })}</g>
              {(new Date(s.d + 'T12:00').getDay() === 1 || i === 27) && <text x={x + bw / 2} y={H + 18} textAnchor="middle" fontSize="11" fill="var(--muted)">{Number(s.d.slice(8))}{Number(s.d.slice(8)) <= 7 ? ` ${MOIS[Number(s.d.slice(5, 7)) - 1]}` : ''}</text>}</g>
          })}<line x1="40" x2={w} y1={y7} y2={y7} stroke="var(--text)" strokeWidth="1.5" strokeDasharray="3 5" opacity=".7" /><text x="32" y={y7 + 4} textAnchor="end" fontSize="12" fill="var(--muted)">7 h</text></>
        }}</Fit></div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}><Big v={avg == null ? '–' : hm(avg / 3600)} l="en moyenne" /><Big v={`${known.filter((s) => s.x.sleepS! < 25200).length} sur ${known.length}`} l="sous les 7 heures" /></div>
      </div>
    </section>
  )
}

function Night({ data, h }: { data: AppData; h: Health }) {
  const I = data.intraday, sl = I.sleep, d = data.health[I.date ?? ''] ?? h.H[h.N - 1], y = h.H[h.N - 2]
  const mt = (s: string) => (Number(s.slice(0, 2)) * 60 + Number(s.slice(3)) + 360) % 1440
  const lv = sl?.levels ?? [], LV = { awake: 14, rem: 46, light: 78, deep: 110 }
  const hr = (t: string) => Number(t.slice(0, 2)) + Number(t.slice(3)) / 60
  const prev = I.prev, off = prev?.bb.length ? 24 : 0
  const bb = [...(prev?.bb ?? []).map((p) => [hr(p.t), p.v]), ...(I.bb ?? []).map((p) => [off + hr(p.t), p.v])]
  const st = [...(prev?.bb.length ? prev.stress : []).map((p) => [hr(p.t), p.v]), ...(I.stress ?? []).map((p) => [off + hr(p.t), p.v])]
  const tot = d.sleepS ?? 0
  const ph: [string, keyof typeof PHASE, string][] = [['Profond', 'deep', hm((d.deepS ?? 0) / 3600)], ['Léger', 'light', hm(Math.max(0, tot - (d.deepS ?? 0) - (d.remS ?? 0)) / 3600)], ['Paradoxal', 'rem', hm((d.remS ?? 0) / 3600)], ['Éveil', 'awake', `${Math.round((sl?.awakeS ?? d.awakeS ?? 0) / 60)} min`]]
  return (
    <aside className="hs-side">
      <SideHead icon="moon" extra={sl?.start && sl.end ? `${sl.start} → ${sl.end}` : undefined}>La nuit dernière</SideHead>
      {tot > 0 ? <>
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}><Big v={hm(tot / 3600)} l="dormies" s={34} /><Big v={d.sleepScore ?? '–'} l="score de sommeil" s={34} /></div>
        {lv.length > 1 && <Fit h={126} label="Phases de la nuit">{(w) => {
          const a = mt(lv[0].s), b = mt(lv[lv.length - 1].e), X = (q: number) => 2 + ((q - a) / (b - a || 1)) * (w - 4)
          return lv.map((x, i) => <g key={i}>{i > 0 && <line x1={X(mt(x.s))} x2={X(mt(x.s))} y1={LV[lv[i - 1].l]} y2={LV[x.l]} stroke="var(--muted)" opacity=".4" />}<rect className="hs-bar" style={{ animationDelay: `${i * 20}ms` }} x={X(mt(x.s))} y={LV[x.l] - 6} width={Math.max(3, X(mt(x.e)) - X(mt(x.s)))} height="12" rx="5" fill={PHASE[x.l]}><title>{`${x.s} → ${x.e}`}</title></rect></g>)
        }}</Fit>}
        <div>{ph.map(([l, k, v]) => <div key={k} className="hs-kv"><span><i className="bx" style={{ background: PHASE[k] }} />{l}</span><b>{v}</b></div>)}
          {d.resp ? <div className="hs-kv"><span>Respiration</span><b>{String(d.resp).replace('.', ',')} par min</b></div> : null}
          {d.spo2 ? <div className="hs-kv"><span>Oxygène du sang</span><b>{Math.round(d.spo2)} %</b></div> : null}</div>
      </> : <span className="hint">La nuit arrive avec la prochaine synchro de ta montre.</span>}
      <SideHead icon="bolt">Énergie et stress</SideHead>
      {bb.length > 1 ? <Fit h={182} label="Body Battery et stress">{(w) => {
        const end = bb[bb.length - 1][0] + 1, X = (q: number) => 2 + (q / end) * (w - 8), Y = (v: number) => 112 - (v / 100) * 112
        const runs: number[][][] = [[bb[0]]]
        bb.slice(1).forEach((p, i) => { if (p[0] - bb[i][0] > 1) runs.push([]); runs[runs.length - 1].push(p) })
        const e = bb[bb.length - 1]
        return <>
          {off > 0 && <line x1={X(24)} x2={X(24)} y1="0" y2="166" stroke="var(--border)" />}
          {runs.map((r, i) => { const l = 'M' + r.map((p) => `${X(p[0]).toFixed(1)} ${Y(p[1]).toFixed(1)}`).join('L'); return <g key={i}><path d={`${l}L${X(r[r.length - 1][0])} 112L${X(r[0][0])} 112Z`} fill="var(--c-bb)" fillOpacity=".14" /><path className="drw" pathLength={1} d={l} fill="none" stroke="var(--c-bb)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" /></g> })}
          <circle cx={X(e[0])} cy={Y(e[1])} r="5" fill="var(--c-bb)" stroke="var(--bg)" strokeWidth="2" />
          {st.map((p, i) => <rect key={i} x={X(p[0])} y={164 - p[1] * 0.42} width={Math.max(1.5, (w - 8) / end / 2 - 1.2)} height={Math.max(2, p[1] * 0.42)} rx="1.5" fill="var(--c-str)" />)}
          {(off ? [[0, 'hier', 'start'], [12, '12 h', 'middle'], [24, 'minuit', 'middle']] : [[0, 'minuit', 'start'], [6, '6 h', 'middle'], [12, '12 h', 'middle'], [18, '18 h', 'middle']]).filter((x) => (x[0] as number) <= end).map(([q, l, a]) => <text key={l} x={X(q as number)} y="181" fontSize="11" fill="var(--muted)" textAnchor={a as 'start'}>{l}</text>)}
        </>
      }}</Fit> : <span className="hint">Les courbes arrivent avec la prochaine synchro.</span>}
      <div><div className="hs-kv"><span><i className="bx" style={{ background: 'var(--c-bb)' }} />Body Battery</span><b>{d.bbNow ?? '–'}{d.bbChange ? `, soit +${d.bbChange} cette nuit` : ''}</b></div><div className="hs-kv"><span><i className="bx" style={{ background: 'var(--c-str)' }} />Stress moyen</span><b>{d.stressAvg ?? '–'} aujourd’hui{y?.stressAvg != null ? `, ${y.stressAvg} hier` : ''}</b></div></div>
    </aside>
  )
}
