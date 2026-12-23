import { useCallback, useEffect, useRef, useState } from 'react'
import { MCard, Modal, Ic } from '../components/ui'
import { isoDay, type AppData } from '../lib/data'
import { writeJson, type RepoConfig } from '../lib/github'
import { avgF, dayLong, dayMid, hm, JS, last, MOIS, vo2, wd, type Health } from '../lib/health'
import { Big, dv, SideHead } from './Health'
import { loadWeights } from '../lib/weights'
import { CardHead, FitH } from './HealthSleep'
import { Fit } from '../components/HealthViz'

const fr = (n: number | null | undefined, d = 0) => (n == null ? '–' : n.toLocaleString('fr-FR', { maximumFractionDigits: d }))
const STR = [['stressRestS', 0.16, 'repos'], ['stressLowS', 0.4, 'faible'], ['stressMedS', 0.7, 'moyen'], ['stressHighS', 1, 'élevé']] as const

export function ActivityView({ config, data, h }: { config: RepoConfig; data: AppData; h: Health }) {
  const D = h.days.map((d, i) => ({ d, x: h.H[i] })), today = isoDay(new Date())
  const S = D.filter((q) => q.x.steps != null).slice(-15), full = S.filter((q) => q.d !== today), l7 = D.filter((q) => q.d !== today).slice(-7).map((q) => q.x)
  const hit = full.filter((q) => q.x.stepsGoal && q.x.steps! >= q.x.stepsGoal).length
  const a7 = (f: Parameters<typeof avgF>[1]) => { const v = l7.map((x) => x[f]).filter((x): x is number => typeof x === 'number'); return v.length ? v.reduce((t, x) => t + x, 0) / v.length : null }
  const V = vo2(h, data, h.N), low = V.length ? V.reduce((a, b) => (b.v <= a.v ? b : a)) : null, now = V[V.length - 1]
  const T = D.filter((q) => q.d !== today && q.x.stressAvg != null && STR.some(([k]) => q.x[k])).slice(-7)
  const worst = T.length ? T.reduce((a, b) => ((b.x.stressHighS ?? 0) > (a.x.stressHighS ?? 0) ? b : a)) : null
  const lb = data.status.loadBalance
  const im = l7.reduce((t, x) => t + (x.intensityMin ?? 0), 0), goal = last(h.H.map((x) => x.intensityGoal ?? null)) ?? 150
  const hrv = last(h.db.hrv.a), hl = last(h.db.hrv.lo), tired = hrv != null && hl != null && hrv < hl
  const EFF = lb ? [
    { n: 'Endurance', s: 'marche, footing facile', v: lb.monthlyLoadAerobicLow, a: lb.monthlyLoadAerobicLowTargetMin, z: lb.monthlyLoadAerobicLowTargetMax },
    { n: 'Effort soutenu', s: 'seuil, tempo, WOD long', v: lb.monthlyLoadAerobicHigh, a: lb.monthlyLoadAerobicHighTargetMin, z: lb.monthlyLoadAerobicHighTargetMax },
    { n: 'Efforts courts', s: 'sprints, muscu intense', v: lb.monthlyLoadAnaerobic, a: lb.monthlyLoadAnaerobicTargetMin, z: lb.monthlyLoadAnaerobicTargetMax },
  ] : []
  const mx = Math.max(1, ...EFF.map((e) => Math.max(e.v, e.z))) * 1.1, short = EFF.filter((e) => e.v < e.a), over = EFF.filter((e) => e.v > e.z)
  const effTxt = `Charge des 4 dernières semaines face aux cibles de Garmin, en vert. ${over.length ? `Trop de charge côté ${over[0].n.toLowerCase()}.` : short.length ? `Il en manque côté ${short.map((e) => e.n.toLowerCase()).join(' et ')}${tired ? ', mais rien ne presse tant que ta récupération est basse' : ''}.` : 'Tout est dans la cible.'}`
  return (
    <div className="hs-cols">
      <div className="hs-act">
        <section className="hs-card pad">
          <CardHead t="Pas" s={S.length ? `${S.length} derniers jours` : 'Pas encore de mesure'} x={<div className="hs-leg" style={dv('var(--wc-gn)')}><span><i className="bx" />objectif atteint</span><span><i className="ln" style={{ background: 'var(--text)' }} />objectif du jour</span></div>} />
          <div className="hs-row"><Big v={fr(a7('steps'))} l="par jour sur 7 jours" /><Big v={`${hit} sur ${full.length}`} l="objectifs atteints" /><Big v={`${fr(l7.reduce((t, x) => t + (x.distanceM ?? 0), 0) / 1000)} km`} l="sur 7 jours" /></div>
          <div className="hs-grow"><FitH label="Pas par jour" min={180}>{(w, H) => {
            const hh = H - 30, st = w / S.length, bw = Math.min(46, st * 0.62), top = Math.max(...S.map((q) => Math.max(q.x.steps!, q.x.stepsGoal ?? 0)), 1) * 1.05
            return S.map((q, i) => { const x = i * st + (st - bw) / 2, b = Math.max(4, (q.x.steps! / top) * hh), g = q.x.stepsGoal ? hh - (q.x.stepsGoal / top) * hh : null
              return <g key={q.d}><rect className="hs-bar" style={{ animationDelay: `${150 + i * 30}ms` }} x={x} y={hh - b} width={bw} height={b} rx={Math.min(9, b / 2)} fill="var(--wc-gn)" fillOpacity={q.x.stepsGoal && q.x.steps! >= q.x.stepsGoal ? 1 : 0.4}><title>{`${dayLong(q.d)} : ${fr(q.x.steps)} pas, objectif ${fr(q.x.stepsGoal)}`}</title></rect>{g != null && <line x1={x - 5} x2={x + bw + 5} y1={g} y2={g} stroke="var(--text)" strokeWidth="2" strokeLinecap="round" />}<text x={x + bw / 2} y={hh + 22} textAnchor="middle" fontSize="12" fill="var(--muted)">{q.d === today ? 'auj.' : JS[wd(q.d)]}</text></g> })
          }}</FitH></div>
        </section>
        <section className="hs-card pad">
          <CardHead t="Forme cardio" s="VO2max estimée par ta montre, surtout pendant tes marches." />
          {V.length > 1 && low && now ? <><div className="hs-row"><Big v={fr(now.v, 1)} l={`le ${dayMid(now.d)}`} /><Big v={fr(V[0].v, 1)} l={`le ${dayMid(V[0].d)}`} /><Big v={fr(low.v, 1)} l={`ton plus bas, en ${MOIS_L[Number(low.d.slice(5, 7)) - 1]}`} /></div>
            <div className="hs-grow"><FitH label="Évolution de la VO2max" min={180}>{(w, H) => {
              const hh = H - 28, lo = low.v - 0.7, hi = Math.max(...V.map((x) => x.v)) + 0.5, X = (i: number) => 34 + (i / (h.N - 1)) * (w - 42), Y = (v: number) => hh - ((v - lo) / (hi - lo)) * hh
              const ln = `M${X(V[0].i)} ${Y(V[0].v)}` + V.slice(1).map((x) => `H${X(x.i).toFixed(1)}V${Y(x.v).toFixed(1)}`).join('')
              return <>{Array.from({ length: Math.floor(hi) - Math.ceil(lo) + 1 }, (_, i) => Math.ceil(lo) + i).map((v) => <g key={v}><line x1="34" x2={w} y1={Y(v)} y2={Y(v)} stroke="var(--border)" /><text x="24" y={Y(v) + 4} textAnchor="end" fontSize="12" fill="var(--muted)">{v}</text></g>)}
                <path d={`${ln}V${hh}H${X(V[0].i)}Z`} fill="var(--c-rhr)" fillOpacity=".1" /><path className="drw" pathLength={1} d={ln} fill="none" stroke="var(--c-rhr)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" /><circle cx={X(now.i)} cy={Y(now.v)} r="5" fill="var(--c-rhr)" stroke="var(--surface)" strokeWidth="2" />
                {h.days.map((d, i) => (d.endsWith('-01') && Number(d.slice(5, 7)) % 2 === 0 && i < h.N - 15 ? <text key={d} x={X(i)} y={hh + 24} fontSize="12" fill="var(--muted)">{MOIS[Number(d.slice(5, 7)) - 1]}</text> : null))}</>
            }}</FitH></div></> : <span className="hint">Pas encore assez de mesures.</span>}
        </section>
        <section className="hs-card pad">
          <CardHead t="Répartition du stress" s={worst && worst.x.stressHighS ? `Le ${dayLong(worst.d)}, tu as passé ${hm(worst.x.stressHighS / 3600)} en stress élevé. À droite, la moyenne du jour.` : 'À droite, la moyenne du jour.'} x={<div className="hs-leg" style={dv('var(--c-str)')}>{STR.map(([k, o, l]) => <span key={k}><i className="bx" style={{ opacity: o }} />{l}</span>)}</div>} />
          <div className="hs-grow"><FitH label="Répartition du stress par jour" min={200}>{(w, H) => { const rh = Math.min(44, H / Math.max(T.length, 1)); return T.map((q, i) => {
            const tot = STR.reduce((t, [k]) => t + (q.x[k] ?? 0), 0) || 1; let x = 62
            return <g key={q.d}><text x="0" y={i * rh + rh / 2 + 1} fontSize="13" fill="var(--muted)">{JS[wd(q.d)]} {Number(q.d.slice(8))}</text><g className="hs-barx" style={{ animationDelay: `${150 + i * 40}ms` }}>{STR.map(([k, o, l]) => { const v = q.x[k] ?? 0, ww = (v / tot) * (w - 62 - 50), x0 = x; x += ww; return v > 0 ? <rect key={k} x={x0} y={i * rh + 2} width={Math.max(2, ww - 2)} height={rh - 11} rx="6" fill="var(--c-str)" fillOpacity={o}><title>{`${dayLong(q.d)}, stress ${l} : ${hm(v / 3600)}`}</title></rect> : null })}</g><text x={w} y={i * rh + rh / 2 + 1} textAnchor="end" fontSize="14" fontWeight="600" fill="var(--text)">{q.x.stressAvg}</text></g>
          }) }}</FitH></div>
        </section>
        <section className="hs-card pad">
          <CardHead t="Équilibre de tes efforts" s={lb ? effTxt : 'Les cibles arrivent avec la prochaine synchro.'} />
          <div className="hs-eff">{EFF.map((e) => { const ok = e.v >= e.a && e.v <= e.z; return <div key={e.n}><div className="t"><span>{e.n}</span><small>{e.s}</small><b>{fr(e.v)}</b><small>cible {fr(e.a)} à {fr(e.z)}</small></div><div className="tr"><i className="z" style={{ left: `${(e.a / mx) * 100}%`, width: `${((e.z - e.a) / mx) * 100}%` }} /><i className="m" style={{ left: `calc(${(e.v / mx) * 100}% - ${e.v === 0 ? 0 : 4}px)`, background: ok ? 'var(--wc-gn)' : 'var(--wc-am)' }} /></div></div> })}</div>
        </section>
      </div>
      <aside className="hs-side">
        <SideHead icon="bolt">Minutes intensives</SideHead>
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}><Big s={34} v={`${im} min`} l="sur 7 jours" /><span style={{ fontSize: 14, color: 'var(--muted)' }}>objectif {goal} min</span></div>
        <div className="hs-prog"><i style={{ width: `${Math.min(100, (im / goal) * 100)}%` }} /></div>
        <span className="hint">{im >= goal ? `Soit ${fr(im / goal, 1)} fois ton objectif. ` : `Encore ${goal - im} min pour l’atteindre. `}Les minutes soutenues comptent double.</span>
        <SideHead icon="walk" extra="7 jours">Tes journées</SideHead>
        <div>{([['Calories actives', fr(a7('activeKcal')), 'par jour'], ['Calories totales', fr(a7('totalKcal')), 'par jour'], ['Étages', fr(a7('floors')), 'par jour'], ['Temps assis ou allongé', a7('sedentaryS') == null ? '–' : hm(a7('sedentaryS')! / 3600), 'par jour'], ['Body Battery', `${fr(a7('bbLow'))} à ${fr(a7('bbHigh'))}`, 'bas et haut']]).map(([l, v, u]) => <div key={l} className="hs-kv l"><span>{l}</span><b>{v}<small>{u}</small></b></div>)}</div>
        <Weight config={config} />
      </aside>
    </div>
  )
}
const MOIS_L = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']

