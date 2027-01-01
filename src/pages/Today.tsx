import { BandPic } from '../components/Bands'
import { LoadShot, RigModal } from '../components/Rig'
import { specOf, type Score } from '../lib/amrap'
import { changes, rigAt, rigsOf } from '../lib/rig'
import { VaryModal } from '../components/Vary'
import { bandTxt, famOf } from '../lib/ladder'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { pref } from '../lib/prefs'
import { addDays, isoDay, parseDay, type AppData } from '../lib/data'
import type { RepoConfig } from '../lib/github'
import FRAMES from '../data/frames.json'
import { modelOf, topZones, type Model, type PItem, type Step, type Vis } from '../lib/play'
import { canCatchUp, type Instance } from '../lib/plans'
import { combine, EMPTY_REPS, loadReps, loadWatchReps, targetOn, type RepsFile } from '../lib/reps'
import { FeelModal } from '../components/SessionFeel'
import { usePlan } from '../lib/usePlan'
import { beep, clock, cls, Heat, layout, ls, lsSet, useCount, useViewport, type Box } from '../components/stage'
import { Ic, Modal, useTheme } from '../components/ui'
import { restFr } from '../lib/wod'
import { useLastTime } from './Home'

/** Séance du jour : préparer, puis dérouler la séance à l'écran. La montre garde le temps, l'écran montre quoi faire. Lien fixe : #jour */

const CI = 2 * Math.PI * 118, DARK = '#141416'
const low = (z: string) => z.toLowerCase(), cap = (t: string) => t[0].toUpperCase() + t.slice(1)
const uid = (x: Instance) => (x.rehab ? 'r:' : 'p:') + x.id + ':' + x.date
const bg = (v: Vis | null, hd?: boolean): CSSProperties => ({ backgroundImage: v ? (hd && v.big ? `url("${v.big}"), url("${v.img}")` : `url("${v.img}")`) : 'none' })

// ---------- Visuels en fondu ----------

function useFadeVis(v: Vis | null) {
  const [s, set] = useState<{ a: Vis | null; b: Vis | null; top: 'a' | 'b' }>({ a: v, b: null, top: 'a' })
  const id = v?.id
  useEffect(() => {
    let ok = true
    const go = () => { if (ok) set((p) => ((p.top === 'a' ? p.a : p.b)?.id === id ? p : p.top === 'a' ? { ...p, b: v, top: 'b' } : { ...p, a: v, top: 'a' })) }
    if (!v) go()
    else { const im = new Image(); im.onload = go; im.onerror = go; im.src = v.img }
    return () => { ok = false }
  }, [id]) // eslint-disable-line react-hooks/exhaustive-deps
  return s
}
function Frame({ v, hd }: { v: Vis | null; hd?: boolean }) {
  const f = useFadeVis(v)
  return <><u><Ic n="yoga" s={28} c="var(--m)" /></u>{(['a', 'b'] as const).map((k) => <i key={k} className={cls(f.top === k && f[k] && 'on', f[k]?.loop && 'sd-iv')} style={bg(f[k], hd)} />)}</>
}
type Fr = [number, number, number, number, number]
/** Cadre du corps dans la démo (gauche, haut, droite, bas, largeur sur hauteur). */
const frameOf = (v: Vis | null): Fr | null => (v?.loop ? (FRAMES as unknown as Record<string, Fr>)[v.id.replace(/^mk-/, '')] ?? [0.15, 0.06, 0.85, 0.96, 1.8] : null)
const isWide = (v: Vis | null) => { const f = frameOf(v); return !!f && ((f[2] - f[0]) * f[4]) / (f[3] - f[1]) > 1.15 }
/** Place la démo pour que le corps entier tienne dans la zone libre de la scène, le plus grand possible. */
function fit(v: Vis, W: number, H: number, k: 'play' | 'pick' | 'phone'): CSSProperties {
  const [x0, y0, x1, y1, r] = frameOf(v)!, wide = isWide(v)
  const z = k === 'play' ? [0.03, 0.04, 0.97, 0.97] : k === 'phone' ? (wide ? [0.05, 0.05, 0.95, 0.56] : [0.45, 0.04, 0.97, 0.97]) : wide ? [0.38, 0.1, 0.98, 0.94] : [0.52, 0.05, 0.97, 0.96]
  const zw = (z[2] - z[0]) * W, zh = (z[3] - z[1]) * H, h = Math.min(zw / ((x1 - x0) * r), zh / (y1 - y0)), w = h * r
  return { width: w, height: h, left: z[0] * W + zw / 2 - ((x0 + x1) / 2) * w, top: (k === 'phone' && wide ? z[1] * H + zh / 2 - ((y0 + y1) / 2) * h : z[3] * H - y1 * h) }
}
function StageVis({ v, b, at }: { v: Vis | null; b: Box; at: 'play' | 'pick' | 'phone' }) {
  const f = useFadeVis(v)
  return <>{(['a', 'b'] as const).map((k) => { const x = f[k]; return (
    <div key={k} className={cls('mb-im', f.top === k && 'on')}>
      {!x ? <u><Ic n="yoga" s={120} c="#4A4A52" w={1.4} /><span>Pas encore d'image, suis les consignes</span></u>
        : x.loop ? <i className="sd-iv sd-ft" style={fit(x, b.width, b.height, at)}><video key={x.loop} src={x.loop} poster={x.img} muted loop autoPlay playsInline /></i> : <i style={bg(x, true)} />}
    </div>
  ) })}</>
}

// ---------- Jours ----------

