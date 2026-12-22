import { useState, type CSSProperties, type ReactNode } from 'react'
import { useSize } from '../components/ui'
import { Fit } from '../components/HealthViz'
import type { AppData, HealthDay } from '../lib/data'
import { avgF, bedMin, clock, dayLong, hm, JOURS, JS, mean, MOIS, nights, rechargeBySleep, sleepByEvening, wd, type Health } from '../lib/health'
import { Big, SideHead, Slide } from './Health'

type Mode = 'score' | 'dur' | 'bb'
const MODES: Record<Mode, { l: string; f: keyof HealthDay; m: number; lo: number; hi: number; t: [string, string] }> = {
  score: { l: 'Score', f: 'sleepScore', m: 1, lo: 50, hi: 95, t: ['50', '95'] },
  dur: { l: 'Durée', f: 'sleepS', m: 1 / 3600, lo: 5, hi: 9, t: ['5 h', '9 h'] },
  bb: { l: 'Recharge', f: 'bbChange', m: 1, lo: 20, hi: 80, t: ['20', '80 pts'] },
}
export const CardHead = ({ t, s, x }: { t: string; s: string; x?: ReactNode }) => <div className="hs-ch"><div><h3>{t}</h3><span>{s}</span></div>{x}</div>

function VBars({ rows, top, fmt, hot, label }: { rows: { l: string; v: number; s?: string }[]; top: number; fmt: (v: number) => string; hot?: number; label: string }) {
  return <div className="hs-grow"><FitH min={220} label={label}>{(w, H) => {
    const h = H - 46, st = w / rows.length, bw = Math.min(84, st * 0.62)
    return rows.map((r, i) => {
      const q = (r.v / top) * (h - 34), x = i * st + (st - bw) / 2, on = hot == null || i === hot
      return <g key={r.l}><rect className="hs-bar" style={{ animationDelay: `${150 + i * 60}ms` }} x={x} y={h - q} width={bw} height={Math.max(0, q)} rx="10" fill="var(--c-slp)" fillOpacity={on ? 1 : 0.4} /><text x={x + bw / 2} y={h - q - 10} textAnchor="middle" fontSize={rows.length < 5 ? 17 : 13} fontWeight="600" fill="var(--text)">{fmt(r.v)}</text><text x={x + bw / 2} y={h + 22} textAnchor="middle" fontSize="13" fill={on ? 'var(--text)' : 'var(--muted)'}>{r.l}</text>{r.s && <text x={x + bw / 2} y={h + 40} textAnchor="middle" fontSize="12" fill="var(--muted)">{r.s}</text>}</g>
    })
  }}</FitH></div>
}
/** Comme Fit, mais prend aussi la hauteur disponible. */
export function FitH({ label, children, min = 160 }: { label: string; min?: number; children: (w: number, h: number) => ReactNode }) {
  const [ref, { w, h }] = useSize<HTMLDivElement>()
  return <div ref={ref} style={{ height: '100%', minHeight: min, minWidth: 0, overflow: 'hidden' }}>{w > 0 && h > 0 && <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={label} style={{ display: 'block', overflow: 'visible' }}>{children(w, h)}</svg>}</div>
}

