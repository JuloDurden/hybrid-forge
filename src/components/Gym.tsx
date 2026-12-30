import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as PE, type ReactNode, type RefObject } from 'react'
import { BLACK, DBS, DISC, DISCS, KBS, loadsFor, lookOf, mountText, nearest, newSet, SLEEVE, type DiscSet, type Inv, type LoadKind, type Look, type Mount, type Piece } from '../lib/loads'
import { calm, GEAR, type Gear } from '../lib/prefs'
import type { Engine, Item, SceneCfg } from '../lib/scene3d'
import { cls } from './stage'

const f2 = (x: number) => String(Math.round(x * 100) / 100).replace('.', ',')
const pl = (n: number, s: string) => `${n} ${s}${n > 1 ? 's' : ''}`
type Tab = 'room' | 'kg'
type Sub = LoadKind
type Lib = { eq: string; mine: boolean }[]
export interface PlanLoad { t: string; kind: Sub; kg: number; two: boolean }

/** Appareils de la salle : objet 3D, nom, précision, équipements des réglages qu'il représente. */
const ROOM: { k: string; n: string; x: string; use: string; g: string[] }[] = [
  { k: 'rack', n: 'Rack 900', x: 'Cage de 121 × 166 × 216 cm', use: 'Poulie haute et basse, rack à squat, barre de traction', g: ['cable', 'rack', 'trac'] },
  { k: 'bar', n: 'Barre et disques', x: '', use: 'Squat, soulevé de terre, développé, haltérophilie', g: ['bar'] },
  { k: 'dips', n: 'Supports dips', x: 'La paire, fixée au rack', use: 'Dips, relevés de genoux', g: ['dips'] },
  { k: 'bench', n: 'Banc 900', x: 'Inclinable et déclinable, 300 kg au plus', use: 'Développé, rowing, step-up', g: ['banc'] },
  { k: 'tread', n: 'Tapis de course', x: 'T900D, 18 km/h, pente jusqu’à 10 %', use: 'Course, marche en pente', g: ['tapis'] },
  { k: 'ez', n: 'Barre EZ', x: '120 cm, 8,6 kg à vide', use: 'Curl, extension des triceps', g: ['ez'] },
  { k: 'bands', n: 'Élastiques', x: '10, 20, 30 et 40 kg', use: 'Tractions assistées, échauffement', g: ['band'] },
  { k: 'trx', n: 'TRX', x: 'Sangles de suspension', use: 'Rowing, pompes, gainage', g: ['trx'] },
  { k: 'belt', n: 'Ceinture', x: 'Ceinture de force', use: 'Squat et soulevé lourds', g: ['ceinture'] },
  { k: 'rope', n: 'Corde à sauter', x: 'Câble acier', use: 'Single-unders', g: ['corde'] },
  { k: 'dbs', n: 'Haltères', x: '', use: 'Développé, rowing, fentes, thrusters', g: ['db'] },
  { k: 'kbs', n: 'Kettlebells', x: '', use: 'Swing, goblet squat, windmill', g: ['kb'] },
  { k: 'med', n: 'Medicine ball', x: '', use: 'Wall ball, slam, rotations', g: ['med'] },
  { k: 'boxj', n: 'Box en bois', x: '50, 60 ou 70 cm selon la face', use: 'Box jump, step-up', g: ['box'] },
  { k: 'mat', n: 'AB mat', x: '', use: 'Sit-ups avec le bas du dos soutenu', g: ['abmat'] },
  { k: 'wheel', n: 'AB wheel', x: '', use: 'Rollouts à genoux', g: ['abwheel'] },
  { k: 'roller', n: 'Rouleau de massage', x: '', use: 'Récupération, mobilité', g: ['rouleau'] },
  { k: 'ball', n: 'Balle de massage', x: '', use: 'Points de tension : pied, fessier, épaule', g: ['balle'] },
  { k: 'swiss', n: 'Ballon de gym', x: '75 cm, 130 kg au plus', use: 'Gainage, ischios, bassin', g: ['swiss'] },
  { k: 'slide', n: 'Disques de glisse', x: 'La paire, 21 cm. Face bleue sur sol dur, noire sur tapis', use: 'Gainage, leg curl, fentes glissées', g: ['glisse'] },
  { k: 'cuff', n: 'Bracelets lestés', x: 'Sveltus, 2 kg chacun, cheville ou poignet', use: 'Haltères plus lourds sans rien tenir de plus, relevés de jambes', g: ['lest'] },
  { k: 'glove', n: 'Gants de musculation', x: 'Decathlon, avec maintien du poignet', use: 'Barre, haltères, rowing', g: ['gants'] },
  { k: 'grips', n: 'Maniques Velites', x: 'Quad Ultra, sans magnésie', use: 'Tractions et suspensions', g: ['maniques'] },
  { k: 'sand', n: 'Sandbag', x: '', use: 'Portés, cleans', g: ['sac'] },
  { k: 'row', n: 'Rameur', x: 'À air, avec écran', use: 'Échauffement, intervalles, WOD', g: ['rameur'] },
  { k: 'sled', n: 'Traîneau', x: 'À pousser ou à tirer, chargé de disques', use: 'Poussées, tirages, jambes sans impact', g: ['sled'] },
  { k: 'grimp', n: 'Corde à grimper', x: 'Accrochée en hauteur', use: 'Montées de corde, tirage', g: ['grimpe'] },
  { k: 'mach', n: 'Machine guidée', x: 'Développé assis, à pile de poids', use: 'Mouvements guidés, charge réglée à la goupille', g: ['machine'] },
  { k: 'rings', n: 'Anneaux', x: 'Accrochés au rack', use: 'Dips, rowing, muscle-up', g: ['anneaux'] },
]
const SWATCH: [string, string][] = [[BLACK, 'noir'], ['#D7322F', 'rouge'], ['#2F6BDB', 'bleu'], ['#F2C230', 'jaune'], ['#34A853', 'vert'], ['#F4F4F2', 'blanc'], ['#7d8187', 'gris'], ['#4b4e53', 'fonte'], ['#7C3AED', 'violet'], ['#E2541B', 'orange']]
const SUBS: [Sub, string][] = [['bar', 'Barre'], ['ez', 'Barre EZ'], ['db', 'Haltères'], ['kb', 'Kettlebells']]