/** Quelques jours à la fois, de même largeur, et des flèches pour avancer ou reculer. */
function Strip({ list, cur, today, onPick }: { list: Instance[]; cur: string; today: string; onPick: (id: string) => void }) {
  const box = useRef<HTMLDivElement>(null), [W, setW] = useState(0), [at, setAt] = useState<number | null>(null), [dir, setDir] = useState(0), x0 = useRef<number | null>(null)
  useLayoutEffect(() => { const el = box.current; if (!el) return; const f = () => setW(el.clientWidth), o = new ResizeObserver(f); f(); o.observe(el); return () => o.disconnect() }, [])
  const phone = W < 420, n = Math.min(list.length, Math.max(3, Math.min(5, Math.floor((W - 84) / (phone ? 92 : 116))))), i = Math.max(0, list.findIndex((x) => uid(x) === cur))
  const clip = (k: number) => Math.max(0, Math.min(list.length - n, k))
  useEffect(() => { setAt(null) }, [cur])
  const from = clip(at ?? i - Math.floor(n / 2)), L = list.slice(from, from + n), on = L.findIndex((x) => uid(x) === cur)
  const move = (q: number) => { setDir(q); setAt(clip(from + q * n)) }
  const t0 = parseDay(today)
  const name = (x: Instance) => {
    const d = parseDay(x.date), k = Math.round((d.getTime() - t0.getTime()) / 864e5)
    return k === 0 ? "Aujourd'hui" : k === 1 ? 'Demain' : k === -1 ? 'Hier' : cap(d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric' }))
  }
  const full = (x: Instance) => `${cap(parseDay(x.date).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }))}, ${x.t.title}${x.rehab ? ', rééducation' : ''}${x.activity ? ', faite' : ''}`
  return (
    <div className="sd-strip" ref={box} onTouchStart={(e) => { x0.current = e.touches[0].clientX }} onTouchEnd={(e) => { const d = e.changedTouches[0].clientX - (x0.current ?? 0); if (Math.abs(d) > 45) move(d < 0 ? 1 : -1) }}>
      {W > 0 && <div style={{ maxWidth: n * 124 + 84 }}>
        <button className="ar" aria-label="Séances d’avant" disabled={from === 0} onClick={() => move(-1)}><Ic n="left" s={16} w={2.4} /></button>
        <div role="tablist" aria-label="Séances du plan">
          {on >= 0 && <span className="mb-pil" style={{ width: `${100 / n}%`, transform: `translateX(${on * 100}%)` }} />}
          <div key={from} className={cls(dir > 0 ? 'nx' : dir < 0 && 'pv')}>{L.map((x) => { const u = uid(x); return <button key={u} role="tab" aria-selected={u === cur} title={full(x)} className={cls(u === cur && 'on')} onClick={() => { setDir(0); onPick(u) }}>{x.activity && <Ic n="check" s={13} w={3} />}{name(x)}</button> })}</div>
        </div>
        <button className="ar" aria-label="Séances d’après" disabled={from >= list.length - n} onClick={() => move(1)}><Ic n="right" s={16} w={2.4} /></button>
      </div>}
    </div>
  )
}

// ---------- Déroulé ----------

interface Run { m: Model; x: Instance; k: number; n: number; dn: number[]; done: boolean }
interface Saved { k: number; n: number; dn: number[]; done?: boolean }
interface Chrono { kind: 'work' | 'rest' | 'all' | 'up'; total: number; t0: number }

function useWakeLock(on: boolean) {
  useEffect(() => {
    if (!on || pref('nowake')) return
    let lock: { release: () => Promise<void> } | null = null, off = false
    const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } }
    const ask = () => { if (document.visibilityState === 'visible') nav.wakeLock?.request('screen').then((l) => { if (off) l.release().catch(() => {}); else lock = l }).catch(() => {}) }
    ask(); document.addEventListener('visibilitychange', ask)
    return () => { off = true; document.removeEventListener('visibilitychange', ask); lock?.release().catch(() => {}) }
  }, [on])
}

