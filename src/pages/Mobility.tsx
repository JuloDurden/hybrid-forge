import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent as RMouse, type PointerEvent as RPointer, type ReactNode } from 'react'
import body from '../data/body.json'
import { Ic, useTheme } from '../components/ui'
import { JOINTS } from '../components/BodyPick'
import { categorize, isoDay, logActivity, pad, parseDay, type Activity, type AppData } from '../lib/data'
import type { RepoConfig } from '../lib/github'
import { forYou, protoTitle, type Pick } from '../lib/mobToday'
import {
  BASE, bigOf, DURATIONS, fitToDuration, gearOf, KIND_FR, loadPerso, MOB_ZONES, MOVES, OWN, ownTimes, PROTOCOLS, saveLog, savePerso, sendToGarmin, takePending, thumbOf, totalSeconds,
  TRANSITION_S as TR, type MobFeel, type MobLog, type MobMove, type PlayStep, type Protocol,
} from '../lib/mobility'
import { usePlan } from '../lib/usePlan'

/** Mobilité : choisir, faire la séance et créer un protocole dans un seul écran qui se transforme. */

type Kd = MobMove['kind']
const KC: Record<Kd, string> = { dyn: 'var(--k-dyn)', stat: 'var(--k-stat)', mass: 'var(--k-mass)' }
const KINDS = Object.keys(KIND_FR) as Kd[]
type Fam = 'moi' | 'av' | 'ap' | 'bo' | 'mi'
const FAMS: [Fam, string][] = [['moi', 'Pour toi'], ['av', 'Avant la séance'], ['ap', 'Après la séance'], ['bo', 'Bobos'], ['mi', 'Les miens']]
const FAM_FR: Record<Fam, string> = { moi: 'Pour toi', av: 'Avant la séance', ap: 'Après la séance', bo: 'Petit bobo, sans gravité', mi: 'Ton protocole' }
// zones de mobilité -> zones de la silhouette, et l'inverse pour les filtres
const ZM: Record<string, Record<string, number>> = { 'Bas du dos': { Lombaires: 1 }, Thoracique: { Dos: 1, Trapèzes: 0.7 }, Hanches: { Hanches: 1, Abducteurs: 0.5 }, Pieds: { Pieds: 1, Chevilles: 0.6 }, Poignets: { Poignets: 1, 'Avant-bras': 0.6 } }
const RZ: Record<string, string[]> = { Lombaires: ['Bas du dos'], Dos: ['Thoracique'], Trapèzes: ['Thoracique', 'Cou'], Abducteurs: ['Hanches'], 'Avant-bras': ['Poignets'] }
const zoneFr = (z: string) => (z === 'Thoracique' ? 'haut du dos' : z.toLowerCase())
const ALL = Object.values(MOVES).sort((a, b) => Number(!thumbOf(a)) - Number(!thumbOf(b)) || a.name.localeCompare(b.name, 'fr'))
const NE = 20
// zones de la silhouette qui mènent à au moins un mouvement
const USED = new Set(ALL.flatMap((m) => m.zones))
const tappable = (z: string) => (RZ[z] ?? [z]).some((x) => USED.has(x))
const CI = 2 * Math.PI * 118
const ls = <T,>(k: string, d: T): T => { try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : d } catch { return d } }
const lsSet = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* stockage indisponible */ } }
const fold = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const ms = (s: number) => { const m = Math.floor(s / 60), r = s % 60; return m ? `${m} min${r ? ' ' + pad(r) : ''}` : `${s} s` }
const clock = (s: number) => `${Math.floor(s / 60)}:${pad(s % 60)}`
const cls = (...x: (string | false | null | undefined)[]) => x.filter(Boolean).join(' ')
const thumb = (id?: string | null): CSSProperties => { const t = id ? thumbOf(MOVES[id]) : null; return { backgroundImage: t ? `url("${t}")` : 'none' } }
const big = (id?: string | null): CSSProperties => { const m = id ? MOVES[id] : undefined, t = thumbOf(m); return { backgroundImage: t ? `url("${bigOf(m)}"), url("${t}")` : 'none' } }
const dur = (m: MobMove, s: number) => `${m.sides ? '2 × ' : ''}${s} s`

// ---------- Disposition : chaque panneau a sa place selon l'écran et l'état, le CSS anime le passage de l'une à l'autre ----------

type Kind = 'desk' | 'tab' | 'ph'
type Mode = 'pick' | 'play' | 'edit'
interface Box { left: number; top: number; width: number; height: number }
const box = (left: number, top: number, width: number, height: number): Box => ({ left: Math.round(left), top: Math.round(top), width: Math.round(width), height: Math.round(height) })
export const kindOf = (w: number): Kind => (w >= 1300 ? 'desk' : w >= 700 ? 'tab' : 'ph')

function layout(W: number, H0: number, mode: Mode) {
  const kind = kindOf(W)
  if (kind === 'desk') {
    const H = Math.max(H0, 720), T = 156, B = H - 20, big = W >= 1600
    const LW = big ? 300 : 250, RW = big ? 360 : 270, RL = W - 20 - RW, SL = 100 + LW + 28, SW = RL - 28 - SL
    const PW = Math.max(460, Math.min(618, W * 0.322)), sw = W - 48 - 24 - PW, sh = Math.min(sw * 0.5625, H - 24 - 16 - 24 - 230), ring = Math.max(150, Math.min(240, sh * 0.35))
    const XW = big ? 620 : 500, xl = 100 + XW + 16, xm = big ? 388 : 320, xs = W - 20 - xm - 16 - xl, xa = B - T - 16 - (H < 860 ? 300 : 350), xh = Math.max(Math.min(xs * 0.5625, xa), Math.min(xa, 270))
    const pickS = Math.round(Math.max(340, (B - T) * 0.595))
    const R = {
      lft: box(100, T, LW, B - T), rgt: box(RL, T, RW, B - T), ply: box(24 + sw + 24, 24, PW, sh), xp: box(100, T, XW, B - T), xm: box(W - 20 - xm, T, xm, xh),
      stg: mode === 'play' ? box(24, 24, sw, sh) : mode === 'edit' ? box(xl, T, xs, xh) : box(SL, T, SW, pickS),
      flm: mode === 'play' ? box(24, 24 + sh + 16, W - 48, H - 24 - sh - 16 - 24) : mode === 'edit' ? box(xl, T + xh + 16, W - 20 - xl, B - T - xh - 16) : box(SL, T + pickS + 14, SW, B - T - pickS - 14),
      ht: mode === 'play' ? box(24 + sw + 24 + PW - 24 - Math.min(264, PW * 0.42), 24 + 30 + ring + 30, Math.min(264, PW * 0.42), Math.max(110, Math.min(256, sh - 30 - ring - 30 - 128)))
        : mode === 'edit' ? box(big ? 120 : 112, T + 20, big ? 286 : 200, 270) : box(RL, T + 50, RW, Math.min(300, (B - T) * 0.36)),
    }
    return { kind, H, ring, R, pad: 48 }
  }
  if (kind === 'tab') {
    const land = W > H0, H = Math.max(H0, 660), low = H < 800
    if (mode !== 'play') {
      const fh = land ? (low ? 178 : 214) : Math.min(300, H - 640), sh = H - 82 - 14 - 88 - 14 - fh - 16
      const S = land ? sh : Math.min(sh, 480), f = land ? fh : H - 82 - 14 - 88 - 14 - S - 16
      return { kind, H, ring: 172, pad: 40, R: {
        stg: box(24, 82, W - 48 - 252, S), rgt: box(W - 24 - 236, 82, 236, S), ht: box(W - 24 - 224, 94, 212, 162), lft: box(24, 82 + S + 14, W - 48, 88), flm: box(24, H - 16 - f, W - 48, f), ply: land ? box(W - 364, 16, 348, H - 32) : box(16, H - 486, W - 32, 470), xp: box(0, 0, 0, 0), xm: box(0, 0, 0, 0) } }
    }
    if (land) {
      const sw = W - 48 - 348, sh = Math.min(sw * 0.5625, H - 48 - 220)
      return { kind, H, ring: 172, pad: 40, R: { stg: box(16, 16, sw, sh), flm: box(16, 32 + sh, sw, H - 48 - sh), ply: box(32 + sw, 16, 348, H - 32), ht: box(W - 170, 46, 134, 156), rgt: box(W - 24 - 236, 82, 236, 392), lft: box(24, H, W - 48, 88), xp: box(0, 0, 0, 0), xm: box(0, 0, 0, 0) } }
    }
    const sh = Math.min((W - 32) * 0.5625, H - 48 - 470 - 170), pt = H - 16 - 470
    return { kind, H, ring: 150, pad: 40, R: { stg: box(16, 16, W - 32, sh), flm: box(16, 32 + sh, W - 32, pt - 48 - sh), ply: box(16, pt, W - 32, 470), ht: box(W - 250, pt + 130, 204, 210), rgt: box(W - 24 - 236, 82, 236, 392), lft: box(24, H, W - 48, 88), xp: box(0, 0, 0, 0), xm: box(0, 0, 0, 0) } }
  }
  const H = Math.max(H0, 600), low = H < 720, z = { rgt: box(0, 0, 0, 0), xp: box(0, 0, 0, 0), xm: box(0, 0, 0, 0) }
  if (mode === 'play') {
    const sw = W - 16, sh = Math.min(sw * 0.5625, H - 8 - 8 - 78 - 8 - 8 - (low ? 400 : 440)), S = Math.max(150, sh), pt = 8 + S + 8 + 78 + 8, ring = low ? 112 : 132
    return { kind, H, ring, pad: 24, R: { ...z, stg: box(8, 8, sw, S), flm: box(8, 16 + S, sw, 78), ply: box(8, pt, sw, H - pt - 8), ht: box(W - 136, pt + 18 + ring + 16, 116, Math.min(124, H - pt - 8 - ring - 150)), lft: box(0, H, W, 72) } }
  }
  const lh = low ? 60 : 72, fh = low ? 100 : 122, ct = H - 14 - 54, lo = ct - 14 - 100, ft = lo - 10 - fh, st = 108 + lh + 12
  return { kind, H, ring: 132, pad: 32, R: { ...z, lft: box(0, 108, W, lh), stg: box(16, st, W - 32, ft - 12 - st), flm: box(0, ft, W, fh), ht: box(16, lo, 112, 100), ply: box(8, H - 440, W - 16, 432) } }
}

