/* eslint-disable react-refresh/only-export-components */
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import body from '../data/body.json'
import { pad } from '../lib/data'
import { pref } from '../lib/prefs'
import { JOINTS } from './BodyPick'

/** Pièces communes aux écrans « une séance dans un seul écran » : Mobilité et Séance du jour. */

// zones de mobilité -> zones de la silhouette
export const ZM: Record<string, Record<string, number>> = { 'Bas du dos': { Lombaires: 1 }, Thoracique: { Dos: 1, Trapèzes: 0.7 }, Hanches: { Hanches: 1, Abducteurs: 0.5 }, Pieds: { Pieds: 1, Chevilles: 0.6 }, Poignets: { Poignets: 1, 'Avant-bras': 0.6 } }
export const zoneFr = (z: string) => (z === 'Thoracique' ? 'haut du dos' : z.toLowerCase())
export const ls = <T,>(k: string, d: T): T => { try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : d } catch { return d } }
export const lsSet = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* stockage indisponible */ } }
export const clock = (s: number) => `${Math.floor(s / 60)}:${pad(s % 60)}`
export const cls = (...x: (string | false | null | undefined)[]) => x.filter(Boolean).join(' ')

// ---------- Disposition : chaque panneau a sa place selon l'écran et l'état, le CSS anime le passage de l'une à l'autre ----------

export type Kind = 'desk' | 'tab' | 'ph'
export type Mode = 'pick' | 'play' | 'edit'
export interface Box { left: number; top: number; width: number; height: number }
export const box = (left: number, top: number, width: number, height: number): Box => ({ left: Math.round(left), top: Math.round(top), width: Math.round(width), height: Math.round(height) })
export const kindOf = (w: number): Kind => (w >= 1300 ? 'desk' : w >= 700 ? 'tab' : 'ph')

export function layout(W: number, H0: number, mode: Mode) {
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

export function useViewport() {
  const [v, set] = useState(freeSpace)
  useEffect(() => {
    const f = () => set((o) => { const n = freeSpace(); return o.w === n.w && o.h === n.h ? o : n })
    const m = new MutationObserver(f); m.observe(document.body, { attributes: true, attributeFilter: ['class'] })
    window.addEventListener('resize', f)
    return () => { m.disconnect(); window.removeEventListener('resize', f) }
  }, [])
  return v
}
/** Place laissée par la barre de navigation d'un iPad ou d'un iPhone (elle s'efface pendant une séance). */
export const BAR = { side: 100, foot: 96, phone: 76 }
export const barOf = (w = window.innerWidth, h = window.innerHeight): 'side' | 'foot' | 'phone' | null => { const k = kindOf(w); return k === 'desk' ? null : k === 'ph' ? 'phone' : w > h ? 'side' : 'foot' }
export function freeSpace() {
  const w = window.innerWidth, h = window.innerHeight, b = document.body.classList.contains('mb-playing') ? null : barOf(w, h)
  return { w: b === 'side' ? w - BAR.side : w, h: b && b !== 'side' ? h - BAR[b] : h }
}

// ---------- Petits morceaux ----------

/** Les chiffres défilent jusqu'à leur nouvelle valeur. */
export function useCount(target: number, step = 1) {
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
export function Heat({ z, sel, onZone, tappable = () => true }: { z: Record<string, number>; sel?: string[]; onZone?: (z: string) => void; tappable?: (z: string) => boolean }) {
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
export function beep(f = 880, d = 160) {
  if (pref('nobeep')) return
  try {
    audio = audio ?? new AudioContext()
    const o = audio.createOscillator(), g = audio.createGain()
    o.frequency.value = f; g.gain.value = 0.08; o.connect(g); g.connect(audio.destination); o.start(); o.stop(audio.currentTime + d / 1000)
  } catch { /* pas de son */ }
}

