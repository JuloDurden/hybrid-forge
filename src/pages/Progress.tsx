import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { BandPic, BandSet, Bar } from '../components/Bands'
import { Mannequin } from '../components/Mannequin'
import { cls } from '../components/stage'
import { Ic, NotchCard, useSize } from '../components/ui'
import CUES from '../data/cues.json'
import { parseDay, type AppData } from '../lib/data'
import type { RepoConfig } from '../lib/github'
import { BANDS, BAND_STEPS, bandOf, bandSet, bandTxt, FAMILIES, famOf, goalTxt, levelOf, nextBand, type Family } from '../lib/ladder'
import { tries } from '../lib/progress'
import { usePlan, type PlanCtx } from '../lib/usePlan'
import { WMOVES } from '../lib/wod'

/** Bibliothèque > Progressions : où tu en es dans chaque famille de mouvements, et la marche suivante. */

const fr = (d: string) => parseDay(d).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric' })
export function ProgressTab({ config, data, fam }: { config: RepoConfig; data: AppData; fam?: string }) {
  const ctx = usePlan(config, data), f = FAMILIES.find((x) => x.id === fam)
  return <>{ctx.msg && <div className={`notice ${ctx.msg.err ? 'err' : ''}`}>{ctx.msg.t}</div>}{f ? <FamilyPage key={f.id} f={f} ctx={ctx} /> : <Overview ctx={ctx} />}</>
}

function Rungs({ n, i, c }: { n: number; i: number; c: string }) {
  return <div className="pg-ld" role="img" aria-label={i < 0 ? `${n} paliers` : `Palier ${i + 1} sur ${n}`}>{Array.from({ length: n }, (_, k) => n - 1 - k).map((k) => <i key={k} className={cls(k < i && 'a', k === i && 'b')} style={k <= i ? { background: c } : undefined} />)}</div>
}
const Sug = ({ ctx }: { ctx: PlanCtx }) => { const a = ctx.props.find((p) => p.kind === 'level'); return a ? (
  <section className="pg-sg"><div><b>{a.title}</b><span>{a.why} {a.change}</span></div><button className="hf-btn or" onClick={() => ctx.decide(a, true)}>Essayer</button><button className="hf-btn" onClick={() => ctx.decide(a, false)}>Rester</button></section>) : null }