function useViewport() {
  const get = () => ({ w: window.innerWidth, h: window.innerHeight })
  const [v, set] = useState(get)
  useEffect(() => { const f = () => set(get()); window.addEventListener('resize', f); return () => window.removeEventListener('resize', f) }, [])
  return v
}

// ---------- Petits morceaux ----------

/** Deux calques : le nouveau contenu apparaît en fondu par-dessus l'ancien, une fois son image chargée. */
function useFade(id: string | null) {
  const [s, set] = useState<{ a: string | null; b: string | null; top: 'a' | 'b' }>({ a: id, b: null, top: 'a' })
  useEffect(() => {
    let ok = true
    const go = () => { if (ok) set((p) => ((p.top === 'a' ? p.a : p.b) === id ? p : p.top === 'a' ? { ...p, b: id, top: 'b' } : { ...p, a: id, top: 'a' })) }
    const t = id ? thumbOf(MOVES[id]) : null
    if (!t) go()
    else { const im = new Image(); im.onload = go; im.onerror = go; im.src = t }
    return () => { ok = false }
  }, [id])
  return s
}
function FrameImg({ id, hd }: { id: string | null; hd?: boolean }) {
  const f = useFade(id), small = hd ? big : thumb
  return <><u><Ic n="yoga" s={28} c="var(--m)" /></u><i className={cls(f.top === 'a' && thumbOf(MOVES[f.a ?? '']) && 'on')} style={small(f.a)} /><i className={cls(f.top === 'b' && thumbOf(MOVES[f.b ?? '']) && 'on')} style={small(f.b)} /></>
}
function StageImg({ id }: { id: string | null }) {
  const f = useFade(id)
  const pic = (x: string | null) => !!x && !thumbOf(MOVES[x])
  return <>{(['a', 'b'] as const).map((k) => <div key={k} className={cls('mb-im', f.top === k && 'on')}>{pic(f[k]) ? <u><Ic n="yoga" s={120} c="#4A4A52" w={1.4} /><span>Pas encore d'image, suis les consignes</span></u> : <i style={big(f[k])} />}</div>)}</>
}

/** Les chiffres défilent jusqu'à leur nouvelle valeur. */
function useCount(target: number, step = 1) {
  const [v, set] = useState(target)
  const cur = useRef(target)
  useEffect(() => {
    const a = cur.current, t0 = performance.now(); let r = 0
    if (a === target) return
    const f = (t: number) => { const k = Math.min(1, Math.max(0, (t - t0) / 700)), e = 1 - (1 - k) ** 3; cur.current = k < 1 ? Math.round((a + (target - a) * e) / step) * step : target; set(cur.current); if (k < 1) r = requestAnimationFrame(f) }
    r = requestAnimationFrame(f)
    return () => cancelAnimationFrame(r)
  }, [target, step])
  return v
}

type Poly = [string, string | null]
const BODY = body as { anterior: Poly[]; posterior: Poly[] }
function Heat({ z, sel, onZone }: { z: Record<string, number>; sel?: string[]; onZone?: (z: string) => void }) {
  const mx = Math.max(...Object.values(z), 1), q = (k: string) => Math.round(((z[k] ?? 0) / mx) * 100)
  const st = (k: string): CSSProperties => ({ fill: `color-mix(in srgb, #ED4F01 ${q(k)}%, var(--heat0))` })
  const c = (k: string, b: string) => cls(b, sel?.includes(k) && 'sel', onZone && tappable(k) && 'tap')
  return (
    <div className="mb-heat">
      {(['anterior', 'posterior'] as const).map((side) => (
        <div className="mb-hfig" key={side}>
          <svg viewBox="-4 -2 108 226" role="img" aria-label={side === 'anterior' ? 'Zones travaillées, face' : 'Zones travaillées, dos'}>
            {BODY[side].map(([p, k], i) => (k ? <polygon key={i} className={c(k, 'mb-hz')} points={p} style={st(k)} onClick={onZone && tappable(k) ? () => onZone(k) : undefined}><title>{k}</title></polygon> : <polygon key={i} className="mb-bh" points={p} />))}
            {JOINTS.filter((j) => j.side === side).flatMap((j) => j.pts.map(([x, y], i) => <circle key={j.label + i} className={c(j.label, 'mb-jt')} cx={x} cy={y} r="5.5" style={{ ...st(j.label), opacity: q(j.label) || sel?.includes(j.label) ? 1 : 0.35 }} onClick={onZone && tappable(j.label) ? () => onZone(j.label) : undefined}><title>{j.label}</title></circle>))}
          </svg>
          <span>{side === 'anterior' ? 'Face' : 'Dos'}</span>
        </div>
      ))}
    </div>
  )
}

let audio: AudioContext | null = null
function beep(f = 880, d = 160) {
  try {
    audio = audio ?? new AudioContext()
    const o = audio.createOscillator(), g = audio.createGain()
    o.frequency.value = f; g.gain.value = 0.08; o.connect(g); g.connect(audio.destination); o.start(); o.stop(audio.currentTime + d / 1000)
  } catch { /* pas de son */ }
}

interface Item { i: number; id: string; s: number }
const itemsOf = (steps: PlayStep[]): Item[] => [...new Map(steps.map((x) => [x.i ?? 0, { i: x.i ?? 0, id: x.move.id, s: x.seconds }])).values()]
interface Ed { k: number; id: string; s: number; st: boolean }
interface Edit { id: string | null; name: string; over: string; items: Ed[]; sel: number | null; note?: string; dirty: boolean }
interface Run { k: number; phase: 'prep' | 'work'; left: number; paused: boolean; done: boolean; quick: boolean; spent: number }
const weight = (x: { id: string; s: number }) => x.s * (MOVES[x.id].sides ? 2 : 1)

// ---------- Écran ----------

export function MobilityPage({ config, data, onLog }: { config: RepoConfig; data: AppData; onLog: (a: Activity) => void }) {
  const { w: W, h: H } = useViewport()
  const [theme, toggleTheme] = useTheme()
  const today = isoDay(new Date())
  const ctx = usePlan(config, data)
  const root = useRef<HTMLDivElement>(null)
  const [toast, setToast] = useState<{ t: string; err?: boolean } | null>(null)
  const tt = useRef(0)
  const flash = useCallback((t: string, err = false) => { setToast({ t, err }); clearTimeout(tt.current); tt.current = window.setTimeout(() => setToast(null), 5000) }, [])

  // ----- protocoles
  const [focus, setFocus] = useState<string[]>(() => ls('hf.mob.focus', ['Hanches', 'Thoracique', 'Chevilles']))
  const [perso, setPerso] = useState<Protocol[]>([])
  const [extra, setExtra] = useState<Protocol | null>(null) // protocole ouvert depuis la Bibliothèque
  useEffect(() => { loadPerso(config).then((r) => setPerso(r.data.protocols)).catch(() => {}) }, [config])
  const mine = useMemo(() => forYou(data, ctx.all, focus, today), [data, ctx.all, focus, today])
  const lists = useMemo((): Record<Fam, Pick[]> => {
    const of = (t: Protocol['type']) => PROTOCOLS.filter((p) => p.type === t).map((p) => ({ p, why: p.sub ?? '' }))
    return { moi: extra ? [{ p: extra, why: 'Ouvert depuis la Bibliothèque' }, ...mine.filter((x) => x.p.id !== extra.id)] : mine, av: of('activation'), ap: of('recuperation'), bo: of('bobo'), mi: perso.map((p) => ({ p, why: 'Ton protocole' })) }
  }, [mine, perso, extra])
  const [fam, setFam] = useState<Fam>('moi')
  const [pid, setPid] = useState<string | null>(null)
  const [min, setMinS] = useState<number>(() => { const v = ls('hf.mob.min', 15); return (DURATIONS as readonly number[]).includes(v) ? v : 15 })
  const [ownOff, setOwnOff] = useState(false) // protocole réglé à la main : ses propres durées, sauf si une durée est choisie
  const pick = lists[fam].find((x) => x.p.id === pid) ?? (fam === 'mi' && !lists.mi.length ? lists.moi[0] : lists[fam][0])
  const pro = pick.p
  const own = ownTimes(pro), minutes = own && !ownOff ? OWN : min
  const steps = useMemo(() => fitToDuration(pro.steps, minutes), [pro, minutes])
  const items = useMemo(() => itemsOf(steps), [steps])
  const [sel, setSel] = useState(-1)
  const [sent, setSent] = useState<'no' | 'run' | 'ok'>('no')
  const [noteOpen, setNoteOpen] = useState(false)
  const show = (f: Fam, id: string | null) => { setFam(f); setPid(id); setSel(-1); setSent('no'); setOwnOff(false); setNoteOpen(false) }
  const setMin = (d: number) => { setOwnOff(d !== OWN); if (d !== OWN) { setMinS(d); lsSet('hf.mob.min', d) } setSent('no') }
  const toggleFocus = (z: string) => {
    const t = (RZ[z] ?? [z]).find((x) => MOB_ZONES.includes(x))
    if (!t) return
    const n = focus.includes(t) ? focus.filter((x) => x !== t) : [...focus, t]
    setFocus(n); lsSet('hf.mob.focus', n); setSel(-1)
  }

  // ----- création
  const [ed, setEd] = useState<Edit | null>(null)
  const edRef = useRef(ed); edRef.current = ed
  const upd = (f: (e: Edit) => Partial<Edit>) => setEd((e) => (e ? { ...e, dirty: true, ...f(e) } : e))
  const [peek, setPeek] = useState<string | null>(null)
  const [zone, setZone] = useState<string | null>(null)
  const [kf, setKf] = useState<Kd | null>(null)
  const [q, setQ] = useState('')
  const [drag, setDrag] = useState<{ k: number; dx: number } | null>(null)
  const [rez, setRez] = useState<number | null>(null)
  const [ask, setAsk] = useState<'out' | 'del' | null>(null)
  const openEdit = useCallback((p: Protocol | null, mode: 'new' | 'copy' | 'edit', from?: Item[]) => {
    if (kindOf(window.innerWidth) !== 'desk') { flash("La création de protocole se fait sur l'ordinateur.", true); return }
    const it = (from ?? itemsOf(fitToDuration(p?.steps ?? [], p && ownTimes(p) ? OWN : 15))).slice(0, NE)
    const list = it.map((x, k): Ed => ({ k, id: x.id, s: x.s, st: (p?.steps[x.i]?.prio ?? 1) === 1 }))
    setEd({ id: mode === 'edit' ? p!.id : null, name: mode === 'new' ? 'Mon protocole' : mode === 'edit' ? p!.title : `${protoTitle(p!)}, à ma façon`, over: mode === 'new' ? 'Nouveau protocole' : mode === 'edit' ? 'Ton protocole' : `Copie de « ${protoTitle(p!)} »`, items: list, sel: list[0]?.k ?? null, note: p?.note, dirty: false })
    setPeek(list[0]?.id ?? null); setZone(null); setKf(null); setQ(''); setAsk(null); setSent('no')
  }, [flash])
  // ouverture depuis la Bibliothèque
  useEffect(() => {
    const x = takePending()
    if (!x) return
    if (x.p && x.action === 'show') { setExtra(x.p); setFam('moi'); setPid(x.p.id); if (x.minutes) setMinS(x.minutes) }
    else openEdit(x.p ?? null, x.action === 'show' ? 'new' : x.action)
  }, [openEdit])

  const EW = useRef(1116)
  const scale = (l: Ed[]) => EW.current / Math.max(600, l.reduce((t, x) => t + weight(x), 0))
  const dr = useRef<{ x0: number; s0: number; c: number; k: number; rez: boolean } | null>(null)
  const grab = (k: number, e: RPointer, r: boolean) => {
    const E = edRef.current, x = E?.items.find((y) => y.k === k)
    if (!E || !x) return
    e.preventDefault(); if (r) e.stopPropagation()
    dr.current = { x0: e.clientX, s0: x.s, c: scale(E.items), k, rez: r }
    setEd({ ...E, sel: k }); setPeek(x.id)
    if (r) setRez(k); else setDrag({ k, dx: 0 })
  }
  useEffect(() => {
    const mv = (e: PointerEvent) => {
      const d = dr.current, E = edRef.current
      if (!d || !E) return
      const dx = e.clientX - d.x0, x = E.items.find((y) => y.k === d.k)
      if (!x) return
      if (d.rez) {
        const v = Math.max(20, Math.min(150, Math.round((d.s0 + dx / d.c / weight({ id: x.id, s: 1 })) / 5) * 5))
        if (v !== x.s) setEd({ ...E, dirty: true, items: E.items.map((y) => (y.k === d.k ? { ...y, s: v } : y)) })
        return
      }
      const z = scale(E.items), l = [...E.items], i = l.findIndex((y) => y.k === d.k), at = (n: number) => l.slice(0, n).reduce((t, y) => t + weight(y) * z, 0), left = at(i), w = weight(l[i]) * z, c = left + dx + w / 2
      let j = 0, a = 0
      l.forEach((y, n) => { if (n === i) return; const wy = weight(y) * z; if (c > a + wy / 2 + (n > i ? w : 0)) j++; a += wy })
      if (j === i) { setDrag({ k: d.k, dx }); return }
      const [it] = l.splice(i, 1); l.splice(j, 0, it)
      d.x0 += at(j) - left
      const next = { ...E, dirty: true, items: l }
      edRef.current = next; setEd(next); setDrag({ k: d.k, dx: e.clientX - d.x0 })
    }
    const up = () => { if (!dr.current) return; dr.current = null; setDrag(null); setRez(null) }
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up)
    return () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up) }
  }, [])
  const film = useRef<HTMLDivElement>(null)
  const addMove = (id: string, e: RMouse<HTMLElement>) => {
    const E = edRef.current
    if (!E) return
    if (E.items.length >= NE) { flash(`${NE} mouvements au maximum.`, true); return }
    const it: Ed = { k: Math.max(-1, ...E.items.map((x) => x.k)) + 1, id, s: BASE[MOVES[id].kind], st: E.items.length < 2 }
    const next = { ...E, dirty: true, items: [...E.items, it], sel: it.k }
    edRef.current = next; setPeek(id)
    const a = e.currentTarget.firstElementChild?.getBoundingClientRect(), b = film.current?.getBoundingClientRect()
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (!a || !b || calm || !root.current) { setEd(next); return }
    // la photo s'envole de la grille vers sa place dans la pellicule
    const c = scale(next.items), x = E.items.reduce((t, y) => t + weight(y), 0) * c, f = document.createElement('div')
    f.className = 'mb-xfly'; Object.assign(f.style, { backgroundImage: thumb(id).backgroundImage as string, left: a.left + 'px', top: a.top + 'px', width: a.width + 'px', height: a.height + 'px' })
    root.current.appendChild(f)
    f.animate([{ opacity: 1 }, { left: `${b.left + x}px`, top: `${b.top}px`, width: `${weight(it) * c - 5}px`, height: `${b.height - 52}px`, opacity: 1, offset: 0.82 }, { left: `${b.left + x}px`, top: `${b.top}px`, width: `${weight(it) * c - 5}px`, height: `${b.height - 52}px`, opacity: 0 }], { duration: 620, easing: 'cubic-bezier(.5,0,.2,1)' }).onfinish = () => f.remove()
    window.setTimeout(() => setEd((cur) => (cur ? { ...cur, dirty: true, items: cur.items.some((y) => y.k === it.k) ? cur.items : [...cur.items, it], sel: it.k } : cur)), 330)
  }
  const edSel = ed?.items.find((x) => x.k === ed.sel) ?? null
  const put = (f: (x: Ed) => Ed) => upd((e) => ({ items: e.items.map((x) => (x.k === e.sel ? f(x) : x)) }))
  const removeSel = () => upd((e) => { const i = e.items.findIndex((x) => x.k === e.sel), l = e.items.filter((x) => x.k !== e.sel), n = l[Math.min(i, l.length - 1)]; setPeek(n?.id ?? null); return { items: l, sel: n?.k ?? null } })
  const sortEd = () => { const o = { mass: 0, dyn: 1, stat: 2 }; upd((e) => ({ items: e.items.map((x, i) => ({ x, i })).sort((a, b) => o[MOVES[a.x.id].kind] - o[MOVES[b.x.id].kind] || a.i - b.i).map((y) => y.x) })) }
  const edProto = useMemo((): Protocol | null => (ed ? { id: ed.id ?? 'p-essai', type: 'perso', title: ed.name.trim() || 'Mon protocole', sub: `${ed.items.length} mouvement${ed.items.length > 1 ? 's' : ''}`, note: ed.note, steps: ed.items.map((x) => ({ id: x.id, prio: x.st ? 1 : 2, s: x.s })) } : null), [ed])
  const [saving, setSaving] = useState(false)
  async function writePerso(f: (l: Protocol[]) => Protocol[], label: string) {
    const r = await loadPerso(config), l = f(r.data.protocols)
    await savePerso(config, { protocols: l }, r.sha, label); setPerso(l)
  }
  const saveEd = async () => {
    if (!edProto || !ed?.items.length || saving) return
    setSaving(true)
    const p = { ...edProto, id: ed.id ?? 'p-' + Date.now() }
    try {
      await writePerso((l) => (l.some((x) => x.id === p.id) ? l.map((x) => (x.id === p.id ? p : x)) : [...l, p]), `mobilité: protocole ${p.title}`)
      setEd(null); show('mi', p.id); flash('Protocole enregistré dans « Les miens ».')
    } catch (e) { flash((e as Error).message, true) }
    setSaving(false)
  }
  const deleteEd = async () => {
    if (!ed?.id) return
    if (ask !== 'del') { setAsk('del'); window.setTimeout(() => setAsk((a) => (a === 'del' ? null : a)), 4000); return }
    const id = ed.id
    try { await writePerso((l) => l.filter((x) => x.id !== id), 'mobilité: suppression protocole'); setEd(null); show('mi', null); flash('Protocole supprimé.') } catch (e) { flash((e as Error).message, true) }
  }
  const outEd = () => { if (ed?.dirty && ask !== 'out') { setAsk('out'); window.setTimeout(() => setAsk((a) => (a === 'out' ? null : a)), 4000); return } setEd(null); setAsk(null) }

  // ----- séance
  const [seq, setSeq] = useState<{ p: Protocol; steps: PlayStep[]; items: Item[]; start: string; id: string } | null>(null)
  const [run, setRun] = useState<Run | null>(null)
  const [feel, setFeel] = useState<MobFeel | null>(null)
  const logged = useRef<MobLog | null>(null)
  const [videoOf, setVideoOf] = useState<string | null>(null) // la vidéo ne s'ouvre que pour le mouvement où elle est demandée
  const start = (p: Protocol, st: PlayStep[]) => {
    if (!st.length) return
    beep(660, 60) // débloque le son sur iPhone
    const d = new Date()
    logged.current = null; setFeel(null); setNoteOpen(false)
    setSeq({ p, steps: st, items: itemsOf(st), start: `${isoDay(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`, id: 'app-' + d.getTime() })
    setRun({ k: 0, phase: 'prep', left: TR, paused: false, done: false, quick: true, spent: 0 })
  }
  const go = useCallback((n: number) => setRun((r) => { if (!r || r.done || !seq) return r; const k = r.k + n; return k < 0 ? r : k >= seq.steps.length ? { ...r, done: true } : { ...r, k, phase: 'prep', left: TR, quick: true } }), [seq])
  const on = !!run && !run.done && !run.paused
  const leftRef = useRef(0); leftRef.current = run?.left ?? 0
  useEffect(() => {
    if (!on || !seq) return
    const end = Date.now() + leftRef.current * 1000 // l'heure fait foi : pas de retard si l'onglet ralentit
    const t = window.setInterval(() => {
      const left = Math.ceil((end - Date.now()) / 1000)
      setRun((r) => {
        if (!r || r.left === left) return r
        const spent = r.spent + Math.max(0, Math.min(3, r.left - left))
        if (left > 0) return { ...r, left, quick: false, spent }
        if (r.phase === 'prep') return { ...r, phase: 'work', left: seq.steps[r.k].seconds, quick: true, spent }
        return r.k + 1 >= seq.steps.length ? { ...r, done: true, spent } : { ...r, k: r.k + 1, phase: 'prep', left: TR, quick: true, spent }
      })
    }, 200)
    return () => clearInterval(t)
  }, [on, run?.k, run?.phase, seq])
  // sons : début, fin, trois dernières secondes
  const rk = run ? `${run.k}-${run.phase}` : ''
  const prev = useRef('')
  useEffect(() => {
    if (!run) { prev.current = ''; return }
    if (run.done) { beep(990, 400); return }
    if (prev.current && prev.current !== rk) beep(run.phase === 'work' ? 880 : 520)
    else if (run.phase === 'work' && run.left <= 3 && !run.paused) beep(660, 80)
    prev.current = rk
  }, [rk, run?.left, run?.done]) // eslint-disable-line react-hooks/exhaustive-deps

  /** Garde la séance dans le Journal. Une séance à peine commencée ne compte pas. */
  const total = seq ? totalSeconds(seq.steps) : 0
  const counts = !!run && !!seq && run.spent >= Math.max(60, total * 0.4)
  const keep = (f?: MobFeel) => {
    if (!run || !seq || !counts) return
    const z: Record<string, number> = {}
    seq.items.forEach((x) => MOVES[x.id].zones.forEach((k) => { z[k] = (z[k] ?? 0) + weight(x) }))
    const x: MobLog = { id: seq.id, start: seq.start, protocol: seq.p.id, title: protoTitle(seq.p), seconds: Math.round(run.spent), moves: seq.items.length, zones: Object.keys(z).sort((a, b) => z[b] - z[a]).slice(0, 3), ...(f ? { feel: f } : {}) }
    const first = !logged.current
    logged.current = x
    if (first) onLog(logActivity(x))
    saveLog(config, x).catch(() => window.setTimeout(() => saveLog(config, x).catch((e) => flash((e as Error).message, true)), 2500))
  }
  useEffect(() => { if (run?.done && !logged.current) keep() }, [run?.done]) // eslint-disable-line react-hooks/exhaustive-deps
  const curId = run && seq ? seq.steps[run.k].move.id : null
  useEffect(() => setVideoOf(null), [curId])
  const quit = useCallback(() => { setRun(null); setSel(-1) }, [])
  const close = () => {
    if (run && !run.done && counts) { keep(); flash(`Séance arrêtée : ${ms(Math.round(run.spent))} gardées dans ton Journal.`) }
    else if (run?.done && feel && logged.current?.feel !== feel) keep(feel)
    quit()
  }
  // l'écran reste allumé pendant la séance
  const playing = !!run
  useEffect(() => {
    if (!playing) return
    let lock: { release: () => Promise<void> } | null = null, off = false
    const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } }
    const ask = () => { if (document.visibilityState === 'visible') nav.wakeLock?.request('screen').then((l) => { if (off) l.release().catch(() => {}); else lock = l }).catch(() => {}) }
    ask(); document.addEventListener('visibilitychange', ask); document.body.classList.add('mb-playing')
    return () => { off = true; document.removeEventListener('visibilitychange', ask); document.body.classList.remove('mb-playing'); lock?.release().catch(() => {}) }
  }, [playing])
  const keys = useRef<(e: KeyboardEvent) => void>(() => {})
  keys.current = (e) => {
    if (/INPUT|TEXTAREA/.test((e.target as HTMLElement).tagName)) return
    if (run) {
      if (e.key === 'Escape') close()
      else if (e.key === ' ') { e.preventDefault(); setRun((r) => r && { ...r, paused: !r.paused }) }
      else if (e.key === 'ArrowRight') go(1)
      else if (e.key === 'ArrowLeft') go(-1)
    } else if (ed && e.key === 'Escape') outEd()
    else if (ed && (e.key === 'Delete' || e.key === 'Backspace') && edSel) removeSel()
  }
  useEffect(() => { const k = (e: KeyboardEvent) => keys.current(e); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k) }, [])

  // ----- ce qui est affiché
  const mode: Mode = run ? 'play' : ed ? 'edit' : 'pick'
  const L = useMemo(() => layout(W, H, mode), [W, H, mode]), R = L.R, phone = L.kind === 'ph', desk = L.kind === 'desk'
  const playSteps = run && seq ? seq : null
  const film0 = playSteps?.items ?? items
  const cur = playSteps && run ? playSteps.steps[run.k] : null
  const it = cur ? film0.find((x) => x.i === cur.i) ?? film0[0] : film0.find((x) => x.i === sel) ?? film0[0]
  const cid = run ? cur!.move.id : ed ? peek ?? it?.id : it?.id
  const m = MOVES[cid ?? ''] as MobMove | undefined
  const video = !!run && videoOf === cid
  const inner = R.flm.width - L.pad
  if (mode === 'edit') EW.current = inner
  const full = film0.reduce((t, x) => t + weight(x), 0) || 1
  const fw = phone && !run ? Math.max(inner, 860) : inner
  const slots = Math.max(26, ...film0.map((x) => x.i + 1))
  const n0 = useCount(items.length), t0 = useCount(totalSeconds(steps), 5)
  const heat = useMemo(() => {
    const src = run && !run.done && cid ? [{ id: cid, s: 1 }] : ed ? ed.items : film0, z: Record<string, number> = {}
    src.forEach((x) => MOVES[x.id].zones.forEach((k) => Object.entries(ZM[k] ?? { [k]: 1 }).forEach(([a, v]) => { z[a] = (z[a] ?? 0) + v * weight(x) })))
    return z
  }, [run, ed, film0, cid])
  const topZones = useMemo(() => { const z: Record<string, number> = {}; film0.forEach((x) => MOVES[x.id].zones.forEach((k) => { z[k] = (z[k] ?? 0) + weight(x) })); return Object.keys(z).sort((a, b) => z[b] - z[a]).slice(0, 3).map(zoneFr).join(', ') }, [film0])
  const isFlow = mode === 'pick' && pro.type === 'flow' && pro.id === 'flow-' + today
  const swap = (k: ReactNode) => String(k)

  // régularité
  const reg = useMemo(() => {
    const now = parseDay(today), mo = Array.from({ length: 9 }, (_, i) => { const d = new Date(now.getFullYear(), now.getMonth() - 8 + i, 1); return { k: isoDay(d).slice(0, 7), l: 'JFMAMJJASOND'[d.getMonth()], n: 0 } })
    const days = new Set(data.activities.filter((a) => categorize(a, data.profile?.activityRules) === 'mobility').map((a) => a.start.slice(0, 10)))
    days.forEach((d) => { const x = mo.find((y) => y.k === d.slice(0, 7)); if (x) x.n++ })
    const last = [...days].sort().at(-1), next = ctx.all.find((x) => x.date >= today && !x.activity && (x.t.kind === 'mobility' || x.t.mob))
    const f = (d: string) => (d === today ? "aujourd'hui" : 'le ' + parseDay(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }))
    return { mo, max: Math.max(4, ...mo.map((x) => x.n)), txt: `${last ? `Dernière séance ${f(last)}.` : 'Aucune séance enregistrée pour le moment.'}${next ? ` Prochaine au plan : ${next.date === today ? "aujourd'hui" : parseDay(next.date).toLocaleDateString('fr-FR', { weekday: 'long' })}, ${next.t.title}.` : ''}` }
  }, [data, ctx.all, today])

  const send = async (name: string, st: PlayStep[]) => {
    if (sent === 'run' || !st.length) return
    setSent('run')
    try { await sendToGarmin(config, name, today, st); setSent('ok'); flash("Envoyé : la séance arrive sur la 965 d'ici 1 à 2 minutes.") } catch (e) { setSent('no'); flash((e as Error).message, true) }
  }
  const sl = sent === 'run' ? 'Envoi…' : sent === 'ok' ? 'Envoyé à la 965' : 'Envoyer à la 965'
  const durs: { v: number; l: ReactNode }[] = [...DURATIONS.map((d) => ({ v: d as number, l: <>{d}<small> min</small></> })), ...(own ? [{ v: OWN, l: <span className="mb-own">Réglé</span> }] : [])]
  const dursUi = (
    <div className="mb-dur" style={{ gridTemplateColumns: `repeat(${durs.length}, 1fr)` }}>
      <span className="mb-pil" style={{ width: `calc((100% - 10px) / ${durs.length})`, transform: `translateX(${durs.findIndex((x) => x.v === minutes) * 100}%)` }} />
      {durs.map((x) => <button key={x.v} className={cls(minutes === x.v && 'on')} aria-pressed={minutes === x.v} onClick={() => setMin(x.v)}>{x.l}</button>)}
    </div>
  )

  // création : filtres et bilan
  const fq = fold(q.trim()), zz = zone ? RZ[zone] ?? [zone] : null
  const found = useMemo(() => (ed ? ALL.filter((x) => (!kf || x.kind === kf) && (!zz || x.zones.some((y) => zz.includes(y))) && (!fq || fold(`${x.name} ${x.en ?? ''}`).includes(fq))) : []), [!!ed, kf, zone, fq]) // eslint-disable-line react-hooks/exhaustive-deps
  const E = ed?.items ?? [], ez = scale(E), wt = E.reduce((t, x) => t + weight(x), 0) || 1
  const pos = new Map<number, number>(); let ax = 0
  E.forEach((x) => { pos.set(x.k, ax); ax += weight(x) * ez })
  const share = (k: Kd) => (E.filter((x) => MOVES[x.id].kind === k).reduce((t, x) => t + weight(x), 0) / wt) * 100
  const kd = (x?: Ed) => (x ? MOVES[x.id].kind : null), gear = [...new Set(E.flatMap((x) => gearOf(MOVES[x.id])))], ess = E.filter((x) => x.st).length
  const st4 = (b: boolean) => (!E.length ? '' : b ? 'ok' : 'ko')
  const checks: [string, string][] = [
    [st4(kd(E[0]) !== 'stat'), !E.length || kd(E[0]) !== 'stat' ? 'Commence en mouvement' : 'Commence plutôt par du rouleau ou du dynamique'],
    [st4(kd(E.at(-1)) === 'stat'), !E.length || kd(E.at(-1)) === 'stat' ? 'Finit par un maintien, pour relâcher' : 'Finis plutôt par un maintien, pour relâcher'],
    [st4(ess > 0), ess ? `Version courte : ${ess} mouvement${ess > 1 ? 's essentiels' : ' essentiel'}` : 'Marque les essentiels, prioritaires en version courte'],
    [st4(true), !E.length ? 'Matériel nécessaire' : gear.length ? `Matériel : ${gear.join(', ')}` : 'Sans matériel'],
  ]

  const elapsed = playSteps && run ? (run.done ? total : playSteps.steps.slice(0, run.k).reduce((t, x) => t + x.seconds + TR, 0) + (run.phase === 'prep' ? TR - run.left : TR + cur!.seconds - run.left)) : 0
  const du = run?.phase === 'prep' ? TR : cur?.seconds ?? 1
  const nx = playSteps && run ? playSteps.steps[run.k + 1] : null
  const hasVid = !!(m?.yt || m?.vid)

  return (
    <div ref={root} className={cls('mb-root', `mb-${L.kind}`, !desk && 'mb-dev', L.kind === 'tab' && W <= H && 'mb-port', `mb-${mode}`, run?.done && 'mb-over', (drag || rez != null) && 'mb-drag', L.H > H && 'mb-scroll')}>
      <div className="mb-in" style={{ height: L.H }}>
        {desk ? (
          <div className="mb-ttl0"><h1>Mobilité</h1><Tabs fam={fam} onPick={(f) => f !== fam && show(f, null)} /><span style={{ flex: 1 }} /><button className="mb-xb2" onClick={() => openEdit(null, 'new', [])}><Ic n="plus" s={18} w={2.4} />Créer un protocole</button></div>
        ) : <>
          <div className="mb-yhd"><a href="#resume" className="mb-ybt" aria-label="Retour à l'accueil"><Ic n="left" s={20} w={2.2} /></a><h1>Mobilité</h1><button className="mb-ybt" onClick={toggleTheme} aria-label={theme === 'dark' ? 'Passer en mode clair' : 'Passer en mode sombre'}><Ic n={theme === 'dark' ? 'sun' : 'moon'} s={18} /></button></div>
          <div className="mb-ystw"><Tabs fam={fam} onPick={(f) => f !== fam && show(f, null)} /></div>
        </>}

        <section className="mb-ms mb-lft" style={R.lft} aria-label="Protocoles">
          {FAMS.map(([f]) => (
            <div key={f} className={cls('mb-fl', fam === f && 'on')} aria-hidden={fam !== f}>
              {lists[f].map((x, i) => (
                <button key={x.p.id} tabIndex={fam === f && mode === 'pick' ? 0 : -1} className={cls('mb-pr', pick.p.id === x.p.id && 'on')} style={{ transitionDelay: `${Math.min(i, 8) * 40}ms` }} onClick={() => show(f, x.p.id)}>
                  <span className="mb-th"><i style={thumb(x.p.steps.find((s) => thumbOf(MOVES[s.id]))?.id)} /></span><span className="mb-tx"><b>{protoTitle(x.p)}</b><small>{x.why}</small></span>
                </button>
              ))}
              {f === 'mi' && desk && <button tabIndex={fam === f && mode === 'pick' ? 0 : -1} className="mb-pr" onClick={() => openEdit(null, 'new', [])}><span className="mb-th mb-plus"><Ic n="plus" s={30} w={2.2} /></span><span className="mb-tx"><b>Créer un protocole</b><small>Choisis tes mouvements, règle leur durée</small></span></button>}
              {f === 'mi' && !desk && !lists.mi.length && <span className="mb-hint" style={{ padding: 14 }}>Crée tes protocoles sur l'ordinateur, tu les retrouveras ici.</span>}
            </div>
          ))}
          {desk && <a className="mb-all" href="#bibliotheque/mobilite"><span>Tous les protocoles<small>{PROTOCOLS.length} dans la Bibliothèque</small></span><Ic n="right" s={18} c="var(--m)" /></a>}
        </section>

        <section className="mb-stg" style={R.stg}>
          <StageImg id={cid ?? null} />
          {run && !run.done && video && m?.yt && <iframe key={'yt-' + m.id} className="mb-vid" src={`https://www.youtube-nocookie.com/embed/${m.yt}?autoplay=1&mute=1&loop=1&playlist=${m.yt}&controls=0&modestbranding=1&rel=0&playsinline=1`} title={m.name} allow="autoplay; encrypted-media" />}
          {run && !run.done && video && !m?.yt && m?.vid && <video key={'mk-' + m.id} className="mb-vid" src={m.vid} autoPlay muted loop playsInline />}
          <div className="mb-shade" />
          <div className="mb-stx">
            <div className="mb-swp" key={swap(pro.id)}><span className="mb-tag">{fam === 'moi' ? pick.why : FAM_FR[fam]}</span><h2>{protoTitle(pro)}</h2>{pro.sub && <p>{pro.sub}</p>}{pro.note && <p className="mb-note">{pro.note}</p>}</div>
            <div style={{ flex: 1 }} />
            <div className="mb-cnt"><span><b>{n0}</b> mouvement{n0 > 1 ? 's' : ''}</span><span><b>{ms(t0)}</b> placements compris</span></div>
            {dursUi}
            <div className="mb-acts"><button className="mb-cta" onClick={() => start(pro, steps)}><Ic n="play" s={20} c="#fff" />Commencer</button><button className="mb-cta2" disabled={sent === 'run'} onClick={() => send(protoTitle(pro), steps)}><Ic n="watch" s={18} c="#fff" />{sl}</button>
              {desk && <button className="mb-cta2" onClick={() => (pro.type === 'perso' ? openEdit(pro, 'edit') : openEdit(pro, 'copy', items))}><Ic n="edit" s={18} c="#fff" />{pro.type === 'perso' ? 'Modifier' : 'Adapter'}</button>}</div>
          </div>
          {m && <div className="mb-cap mb-swp" key={'cap-' + cid}><b>{m.name}</b><small>{KIND_FR[m.kind]} · {ed ? m.zones.map(zoneFr).join(', ') : it ? dur(m, it.s) : ''}</small></div>}
          {run && !run.done && hasVid && <button className="mb-vbt" aria-pressed={video} onClick={() => setVideoOf(video ? null : cid ?? null)}><Ic n={video ? 'yoga' : 'play'} s={16} c="#fff" />{video ? 'Photo' : 'Vidéo'}</button>}
          {phone && pro.note && !run && <><button className="mb-yno" onClick={() => setNoteOpen(true)}><Ic n="info" s={16} c="#141416" w={2.2} />À lire avant</button><div className={cls('mb-ynp', noteOpen && 'on')} aria-hidden={!noteOpen}><b>À lire avant</b><p>{pro.note}</p><button tabIndex={noteOpen ? 0 : -1} onClick={() => setNoteOpen(false)}>Compris</button></div></>}
        </section>

        <section className="mb-flm" style={R.flm}>
          <div className="mb-fh"><span className="mb-el">{clock(elapsed)}<small> sur {clock(total)}</small></span><span className="mb-t mb-rp">Le déroulé</span><span className="mb-d mb-rp">Chaque image est aussi large que sa durée</span><span style={{ flex: 1 }} /><div className="mb-lg">{KINDS.map((k) => <span key={k}><i style={{ background: KC[k] }} />{KIND_FR[k]}</span>)}</div></div>
          <div className="mb-fstr">
            {Array.from({ length: slots }, (_, i) => {
              const x = film0.find((y) => y.i === i), mv = x && MOVES[x.id], w = x ? (weight(x) / full) * fw : 0
              let pr = 0
              if (playSteps && run && x) { const l = playSteps.steps.map((s, k) => ({ s, k })).filter((o) => o.s.i === i); pr = l.reduce((t, o) => t + (run.done || o.k < run.k ? 1 : o.k === run.k && run.phase === 'work' ? 1 - (run.left - 1) / o.s.seconds : 0), 0) / l.length }
              const at = pro.steps[i]?.id
              return (
                <button key={i} className={cls('mb-sg', !x && 'z', x && it?.i === i && 'on')} tabIndex={x && !ed ? 0 : -1} aria-hidden={!x} aria-label={mv?.name} style={{ width: `${(w / inner) * 100}%`, '--k': mv ? KC[mv.kind] : 'transparent' } as CSSProperties}
                  onClick={() => { if (!x) return; if (playSteps && run) go(playSteps.steps.findIndex((s) => s.i === i) - run.k); else setSel(i) }}>
                  <span className="mb-fr"><FrameImg id={x?.id ?? at ?? null} hd={w > 340} /><em style={{ width: `${(pr * 100).toFixed(1)}%` }} /></span>
                  <span className="mb-flb" style={{ opacity: w > 58 ? 1 : 0 }}><b>{mv?.name}</b><small>{mv && x ? dur(mv, x.s) : ''}</small></span>
                </button>
              )
            })}
          </div>
          {m && <div className="mb-inf mb-swp" key={'inf-' + cid}><span className="mb-tile" style={{ '--k': KC[m.kind] } as CSSProperties}><Ic n="yoga" s={20} c="var(--k)" /></span><div><b>{m.name}</b><p>{m.why}</p></div></div>}
          {desk && <div className="mb-xf" aria-hidden={!ed}>
            <div className="mb-xfh"><span className="mb-t">Ta pellicule</span><span className="mb-d">Glisse une image pour la déplacer, tire son bord droit pour changer la durée</span><span style={{ flex: 1 }} /><button className="mb-xb" onClick={sortEd}><Ic n="list" s={16} />Ranger dans le bon ordre</button></div>
            <div className="mb-xst" ref={film}>
              {E.map((x) => {
                const mv = MOVES[x.id], dg = drag?.k === x.k
                return (
                  <div key={x.k} className={cls('mb-xs', ed?.sel === x.k && 'on', dg && 'dg', rez != null && 'rz')} style={{ left: pos.get(x.k), width: weight(x) * ez, transform: `translateX(${dg ? drag!.dx : 0}px)`, '--k': KC[mv.kind] } as CSSProperties} onPointerDown={(e) => grab(x.k, e, false)}>
                    <span className="mb-fr"><FrameImg id={x.id} hd={weight(x) * ez > 340} /><s className={cls(x.st && 'on')}><Ic n="star" s={15} c="#141416" /></s></span>
                    <span className="mb-flb"><b>{mv.name}</b><small>{dur(mv, x.s)}</small></span>
                    <span className="mb-xhd" onPointerDown={(e) => grab(x.k, e, true)} />
                  </div>
                )
              })}
              <span className={cls('mb-xdrop', inner - ax < 60 && 'no')} style={{ left: ax }}>{!E.length ? 'Choisis un premier mouvement à gauche' : inner - ax > 200 ? 'Ajoute un mouvement' : '+'}</span>
            </div>
            <div className={cls('mb-xc', !edSel && 'no')}>
              {edSel && <><span className="mb-tile" style={{ '--k': KC[MOVES[edSel.id].kind] } as CSSProperties}><Ic n="yoga" s={20} c="var(--k)" /></span><div className="mb-nn"><b>{MOVES[edSel.id].name}</b><small>{MOVES[edSel.id].why}</small></div></>}
              <span className="mb-xstp"><button onClick={() => put((x) => ({ ...x, s: Math.max(20, x.s - 5) }))} aria-label="Moins 5 secondes">−</button><b>{edSel ? dur(MOVES[edSel.id], edSel.s) : ''}</b><button onClick={() => put((x) => ({ ...x, s: Math.min(150, x.s + 5) }))} aria-label="Plus 5 secondes">+</button></span>
              <button className={cls('mb-xb', edSel?.st && 'on')} aria-pressed={!!edSel?.st} onClick={() => put((x) => ({ ...x, st: !x.st }))}><Ic n="star" s={16} />Essentiel</button><button className="mb-xb" onClick={removeSel}><Ic n="close" s={15} />Retirer</button>
            </div>
          </div>}
        </section>

        {desk ? (
          <section className="mb-ms mb-rgt" style={R.rgt}>
            <div className="mb-sdh"><Ic n="yoga" s={16} /><span>Ce que ça travaille</span></div><div style={{ height: L.kind === 'desk' ? Math.round(Math.min(300, (L.H - 176) * 0.36)) + 6 : 0, flexShrink: 0 }} />
            <div className="mb-hleg"><span>Peu</span><i /><span>Beaucoup</span></div><span className="mb-hint">{isFlow ? 'Touche la silhouette pour choisir les zones de ton flow.' : `Surtout ${topZones}.`}</span>
            <div className="mb-sdh" style={{ marginTop: 18 }}><Ic n="chart" s={16} /><span>Ta régularité</span><span className="mb-x">jours par mois</span></div>
            <div className="mb-mbs">{reg.mo.map((x, i) => <div className="mb-mb" key={x.k}><span>{x.n || ''}</span><i className={cls(i === 8 && 'now')} style={{ height: Math.max(4, (x.n / reg.max) * (L.H < 860 ? 56 : 88)) }} /><small>{x.l}</small></div>)}</div>
            <span className="mb-hint">{reg.txt}</span>
          </section>
        ) : L.kind === 'tab' && <div className="mb-yzn" style={R.rgt}><span className="mb-hint">{isFlow ? 'Touche la silhouette pour choisir les zones de ton flow.' : `Surtout ${topZones}.`}</span>{pro.note ? <p>{pro.note}</p> : <span className="mb-hint">{reg.txt}</span>}</div>}

        {desk && ed && <>
          <section className="mb-xp" style={R.xp}>
            <div className="mb-xpt"><label className="mb-xq"><Ic n="search" s={18} c="var(--m)" /><input value={q} placeholder="Chercher un mouvement" aria-label="Chercher un mouvement" onChange={(e) => setQ(e.target.value)} /></label>
              <div className="mb-xch">{KINDS.map((k) => <button key={k} className={cls(kf === k && 'on')} aria-pressed={kf === k} onClick={() => setKf(kf === k ? null : k)}><i style={{ background: KC[k] }} />{KIND_FR[k]}</button>)}</div>
              <div className="mb-xz"><b>{zone ?? 'Toutes les zones'}</b><small>{found.length} mouvement{found.length > 1 ? 's' : ''}{zone ? '' : '. Touche la silhouette pour filtrer.'}</small></div>
              <button className={cls('mb-xb', !zone && 'off')} tabIndex={zone ? 0 : -1} onClick={() => setZone(null)}><Ic n="close" s={14} />Toutes les zones</button></div>
            <div className="mb-xg">{found.map((x) => (
              <button key={x.id} className={cls('mb-xk', E.some((y) => y.id === x.id) && 'in')} onClick={(e) => addMove(x.id, e)} onMouseEnter={() => !drag && setPeek(x.id)} onFocus={() => setPeek(x.id)} aria-label={`Ajouter ${x.name}`}>
                <span className="mb-xi"><u><Ic n="yoga" s={24} c="var(--m)" /></u>{thumbOf(x) && <img src={thumbOf(x)!} alt="" loading="lazy" />}<em><Ic n="plus" s={18} c="#141416" w={2.6} /></em></span><b>{x.name}</b><small style={{ '--k': KC[x.kind] } as CSSProperties}>{KIND_FR[x.kind]}{x.sides ? ', par côté' : ''}</small>
              </button>
            ))}{!found.length && <span className="mb-hint" style={{ gridColumn: '1 / -1', padding: 12 }}>Aucun mouvement avec ces filtres.</span>}</div>
          </section>
          <section className="mb-xm" style={R.xm}>
            <div className="mb-xt"><span><b>{E.length ? ms(totalSeconds(fitToDuration(edProto!.steps, OWN))) : '0 min'}</b><small>placements compris</small></span><span><b>{E.length}</b><small>mouvement{E.length > 1 ? 's' : ''}</small></span></div>
            <div className="mb-xbar">{KINDS.map((k) => <i key={k} style={{ width: `${share(k)}%`, background: KC[k] }} />)}</div>
            <div className="mb-xlg">{KINDS.map((k) => <span key={k}><i style={{ background: KC[k] }} />{KIND_FR[k]}<b>{Math.round(share(k))} %</b></span>)}</div>
            <div className="mb-xcks">{checks.map(([c, t], i) => <div key={i} className={cls('mb-xck', c)}><em /><p>{t}</p></div>)}</div>
          </section>
          <div className="mb-xh"><button className="mb-xbk" onClick={outEd} aria-label="Revenir à la mobilité"><Ic n="left" s={22} w={2.4} /></button>
            {ask === 'out' ? <div className="mb-ask"><b>Quitter sans enregistrer ?</b><button className="mb-xb2" onClick={outEd}>Quitter</button><button className="mb-xb2" onClick={() => setAsk(null)}>Rester</button></div>
              : <div className="mb-xnm"><small>{ed.over}</small><input value={ed.name} aria-label="Nom du protocole" maxLength={60} onChange={(e) => upd(() => ({ name: e.target.value }))} /></div>}
            <span style={{ flex: 1 }} />
            {ed.id && <button className="mb-xb2" onClick={deleteEd}>{ask === 'del' ? 'Confirmer la suppression' : 'Supprimer'}</button>}
            <button className="mb-xb2" disabled={!E.length} onClick={() => edProto && start(edProto, fitToDuration(edProto.steps, OWN))}><Ic n="play" s={18} />Essayer</button>
            <button className="mb-xb2" disabled={!E.length || sent === 'run'} onClick={() => edProto && send(edProto.title, fitToDuration(edProto.steps, OWN))}><Ic n="watch" s={18} />{sl}</button>
            <button className="mb-cta" disabled={!E.length || saving} onClick={saveEd}>{saving ? 'Enregistrement…' : 'Enregistrer'}</button></div>
        </>}

        <div className="mb-ht" style={R.ht}><Heat z={heat} sel={ed && !run ? (zone ? [zone] : []) : isFlow ? focus.flatMap((f) => Object.keys(ZM[f] ?? { [f]: 1 }).slice(0, 1)) : undefined} onZone={run ? undefined : ed ? (z) => setZone(zone === z ? null : z) : isFlow ? toggleFocus : undefined} /></div>

        <section className="mb-ply" style={R.ply} aria-hidden={!run}>
          {run && cur && playSteps && <>
            <div className={cls('mb-pin', run.done && 'off')}>
              <div className="mb-ptop"><div className="mb-ring" style={{ width: L.ring, height: L.ring }}><svg width={L.ring} height={L.ring} viewBox="0 0 264 264" aria-hidden="true"><circle cx="132" cy="132" r="118" fill="none" stroke="var(--c2)" strokeWidth="16" /><circle className={cls('mb-rg', run.quick && 'q')} cx="132" cy="132" r="118" fill="none" stroke={run.phase === 'prep' ? 'var(--am)' : KC[cur.move.kind]} strokeWidth="16" strokeLinecap="round" strokeDasharray={CI} strokeDashoffset={CI * (run.quick ? 0 : 1 - (run.left - 1) / du)} transform="rotate(-90 132 132)" /></svg><div className="mb-num" role="timer"><b style={{ fontSize: Math.round(L.ring * 0.37) }}>{run.left}</b><small>{run.paused ? 'en pause' : run.phase === 'prep' ? 'place-toi' : 'secondes'}</small></div></div>
                <div className="mb-swp mb-pnm" key={swap(run.k)}><span className="mb-tag2" style={{ color: KC[cur.move.kind] }}>{KIND_FR[cur.move.kind]} · {dur(cur.move, cur.seconds)}</span><h3>{cur.move.name}</h3><span className="mb-side1">{cur.side ? (cur.side === 'G' ? 'Côté gauche' : 'Côté droit') : ''}</span></div></div>
              <ol className="mb-swp" key={'h' + cur.move.id}>{cur.move.how.map((h, i) => <li key={i}><i>{i + 1}</i>{h}</li>)}</ol>
              <div className="mb-ctl"><button onClick={() => go(-1)} aria-label="Précédent"><Skip back /></button><button className="mb-mn" onClick={() => setRun((r) => r && { ...r, paused: !r.paused })} aria-label={run.paused ? 'Reprendre' : 'Pause'}><span className={cls(!run.paused && 'on')}><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="var(--bg)" strokeWidth="3" strokeLinecap="round" aria-hidden="true"><path d="M8 5v14M16 5v14" /></svg></span><span className={cls(run.paused && 'on')}><Ic n="play" s={28} c="var(--bg)" /></span></button><button onClick={() => go(1)} aria-label="Suivant"><Skip /></button><span className="mb-nx">{nx ? `Ensuite : ${nx.move.id === cur.move.id && nx.i === cur.i ? 'autre côté' : nx.move.name}` : 'Dernier mouvement'}</span></div>
            </div>
            <div className={cls('mb-fin', run.done && 'on')} aria-hidden={!run.done}><svg width="150" height="150" viewBox="0 0 150 150" aria-hidden="true"><circle className="mb-fc" cx="75" cy="75" r="66" fill="none" stroke="var(--gn)" strokeWidth="10" pathLength="1" /><path className="mb-fk" d="M48 77l19 19 36-40" fill="none" stroke="var(--gn)" strokeWidth="10" strokeLinecap="round" strokeLinejoin="round" pathLength="1" /></svg>
              <h3>{counts ? `${ms(Math.max(60, Math.round(run.spent / 60) * 60))} de mobilité, c'est fait` : 'Séance parcourue'}</h3><p>{counts ? `Surtout ${topZones}. La séance est ajoutée à ta régularité et à ton Journal.` : "Tu as passé la plupart des mouvements : elle n'est pas comptée dans ton Journal."}</p>
              {counts && <><span className="mb-q">Comment tu te sens ?</span><div className="mb-fe">{([['raide', 'Plus raide'], ['pareil', 'Pareil'], ['souple', 'Plus souple']] as [MobFeel, string][]).map(([k, l]) => <button key={k} className={cls(feel === k && 'on')} aria-pressed={feel === k} onClick={() => setFeel(k)}>{l}</button>)}</div></>}
              <button className="mb-cta" onClick={close}>Terminer</button></div>
          </>}
        </section>
        <button className="mb-cls" onClick={close} aria-label="Quitter la séance" tabIndex={run ? 0 : -1}><Ic n="close" s={20} /></button>

        {phone && <>
          <div className="mb-ylo" style={{ top: L.H - 14 - 54 - 14 - 100 }}><div className="mb-cnt"><span><b>{n0}</b> mouvements</span><span><b>{ms(t0)}</b></span></div>{dursUi}</div>
          <div className="mb-yct"><button className="mb-cta" onClick={() => start(pro, steps)}><Ic n="play" s={20} c="#fff" />Commencer</button><button className="mb-cta2" disabled={sent === 'run'} onClick={() => send(protoTitle(pro), steps)}><Ic n="watch" s={18} />{sent === 'run' ? 'Envoi…' : sent === 'ok' ? 'Envoyé' : 'À la 965'}</button></div>
        </>}
      </div>
      {toast && <div className={cls('mb-toast', toast.err && 'err')} role="status">{toast.t}</div>}
    </div>
  )
}

function Tabs({ fam, onPick }: { fam: Fam; onPick: (f: Fam) => void }) {
  return (
    <div className="mb-stab" role="tablist" aria-label="Familles de protocoles"><span className="mb-pil" style={{ transform: `translateX(${FAMS.findIndex(([f]) => f === fam) * 100}%)` }} />
      {FAMS.map(([f, l]) => <button key={f} role="tab" aria-selected={fam === f} className={cls(fam === f && 'on')} onClick={(e) => { onPick(f); const b = e.currentTarget, w = b.closest('.mb-ystw'); w?.scrollTo({ left: b.offsetLeft - (w.clientWidth - b.offsetWidth) / 2 + 16, behavior: 'smooth' }) }}>{l}</button>)}
    </div>
  )
}

function Skip({ back }: { back?: boolean }) {
  return <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="var(--t)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={back ? 'M18 5v14L8 12zM6 5v14' : 'M6 5v14l10-7zM18 5v14'} /></svg>
}
