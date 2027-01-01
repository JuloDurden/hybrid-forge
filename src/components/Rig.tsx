import { useEffect, useMemo, useRef, useState } from 'react'
import type { DiscSet, Loaded } from '../lib/loads'
import { calm } from '../lib/prefs'
import { before, changes, isBar, movesFor, say, sceneOf, sigOf, type Move, type Rig } from '../lib/rig'
import type { Engine } from '../lib/scene3d'
import { LoadPic } from './Load'
import { cls } from './stage'
import { Ic, Modal, useTheme } from './ui'
import { useScene } from './useScene'

const fr = (x: number) => String(Math.round(x * 100) / 100).replace('.', ',')

// ---------- Vignettes ----------

/** Un seul moteur pour toutes les vignettes ; chaque image reste en mémoire. */
const shots = new Map<string, string>()
let engine: Promise<Engine> | null = null, queue: Promise<unknown> = Promise.resolve()
const studio = () => (engine ??= Promise.all([import('../lib/scene3d'), document.fonts?.load?.('700 40px Outfit').catch(() => {})]).then(([m]) => m.make3D(document.createElement('canvas'), {}, { manual: true, dpr: 1 })))
function shoot(key: string, make: (e: Engine) => string): Promise<string> {
  const job = queue.then(() => studio()).then(async (e) => { if (!shots.has(key)) { const u = make(e); if (!u) throw new Error('vide'); shots.set(key, u); await new Promise((r) => setTimeout(r, 10)) } return shots.get(key)! })
  queue = job.catch(() => {})
  return job
}
function useShot(key: string, make: (e: Engine) => string) {
  const [, bump] = useState(0), [ko, setKo] = useState(false), f = useRef(make)
  f.current = make
  useEffect(() => { if (!key || shots.has(key)) return; let on = true; shoot(key, (e) => f.current(e)).then(() => on && bump((n) => n + 1), () => on && setKo(true)); return () => { on = false } }, [key])
  return [shots.get(key) ?? null, ko] as const
}
/** La charge d'un mouvement, en photo (un seul haltère : à cette taille, la paire serait illisible). Le dessin à plat prend le relais si la 3D n'est pas disponible. */
export function LoadShot({ l, w, h, label }: { l: Loaded; w: number; h: number; label: string }) {
  const [theme] = useTheme(), dark = theme !== 'light', no = l.kind === 'pulley'
  const [u, ko] = useShot(no ? '' : `${sigOf(l)}|${dark}`, (e) => e.shot(sceneOf({ ...l, two: false }, dark, { side: l.kind === 'bar', pad: isBar(l) ? 1 : 1.12 }), 480, 300))
  if (no || ko) return <LoadPic l={l} s={Math.min(1, w / 130)} label={label} />
  return <span className={cls('rig-sh', u && 'on')} style={{ width: w, height: h, backgroundImage: u ? `url(${u})` : undefined }} role="img" aria-label={label} />
}
function Bit({ x, l }: { x: Move; l: Loaded }) {
  const [theme] = useTheme(), dark = theme !== 'light', s = x.disc
  const key = s ? `d${s.kg}${s.b}${s.t}${s.d}` : x.k === 'cuff' ? `c${l.cuff}${dark}` : `t${l.kind}${l.base}${l.two}${l.color}${dark}`
  const [u] = useShot(key, (e) => s ? e.thumb('d', s.kg, s, 160, 160, Math.max(s.d, 0.16) * 0.56 + 0.012) : x.k === 'cuff' ? e.thumb('cuff', l.cuff!, null, 180, 160, 0.085) : e.shot(sceneOf({ ...l, two: false, add: [], cuff: undefined }, dark, { pad: 1.12 }), 480, 300))
  return <i className={cls('rig-bit', !s && 'sq', x.k === 'out' && 'out')} style={{ backgroundImage: u ? `url(${u})` : undefined }} />
}

// ---------- Monter la charge ----------