function Overview({ ctx }: { ctx: PlanCtx }) {
  const T = FAMILIES[0], P = FAMILIES[1], rest = FAMILIES.slice(2), ti = levelOf(ctx.st, T), kg = bandOf(ctx.st), banded = T.levels[ti]?.key === 'banded-pull-up'
  // une petite carte s'anime à la fois, à tour de rôle
  const [turn, setTurn] = useState(0), [hov, setHov] = useState<string | null>(null)
  useEffect(() => { const t = window.setInterval(() => setTurn((n) => (n + 1) % rest.length), 5000); return () => clearInterval(t) }, [rest.length])
  const [hr, { h: hh }] = useSize<HTMLDivElement>()
  const nx = ctx.all.find((x) => !x.activity && x.date >= ctx.today && x.t.wod?.moves?.some((m) => famOf(m.key) === T && m.key === T.levels[ti]?.key)), nm = nx?.t.wod?.moves?.find((m) => m.key === T.levels[ti]?.key)
  const left = BAND_STEPS.length - BAND_STEPS.findIndex((s) => s.kg === kg), pi = levelOf(ctx.st, P)
  return (
    <div className="pg">
      <Sug ctx={ctx} />
      <div className="pg-bt">
        <section className="pg-hero hf-card" ref={hr}>
          <div className="pg-glow" />
          {banded && hh > 0 && <><div className="pg-hbar"><Bar h={hh * 0.98} /></div><div className="pg-hb"><BandSet set={bandSet(kg)} h={hh * 0.98} free /></div></>}
          <Mannequin k={T.levels[ti].key} play className="pg-hm" />
          <div className="pg-hx"><small className="pg-or">Ton prochain cap</small><h2>{ti >= 4 ? T.levels[Math.min(ti + 1, T.levels.length - 1)].name : 'Première traction stricte'}</h2>
            {banded ? <><p className="pg-xx">{kg}<span>kg d’aide</span></p><div className="pg-lg">{bandSet(kg).map((k) => <span key={k}><i style={{ background: BANDS[k].c, width: 8 + k / 2.4 }} />{k}</span>)}</div><p className="pg-sm">{left > 1 ? `Encore ${left} étapes, puis plus d’élastique.` : 'Dernière étape avant de lâcher les élastiques.'}</p></> : <p className="pg-sm">Ton palier : {T.levels[ti].name}, {goalTxt(T.levels[ti])}.</p>}
            <div className="pg-ct"><a className="mb-cta" href="#bibliotheque/progressions/traction">Voir les étapes</a>{nx && nm && <span>{fr(nx.date)} : {nm.sets ? `${nm.sets} × ` : ''}{nm.reps} reps</span>}</div></div>
        </section>
        <div className="pg-org"><NotchCard notch="tr" bg="linear-gradient(160deg,#FF8B2B,#ED4F01 58%,#B33A00)" knob={{ label: 'Pompe', color: '#fff', href: '#bibliotheque/progressions/pompe' }} inner={{ padding: 0 }}>
          <div className="pg-in li"><div className="pg-tx"><b>{P.name}</b><span>{P.levels[pi].name}</span></div><Mannequin k={P.levels[pi].key} play className="pg-om" />
            <div className="pg-sp">{P.levels.map((l, i) => <i key={l.key} className={cls(i <= pi && 'w')} style={{ height: `${26 + i * 12}%` }} />)}</div>
            <div className="pg-nt"><small>Ensuite</small>{P.levels[pi + 1]?.name ?? 'Tout en haut'}</div></div>
        </NotchCard></div>
        {rest.map((f, k) => { const i = levelOf(ctx.st, f), cur = f.levels[Math.max(0, i)]; return (
          <div key={f.id} className="pg-c" onPointerEnter={() => setHov(f.id)} onPointerLeave={() => setHov(null)}><NotchCard notch="tr" knob={{ label: f.name, color: f.color, href: `#bibliotheque/progressions/${f.id}` }} inner={{ padding: 0 }}>
            <a className="pg-in" href={`#bibliotheque/progressions/${f.id}`}><div className="pg-tx"><b>{f.name}</b><span>{cur.name}</span></div><Mannequin k={cur.key} play={hov ? hov === f.id : turn === k} className={cls('pg-m', i < 0 && 'dim')} /><Rungs n={f.levels.length} i={i} c={f.color} />
              <div className="pg-nt"><small>{i < 0 ? 'Nouveau' : 'Ensuite'}</small>{i < 0 ? 'À essayer' : f.levels[i + 1]?.name ?? 'Tout en haut'}</div></a>
          </NotchCard></div>) })}
      </div>
    </div>
  )
}