function Weight({ config }: { config: RepoConfig }) {
  const [w, setW] = useState<Awaited<ReturnType<typeof loadWeights>> | null>(null)
  const [open, setOpen] = useState(false), [kg, setKg] = useState(''), [day, setDay] = useState(isoDay(new Date())), [busy, setBusy] = useState(false), [err, setErr] = useState<string | null>(null)
  const inp = useRef<HTMLInputElement>(null)
  const load = useCallback(() => loadWeights(config).then(setW).catch((e) => setErr((e as Error).message)), [config])
  useEffect(() => { load() }, [load])
  useEffect(() => { if (open) inp.current?.focus() }, [open])
  const close = useCallback(() => setOpen(false), [])
  const all = w?.all ?? [], e = all[all.length - 1], f = all[0]
  const val = Number(kg.replace(',', '.')), ok = val >= 30 && val <= 250 && day <= isoDay(new Date())
  const save = async () => {
    if (!w || !ok) return
    setBusy(true); setErr(null)
    try { await writeJson(config, 'data/health/weight_manual.json', { ...w.manual, [day]: { kg: Math.round(val * 10) / 10 } }, w.sha, `santé: pesée du ${day}`); await load(); setKg(''); setOpen(false) } catch (x) { setErr((x as Error).message) }
    setBusy(false)
  }
  return <>
    <SideHead icon="chart">Poids</SideHead>
    {e ? <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}><Big s={34} v={`${fr(e.kg, 1)} kg`} l={`pesée du ${dayMid(e.d)}`} />{all.length > 1 && <Big v={`${e.kg - f.kg > 0 ? '+' : e.kg < f.kg ? '−' : ''}${fr(Math.abs(e.kg - f.kg), 1)} kg`} l={`depuis le ${dayMid(f.d)}`} />}</div> : <span className="hint">{w ? 'Aucune pesée enregistrée.' : 'Lecture des pesées…'}</span>}
    {all.length > 1 && <Fit h={70} label="Évolution du poids">{(q) => { const t = all.map((x) => Date.parse(x.d)), lo = Math.min(...all.map((x) => x.kg)) - 0.5, hi = Math.max(...all.map((x) => x.kg)) + 0.5, P = all.map((x, i) => [6 + ((t[i] - t[0]) / (t[t.length - 1] - t[0] || 1)) * (q - 12), 64 - ((x.kg - lo) / (hi - lo)) * 58]); return <><polyline className="drw" pathLength={1} points={P.map((x) => x.join(',')).join(' ')} fill="none" stroke="var(--c-bb)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />{P.map((x, i) => <circle key={i} cx={x[0]} cy={x[1]} r="4" fill="var(--c-bb)"><title>{`${dayLong(all[i].d)} : ${fr(all[i].kg, 1)} kg`}</title></circle>)}</> }}</Fit>}
    {all.length === 1 && <span className="hint">Il faut au moins deux pesées pour tracer une courbe.</span>}
    <button className="hs-add" onClick={() => setOpen(true)} disabled={!w}><Ic n="plus" s={18} />Ajouter une pesée</button>
    {err && !open && <span className="hint" style={{ color: 'var(--bad)' }}>{err}</span>}
    <Modal open={open} onClose={close} title="Ajouter une pesée" icon="plus" color="#5EEAD4">
      <MCard><form className="hs-wf" onSubmit={(x) => { x.preventDefault(); save() }}>
        <label>Poids en kg<input ref={inp} inputMode="decimal" value={kg} onChange={(x) => setKg(x.target.value.replace(/[^\d.,]/g, ''))} placeholder={e ? fr(e.kg, 1) : '80'} /></label>
        <label>Date<input type="date" value={day} max={isoDay(new Date())} onChange={(x) => setDay(x.target.value)} /></label>
        {err && <span className="hint" style={{ color: 'var(--bad)' }}>{err}</span>}
        <button className="hs-go" disabled={!ok || busy}>{busy ? 'Enregistrement…' : 'Enregistrer'}</button>
      </form></MCard>
    </Modal>
  </>
}