function Seg<K extends string>({ list, cur, set, label }: { list: [K, string][]; cur: K | null; set: (k: K) => void; label: string }) {
  const i = list.findIndex((x) => x[0] === cur)
  return <div className="rg-sg gy-sg" role="radiogroup" aria-label={label} style={{ gridTemplateColumns: `repeat(${list.length},minmax(0,1fr))` }}><span style={{ width: `calc((100% - 8px) / ${list.length})`, transform: `translateX(${Math.max(0, i) * 100}%)`, opacity: i < 0 ? 0 : 1 }} />{list.map(([k, l]) => <button key={k} role="radio" aria-checked={k === cur} className={cls(k === cur && 'on')} onClick={() => set(k)}>{l}</button>)}</div>
}
const Colors = ({ label, cur, set, list = SWATCH }: { label: string; cur: string; set: (c: string) => void; list?: [string, string][] }) => <div className="gy-gp"><small>{label}</small><div className="gy-sw">{list.map(([c, n]) => <button key={c} style={{ background: c }} className={cls(c === cur && 'on')} aria-pressed={c === cur} aria-label={`${label} : ${n}`} onClick={() => set(c)} />)}</div></div>
const Stepper = ({ v, set, label, step = 1, max }: { v: number; set: (n: number) => void; label: string; step?: number; max: number }) => <span className="rg-st" role="group" aria-label={label}><button onClick={() => set(Math.max(0, v - step))} aria-label={`${label}, moins`}>−</button><b style={{ minWidth: 30 }} aria-live="polite">{v}</b><button onClick={() => set(Math.min(max, v + step))} disabled={v >= max} aria-label={`${label}, plus`}>+</button></span>

/** Une scène 3D attachée à un canvas : chargée à la demande, puis tenue au courant. */
function useScene(box: RefObject<HTMLDivElement | null>, cv: RefObject<HTMLCanvasElement | null>, cfg: SceneCfg, on: { hover: (k: string | null) => void; pick: (k: string | null) => void; turn: () => void }) {
  const eng = useRef<Engine | null>(null), cur = useRef(cfg), cbs = useRef(on), [state, setState] = useState<'load' | 'ok' | 'ko'>('load')
  useLayoutEffect(() => { cur.current = cfg; cbs.current = on })
  useEffect(() => {
    let dead = false, ro: ResizeObserver | null = null
    const font = document.fonts?.load ? Promise.all([document.fonts.load('700 40px Outfit'), document.fonts.load('600 40px Outfit')]).catch(() => {}) : Promise.resolve()
    Promise.all([import('../lib/scene3d'), font]).then(([m]) => {
      if (dead || !cv.current || !box.current) return
      const e = m.make3D(cv.current, { hover: (k) => cbs.current.hover(k), pick: (k) => cbs.current.pick(k), turn: () => cbs.current.turn() })
      eng.current = e
      const fit = () => { const r = box.current; if (r?.clientWidth && r.clientHeight) e.size(r.clientWidth, r.clientHeight) }
      fit(); e.set(cur.current); ro = new ResizeObserver(fit); ro.observe(box.current)
      if (cur.current.kind === 'room') e.ready.then((ok) => { if (!dead) setState(ok ? 'ok' : 'ko') }); else setState('ok')
    }).catch(() => { if (!dead) setState('ko') })
    return () => { dead = true; ro?.disconnect(); eng.current?.dispose(); eng.current = null }
  }, [box, cv])
  const key = JSON.stringify(cfg)
  useEffect(() => { eng.current?.set(cur.current) }, [key])
  return [eng, state] as const
}