function FamilyPage({ f, ctx }: { f: Family; ctx: PlanCtx }) {
  const cur = levelOf(ctx.st, f), [sel, setSel] = useState(Math.max(0, cur)), L = f.levels[sel], lv = f.levels[cur]
  const first = useRef(true), box = useRef<HTMLDivElement>(null)
  useEffect(() => { if (ctx.loaded && first.current) { first.current = false; setSel(Math.max(0, cur)) } }, [ctx.loaded, cur])
  useEffect(() => { const b = box.current, s = b?.children[sel] as HTMLElement | undefined; if (b && s && b.scrollWidth > b.clientWidth) b.scrollTo({ left: s.offsetLeft - b.clientWidth / 2 + s.offsetWidth / 2, behavior: 'smooth' }) }, [sel])
  const T = useMemo(() => tries(f, ctx.st, ctx.all, ctx.feel, ctx.setsOf, ctx.quickSets), [f, ctx.st, ctx.all, ctx.feel, ctx.setsOf, ctx.quickSets]), last = T.at(-1)
  const run = T.length - 1 - T.findLastIndex((t) => !t.held), n = f.levels.length
  const cues = (CUES as Record<string, string[]>)[L.key] ?? WMOVES[L.key]?.how ?? []
  const nx = f.levels[cur + 1]
  return (
    <div className="pg">
      <Sug ctx={ctx} />
      <section className="pg-st" style={{ '--n': n } as CSSProperties}>
        <div className="pg-sh"><a className="pg-bk" href="#bibliotheque/progressions" aria-label="Toutes les progressions"><Ic n="left" s={18} w={2.4} /></a><small className="pg-or">{f.name}</small>
          <h2>{lv ? <>Ton palier : {lv.name.toLowerCase()}.<br />{nx ? `Prochaine marche : ${nx.name.toLowerCase()}.` : 'Tu es tout en haut.'}</> : <>Pas encore essayé.<br />Première marche : {f.levels[0].name.toLowerCase()}.</>}</h2>
          <p className="pg-sm">{lv ? `Pour monter : ${goalTxt(lv)}, deux séances de suite.${last ? ` La dernière fois, ${last.reps.join(', ')}${last.held ? ` : objectif tenu, ${Math.min(run, 2)} sur 2.` : '.'}` : ''}` : `Essaie ${goalTxt(f.levels[0])}, puis choisis ton palier.`}</p></div>
        <div className="pg-ss" ref={box}>{f.levels.map((l, i) => (
          <button key={l.key} className={cls('pg-s', i < cur ? 'dn' : i === cur ? 'cu' : i === cur + 1 ? 'nx' : 'lo', i === sel && 'on')} style={{ '--i': i } as CSSProperties} aria-pressed={i === sel} onClick={() => setSel(i)}>
            <Mannequin k={l.key} play={i === sel} className="pg-sm2" /><span className="blk"><u>{i + 1}</u><b>{l.name}</b><small>{goalTxt(l)}</small></span></button>))}</div>
      </section>
      <section className="pg-dt" key={L.key}><Mannequin k={L.key} play className="pg-dm" /><div><small className="pg-or">Palier {sel + 1} sur {n}</small><h3>{WMOVES[L.key]?.fr ?? L.name}</h3><ol>{cues.map((c, i) => <li key={c}><i>{i + 1}</i>{c}</li>)}</ol>
        <div className="pg-ct">{sel === cur ? <span className="pg-ok"><Ic n="check" s={16} w={3} />C’est ton palier</span> : <button className="mb-cta" onClick={() => ctx.setLevel(f, sel)}>C’est mon palier</button>}{f.auto && <span>Ton plan se cale dessus.</span>}</div></div></section>
      {f.id === 'traction' && <Wall ctx={ctx} />}
    </div>
  )
}

const BW: Record<number, number> = { 10: 40, 15: 45, 20: 53, 30: 68, 40: 84 }
function Wall({ ctx }: { ctx: PlanCtx }) {
  const kg = bandOf(ctx.st), at = BAND_STEPS.findIndex((s) => s.kg === kg), [sel, setSel] = useState(kg), H = 300
  useEffect(() => setSel(kg), [kg])
  return (
    <section className="pg-wl">
      <div className="pg-wh"><div><small className="pg-or">Traction élastique</small><h2>Lâche les élastiques, un par un</h2></div><div className="pg-lg">{[10, 15, 20, 30, 40].map((k) => <span key={k}><i style={{ background: BANDS[k].c, width: 8 + k / 2.4 }} />{k} kg</span>)}</div></div>
      <div className="pg-wx"><div className="pg-wc" style={{ gridTemplateColumns: `${BAND_STEPS.map((s) => `minmax(${Math.max(74, 12 + s.set.reduce((t, k) => t + BW[k], 0) * (H / 465))}px, ${s.set.length > 2 ? 1.5 : s.set.length > 1 ? 1.1 : 0.9}fr)`).join(' ')} minmax(116px,1.3fr)` }}><Bar h={H} />
        {BAND_STEPS.map((s, i) => <div key={s.kg} className={cls('pg-co', i < at && 'dn', i === at && 'cu', s.kg === sel && 'on')}><BandSet set={s.set} h={H} free /><button onClick={() => setSel(s.kg)} aria-pressed={s.kg === sel}><b>{s.kg}</b><small>{i < at ? 'validé' : i === at ? 'ton étape' : s.set.join(' + ')}</small></button></div>)}
        <div className="pg-co fin"><Mannequin k="pull-up" play className="pg-fm" /><button onClick={() => {}} tabIndex={-1}><b>0</b><small>stricte</small></button></div></div></div>
      <div className="pg-wf"><BandPic kg={sel} s={1.15} /><span>{sel} kg d’aide : {bandTxt(sel)}</span>{sel === kg ? <span className="pg-ok"><Ic n="check" s={16} w={3} />{nextBand(kg) ? `Ensuite, ${nextBand(kg)} kg` : 'Ensuite, sans élastique'}</span> : <button className="hf-btn or" onClick={() => ctx.setBand(sel)}>Passer à {sel} kg</button>}<small>Passe la souris sur un élastique, ou tire dessus.</small></div>
    </section>
  )
}