/** La charge en 3D, et seulement ce qui change depuis le mouvement d'avant. */
export function RigModal({ list, start, part, when, onClose }: { list: Rig[]; start: number; part?: number; when: string; onClose: () => void }) {
  const [theme] = useTheme(), dark = theme !== 'light', box = useRef<HTMLDivElement>(null), cv = useRef<HTMLCanvasElement>(null)
  const [at, setAt] = useState(Math.min(start, list.length - 1)), [take, setTake] = useState(0)
  const r = list[at], l = r.take, bar = isBar(l), from = useMemo(() => before(list, at), [list, at]), M = useMemo(() => movesFor(l, from), [l, from])
  const [n, setN] = useState(0) // gestes déjà joués dans la scène
  const [ok, setOk] = useState<number[]>([]), [sel, setSel] = useState<string | null>(null), [side, setSide] = useState(true), [wide, setWide] = useState(true), hi = useRef(0)
  const go = (k: number) => { setAt(k); setN(0); setOk([]); setSel(null); setTake((t) => t + 1) }
  useEffect(() => { const el = box.current; if (!el) return; const f = () => setWide(el.clientWidth > 620), o = new ResizeObserver(f); f(); o.observe(el); return () => o.disconnect() }, [])

  const on = useMemo(() => { const S: DiscSet[] = [...(bar ? from?.add ?? [] : [])]; if (bar) M.slice(0, n).forEach((x) => { if (x.k === 'out') S.pop(); else if (x.disc) S.push(x.disc) }); return S }, [bar, from, M, n])
  const shown = M.slice(0, n), cfg = sceneOf(l, dark, { on, more: from?.add, side, sel, extra: shown.some((x) => x.k === 'in'), cuff: shown.some((x) => x.k === 'cuff'), pad: bar ? (wide ? 1.06 : 1.02) : l.kind === 'kb' ? 1.35 : wide ? 1.3 : 1.12 })
  const [, state] = useScene(box, cv, cfg, { hover: () => {}, pick: () => {}, turn: () => {} })
  // les disques s'enfilent ou s'enlèvent un par un
  useEffect(() => {
    if (state === 'load') return
    if (calm()) { setN(M.length); return }
    const T = M.map((_, i) => window.setTimeout(() => setN(i + 1), 800 + i * 620))
    return () => T.forEach(clearTimeout)
  }, [state, M, take])
  useEffect(() => () => clearTimeout(hi.current), [])

  const tick = (i: number) => {
    const add = !ok.includes(i), d = M[i].disc
    setOk((o) => (add ? [...o, i] : o.filter((q) => q !== i)))
    clearTimeout(hi.current)
    if (add && bar && M[i].k === 'in' && d && n > i) { setSel(d.id); hi.current = window.setTimeout(() => setSel(null), 1100) } else setSel(null)
  }
  // avant un bloc en boucle, toutes ses charges se préparent à la suite
  const nxt = part == null ? -1 : list.findIndex((q, k) => k > at && q.p === part && changes(list, k)), full = ok.length === M.length
  const done = () => { if (nxt >= 0) go(nxt); else onClose() }
  const unit = bar ? (l.kind === 'ez' ? `, barre EZ de ${fr(l.base)} kg` : `, barre de ${fr(l.base)} kg`) : l.two ? ' par main' : ''
  const head = !M.length ? 'Rien à changer' : !bar ? 'Prends ton matériel' : from ? 'Change chaque côté' : 'Charge chaque côté'
  return (
    <Modal open wide className={cls('rig-md', list.length < 2 && 'solo')} onClose={onClose} title={`Charge : ${r.name}`}>
      <section className="rig-st">
        <div className="rig-cv" ref={box}><canvas ref={cv} aria-label={`${r.name}, ${fr(l.kg)} kg. ${l.text ?? ''}`} />{state === 'ko' && <span className="rig-ko"><LoadPic l={l} s={1.6} label={l.text ?? ''} /></span>}</div>
        <div className="rig-hd" key={`h${at}`}><small>{when}{when && '. '}{head}</small><h2>{r.name}</h2><p><b>{fr(l.kg)}</b><span>kg<em>{unit}</em></span></p></div>
        {bar && state !== 'ko' && <div className="rig-sg" role="radiogroup" aria-label="Vue">{([[true, 'Un côté'], [false, 'Toute la barre']] as const).map(([k, t]) => <button key={t} role="radio" aria-checked={side === k} className={cls(side === k && 'on')} onClick={() => setSide(k)}>{t}</button>)}</div>}
        <div className="rig-bt">
          <div className="rig-tr" key={`t${at}`}>{M.length ? M.map((x, i) => { const [a, b] = say(x, l), y = ok.includes(i); return <button key={i} className={cls('rig-tk', y && 'ok')} aria-pressed={y} aria-label={`${a} ${b}`} onClick={() => tick(i)}><Bit x={x} l={l} /><span><b>{a}</b><small>{b}</small></span><u><Ic n="check" s={16} w={3} c="#10240A" /></u></button> }) : <p className="rig-no">{bar && !l.add.length ? 'Barre à vide.' : 'La charge est déjà en place.'}</p>}</div>
          <div className="rig-go">{M.length > 0 && state === 'ok' && <button className="rig-rd" onClick={() => { setN(0); setTake((t) => t + 1) }} aria-label="Revoir l’animation"><Ic n="sync" s={20} /></button>}<button className="mb-cta" onClick={done}>{nxt >= 0 ? 'Charge suivante' : full ? 'C’est parti' : 'Tout est en place'}</button></div>
        </div>
      </section>
      {list.length > 1 && <aside className="rig-ls"><h3>Charges de la séance</h3><div>{list.map((q, k) => <button key={q.id} className={cls(k === at && 'on')} aria-current={k === at} onClick={() => go(k)}><LoadShot l={q.take} w={118} h={78} label="" /><span><b>{q.name}</b><small>{fr(q.take.kg)} kg{q.take.two ? ' par main' : ''}</small></span></button>)}</div></aside>}
      <button className="hf-close rig-x" aria-label="Fermer" onClick={onClose}><Ic n="close" s={16} /></button>
    </Modal>
  )
}