// ---------- Vignettes ----------

type Thumb = { id: string; kind: 'd' | 'db' | 'kb' | 'room'; x: number | string; st?: DiscSet | string | null; ref: number; sig: string }
/** Vignettes rendues par le même moteur, gardées tant que l'objet ne change pas d'aspect. */
const shots = new Map<string, string>()
let still: Promise<Engine> | null = null
function useThumbs(L: Thumb[]) {
  const [, bump] = useState(0), key = L.map((t) => t.sig).join('|')
  useEffect(() => {
    const miss = L.filter((t) => !shots.has(t.sig))
    if (!miss.length) return
    let dead = false
    const go = async () => {
      still ??= Promise.all([import('../lib/scene3d'), document.fonts?.load?.('700 40px Outfit')]).then(([m]) => m.make3D(document.createElement('canvas'), {}, { still: true, manual: true, dpr: 1 }))
      const e = await still
      if (miss.some((t) => t.kind === 'room')) await e.ready
      while (miss.length && !dead) { miss.splice(0, 6).forEach((t) => { shots.set(t.sig, e.thumb(t.kind, t.x, t.st, 160, 160, t.ref)) }); bump((n) => n + 1); await new Promise((r) => setTimeout(r, 12)) }
    }
    const h = window.setTimeout(() => { go().catch(() => { still = null }) }, 120)
    return () => { dead = true; window.clearTimeout(h) }
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  return (sig: string) => ({ backgroundImage: shots.get(sig) ? `url(${shots.get(sig)})` : 'none' })
}
const thD = (s: DiscSet): Thumb => ({ id: s.id, kind: 'd', x: s.kg, st: s, ref: Math.max(s.d, 0.16) * 0.56 + 0.012, sig: `d${s.kg}${s.b}${s.t}${s.d}` })
const thP = (k: 'db' | 'kb', kg: number, c?: string): Thumb => ({ id: String(kg), kind: k, x: kg, st: c ?? null, ref: k === 'db' ? 0.045 + 0.04 * Math.cbrt(kg) : 0.05 + 0.125 * Math.cbrt(kg / 16), sig: `${k}${kg}${c ?? ''}` })

// ---------- Page ----------

export function Gym({ gear, set, lib, can, plan, dark }: { gear: Gear; set: (q: Partial<Gear>) => void; lib: Lib | null; can: number; plan: PlanLoad[]; dark: boolean }) {
  const [tab, setTab] = useState<Tab>('room'), [sub, setSub] = useState<Sub>('bar')
  return <div className="gy">
    <div className="gy-tb"><Seg label="Matériel" list={[['room', 'Ma salle'], ['kg', 'Mes poids']]} cur={tab} set={setTab} /></div>
    {tab === 'room' ? <Room gear={gear} set={set} lib={lib} can={can} dark={dark} open={(s) => { setSub(s); setTab('kg') }} /> : <Weights inv={gear.inv} set={(inv) => set({ inv })} plan={plan} dark={dark} sub={sub} setSub={setSub} />}
  </div>
}

const pieces = (p: Record<string, Piece>): Item[] => Object.entries(p).filter(([, x]) => x.n > 0).map(([k, x]) => ({ id: k, kg: Number(k), n: x.n })).sort((a, b) => a.kg - b.kg)
const colors = (p: Record<string, Piece>) => Object.fromEntries(Object.entries(p).filter(([, x]) => x.c).map(([k, x]) => [k, x.c!]))
const sorted = (D: DiscSet[]) => [...D].filter((s) => s.n > 0).sort((a, b) => b.kg - a.kg || b.d - a.d || a.id.localeCompare(b.id))

function Room({ gear, set, lib, can, dark, open }: { gear: Gear; set: (q: Partial<Gear>) => void; lib: Lib | null; can: number; dark: boolean; open: (s: Sub) => void }) {
  const box = useRef<HTMLDivElement>(null), cv = useRef<HTMLCanvasElement>(null), [sel, setSel] = useState<string | null>(null), [tip, setTip] = useState<{ x: number; y: number; t: string } | null>(null), [turned, setTurned] = useState(false)
  const has = (r: (typeof ROOM)[number]) => r.g.some((g) => gear.own.includes(g)), vis = ROOM.filter(has).map((r) => r.k), inv = gear.inv
  const discs = useMemo(() => sorted(inv.discs), [inv.discs]), byId = useMemo(() => Object.fromEntries(inv.discs.map((s) => [s.id, s])), [inv.discs])
  const cfg: SceneCfg = { kind: 'room', dark, items: [], discs: byId, vis, sel, bar: discs.map((s) => ({ id: s.id, kg: s.kg, n: s.n })), db: pieces(inv.db), kb: pieces(inv.kb), dbc: colors(inv.db), kbc: colors(inv.kb) }
  const [eng, state] = useScene(box, cv, cfg, {
    hover: (k) => { const p = k && k !== sel ? eng.current?.px(k).sort((a, b) => a[1] - b[1])[0] : null; setTip(p && box.current ? { x: Math.max(70, Math.min(box.current.clientWidth - 70, p[0])), y: Math.max(44, p[1] - 8), t: ROOM.find((r) => r.k === k)!.n } : null) },
    pick: (k) => { setSel(k && k !== sel ? k : null); setTip(null) }, turn: () => { setTurned(true); setTip(null) },
  })
  const missing = ROOM.filter((r) => !has(r)), img = useThumbs(missing.map((r) => ({ id: r.k, kind: 'room', x: r.k, ref: 1, sig: `room${r.k}` })))
  const own = (ids: string[], on: boolean) => set({ own: on ? [...new Set([...gear.own, ...ids])] : gear.own.filter((g) => !ids.includes(g)) })
  const count = (ids: string[]) => { const e = ids.map((i) => GEAR.find((g) => g.id === i)?.eq).filter(Boolean); return lib && e.length ? lib.filter((m) => e.includes(m.eq) && (m.eq !== 'cable' || m.mine)).length : 0 }
  const r = sel ? ROOM.find((x) => x.k === sel) : null, n = r ? count(r.g) : 0, kD = inv.discs.reduce((t, s) => t + s.kg * s.n, 0)
  const x = !r ? '' : r.k === 'bar' ? `Barre olympique de ${f2(inv.bar)} kg et ${f2(kD)} kg de disques` : r.k === 'dbs' ? `En kilos : ${pieces(inv.db).map((p) => f2(p.kg)).join(', ')}` : r.k === 'kbs' ? `En kilos : ${pieces(inv.kb).map((p) => (p.n > 1 ? `${p.n} × ` : '') + f2(p.kg)).join(', ')}` : r.k === 'med' ? `${f2(inv.med)} kg` : r.x
  const go: Partial<Record<string, Sub>> = { bar: 'bar', ez: 'ez', dbs: 'db', kbs: 'kb' }
  return <section className="gy-room">
    <div className="gy-cv" ref={box}><canvas ref={cv} aria-label="Ta salle en 3D : touche un appareil" />{tip && <div className="gy-tip" style={{ transform: `translate(${tip.x}px,${tip.y}px) translate(-50%,-100%)` }}>{tip.t}</div>}
      {state !== 'ok' && <p className="gy-wait">{state === 'load' ? 'Ta salle arrive…' : 'La vue 3D ne peut pas s’afficher ici. Tu peux tout régler ci-dessous.'}</p>}
      {state === 'ok' && <div className="gy-vw">{!turned && <small>Glisse pour tourner</small>}{sel && <button onClick={() => setSel(null)}>Toute la salle</button>}</div>}
    </div>
    <div className="gy-in" key={r?.k ?? 'all'}>{r ? <>
      <div className="gy-g"><h3>{r.n}</h3>{x && <p>{x}</p>}<p>{r.use}</p></div>
      {r.k === 'med' && <Stepper label="Poids du medicine ball, en kilos" v={inv.med} max={20} set={(med) => set({ inv: { ...inv, med: Math.max(1, med) } })} />}
      {n > 0 && <div className="gy-n"><b>{n}</b><small>mouvements<br />l’utilisent</small></div>}
      {go[r.k] && <button className="rg-bt p" onClick={() => open(go[r.k]!)}>Voir mes poids</button>}
      <button className="rg-bt" onClick={() => { own(r.g, false); setSel(null) }}>Je ne l’ai plus</button>
    </> : <>
      <div className="gy-n big"><b>{can.toLocaleString('fr-FR')}</b></div><div className="gy-g"><h3>mouvements faisables chez toi</h3><p>{state === 'ko' ? 'Retire ou ajoute un appareil avec les boutons.' : 'Touche un appareil pour tourner autour.'}{missing.length ? ' À côté, ce que tu n’as pas.' : ''}</p></div>
      <div className="gy-ms">{state === 'ko' && ROOM.filter(has).map((q) => <button key={q.k} className="gy-tx on" onClick={() => own(q.g, false)}>{q.n}</button>)}{missing.map((q) => <button key={q.k} className="gy-th" aria-label={`Ajouter : ${q.n}`} onClick={() => { own(q.g, true); setSel(q.k) }}><i style={img(`room${q.k}`)} />{q.n}</button>)}</div>
    </>}</div>
  </section>
}

// ---------- Mes poids ----------

function Weights({ inv, set, plan, dark, sub, setSub }: { inv: Inv; set: (i: Inv) => void; plan: PlanLoad[]; dark: boolean; sub: Sub; setSub: (s: Sub) => void }) {
  const box = useRef<HTMLDivElement>(null), cv = useRef<HTMLCanvasElement>(null)
  const [load, setLoad] = useState(false), [two, setTwo] = useState(true), [sel, setSel] = useState<string | null>(null), [want, setWant] = useState<Record<Sub, number>>({ bar: 60, ez: 20.6, db: 15, kb: 16 }), [tip, setTip] = useState<{ x: number; y: number; t: string } | null>(null), [turned, setTurned] = useState(false), [drag, setDrag] = useState<number | null>(null)
  const bar = sub === 'bar' || sub === 'ez', D = useMemo(() => sorted(inv.discs), [inv.discs]), byId = useMemo(() => Object.fromEntries(inv.discs.map((s) => [s.id, s])), [inv.discs])
  const pair = !bar && Object.values(inv[sub as 'db' | 'kb']).some((p) => p.n > 1), dual = !bar && two && pair
  const L = useMemo(() => loadsFor(inv, sub, dual), [inv, sub, dual]), cur = nearest(L, want[sub]), at = cur ? L.indexOf(cur) : -1
  const go = useCallback((kg: number) => setWant((w) => ({ ...w, [sub]: kg })), [sub])
  // ce qu'on met dans la scène
  let left = 0
  const items: Item[] = []
  if (load) { if (cur) { if (bar) cur.add.forEach((s) => items.push({ id: s.id, kg: s.kg, n: 1 })); else items.push({ id: String(cur.base), kg: cur.base, n: 1 }) } } else if (bar) { let len = 0; for (const s of D) for (let j = 0; j < Math.floor(s.n / 2); j++) { const t = DISC[s.kg][1] + 0.001; if (len + t > SLEEVE[sub as 'bar' | 'ez']) { left++; continue } len += t; items.push({ id: s.id, kg: s.kg, n: 1 }) } } else items.push(...pieces(inv[sub as 'db' | 'kb']))
  const on = !load && sel && (bar ? items.some((i) => i.id === sel) || !!byId[sel]?.n : (inv[sub as 'db' | 'kb'][sel]?.n ?? 0) > 0) ? sel : null
  const cfg: SceneCfg = { kind: sub, load, two: dual, dark, items, add: load && sub === 'db' && cur ? cur.add.map((s) => s.id) : [], discs: byId, col: bar ? {} : colors(inv[sub as 'db' | 'kb']), sel: on, pad: bar || load ? 1.03 : 1.13 }
  const twins = (s: DiscSet) => inv.discs.filter((q) => q.kg === s.kg && q.n > 0), nameOf = (s: DiscSet) => { const T = twins(s); return `${f2(s.kg)} kg${T.length > 1 ? `, jeu ${T.findIndex((q) => q.id === s.id) + 1}` : ''}` }
  const [eng, state] = useScene(box, cv, cfg, {
    hover: (k) => { const p = k && k !== on && !load ? eng.current?.px(k).sort((a, b) => b[0] - a[0])[0] : null; setTip(p ? { x: p[0], y: Math.max(42, p[1] - (bar ? 92 : 44)), t: `${bar ? nameOf(byId[k!]) : `${f2(Number(k))} kg`}, touche pour le régler` } : null) },
    pick: (k) => { if (!load) { setSel(k === on ? null : k); setTip(null) } }, turn: () => { setTurned(true); setTip(null) },
  })
  // écritures
  const disc = (id: string, q: Partial<DiscSet>) => set({ ...inv, discs: inv.discs.map((s) => (s.id === id ? { ...s, ...q } : s)) })
  const piece = (kg: string, q: Partial<Piece>) => { const p = sub as 'db' | 'kb'; set({ ...inv, [p]: { ...inv[p], [kg]: { ...(inv[p][kg] ?? { n: 0 }), ...q } } }) }
  const addDisc = (kg: number) => {
    const T = inv.discs.filter((s) => s.kg === kg), dead = T.find((s) => !s.n)
    if (dead) { disc(dead.id, { n: 2 }); setSel(dead.id); return }
    let i = T.length + 1, id = T.length ? `${kg}-${i}` : `${kg}`
    while (inv.discs.some((s) => s.id === id)) id = `${kg}-${++i}`
    set({ ...inv, discs: [...inv.discs, { ...(T[0] ?? newSet(kg)), id, n: 2 }] }); setSel(id)
  }
  const style = (l: Look) => set({ ...inv, discs: inv.discs.map((s) => ({ ...s, ...lookOf(l, s.kg) })) })
  const look = (['noir', 'olympique', 'fonte'] as Look[]).find((l) => D.length && D.every((s) => { const o = lookOf(l, s.kg); return o.b === s.b && o.t === s.t })) ?? null
  // rangée du bas
  const tray: { key: string; kg: number; n: number; t: Thumb; add: () => void }[] = bar ? DISCS.map((kg) => { const s = D.find((q) => q.kg === kg) ?? newSet(kg); return { key: `d${kg}`, kg, n: D.filter((q) => q.kg === kg).reduce((a, q) => a + q.n, 0), t: thD(s), add: () => addDisc(kg) } })
    : (sub === 'db' ? DBS : KBS).map((kg) => { const p = inv[sub as 'db' | 'kb'][kg], n = p?.n ?? 0; return { key: `${sub}${kg}`, kg, n, t: thP(sub as 'db' | 'kb', kg, p?.c), add: () => { piece(String(kg), { n: Math.min(6, n + (sub === 'db' && n % 2 === 0 ? 2 : 1)) }); setSel(String(kg)) } } })
  const img = useThumbs(tray.map((t) => t.t))
  const S = on && bar ? byId[on] : null, P = on && !bar ? inv[sub as 'db' | 'kb'][on] : null
  const max = L[L.length - 1]?.kg ?? 0, nD = inv.discs.reduce((a, s) => a + s.n, 0)
  const sw = (s: Sub) => { setSub(s); setSel(null); setTip(null) }
  const vw: [string, number, number][] = [['Trois quarts', bar ? 0.52 : 0.45, 0.16], ['Face', 0, 0.08], ['Côté', bar ? 1.35 : 1.1, 0.12]]
  return <section className="gy-wt">
    <div className="gy-hd"><Seg label="Type de poids" list={SUBS} cur={sub} set={sw} /><Seg label="Affichage" list={[['inv', 'Ce que j’ai'], ['load', 'Monter une charge']]} cur={load ? 'load' : 'inv'} set={(k) => { setLoad(k === 'load'); setTip(null) }} /></div>
    <div className={cls('gy-cv', load && 'lo')} ref={box}><canvas ref={cv} aria-label="Tes poids en 3D" />{tip && <div className="gy-tip" style={{ transform: `translate(${tip.x}px,${tip.y}px) translate(-50%,-100%)` }}>{tip.t}</div>}
      {state === 'ko' && <p className="gy-wait">La vue 3D ne peut pas s’afficher ici. Les réglages restent disponibles.</p>}
      {state === 'ok' && <div className="gy-vw">{!turned && <small>Glisse pour tourner</small>}{vw.map(([n, a, b]) => <button key={n} onClick={() => eng.current?.view(a, b)}>{n}</button>)}</div>}
    </div>
    {load ? <Load key={`${sub}${dual}`} L={L} cur={cur} at={at} go={go} sub={sub} dual={dual} pair={pair} two={two} setTwo={setTwo} drag={drag} setDrag={setDrag} plan={plan} pick={(p) => { setSub(p.kind); setTwo(p.two); setWant((w) => ({ ...w, [p.kind]: p.kg })) }} /> : <>
      <div className="gy-nf" key={on ?? 'none'}>{S ? <>
        <div className="gy-tt"><h3>{nameOf(S)}</h3><p>{S.n > 1 ? `${Math.floor(S.n / 2)} de chaque côté` : 'un seul, inutilisable sur la barre'}</p></div>
        <Stepper label="Nombre" v={S.n} step={S.n % 2 ? 1 : 2} max={8} set={(n) => { disc(S.id, { n }); if (!n) setSel(null) }} />
        <Colors label="Disque" cur={S.b} set={(b) => disc(S.id, { b })} /><Colors label="Écriture" cur={S.t} set={(t) => disc(S.id, { t })} />
        <div className="gy-gp"><small>Diamètre<b>{f2(S.d * 100)} cm</b></small><input type="range" min={8} max={45} step={0.5} value={S.d * 100} onChange={(e) => disc(S.id, { d: Math.round(Number(e.target.value) * 2) / 200 })} aria-label="Diamètre en centimètres" /></div>
        <button className="rg-bt" onClick={() => { set({ ...inv, discs: inv.discs.filter((s) => s.id !== S.id) }); setSel(null) }}>Enlever</button>
      </> : P && on ? <>
        <div className="gy-tt"><h3>{f2(Number(on))} kg</h3><p>{P.n === 1 ? 'un seul' : P.n === 2 ? 'une paire' : `${P.n} en tout`}</p></div>
        <Stepper label="Nombre" v={P.n} max={6} set={(n) => { piece(on, { n }); if (!n) setSel(null) }} />
        <Colors label="Couleur" cur={P.c ?? BLACK} set={(c) => piece(on, { c: c === BLACK ? undefined : c })} />
        <button className="rg-lk" onClick={() => { const p = sub as 'db' | 'kb', c = P.c; set({ ...inv, [p]: Object.fromEntries(Object.entries(inv[p]).map(([k, x]) => [k, { ...x, c }])) }) }}>Même couleur pour tous</button><span className="gy-g" />
        <button className="rg-bt" onClick={() => { piece(on, { n: 0 }); setSel(null) }}>Enlever</button>
      </> : <>
        <div className="gy-g"><h3>{bar ? `${f2(max)} kg au maximum` : sub === 'db' ? (max ? `Jusqu’à ${f2(max)} kg${dual ? ' par main' : ''}${max > Math.max(0, ...pieces(inv.db).map((p) => p.kg)) ? ' avec tes petits disques' : ''}` : 'Ton râtelier est vide') : pl(pieces(inv.kb).reduce((a, p) => a + p.n, 0), 'kettlebell')}</h3>
          <p>{bar ? `${L.length.toLocaleString('fr-FR')} charges différentes.${left ? ' Les manchons sont pleins : tout ne rentre pas.' : ''} Touche un disque pour le régler.` : `Touche ${sub === 'db' ? 'un haltère' : 'une kettlebell'} pour régler son nombre et sa couleur.`}</p></div>
        {bar && <><label className="gy-gp"><small>Barre à vide</small><span className="gy-kg"><input type="number" inputMode="decimal" min={2} max={30} step={0.1} defaultValue={inv[sub as 'bar' | 'ez']} key={`${sub}${inv[sub as 'bar' | 'ez']}`} onBlur={(e) => { const v = Number(e.target.value.replace(',', '.')); if (v >= 2 && v <= 30 && v !== inv[sub as 'bar' | 'ez']) set({ ...inv, [sub]: Math.round(v * 10) / 10 }) }} />kg</span></label><div className="gy-gp gy-lk"><small>Style de tous les disques</small><Seg label="Style de tous les disques" list={[['noir', 'Noirs'], ['olympique', 'Olympiques'], ['fonte', 'Fonte']]} cur={look} set={style} /></div></>}
      </>}</div>
      <Tray key={bar ? 'd' : sub} tray={tray} img={img} note={bar ? 'Touche un disque : une paire de plus s’enfile. Deux paires du même poids se règlent à part.' : sub === 'db' ? 'Touche une taille : la paire se range à sa place.' : 'Touche une kettlebell pour l’ajouter.'} total={bar ? pl(nD, 'disque') : `${pieces(inv[sub as 'db' | 'kb']).reduce((a, p) => a + p.n, 0)} en tout`} />
    </>}
  </section>
}

function Tray({ tray, img, note, total }: { tray: { key: string; kg: number; n: number; t: Thumb; add: () => void }[]; img: (s: string) => CSSProperties; note: string; total: string }) {
  const el = useRef<HTMLDivElement>(null), d = useRef<{ x: number; s: number; m: boolean } | null>(null), skip = useRef(false)
  useEffect(() => {
    const e = el.current!, w = (ev: WheelEvent) => { const a = Math.abs(ev.deltaX) > Math.abs(ev.deltaY) ? 0 : ev.deltaY; if (!a || ev.ctrlKey) return; const b = e.scrollLeft; e.scrollLeft += a; if (e.scrollLeft !== b) ev.preventDefault() }
    const mv = (ev: PointerEvent) => { const q = d.current; if (!q) return; const x = ev.clientX - q.x; if (!q.m && Math.abs(x) < 6) return; q.m = true; skip.current = true; e.classList.add('dg'); e.scrollLeft = q.s - x }
    const up = () => { if (!d.current) return; d.current = null; e.classList.remove('dg'); window.setTimeout(() => { skip.current = false }, 30) }
    e.addEventListener('wheel', w, { passive: false }); window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up)
    const first = tray.findIndex((t) => t.n), c = e.children[Math.max(0, first - 1)] as HTMLElement | undefined
    if (c && first > 3) e.scrollLeft = c.offsetLeft - 30
    return () => { e.removeEventListener('wheel', w); window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up) }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const by = (s: number) => el.current?.scrollBy({ left: s * el.current.clientWidth * 0.7, behavior: calm() ? 'auto' : 'smooth' })
  return <div className="gy-tr"><p><span>{note}</span><b>{total}</b><button onClick={() => by(-1)} aria-label="Tailles précédentes">‹</button><button onClick={() => by(1)} aria-label="Tailles suivantes">›</button></p>
    <div ref={el} onPointerDown={(e) => { if (e.pointerType === 'mouse') d.current = { x: e.clientX, s: el.current!.scrollLeft, m: false } }} onClickCapture={(e) => { if (skip.current) { e.stopPropagation(); e.preventDefault() } }}>{tray.map((t) => <button key={t.key} onClick={t.add} aria-label={`Ajouter ${f2(t.kg)} kg`}><i style={img(t.t.sig)} /><span>{f2(t.kg)}{t.n > 0 && <em>{t.n}</em>}</span></button>)}</div></div>
}

function Load({ L, cur, at, go, sub, dual, pair, two, setTwo, drag, setDrag, plan, pick }: { L: Mount[]; cur: Mount | null; at: number; go: (kg: number) => void; sub: Sub; dual: boolean; pair: boolean; two: boolean; setTwo: (b: boolean) => void; drag: number | null; setDrag: (x: number | null) => void; plan: PlanLoad[]; pick: (p: PlanLoad) => void }): ReactNode {
  const el = useRef<HTMLDivElement>(null), bar = sub === 'bar' || sub === 'ez'
  if (!cur) return <div className="gy-ld"><h3>{dual ? 'Aucune paire' : 'Aucun poids'}</h3><p>Ajoute-en dans « Ce que j’ai ».</p></div>
  const a0 = L[0].kg, a1 = L[L.length - 1].kg, X = (kg: number) => (a1 > a0 ? (kg - a0) / (a1 - a0) : 0.5) * 100, nx = L[at + 1]
  const bases = new Set(bar ? [] : L.map((m) => m.base)), step = a1 - a0 > 70 ? 20 : a1 - a0 > 30 ? 10 : 5
  let lb = bar ? Array.from({ length: 20 }, (_, i) => Math.ceil(a0 / step) * step + i * step).filter((k) => k <= a1) : [...bases].sort((a, b) => a - b)
  lb = lb.reduce<number[]>((A, k) => (A.length && X(k) - X(A[A.length - 1]) < 4 ? A : [...A, k]), [])
  const gaps = L.slice(1).map((m, i) => [L[i].kg, m.kg]).filter(([a, b]) => b - a >= 1.5).slice(-4)
  const slide = (e: PE) => { const r = el.current!.getBoundingClientRect(), p = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)); setDrag(p * 100); const m = nearest(L, a0 + p * (a1 - a0)); if (m && m.kg !== cur.kg) go(m.kg) }
  const ph = mountText({ ...cur, kind: sub, two: dual }), what = sub === 'db' ? `${dual ? 'Deux haltères' : 'Un haltère'} de ${f2(cur.base)} kg` : `${dual ? 'Deux kettlebells' : 'Une kettlebell'} de ${f2(cur.base)} kg`
  return <div className="gy-ld">
    <div className="gy-kn"><b>{f2(cur.kg)}</b><small>{dual ? 'kg par main' : 'kg'}</small>{!bar && pair && <Seg label="Nombre de mains" list={[['1', 'Une main'], ['2', 'Deux mains']]} cur={two ? '2' : '1'} set={(k) => setTwo(k === '2')} />}<span className="rg-st"><button disabled={at <= 0} onClick={() => go(L[at - 1].kg)} aria-label="Charge précédente">−</button><button disabled={!nx} onClick={() => go(nx.kg)} aria-label="Charge suivante">+</button></span></div>
    <h3>{bar ? (cur.add.length ? `De chaque côté : ${cur.add.map((s) => f2(s.kg)).join(' + ')}` : 'Barre à vide') : cur.add.length ? ph![0].toUpperCase() + ph!.slice(1) : what}</h3>
    <p>{pl(L.length, 'charge')} possible{L.length > 1 ? `s, de ${f2(a0)} à ${f2(a1)} kg` : ''}.{gaps.length ? ` Sauts plus grands : ${gaps.map(([a, b]) => `de ${f2(a)} à ${f2(b)}`).join(', ')} kg.` : nx ? ` La suivante : ${f2(nx.kg)} kg.` : ''}</p>
    <div className={cls('gy-sl', drag != null && 'dg')} role="slider" tabIndex={0} aria-label="Charge" aria-valuemin={a0} aria-valuemax={a1} aria-valuenow={cur.kg} aria-valuetext={`${f2(cur.kg)} kg`}
      onKeyDown={(e) => { const k = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : 0; if (k && L[at + k]) { e.preventDefault(); go(L[at + k].kg) } }}
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); slide(e) }} onPointerMove={(e) => { if (drag != null) slide(e) }} onPointerUp={() => setDrag(null)} onPointerCancel={() => setDrag(null)}>
      <div ref={el}><svg viewBox="0 0 1000 24" preserveAspectRatio="none" aria-hidden="true"><path d={L.map((m) => `M${(X(m.kg) * 10).toFixed(1)} ${bases.has(m.kg) || (bar && m.kg % 10 === 0) ? 2 : 9}V22`).join('')} vectorEffect="non-scaling-stroke" /></svg>{lb.map((k) => <small key={k} style={{ left: `${X(k)}%` }}>{f2(k)}</small>)}<i style={{ left: `${drag ?? X(cur.kg)}%` }} /></div></div>
    {plan.length > 0 && <div className="gy-pl"><small>Dans ton plan</small><div>{plan.map((p) => { const m = p.kind === sub && p.kg === cur.kg && (bar || p.two === dual); return <button key={`${p.t}${p.kg}`} className={cls(m && 'on')} onClick={() => pick(p)}>{p.t} {p.two ? '2 × ' : ''}{f2(p.kg)}</button> })}</div></div>}
  </div>
}