export function Today({ config, data }: { config: RepoConfig; data: AppData }) {
  const { w: W, h: H } = useViewport()
  const [theme, toggleTheme] = useTheme()
  const ctx = usePlan(config, data), today = ctx.today
  const lastOf = useLastTime(ctx, today)
  const [rules, setRules] = useState(false)
  const [toast, setToast] = useState<{ t: string; err?: boolean } | null>(null)
  const tt = useRef(0)
  const flash = useCallback((t: string, err = false) => { setToast({ t, err }); clearTimeout(tt.current); tt.current = window.setTimeout(() => setToast(null), 5000) }, [])
  useEffect(() => () => clearTimeout(tt.current), [])
  useWakeLock(true)

  // quickies du jour
  const [reps, setReps] = useState<RepsFile>(EMPTY_REPS)
  const [watch, setWatch] = useState<Record<string, Record<string, number>>>({})
  useEffect(() => { loadReps(config).then((r) => { const f = { ...EMPTY_REPS, ...r.data }; setReps(f); return loadWatchReps(config, data, isoDay(addDays(new Date(), -2)), f).then(setWatch) }).catch(() => {}) }, [config, data])
  const quick = Object.entries(combine(reps, watch).log[today] ?? {}).filter(([m]) => m !== 'autres').sort((a, b) => b[1] - a[1])

  // ----- séance choisie : celle du jour, sinon la prochaine
  const [pickId, setPickId] = useState<string | null>(null)
  const x = ctx.all.find((i) => uid(i) === pickId) ?? ctx.all.find((i) => i.date === today && !i.activity) ?? ctx.all.find((i) => i.date === today) ?? ctx.all.find((i) => i.date > today) ?? ctx.all[ctx.all.length - 1]
  const cur = x ? uid(x) : ''
  const model = useMemo(() => (x ? modelOf(x) : null), [x])
  const mainOf = (m: Model) => Math.max(0, m.parts.findIndex((p) => p.key === 'main' || p.key === 'run'))
  const [partSel, setPart] = useState<{ of: string; p: number; i: number } | null>(null)

  // ----- déroulé
  const [run, setRun] = useState<Run | null>(null)
  const [bil, setBil] = useState<Instance | null>(null) // bilan ouvert
  const [guess, setGuess] = useState<Score | undefined>() // tours comptés à l'écran
  const [vary, setVary] = useState<string | null>(null) // mouvement à varier
  // un mouvement varié en cours de séance : le déroulé suit, sans perdre sa place
  useEffect(() => { setRun((r) => { if (!r || r.done) return r; const n = ctx.all.find((i) => uid(i) === uid(r.x)); if (!n || n === r.x) return r; const m = modelOf(n); return m.steps.length === r.m.steps.length ? { ...r, x: n, m } : r }) }, [ctx.all])
  // ----- charges : la vue 3D s'ouvre seule quand il faut toucher au matériel, et au toucher le reste du temps
  const [rig, setRig] = useState<{ at: number; part?: number } | null>(null)
  const shownM = run?.m ?? model, rigs = useMemo(() => (shownM ? rigsOf(shownM) : []), [shownM])
  const last = useRef<number | null>(null), seen = useRef(new Set<string>()), rk = run && !run.done ? run.k : null
  useEffect(() => {
    const k0 = last.current; last.current = rk
    if (rk == null || !run) { setRig(null); if (!run) seen.current.clear(); return }
    const at = rigAt(run.m, rigs, rk), r = rigs[at], back = k0 != null && rk < k0
    if (!r) { setRig(null); return }
    const old = seen.current.has(r.id) || back || (k0 == null && run.m.steps[rk].t === 'set' && (run.m.steps[rk].n ?? 1) > 1), loop = !!run.m.parts[r.p].loop
    rigs.forEach((q) => { if (q === r || (loop && q.p === r.p)) seen.current.add(q.id) })
    if (!old && changes(rigs, at)) setRig({ at, part: loop ? r.p : undefined })
  }, [rk]) // eslint-disable-line react-hooks/exhaustive-deps
  const rigFor = (key?: string, load?: string | null) => rigs.findIndex((q) => { const y = shownM!.parts[q.p].items[q.i].it; return y.key === key && y.load === load })
  const openRig = (y: { key?: string; load?: string | null }) => { const at = rigFor(y.key, y.load); if (at >= 0) setRig({ at }) }
  const [videoOf, setVideoOf] = useState<string | null>(null) // la vidéo ne s'ouvre que pour le mouvement où elle est demandée
  const store = (i: Instance) => `hf.play.${i.date}.${i.rehab ? 'r' : 'p'}.${i.id}`
  const saved = useMemo(() => (x ? ls<Saved | null>(store(x), null) : null), [x, run])
  const resumable = !!saved && !saved.done && saved.k > 0 && saved.k < (model?.steps.length ?? 0)
  useEffect(() => { if (run) lsSet(store(run.x), { k: run.k, n: run.n, dn: run.dn, done: run.done } satisfies Saved) }, [run])
  const start = (again?: boolean) => {
    if (!x || !model) return
    beep(660, 60) // débloque le son sur iPhone
    setRun({ m: model, x, k: again || !resumable ? 0 : saved!.k, n: again || !resumable ? 0 : saved!.n, dn: again || !resumable ? [] : saved!.dn, done: false })
  }
  const go = (r: Run, k: number, dn = r.dn): Run => (k < 0 ? r : k >= r.m.steps.length ? { ...r, dn, done: true } : { ...r, k, dn, n: r.m.steps[k].t === 'loop' && !dn.includes(k) ? 0 : r.n })
  const next = () => setRun((r) => {
    if (!r || r.done) return r
    const s = r.m.steps[r.k], lp = r.m.parts[s.p].loop
    if (s.t === 'loop' && lp && (lp.taps == null || r.n + 1 < lp.taps)) return { ...r, n: r.n + 1 }
    return go(s.t === 'loop' ? { ...r, n: r.n + 1 } : r, r.k + 1, [...new Set([...r.dn, r.k])])
  })
  const endLoop = () => setRun((r) => r && go(r, r.k + 1, [...new Set([...r.dn, r.k])]))
  const back = () => setRun((r) => {
    if (!r) return r
    if (r.done) return { ...r, done: false }
    if (r.m.steps[r.k].t === 'loop' && r.n > 0) return { ...r, n: r.n - 1 }
    if (!r.k) return r
    const k = r.k - 1, lp = r.m.parts[r.m.steps[k].p].loop, isLoop = r.m.steps[k].t === 'loop'
    return { ...r, k, dn: r.dn.filter((d) => d !== k), n: isLoop && lp?.taps ? Math.min(r.n, lp.taps - 1) : r.n }
  })
  const jump = (f: (s: Step) => boolean) => setRun((r) => { if (!r || r.done) return r; const l = r.m.steps.map((s, k) => ({ s, k })).filter((o) => f(o.s)); const t = l.find((o) => !r.dn.includes(o.k)) ?? l[0]; return t && t.k !== r.k ? go(r, t.k) : r })
  const ouch = () => { if (!run) return; const p = run.m.parts.findIndex((q) => q.key === 'cool'); if (p < 0) setRun({ ...run, done: true }); else jump((s) => s.p === p && s.t !== 'break') }
  const quit = () => { setRun(null); setPart(null); setVideoOf(null) }
  const finish = (ask: boolean) => { if (!run) return; const x0 = run.x, lp0 = run.m.parts.find((q) => q.loop?.fmt === 'amrap'), sp = specOf(x0); setGuess(lp0 && sp && sp.moves.length === lp0.items.length ? { r: Math.floor(run.n / lp0.items.length), x: sp.moves.map((m, j) => (j < run.n % lp0.items.length ? m.n : 0)) } : undefined); quit(); if (ask) setBil(x0) }

  // ----- chrono d'appoint : jamais lancé tout seul, la montre fait foi
  const [tm, setTm] = useState<Chrono | null>(null)
  const [now, setNow] = useState(0)
  const rang = useRef(false)
  const run0 = (kind: Chrono['kind'], total: number) => { beep(660, 60); rang.current = false; const t0 = Date.now(); setNow(t0); setTm(tm?.kind === kind ? null : { kind, total, t0 }) }
  useEffect(() => { if (!tm) return; const t = window.setInterval(() => setNow(Date.now()), 200); return () => clearInterval(t) }, [tm])
  const stepKey = run ? `${run.k}${run.done}` : ''
  useEffect(() => setTm(null), [stepKey])
  const el = tm ? Math.max(0, Math.floor((now - tm.t0) / 1000)) : 0, left = tm ? (tm.kind === 'up' ? el : Math.max(0, tm.total - el)) : 0
  useEffect(() => { if (tm && tm.kind !== 'up' && left === 0 && !rang.current) { rang.current = true; beep(990, 500) } else if (tm && tm.kind !== 'up' && left > 0 && left <= 3 && el > 0) beep(660, 80) }, [left]) // eslint-disable-line react-hooks/exhaustive-deps

  const playing = !!run
  useEffect(() => { if (!playing) return; document.body.classList.add('mb-playing'); return () => document.body.classList.remove('mb-playing') }, [playing])
  const keys = useRef<(e: KeyboardEvent) => void>(() => {})
  keys.current = (e) => {
    if (!run || rules || vary || rig || /INPUT|TEXTAREA|BUTTON/.test((e.target as HTMLElement).tagName) && e.key !== 'Escape' && !e.key.startsWith('Arrow')) return
    if (e.key === 'Escape') quit()
    else if (run.done) return
    else if (e.key === ' ' || e.key === 'Enter' || e.key === 'ArrowRight') { e.preventDefault(); next() }
    else if (e.key === 'ArrowLeft') back()
  }
  useEffect(() => { const k = (e: KeyboardEvent) => keys.current(e); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k) }, [])

  // ----- ce qui est affiché
  const L0 = useMemo(() => layout(W, H, run ? 'play' : 'pick'), [W, H, playing]) // eslint-disable-line react-hooks/exhaustive-deps
  const desk = L0.kind === 'desk', phone = L0.kind === 'ph', port = L0.kind === 'tab' && W <= H
  const tight = phone && L0.H < 720, ring = tight && playing ? 92 : L0.ring
  // iPhone, avant la séance : la scène garde une vraie hauteur, la page défile au besoin et « Commencer » reste en bas
  const more = phone && !playing ? Math.max(0, (tight ? 226 : 300) - (L0.R.stg.height + L0.R.lft.height - 60)) : 0
  const R = useMemo(() => {
    const r: Record<string, Box> = { ...L0.R }
    if (phone && playing) {
      // le mouvement passe en premier : sur un petit écran (Safari avec ses barres), la pellicule se réduit aux vignettes
      const f = tight ? 50 : 96, S = Math.round(Math.max(200, Math.min(r.stg.width * 0.82, L0.H - 32 - f - (tight ? 324 : 366)))), pt = 24 + S + f
      r.stg = { ...r.stg, height: S }; r.flm = { ...r.flm, top: 16 + S, height: f }; r.ply = { ...r.ply, top: pt, height: L0.H - pt - 8 }; r.ht = { ...r.ht, top: pt + 18 + ring + 16 }
    }
    if (phone && !playing) { const d = r.lft.height - 60; r.lft = { ...r.lft, height: 60 }; r.stg = { ...r.stg, top: r.stg.top - d, height: r.stg.height + d + more }; r.flm = { ...r.flm, top: r.flm.top + more }; r.ht = { ...r.ht, top: r.ht.top + more } }
    if (playing) { const max = r.ply.top + r.ply.height - (desk ? 196 : 200) - r.ht.top; r.ht = { ...r.ht, height: max < 84 ? 0 : Math.min(r.ht.height, max) } }
    return r
  }, [L0, phone, playing, desk, tight, more, ring])
  const HH = L0.H + more
  const n0 = useCount(model?.moves ?? 0), t0 = useCount(x?.min ?? 0)

  const mat = <div className="sd-mat">{(run?.m ?? model)?.mat.map((t) => <span key={t}>{t}</span>)}</div>
  const dayFr = x ? cap(parseDay(x.date).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })) : ''

  if (!x || !model) return (
    <div className={cls('mb-root', 'sd', `mb-${L0.kind}`, !desk && 'mb-dev', port && 'mb-port', 'mb-pick')}><div className="mb-in" style={{ height: L0.H }}>
      {desk ? <div className="mb-ttl0"><h1>Séance du jour</h1></div> : <div className="mb-yhd"><a href="#resume" className="mb-ybt" aria-label="Retour à l'accueil"><Ic n="left" s={20} w={2.2} /></a><h1>Séance du jour</h1></div>}
      <p className="sd-none" style={{ top: R.stg.top, left: R.stg.left }}>{!ctx.loaded ? 'Chargement du plan…' : <>Aucun plan en cours. <a href="#plan">Choisir un plan</a></>}</p>
    </div></div>
  )

  const M = run?.m ?? model, st = run ? M.steps[run.k] : null
  const sel = partSel?.of === cur ? partSel : { p: mainOf(model), i: 0 }
  const pi = st ? st.p : Math.min(sel.p, M.parts.length - 1), P = M.parts[pi], lp = P.loop
  const loopN = run && st?.t === 'loop' ? run.n : 0, len = P.items.length, mi = loopN % len, tour = Math.floor(loopN / len)
  const ci = st ? (st.t === 'loop' ? mi : st.i) : Math.min(sel.i, len - 1), c: PItem = P.items[ci]
  const v = st?.t === 'break' ? P.items.find((y) => y.v)?.v ?? null : c.v, video = !!run && !!v && videoOf === `${stepKey}${v.id}`, hasVid = !!(v?.yt || v?.vid)
  const show = (p: number, i: number) => setPart({ of: cur, p, i })
  const zAll = topZones(P), topZ = Object.keys(zAll).sort((a, b) => zAll[b] - zAll[a]).slice(0, 3).map(low).join(', ')
  const heat = run && !run.done && st?.t !== 'break' ? c.z : zAll
  const isDone = (p: number, i: number) => !!run && M.steps.every((s, k) => s.p !== p || s.t === 'break' || (s.t !== 'loop' && s.i !== i) || run.done || run.dn.includes(k))
  const doneMoves = run ? M.parts.reduce((t, q, p) => t + q.items.filter((_, i) => isDone(p, i)).length, 0) : 0

  // pellicule
  const inner = R.flm.width - L0.pad, tw = P.items.reduce((t, y) => t + y.w, 0) || 1, fw = phone && !run ? Math.max(inner, len * 104) : inner
  const slots = Math.max(10, ...M.parts.map((q) => q.items.length))

  // panneau de la séance
  const s = st?.t, nx = run ? M.steps[run.k + 1] : undefined, nIt = nx ? M.parts[nx.p].items[nx.i] : undefined
  const amt = (y: PItem) => { const sc = M.scheme; return P.loop?.fmt === 'rounds' && sc?.length && /-/.test(y.num) ? String(sc[Math.min(tour, sc.length - 1)]) : y.num }
  const segs = s === 'set' ? c.n : s === 'loop' ? (lp?.fmt === 'emom' && !lp.all ? 1 : len) : s === 'time' && c.sides ? 2 : 1
  const segD = s === 'set' ? (st!.n ?? 1) - 1 : s === 'loop' ? (segs > 1 ? mi : 0) : st?.side === 'Côté droit' ? 1 : 0
  const sg = CI / segs, gap = segs > 1 ? 14 : 0
  const big = tm ? (left >= 60 || tm.kind === 'up' || tm.kind === 'all' ? clock(left) : String(left)) : s === 'break' ? '2 à 5' : P.key === 'run' ? clock(c.sec) : amt(c)
  const small = tm ? { work: left ? 'secondes' : 'terminé', rest: left ? 'de repos' : 'à toi', all: left ? 'restantes' : 'terminé', up: 'écoulées' }[tm.kind] : s === 'break' ? 'minutes' : P.key === 'run' ? 'minutes' : c.unit || (/-/.test(c.num) ? 'reps' : '')
  const bf = Math.round(ring * (big.length > 5 ? 0.2 : big.length > 3 ? 0.26 : big.length > 2 ? 0.32 : 0.37))
  const rounds = lp?.taps ? Math.ceil(lp.taps / len) : 0
  const over = s === 'break' ? 'Prends ton temps' : s === 'set' ? `Série ${st!.n} sur ${c.n}${c.it.role ? `, ${c.it.role[0].toLowerCase()}${c.it.role.slice(1)}` : ''}` : s === 'loop' ? (lp!.fmt === 'emom' && !lp!.all ? `Minute ${loopN + 1} sur ${lp!.taps}` : lp!.fmt === 'emom' ? `Minute ${tour + 1} sur ${rounds}, mouvement ${mi + 1} sur ${len}` : `Tour ${tour + 1}${rounds ? ` sur ${rounds}` : ''}, mouvement ${mi + 1} sur ${len}`) : `${P.title}, ${ci + 1} sur ${len}`
  const cool = P.key === 'cool'
  const title = s === 'break' ? (cool ? 'Bien joué, on redescend' : 'Prépare la suite') : c.it.name
  const load = c.it.load ? `à ${c.it.load}` : ''
  const line = s === 'break' ? `Ensuite : ${P.title}` : s === 'time' ? (P.key === 'run' ? c.dose : st!.side || '') : tm || s === 'loop' ? `${amt(c)} ${c.unit} ${load}`.trim() : c.it.load ?? (c.unit === 'reps' && !/élastique|coquillage/i.test(c.it.name) ? 'Au poids du corps' : '')
  const mounts = M.parts.flatMap((p) => p.items).filter((q, i, A) => (q.it.take || q.it.band) && A.findIndex((z) => z.it.key === q.it.key && z.it.load === q.it.load) === i).map((q) => q.it).slice(0, 5)
  const prep = mounts.length > 0 && <div className="sd-ml">{mounts.map((q) => { const t = <b>{q.name}<small>{q.band ? `${q.band} kg d’aide` : <>{q.load}{q.take!.two ? ' par main' : ''}</>}</small></b>; return q.band || q.take!.kind === 'pulley' ? <p key={q.id}>{t}{q.band ? <BandPic kg={q.band} /> : <LoadShot l={q.take!} w={104} h={66} label={q.mount ?? q.load ?? ''} />}</p> : <button key={q.id} onClick={() => openRig(q)} aria-label={`Voir la charge : ${q.name}, ${q.load}`}>{t}<LoadShot l={q.take!} w={104} h={66} label={q.mount ?? q.load ?? ''} /></button> })}</div>
  const take = s !== 'break' && s !== 'time' ? c.it.take : null
  const how = s === 'break' ? (cool ? ['Range le matériel.', 'Déroule ton tapis.', 'Marche un peu, laisse le cœur redescendre.'] : M.mat.filter((t) => t !== 'Tapis' && !(prep && /^(Haltère|Barre \d|Barre olympique|Kettlebell)/.test(t))).map((t) => `${t} à portée de main`)) : [...(c.it.how ?? []).slice(0, desk ? 4 : 3), ...(c.it.extra ? [c.it.extra] : [])]
  const l0 = c.it.key ? lastOf(c.it.key) : null
  const nl = (n: string) => n[0].toLowerCase() + n.slice(1)
  const after = P.items[(mi + 1) % len], lastTap = !!lp?.taps && loopN + 1 >= lp.taps
  const nextTxt = !nx ? 'puis c\'est fini' : nx.t === 'break' ? `puis ${nl(M.parts[nx.p].title)}` : nx.t !== 'loop' && nx.i === st?.i && nx.p === st?.p ? (nx.t === 'set' ? `${restFr(c.it.rest ?? 90)} de repos, puis série ${nx.n}` : `puis ${nl(nx.side ?? '')}`) : `puis ${nl(nIt!.it.name)}`
  const act = s === 'break' ? ['C\'est prêt', 'et Lap sur la montre'] : s === 'set' ? ['Série faite', nextTxt] : s === 'loop' ? ['Fait', lastTap ? nextTxt : `puis ${after.unit === 'reps' ? `${after.num} × ` : ''}${nl(after.it.name)}`] : ['Suivant', nextTxt]
  const chips: { k: Chrono['kind']; l: string; t: number }[] = []
  if (s === 'time' && c.sec) chips.push({ k: P.key === 'run' ? 'all' : 'work', l: P.key === 'run' ? clock(c.sec) : `${c.sec} s`, t: c.sec })
  if (s === 'set' && c.sec) chips.push({ k: 'work', l: `${c.sec} s`, t: c.sec })
  if (s === 'set' && c.it.rest) chips.push({ k: 'rest', l: `Repos ${restFr(c.it.rest)}`, t: c.it.rest })
  if (s === 'loop') chips.push(lp!.minutes ? { k: 'all', l: `${lp!.minutes} min`, t: lp!.minutes * 60 } : { k: 'up', l: 'Chrono', t: 0 })
  if (s === 'break') chips.push({ k: 'up', l: 'Chrono', t: 0 })
  const setsDone = run ? M.steps.filter((q, k) => q.t === 'set' && run.dn.includes(k)).length : 0
  const lpart = M.parts.find((q) => q.loop), lrun = run && lpart ? Math.floor(run.n / lpart.items.length) : 0, lrest = run && lpart ? run.n % lpart.items.length : 0
  const sum = !run ? '' : lpart?.loop?.fmt === 'amrap' ? `${lrun} tour${lrun > 1 ? 's' : ''} complet${lrun > 1 ? 's' : ''}${lrest ? ` et ${lrest} mouvement${lrest > 1 ? 's' : ''}` : ''}.` : M.sets ? `${setsDone} série${setsDone > 1 ? 's' : ''} sur ${M.sets}.` : `${doneMoves} mouvement${doneMoves > 1 ? 's' : ''} sur ${M.moves}.`

  const lasts = model.parts.flatMap((q) => q.items).filter((y) => y.it.key).map((y) => ({ y, l: lastOf(y.it.key!) })).filter((o) => o.l).slice(0, H < 860 ? 2 : 4)
  const note = x.note ?? (x.adapted?.length ? 'Adaptée à la rééducation en cours.' : null)
  const w965 = x.activity || ctx.st.sendMode === 'off' ? null : x.date > today ? ((ctx.st.sendMode ?? 'day') === 'day' ? 'Part sur la 965 la veille au soir' : 'Part sur la 965 le dimanche d\'avant') : x.date === today ? (x.ov?.date === today ? 'Envoyée à ta 965' : 'Déjà sur ta 965') : null
  const late = !resumable && canCatchUp(x, today)
  const bilOf = ctx.feelOf(x), bilTxt = bilOf?.rpe ? `Bilan ${bilOf.rpe}/10` : 'Bilan'
  const go1 = resumable ? 'Reprendre' : saved?.done || x.activity ? 'Refaire' : 'Commencer'
  const strip = <Strip list={ctx.all} cur={cur} today={today} onPick={(u) => { setPickId(u); setPart(null) }} />
  const qk = quick.length > 0 && <span className="sd-qk"><Ic n="bolt" s={15} c="var(--or2)" />{quick.length === 1 ? `${cap(quick[0][0])} ${quick[0][1]} sur ${targetOn(reps, today, quick[0][0])}` : quick.slice(0, 3).map(([m, n]) => `${cap(m)} ${n}/${targetOn(reps, today, m)}`).join(', ')}</span>

  return (
    <div className={cls('mb-root', 'sd', `mb-${L0.kind}`, !desk && 'mb-dev', port && 'mb-port', run ? 'mb-play' : 'mb-pick', run?.done && 'mb-over', run && !R.ht.height && 'sd-noht', HH > H && 'mb-scroll', tight && 'sd-tight', more > 0 && 'sd-more')}>
      <div className="mb-in" style={{ height: HH }}>
        {desk ? <div className="mb-ttl0"><h1>Séance du jour</h1>{strip}{qk}</div> : <>
          <div className="mb-yhd"><a href="#resume" className="mb-ybt" aria-label="Retour à l'accueil"><Ic n="left" s={20} w={2.2} /></a><h1>Séance du jour</h1>{L0.kind === 'tab' && !port && quick.length === 1 && qk}<button className="mb-ybt" onClick={() => setRules(true)} aria-label="Consignes de la séance"><Ic n="info" s={19} /></button><button className="mb-ybt" onClick={toggleTheme} aria-label={theme === 'dark' ? 'Passer en mode clair' : 'Passer en mode sombre'}><Ic n={theme === 'dark' ? 'sun' : 'moon'} s={18} /></button></div>
          <div className="mb-ystw">{strip}</div>
        </>}

        <section className="mb-ms mb-lft" style={R.lft} aria-label="Parties de la séance">
          <div className="mb-fl on" key={cur}>
            {model.parts.map((q, i) => { const t = (q.key === 'main' ? [...q.items.slice(1), ...q.items] : q.items).find((y) => y.v)?.v ?? null; return (
              <button key={q.key} tabIndex={run ? -1 : 0} className={cls('mb-pr', !run && pi === i && 'on')} style={{ animationDelay: `${i * 60}ms`, '--k': q.color } as CSSProperties} onClick={() => show(i, 0)}>
                <span className="mb-th"><i className={cls(t?.loop && 'sd-iv')} style={bg(t)} /></span><span className="mb-tx"><b>{q.title}</b><small><em />{q.items.length} mouvement{q.items.length > 1 ? 's' : ''}{q.min ? `, ${q.min} min` : ''}</small></span>
              </button>
            ) })}
          </div>
          {desk && <button className="mb-all" onClick={() => setRules(true)}><span>Consignes<small>Douleur, montre, échauffement libre</small></span><Ic n="info" s={18} c="var(--m)" /></button>}
        </section>

        <section className={cls('mb-stg', v?.loop && 'sd-lp', isWide(v) && 'sd-wi')} style={R.stg}>
          <StageVis v={v} b={R.stg} at={run ? 'play' : phone ? 'phone' : 'pick'} />
          {run && !run.done && video && v?.yt && <iframe key={'yt-' + v.id} className="mb-vid" src={`https://www.youtube-nocookie.com/embed/${v.yt}?autoplay=1&mute=1&loop=1&playlist=${v.yt}&controls=0&modestbranding=1&rel=0&playsinline=1`} title={c.it.name} allow="autoplay; encrypted-media" />}
          {run && !run.done && video && !v?.yt && v?.vid && <video key={'mk-' + v.id} className="mb-vid" src={v.vid} autoPlay muted loop playsInline />}
          <div className="mb-shade" />
          <div className="mb-stx">
            <div className="mb-swp" key={cur}><span className="mb-tag">{dayFr}{x.rehab ? ', rééducation' : `, semaine ${x.seq + 1}`}</span><h2>{model.title}</h2><p>{model.sub}</p>{note && <p className="mb-note">{note}</p>}</div>
            <div style={{ flex: 1 }} />
            <div className="mb-cnt"><span><b>{n0}</b> mouvement{n0 > 1 ? 's' : ''}</span><span><b>{t0} min</b> environ</span></div>
            <div className="mb-acts"><button className="mb-cta" onClick={() => start()}><Ic n="play" s={20} c="#fff" />{go1}</button>
              {resumable && <button className="mb-cta2" onClick={() => start(true)}>Depuis le début</button>}
              {x.activity ? <a className="mb-cta2" href={`#seances/${x.activity.id}`}><Ic n="chart" s={18} c="#fff" />Voir les stats</a> : late ? <button className="mb-cta2" onClick={() => ctx.moveSession(x, today)}><Ic n="move" s={18} c="#fff" />Passer à aujourd’hui</button> : w965 && !resumable && <span className="sd-wst"><Ic n="watch" s={18} c="#fff" />{w965}</span>}{(x.activity || saved?.done) && <button className="mb-cta2" onClick={() => setBil(x)}><Ic n="edit" s={18} c="#fff" />{bilTxt}</button>}</div>
          </div>
          <div className="mb-cap mb-swp" key={`cap-${cur}-${pi}-${ci}`}><b>{c.it.name}</b><small>{c.dose}</small></div>
          {!run?.done && s !== 'break' && P.key === 'main' && c.it.key && famOf(c.it.key) && !x.activity && <button className="sd-var" onClick={() => setVary(c.it.key!)}><Ic n="swap" s={18} c="#fff" />Varier</button>}
          {run && !run.done && s !== 'break' && hasVid && <button className="mb-vbt" aria-pressed={video} onClick={() => setVideoOf(video ? null : `${stepKey}${v!.id}`)}><Ic n={video ? 'yoga' : 'play'} s={16} c="#fff" />{video ? 'Photo' : 'Vidéo'}</button>}
        </section>

        <section className="mb-flm" style={R.flm}>
          <div className="mb-fh"><span className="mb-t mb-rp">{P.title}</span><span className="mb-d mb-rp">{lp ? 'La boucle à répéter' : `${len} mouvement${len > 1 ? 's' : ''}${P.min ? `, ${P.min} min` : ''}`}</span>
            <div className="sd-pt">{M.parts.map((q, i) => { const ok = q.items.every((_, j) => isDone(i, j)); return <button key={q.key} tabIndex={run ? 0 : -1} className={cls(!run?.done && i === pi && 'on', ok && 'ok')} onClick={() => i !== pi && jump((o) => o.p === i && o.t !== 'break')}><s><Ic n="check" s={13} c={DARK} w={3} /></s>{q.title}</button> })}</div>
            <span style={{ flex: 1 }} /><span className="mb-el">{doneMoves}<small> / {M.moves}<span className="sd-w"> mouvements</span></small></span></div>
          <div className="mb-fstr">
            {Array.from({ length: slots }, (_, i) => {
              const y = P.items[i], w = y ? (y.w / tw) * fw : 0
              // un repère par série, par côté ou par passage dans la boucle
              const nt = !y ? 0 : y.n || (y.sides ? 2 : 1), all = y && isDone(pi, i)
              const nd = !run || !y ? 0 : all ? nt : lp ? (i < mi ? 1 : 0) : M.steps.filter((q, k) => q.p === pi && q.i === i && q.t !== 'break' && run.dn.includes(k)).length
              const cj = !run || run.done || i !== ci || s === 'break' ? -1 : s === 'set' ? (st!.n ?? 1) - 1 : st?.side === 'Côté droit' ? 1 : 0
              return (
                <button key={i} className={cls('mb-sg', !y && 'z', y && i === ci && 'on')} tabIndex={y ? 0 : -1} aria-hidden={!y} aria-label={y?.it.name} style={{ width: `${(w / inner) * 100}%`, '--k': P.color } as CSSProperties}
                  onClick={() => { if (!y) return; if (!run) show(pi, i); else if (!lp) jump((o) => o.p === pi && o.i === i && o.t !== 'break') }}>
                  <span className={cls('mb-fr', y?.v?.loop && 'sd-fl')}><Frame v={y?.v ?? null} hd={w > 340} />{(!!run || nt > 1) && <span className="sd-tk">{Array.from({ length: nt }, (_, j) => <q key={j} className={cls(j === cj ? 'now' : j < nd && 'ok')} />)}</span>}</span>
                  <span className="mb-flb" style={{ opacity: w > 58 ? 1 : 0 }}><b>{y?.it.name}</b><small>{y?.dose}</small></span>
                </button>
              )
            })}
          </div>
          <div className="mb-inf mb-swp" key={`inf-${cur}-${pi}-${ci}`}><span className="mb-tile" style={{ '--k': P.color } as CSSProperties}><Ic n="yoga" s={20} c="var(--k)" /></span><div><b>{c.it.name}</b><p>{c.it.band ? `${c.it.band} kg d’aide : ${bandTxt(c.it.band)}` : c.it.take ? `${c.it.load}${c.it.take.two ? ' par main' : ''}${c.it.role ? `, ${c.it.role.toLowerCase()}` : ''}` : c.it.role ?? c.it.mob?.why ?? c.it.how?.[0] ?? c.dose}</p></div>{c.it.take && <button className="rig-op" onClick={() => openRig(c.it)} aria-label="Voir la charge en 3D"><LoadShot l={c.it.take} w={92} h={50} label={c.it.mount ?? c.it.load ?? ''} /></button>}{c.it.band && <BandPic kg={c.it.band} s={1.15} />}</div>
        </section>

        {desk ? (
          <section className="mb-ms mb-rgt" style={R.rgt}>
            <div className="mb-sdh"><Ic n="yoga" s={16} /><span>Ce que ça travaille</span></div><div style={{ height: Math.round(Math.min(300, (L0.H - 176) * 0.36)) + 6, flexShrink: 0 }} />
            <span className="mb-hint">{P.title} : surtout {topZ}.</span>
            <div className="mb-sdh" style={{ marginTop: 14 }}><Ic n="dumb" s={16} /><span>À préparer</span></div>{mat}{prep}
            {!!lasts.length && <><div className="mb-sdh" style={{ marginTop: 14 }}><Ic n="clock" s={16} /><span>La dernière fois</span></div>
              <div className="sd-last">{lasts.map(({ y, l }) => <div key={y.it.id}><span>{y.it.name}</span><b>{l!.txt}</b><small>{l!.date}</small></div>)}</div></>}
          </section>
        ) : L0.kind === 'tab' && <div className="mb-yzn" style={R.rgt}><span className="mb-hint">Surtout {topZ}.</span><span className="sd-ap">À préparer</span>{mat}</div>}
        <div className="mb-ht" style={{ ...R.ht, opacity: R.ht.height ? undefined : 0 }}><Heat z={heat} /></div>

        <section className="mb-ply" style={R.ply} aria-hidden={!run}>
          {run && st && <>
            <div className={cls('mb-pin sd-pin', run.done && 'off')} style={{ '--k': P.color } as CSSProperties}>
              <div className="mb-ptop"><div className="mb-ring" style={{ width: ring, height: ring }}>
                <svg width={ring} height={ring} viewBox="0 0 264 264" aria-hidden="true">
                  <g className={cls('sd-rx', !tm && 'on')} fill="none" strokeWidth="16" transform="rotate(-90 132 132)"><circle cx="132" cy="132" r="118" stroke="var(--c2)" strokeDasharray={`${sg - gap} ${gap}`} />{Array.from({ length: segs }, (_, j) => <circle key={`${segs}-${j}`} className="sd-seg" cx="132" cy="132" r="118" stroke={j < segD ? 'var(--gn)' : s === 'break' ? 'var(--am)' : 'var(--k)'} strokeDasharray={`${sg - gap} ${CI - sg + gap}`} strokeDashoffset={-j * sg} opacity={j <= segD ? 1 : 0} />)}</g>
                  <g className={cls('sd-rx', tm && 'on')} fill="none" strokeWidth="16" transform="rotate(-90 132 132)"><circle cx="132" cy="132" r="118" stroke="var(--c2)" /><circle className={cls('mb-rg', (!tm || el === 0) && 'q')} cx="132" cy="132" r="118" stroke={tm?.kind === 'rest' || tm?.kind === 'up' ? 'var(--am)' : 'var(--k)'} strokeLinecap="round" strokeDasharray={CI} strokeDashoffset={!tm ? 0 : tm.kind === 'up' ? CI * (1 - Math.min(1, (el + 1) / 300)) : left === 0 ? CI : CI * (el === 0 ? 0 : 1 - (left - 1) / tm.total)} /></g>
                </svg>
                <div className="mb-num" role={tm ? 'timer' : undefined}><b style={{ fontSize: bf }}>{big}</b><small>{small}</small></div></div>
                <div className="mb-swp mb-pnm" key={`${run.k}-${loopN}`}><span className="mb-tag2" style={{ color: s === 'break' ? 'var(--am)' : 'var(--k)' }}>{over}</span><h3>{title}</h3><span className="mb-side1">{line}{take && <button className="sd-mt rig-op" key={c.it.id} onClick={() => openRig(c.it)} aria-label="Voir la charge en 3D"><LoadShot l={take} w={desk ? 168 : phone ? 104 : 140} h={desk ? 96 : phone ? 52 : 80} label={c.it.mount ?? c.it.load ?? ''} /></button>}{c.it.band && s !== 'break' && <span className="sd-mt"><BandPic kg={c.it.band} s={desk ? 1.35 : 1.15} /></span>}</span></div></div>
              <div className="sd-mid">{s === 'break' && !cool && prep}<ol className="mb-swp" key={`h${run.k}-${loopN}`}>{how.map((h, i) => <li key={i}><i>{i + 1}</i><p>{h}</p></li>)}</ol>
                {l0 && (s === 'set' || s === 'loop') && <span className="sd-ltm"><Ic n="clock" s={15} />Dernière fois, le {l0.date} : {l0.txt}</span>}</div>
              <div className="sd-bot">
                <div className="sd-chs">{chips.map((h) => <button key={h.k} className={cls('sd-ch', tm?.kind === h.k && 'on')} onClick={() => run0(h.k, h.t)}><Ic n={tm?.kind === h.k ? 'close' : 'clock'} s={15} />{tm?.kind === h.k ? 'Arrêter' : h.l}</button>)}
                  {s === 'loop' && lp!.taps == null && <button className="sd-ch" onClick={endLoop}><Ic n="check" s={15} w={3} />AMRAP terminé</button>}
                  {tight && take && take.kind !== 'pulley' && <button className="sd-ch" onClick={() => openRig(c.it)}><Ic n="dumb" s={15} />Voir la charge</button>}
                  {P.key === 'main' && s !== 'break' && <button className="sd-ouch" onClick={ouch}><Ic n="warn" s={15} />Ça fait mal{W >= 1700 ? ', passer au retour au calme' : ''}</button>}</div>
                <div className="sd-act"><button className="sd-sq" onClick={back} disabled={!run.k && !run.n} aria-label="Revenir en arrière"><Ic n="left" s={24} w={2.4} /></button><button className="sd-gob" onClick={next}><b>{act[0]}</b><small>{act[1]}</small></button></div>
              </div>
            </div>
            <div className={cls('mb-fin sd-fin', run.done && 'on')} aria-hidden={!run.done}><svg width="120" height="120" viewBox="0 0 150 150" aria-hidden="true"><circle className="mb-fc" cx="75" cy="75" r="66" fill="none" stroke="var(--gn)" strokeWidth="10" pathLength="1" /><path className="mb-fk" d="M48 77l19 19 36-40" fill="none" stroke="var(--gn)" strokeWidth="10" strokeLinecap="round" strokeLinejoin="round" pathLength="1" /></svg>
              <h3>Séance terminée</h3><p>{sum} La montre enverra les chiffres exacts.</p>
              <span className="mb-q">Une courbature, un bobo, une remarque ?</span><p>Sans bilan, la séance compte comme normale : 5 sur 10, sans bobo.</p>
              <button className="mb-cta" tabIndex={run.done ? 0 : -1} onClick={() => finish(true)}><Ic n="edit" s={18} c="#fff" />Faire le bilan</button><button className="mb-cta2" tabIndex={run.done ? 0 : -1} onClick={() => finish(false)}>Tout va bien, terminer</button><button className="sd-ouch" tabIndex={run.done ? 0 : -1} onClick={back}>Revenir à la séance</button></div>
          </>}
        </section>
        <button className="mb-cls" onClick={quit} aria-label="Quitter la séance" tabIndex={run ? 0 : -1}><Ic n="close" s={20} /></button>

        {phone && <>
          <div className="mb-ylo sd-ylo" style={{ top: HH - 14 - 54 - 14 - 100 }}><div className="mb-cnt"><span><b>{n0}</b> mouvements</span><span><b>{t0} min</b></span></div>{mat}</div>
          <div className="mb-yct"><button className="mb-cta" onClick={() => start()}><Ic n="play" s={20} c="#fff" />{go1}</button>{resumable ? <button className="mb-cta2" onClick={() => start(true)}>Du début</button> : x.activity ? <><a className="mb-cta2" href={`#seances/${x.activity.id}`} aria-label="Stats"><Ic n="chart" s={18} /></a><button className="mb-cta2" onClick={() => setBil(x)}><Ic n="edit" s={18} />{bilTxt}</button></> : late ? <button className="mb-cta2" onClick={() => ctx.moveSession(x, today)}><Ic n="move" s={18} />Aujourd’hui</button> : w965 && <span className="sd-wst"><Ic n="watch" s={18} />{x.date > today ? 'Bientôt sur la 965' : 'Sur ta 965'}</span>}</div>
        </>}
      </div>
      {rig && rigs[rig.at] && <RigModal key={`${rig.at}.${rig.part}`} list={rigs} start={rig.at} part={rig.part} when={run ? (st?.t === 'break' ? P.title : '') : ''} onClose={() => setRig(null)} />}
      {vary && (() => { const m = (run?.x ?? x).t.wod?.moves?.find((y) => y.key === vary); return m && <VaryModal m={m} when={s === 'set' ? `Série ${st!.n} sur ${c.n}` : M.title} onClose={() => setVary(null)} onPick={(n) => ctx.vary(run?.x ?? x, vary, n)} /> })()}
      {bil && <FeelModal config={config} acts={bil.activity ? [bil.activity] : []} open onClose={() => setBil(null)} title={bil.t.title} min={bil.activity?.durationS ? Math.round(bil.activity.durationS / 60) : null} value={ctx.feelOf(bil)} x={bil} guess={guess} onSave={async (f) => { await ctx.rate(bil, f); flash('Bilan enregistré.') }} />}
      <Modal open={rules} onClose={() => setRules(false)} title="Consignes" icon="info" color="#FF8B2B">
        {([
          ['clock', '#C8F26A', "Échauffement libre en plus si tu veux : 10 à 15 min de tapis, marche rapide, FC sous 130."],
          ['watch', '#93C5FD', "La 965 garde le temps : 10 s de mise en place entre les mouvements de mobilité, Lap pour repartir après chaque pause. À l'écran, aucun chrono ne part tout seul."],
          ['heart', '#FDBA74', 'Douleur au-dessus de 2 sur 10 dans le dos ou la jambe : on arrête la partie en cours et on passe au retour au calme.'],
          ...(note ? [['spark', '#FF8B2B', note]] : []),
          ...(x.adapted ?? []).map((a) => ['swap', '#C4B5FD', a]),
        ] as ['clock', string, string][]).map(([i, col, t]) => <div key={t} className="hf-mcard" style={{ flexDirection: 'row', alignItems: 'flex-start' }}><span style={{ width: 32, height: 32, flexShrink: 0, borderRadius: 16, background: col, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Ic n={i} s={16} c={DARK} /></span><span style={{ fontSize: 15, lineHeight: 1.45 }}>{t}</span></div>)}
      </Modal>
      {(toast ?? ctx.msg) && <div className={cls('mb-toast', (toast ?? ctx.msg)!.err && 'err')} role="status">{(toast ?? ctx.msg)!.t}</div>}
    </div>
  )
}