export function SleepView({ h }: { data: AppData; h: Health }) {
  const [mode, setMode] = useState<Mode>('score')
  const M = MODES[mode], off = wd(h.days[0]), weeks = Math.ceil((h.N + off) / 7)
  const g = rechargeBySleep(h), gain = Math.round(g.long.v) - Math.round(g.short.v)
  const N28 = nights(h, 28), N8 = N28.slice(-9), beds = N28.map((x) => bedMin(x.a)), ups = N28.map((x) => bedMin(x.b))
  const ev = sleepByEvening(h), lo = ev.indexOf(Math.min(...ev))
  const mn = Math.min(...N8.map((x) => bedMin(x.a))) - 20, mx = Math.max(...N8.map((x) => bedMin(x.b))) + 20
  const rows = ([['Durée', 'sleepS', 1 / 60, (v: number) => hm(v / 60), 'min'], ['Profond', 'deepS', 1 / 60, (v: number) => hm(v / 60), 'min'], ['Paradoxal', 'remS', 1 / 60, (v: number) => hm(v / 60), 'min'], ['Score', 'sleepScore', 1, (v: number) => String(Math.round(v)), 'pts'], ['Recharge', 'bbChange', 1, (v: number) => `+${Math.round(v)}`, 'pts']] as const)
    .map(([l, f, m, fm, u]) => { const a = avgF(h, f, 28, 0, 0, m), b = avgF(h, f, 28, 28, 0, m), d = a == null || b == null ? null : Math.round(a) - Math.round(b); return { l, v: a == null ? '–' : fm(a), d: d == null ? '' : d === 0 ? 'stable' : `${d > 0 ? '+' : '−'}${Math.abs(d)} ${u}` } })
  const m28 = h.days.map((d, i) => ({ d, s: h.H[i].sleepS })).slice(-28)
  const best = h.days.map((d, i) => ({ d, x: h.H[i] })).filter((x) => x.x.sleepScore).sort((a, b) => b.x.sleepScore! - a.x.sleepScore!).slice(0, 3)
  return (
    <div className="hs-cols">
      <div className="hs-slp">
        <section className="hs-card pad hs-heatc">
          <CardHead t="Toutes tes nuits" s={`${h.days.filter((_, i) => h.H[i].sleepS).length} nuits depuis le ${dayLong(h.days[0]).replace(/^\S+ /, '')}. Une colonne par semaine, plus c’est vif, meilleure est la nuit.`} x={<div style={{ display: 'flex', alignItems: 'center', gap: 16 }}><div className="hs-scale">{M.t[0]}{[0.1, 0.32, 0.55, 0.78, 1].map((o) => <i key={o} style={{ opacity: o }} />)}{M.t[1]}</div><Slide items={(Object.keys(MODES) as Mode[]).map((k) => ({ k, l: MODES[k].l }))} value={mode} onPick={setMode} label="Mesure affichée" className="in" /></div>} />
          <Fit h={248} label="Toutes tes nuits, une colonne par semaine">{(w) => {
            const st = (w - 40) / Math.max(weeks, 20), sz = Math.min(st - 4, 40), rh = 32
            return <>{[0, 2, 4, 6].map((i) => <text key={i} x="0" y={24 + i * rh + 19} fontSize="12" fill="var(--muted)">{JS[i]}</text>)}
              {h.days.map((d, i) => {
                const x = 40 + Math.floor((i + off) / 7) * st, H = h.H[i], v = H[M.f], o = typeof v !== 'number' ? 0.06 : 0.1 + 0.9 * Math.max(0, Math.min(1, (v * M.m - M.lo) / (M.hi - M.lo)))
                return <g key={d}>{Number(d.slice(8)) <= 7 && (i < 7 ? i === 0 : wd(d) === 0) && <text x={x} y="12" fontSize="12" fill="var(--muted)">{MOIS[Number(d.slice(5, 7)) - 1]}</text>}
                  <rect className="hs-hc" style={{ fillOpacity: o }} x={x} y={24 + wd(d) * rh} width={sz} height={rh - 4} rx="7"><title>{`${dayLong(d)} : ${H.sleepS ? hm(H.sleepS / 3600) : 'pas de mesure'}${H.sleepScore ? `, score ${H.sleepScore}` : ''}${H.bbChange != null ? `, recharge ${H.bbChange} pts` : ''}`}</title></rect></g>
              })}</>
          }}</Fit>
        </section>
        <section className="hs-card pad"><CardHead t={gain >= 5 ? 'Dormir plus te recharge mieux' : 'Recharge selon la durée'} s={gain >= 5 ? `Au-delà de 7 h 30, tu regagnes en moyenne ${gain} points de Body Battery de plus que sous 6 h 30.` : 'Points de Body Battery regagnés en moyenne selon la durée de la nuit.'} />
          <VBars label="Recharge selon la durée de la nuit" top={Math.max(g.short.v, g.mid.v, g.long.v) * 1.08 || 1} fmt={(v) => `+${Math.round(v)}`} rows={[{ l: 'moins de 6 h 30', v: g.short.v, s: `${g.short.n} nuits` }, { l: '6 h 30 à 7 h 30', v: g.mid.v, s: `${g.mid.n} nuits` }, { l: 'plus de 7 h 30', v: g.long.v, s: `${g.long.n} nuits` }]} /></section>
        <section className="hs-card pad"><CardHead t="Tes heures de sommeil" s="Garder un coucher régulier aide à mieux dormir. Moyennes sur 4 semaines." />
          {N8.length > 1 ? <><div style={{ display: 'flex', gap: 28 }}><Big s={22} v={clock(mean(beds)!)} l="coucher moyen" /><Big s={22} v={clock(mean(ups)!)} l="lever moyen" /><Big s={22} v={hm((Math.max(...beds) - Math.min(...beds)) / 60)} l="d’écart au coucher" /></div>
            <div className="hs-grow"><FitH label="Heures de coucher et de lever" min={260}>{(w, H) => {
              const ox = 62, X = (q: number) => ox + ((q - mn) / (mx - mn)) * (w - ox), rh = Math.min(38, (H - 20) / N8.length)
              return <>{[[360, 'minuit'], [540, '3 h'], [720, '6 h']].filter(([q]) => (q as number) > mn && (q as number) < mx).map(([q, l]) => <g key={l}><line x1={X(q as number)} x2={X(q as number)} y1="18" y2={20 + rh * N8.length} stroke="var(--border)" /><text x={X(q as number)} y="10" textAnchor="middle" fontSize="12" fill="var(--muted)">{l}</text></g>)}
                {N8.map((x, i) => { const y = 22 + i * rh, bh = rh - 8, a = X(bedMin(x.a)), b = X(bedMin(x.b)); return <g key={x.d}><text x="0" y={y + bh / 2 + 4} fontSize="13" fill="var(--muted)">{JS[wd(x.d)]} {Number(x.d.slice(8))}</text><rect className="hs-barx" style={{ animationDelay: `${150 + i * 40}ms` }} x={a} y={y} width={Math.max(10, b - a)} height={bh} rx="9" fill="var(--c-slp)" fillOpacity=".85" />{b - a > 110 && <><text x={a + 10} y={y + bh / 2 + 4} fontSize="12" fontWeight="600" fill="var(--onb)">{x.a}</text><text x={b - 10} y={y + bh / 2 + 4} textAnchor="end" fontSize="12" fontWeight="600" fill="var(--onb)">{x.b}</text></>}</g> })}</>
            }}</FitH></div></> : <span className="hint">Les heures de coucher arrivent avec la prochaine synchro.</span>}</section>
        <section className="hs-card pad"><CardHead t={`Ta nuit la plus courte : ${JOURS[lo]} soir`} s={`Durée moyenne selon le soir du coucher, sur 3 mois : ${hm(ev[lo])} le ${JOURS[lo]}.`} />
          <VBars label="Durée moyenne selon le soir du coucher" top={Math.max(...ev) * 1.12} hot={lo} fmt={(v) => hm(v).replace(' h ', 'h')} rows={ev.map((v, i) => ({ l: JS[i], v }))} /></section>
      </div>
      <aside className="hs-side">
        <SideHead icon="swap">Ce mois-ci</SideHead>
        <span className="hint">Moyennes des 4 dernières semaines, avec l’écart par rapport aux 4 précédentes.</span>
        <div>{rows.map((r) => <div key={r.l} className="hs-kv l"><span>{r.l}</span><b>{r.v}<small>{r.d}</small></b></div>)}</div>
        <SideHead icon="moon">Nuits de 7 heures ou plus</SideHead>
        <Big s={34} v={`${m28.filter((x) => (x.s ?? 0) >= 25200).length} sur ${m28.filter((x) => x.s).length}`} l="sur 4 semaines" />
        <div className="hs-dots">{m28.map((x, i) => <i key={x.d} className={(x.s ?? 0) >= 25200 ? 'y' : ''} style={{ animationDelay: `${i * 14}ms` } as CSSProperties} title={`${dayLong(x.d)} : ${x.s ? hm(x.s / 3600) : 'pas de mesure'}`} />)}</div>
        <SideHead icon="star">Tes meilleures nuits</SideHead>
        <div>{best.map((x) => <div key={x.d} className="hs-kv l"><span>{dayLong(x.d)}</span><b>{x.x.sleepScore}<small>{x.x.sleepS ? hm(x.x.sleepS / 3600) : ''}</small></b></div>)}</div>
      </aside>
    </div>
  )
}
