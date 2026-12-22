import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { AdviceViz, DoctorSummary } from '../components/HealthViz'
import { Ic, Modal, type IconName } from '../components/ui'
import type { AppData } from '../lib/data'
import { readJson, readJsonWithSha, writeJson, type RepoConfig } from '../lib/github'
import { advise, buildHealth, DEFAULT_FOLLOW, FOLLOW_PATH, PERIODS, track, type Act, type Advice, type Fig, type Follow, type P } from '../lib/health'
import { applyLight } from '../lib/plans'
import { loadFeel, type Feel } from '../lib/sessions'
import { usePlan } from '../lib/usePlan'
import { ActivityView } from './HealthBody'
import { RecoveryView } from './HealthRecovery'
import { SleepView } from './HealthSleep'

const TABS = [{ k: 'conseils', l: 'Conseils' }, { k: 'recuperation', l: 'Récupération' }, { k: 'sommeil', l: 'Sommeil' }, { k: 'activite', l: 'Activité et corps' }] as const
const DOM: { l: string; icon: IconName; c: string }[] = [
  { l: 'État général', icon: 'heart', c: 'var(--c-rhr)' }, { l: 'Récupération', icon: 'battery', c: 'var(--c-hrv)' },
  { l: 'Sommeil', icon: 'moon', c: 'var(--c-slp)' }, { l: 'Activité', icon: 'walk', c: 'var(--c-rdy)' },
]
export const dv = (c: string, o: CSSProperties = {}) => ({ ['--d' as string]: c, ...o }) as CSSProperties

/** Sélecteur dont la pastille glisse d'un choix à l'autre. */
export function Slide<T extends string | number>({ items, value, onPick, label, className = '' }: { items: { k: T; l: string }[]; value: T; onPick: (k: T) => void; label: string; className?: string }) {
  const nav = useRef<HTMLDivElement>(null)
  const [pill, setPill] = useState<{ left: number; width: number } | null>(null)
  useLayoutEffect(() => {
    const place = () => { const a = nav.current?.querySelector<HTMLElement>('.on'); if (a) setPill({ left: a.offsetLeft, width: a.offsetWidth }) }
    place()
    document.fonts?.ready.then(place).catch(() => {})
    const ro = new ResizeObserver(place)
    nav.current?.querySelectorAll('button').forEach((a) => ro.observe(a))
    return () => ro.disconnect()
  }, [value])
  return (
    <div ref={nav} role="group" aria-label={label} className={`hs-slide ${className}`}>
      {pill && <span className="pill" style={pill} aria-hidden="true" />}
      {items.map((t) => <button key={t.k} className={t.k === value ? 'on' : ''} aria-pressed={t.k === value} onClick={() => onPick(t.k)}>{t.l}</button>)}
    </div>
  )
}
export const SideHead = ({ icon, children, extra }: { icon: IconName; children: ReactNode; extra?: ReactNode }) => <div className="hs-sdh"><Ic n={icon} s={16} /><span>{children}</span>{extra && <span className="x">{extra}</span>}</div>
export const Big = ({ v, u, l, s, c }: { v: ReactNode; u?: string; l: ReactNode; s?: number; c?: string }) => <span className="hs-big"><b style={{ fontSize: s, color: c }}>{v}{u && <small> {u}</small>}</b><small>{l}</small></span>
const FigV = ({ f }: { f: Fig }) => <Big v={f.v} u={f.u} l={<>{f.l}{f.d && <em className={`dl ${f.t}`}>{f.d}</em>}</>} />
/** « **gras** » dans les textes des conseils */
const Rich = ({ t }: { t: string }) => <>{t.split('**').map((x, i) => (i % 2 ? <b key={i}>{x}</b> : x))}</>

export function HealthPage({ config, data, sub }: { config: RepoConfig; data: AppData; sub?: string }) {
  const tab = TABS.find((t) => t.k === sub)?.k ?? 'conseils'
  const h = useMemo(() => buildHealth(data), [data])
  if (h.N < 14) return <div className="hs"><div className="hf-head"><h1>Santé</h1></div><div className="empty">Il faut au moins deux semaines de mesures pour cette page. Lance une synchro, elle va les récupérer.</div></div>
  return (
    <div className="hs">
      <div className="hf-head" style={{ alignItems: 'center', gap: 28 }}>
        <h1 className="hf-rise">Santé</h1>
        <Slide items={TABS.map((t) => ({ k: t.k, l: t.l }))} value={tab} onPick={(k) => { window.location.hash = `sante/${k}` }} label="Vues de la page Santé" className="hs-top" />
      </div>
      <div key={tab} className="hs-view bib-tabc">
        {tab === 'conseils' && <AdviceView config={config} data={data} h={h} />}
        {tab === 'recuperation' && <RecoveryView data={data} h={h} />}
        {tab === 'sommeil' && <SleepView data={data} h={h} />}
        {tab === 'activite' && <ActivityView config={config} data={data} h={h} />}
      </div>
    </div>
  )
}

function AdviceView({ config, data, h }: { config: RepoConfig; data: AppData; h: ReturnType<typeof buildHealth> }) {
  const plan = usePlan(config, data)
  const [n, setN] = useState<P>(7)
  const [feel, setFeel] = useState<Record<string, Feel>>({})
  const [fol, setFol] = useState<Follow>(DEFAULT_FOLLOW)
  const sha = useRef<string | null>(null)
  const [doc, setDoc] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => { loadFeel(config).then((r) => setFeel(r.data)).catch(() => {}) }, [config])
  useEffect(() => { readJsonWithSha<Follow>(config, FOLLOW_PATH, DEFAULT_FOLLOW).then((r) => { setFol(r.data); sha.current = r.sha }).catch(() => {}) }, [config])
  const rep = useMemo(() => advise(h, n, { data, feel, plan: plan.all, planT: plan.plan }), [h, n, data, feel, plan.all, plan.plan])
  const queue = useRef(Promise.resolve())
  const toggle = useCallback((id: string) => {
    const prev = fol, next = { ids: fol.ids.includes(id) ? fol.ids.filter((x) => x !== id) : [...fol.ids, id] }
    setFol(next); setErr(null)
    // une écriture à la fois : chaque enregistrement a besoin du sha du précédent
    queue.current = queue.current.then(async () => { sha.current = await writeJson(config, FOLLOW_PATH, next, sha.current, `santé: conseils suivis (${next.ids.join(', ') || 'aucun'})`) })
      .catch((e) => { setFol(prev); setErr((e as Error).message) })
  }, [config, fol])
  const run = (a: Act) => {
    if (!a) return
    if (a.k === 'follow') toggle(a.id)
    if (a.k === 'summary') setDoc(true)
    if (a.k === 'light') plan.persist(applyLight(plan.st, a.list), `plan: ${a.list.length > 1 ? 'semaine allégée' : `${a.list[0].t.title} allégée`} (conseil santé)`, `${a.list.length > 1 ? 'Séances allégées' : 'Séance allégée'}, la montre suit à la prochaine synchro.`)
  }
  const tracks = fol.ids.map((id) => track(id, h, data, feel)).filter((x) => x != null)
  const C = 2 * Math.PI * 44
  const curve = (n === 7 ? h.db.hrv.v : h.db.hrv.a).slice(-n).map((v, i) => [i, v] as const).filter((x): x is readonly [number, number] => x[1] != null)
  const lo = Math.min(...curve.map((x) => x[1])), hi = Math.max(...curve.map((x) => x[1]))
  const pts = curve.map(([i, v]) => [8 + (i / (n - 1)) * 330, 62 - ((v - lo) / (hi - lo || 1)) * 48])
  const line = pts.map((x) => x.map((y) => y.toFixed(1)).join(',')).join(' ')
  const msg = err ? { t: err, err: true } : plan.msg
  return (
    <div className="hs-cols">
      <div className="hs-adv">
        <section className="hs-hero">
          <div key={n} className="in">
            <svg width="112" height="112" viewBox="0 0 112 112" role="img" aria-label={`Forme moyenne ${Math.round(rep.form ?? 0)} sur 100`}>
              <circle cx="56" cy="56" r="44" fill="none" stroke="#fff" strokeOpacity=".22" strokeWidth="10" />
              {rep.form != null && <circle className="ring" cx="56" cy="56" r="44" fill="none" stroke="#fff" strokeWidth="10" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - rep.form / 100)} transform="rotate(-90 56 56)" />}
              <text x="56" y="60" textAnchor="middle" fontSize="30" fontWeight="600" fill="#fff">{rep.form == null ? '–' : Math.round(rep.form)}</text><text x="56" y="76" textAnchor="middle" fontSize="12" fill="#fff">forme</text>
            </svg>
            <div className="tx"><h2>{rep.title}</h2><p>{rep.sub}</p></div>
          </div>
          <div className="rt">
            <Slide items={PERIODS.map((p) => ({ k: p.n, l: p.l }))} value={n} onPick={setN} label="Période du bilan" className="hp" />
            {pts.length > 1 && <svg key={n} width="346" height="82" viewBox="0 0 346 82" aria-hidden="true"><text x="8" y={Math.max(10, pts[0][1] - 10)} fontSize="12" fontWeight="600" fill="#fff">ta HRV</text><polygon points={`8,82 ${line} ${pts[pts.length - 1][0]},82`} fill="#fff" fillOpacity=".1" /><polyline className="drw" pathLength={1} points={line} fill="none" stroke="#fff" strokeOpacity=".8" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" /><circle cx={pts[pts.length - 1][0]} cy={pts[pts.length - 1][1]} r="6" fill="#fff" /></svg>}
          </div>
        </section>
        {rep.cards.map((c, i) => <AdviceCard key={`${n}-${i}`} c={c} i={i} h={h} data={data} followed={c.act?.k === 'follow' && fol.ids.includes(c.act.id)} onAct={() => run(c.act)} wait={!plan.loaded && i === 1} />)}
      </div>
      <aside className="hs-side">
        <SideHead icon="list">Conseils que tu suis</SideHead>
        <span className="hint">{tracks.length ? 'L’app compte toute seule, à partir de ta montre.' : 'Touche « Suivre » sur un conseil : l’app compte ensuite toute seule, à partir de ta montre.'}</span>
        <div className="hs-tracks">{tracks.map((t) => (
          <div key={t.id} className="hs-obj" style={dv(DOM[t.dom].c)}>
            <div className="top"><span className="tile sm"><Ic n={DOM[t.dom].icon} s={17} c="var(--d)" /></span><span className="l">{t.l}</span>
              <button className="rm" aria-label={`Ne plus suivre : ${t.l}`} title="Ne plus suivre" onClick={() => toggle(t.id)}><Ic n="close" s={13} /></button>
              <b>{t.v.filter(Boolean).length}<small> sur {t.v.length}</small></b></div>
            <div className="hs-seg">{t.v.map((ok, i) => <i key={i} className={ok ? 'y' : ''} />)}</div>
          </div>
        ))}</div>
        <div className="hs-alert"><span><Ic n="warn" s={18} c="var(--wc-am)" />Quand ne pas attendre</span>Douleur dans la poitrine, malaise ou essoufflement inhabituel : arrête l’effort et appelle le 15.</div>
        <SideHead icon="info">D’où viennent ces conseils</SideHead>
        <span className="ax">De règles fixes appliquées à tes mesures, comparées à ta propre normale. Pour les repères généraux : OMS pour l’activité, AASM pour le sommeil.</span>
        <span className="hint">Ils t’aident à doser, ils ne remplacent pas un avis médical.</span>
      </aside>
      {msg && <div className={`hs-toast${msg.err ? ' err' : ''}`} role="status">{msg.t}</div>}
      <Modal open={doc} onClose={() => setDoc(false)} title="Résumé pour ton médecin" icon="heart" color="#F87171" wide head className="hs-docm">
        <DoctorSummary h={h} data={data} />
        <div style={{ display: 'flex', justifyContent: 'flex-end' }} className="noprint"><button className="hs-go" onClick={() => window.print()}>Imprimer ou enregistrer en PDF</button></div>
      </Modal>
    </div>
  )
}

function AdviceCard({ c, i, h, data, followed, onAct, wait }: { c: Advice; i: number; h: ReturnType<typeof buildHealth>; data: AppData; followed: boolean; onAct: () => void; wait: boolean }) {
  const [why, setWhy] = useState(false)
  const label = c.act?.k === 'follow' ? (followed ? '✓ Suivi' : 'Suivre') : c.act?.k === 'light' || c.act?.k === 'link' ? c.act.label : 'Préparer un résumé'
  return (
    <section className="hs-card hs-ad" style={dv(DOM[i].c, { animationDelay: `${i * 55}ms` })}>
      <div className="hd"><span className="tile"><Ic n={DOM[i].icon} s={21} c="var(--d)" /></span><span className="dom">{DOM[i].l}</span><span className={`st ${c.tone}`}>{c.state}</span></div>
      <div className="bd">
        <div className="lf">
          {wait ? <div className="muted small">Lecture de ton plan…</div> : (
            <div key={c.title} className={`flip${why ? ' on' : ''}`}>
              <div className="a" aria-hidden={why}><h3>{c.title}</h3><p className="ax"><Rich t={c.text} /></p></div>
              <div className="b" aria-hidden={!why}><h3>Pourquoi ce conseil</h3><p className="ax">{c.why}</p></div>
            </div>
          )}
          {!wait && <div className="btns">
            {c.act?.k === 'link' ? <a className="hs-go" href={c.act.href}>{label}</a> : <button className={`hs-go${followed ? ' ok' : ''}`} aria-pressed={c.act?.k === 'follow' ? followed : undefined} onClick={onAct}>{label}</button>}
            <button className="hs-why" onClick={() => setWhy(!why)} aria-expanded={why}>{why ? 'Revenir au conseil' : 'Pourquoi ?'}</button>
          </div>}
        </div>
        <div className="pan"><div className="fg">{c.figs.map((f) => <FigV key={f.l} f={f} />)}</div><AdviceViz v={c.viz} h={h} data={data} /></div>
      </div>
    </section>
  )
}

/** Pesées : celles de Garmin et celles saisies dans l'app. */
export async function loadWeights(c: RepoConfig) {
  const [g, m] = await Promise.all([readJson<Record<string, { kg: number }>>(c, 'data/health/weight.json', {}), readJsonWithSha<Record<string, { kg: number }>>(c, 'data/health/weight_manual.json', {})])
  return { all: Object.entries({ ...g, ...m.data }).map(([d, x]) => ({ d, kg: x.kg })).sort((a, b) => a.d.localeCompare(b.d)), manual: m.data, sha: m.sha }
}
