import { useEffect, useRef, type PointerEvent as PE } from 'react'
import bar from '../assets/bands/bar.webp'
import b10 from '../assets/bands/10.webp'
import b15 from '../assets/bands/15.webp'
import b20 from '../assets/bands/20.webp'
import b30 from '../assets/bands/30.webp'
import b40 from '../assets/bands/40.webp'
import { BANDS, bandSet } from '../lib/ladder'
import { cls } from './stage'

/** Élastiques rendus en 3D, passés autour de la barre. Au survol ils se balancent ; tirés vers le bas, ils s'étirent puis claquent. */

const IMG: Record<number, [string, number]> = { 10: [b10, 40], 15: [b15, 45], 20: [b20, 53], 30: [b30, 68], 40: [b40, 84] } // image, largeur pour 465 de haut
const CAP = 0.155 // part de l'image qui entoure la barre : elle ne bouge pas
/** Raideur : le 40 kg cède peu, le 10 kg s'étire facilement. */
const soft = (kg: number) => 0.3 + (40 - kg) * 0.011

function Band({ kg, h, free }: { kg: number; h: number; free?: boolean }) {
  const el = useRef<HTMLDivElement>(null), low = useRef<HTMLDivElement>(null)
  // a : balancement (degrés), s : étirement
  const p = useRef({ a: 0, va: 0, s: 0, vs: 0, hold: null as null | { x: number; y: number }, ta: 0, ts: 0, raf: 0, last: 0 })
  const [src, w0] = IMG[kg], w = (w0 / 465) * h
  const calm = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches
  const tick = (now: number) => {
    const q = p.current, dt = Math.min(0.032, (now - q.last) / 1000 || 0.016); q.last = now
    const n = 2, d = dt / n
    for (let i = 0; i < n; i++) {
      // ressort amorti : l'étirement claque vite, le balancement dure
      const ks = q.hold ? 900 : 620 + kg * 9, cs = q.hold ? 46 : 9, ka = q.hold ? 500 : 60, ca = q.hold ? 34 : 2.6
      q.vs += (-ks * (q.s - q.ts) - cs * q.vs) * d; q.s = Math.max(-0.1, q.s + q.vs * d)
      q.va += (-ka * (q.a - q.ta) - ca * q.va) * d; q.a += q.va * d
    }
    if (low.current) low.current.style.transform = `skewX(${(-q.a).toFixed(2)}deg) scale(${(1 - Math.max(0, q.s) * 0.16).toFixed(3)},${(1 + q.s).toFixed(4)})`
    if (q.hold || Math.abs(q.a) > 0.04 || Math.abs(q.va) > 0.4 || Math.abs(q.s) > 0.0006 || Math.abs(q.vs) > 0.01) q.raf = requestAnimationFrame(tick)
    else { q.raf = 0; q.a = q.s = q.va = q.vs = 0; if (low.current) low.current.style.transform = '' }
  }
  const wake = () => { const q = p.current; if (!q.raf) { q.last = performance.now(); q.raf = requestAnimationFrame(tick) } }
  useEffect(() => () => cancelAnimationFrame(p.current.raf), [])
  const brush = (e: PE) => { if (calm || p.current.hold) return; const v = Math.max(-26, Math.min(26, e.movementX || 0)); if (!v) return; p.current.va += v * 3.2; wake() }
  const down = (e: PE) => { if (!free) return; e.preventDefault(); e.stopPropagation(); el.current?.setPointerCapture(e.pointerId); p.current.hold = { x: e.clientX, y: e.clientY }; p.current.ts = 0.03; wake() }
  const move = (e: PE) => {
    const q = p.current
    if (!q.hold) return brush(e)
    const dy = Math.max(-20, e.clientY - q.hold.y) / h, dx = (e.clientX - q.hold.x) / h, m = soft(kg)
    q.ts = m * (1 - Math.exp(-dy / m)); q.ta = Math.max(-28, Math.min(28, Math.atan2(dx, 1 + q.ts) * 57)); wake()
  }
  const up = () => { const q = p.current; if (!q.hold) return; q.hold = null; q.ts = 0; q.ta = 0; wake() }
  const im = { backgroundImage: `url(${src})`, backgroundSize: `${w}px ${h}px` }
  return (
    <div ref={el} className={cls('bd', free && 'free')} style={{ width: w, height: h }} title={`${kg} kg`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onLostPointerCapture={up}>
      <div ref={low} className="bd-l" style={{ ...im, top: h * CAP, height: h * (1 - CAP), backgroundPosition: `0 ${-h * CAP}px` }} />
      <div className="bd-c" style={{ ...im, height: h * CAP + 0.5 }} />
    </div>
  )
}
/** Un jeu d'élastiques côte à côte, à poser sous une Bar de même hauteur. */
export const BandSet = ({ set, h, free }: { set: number[]; h: number; free?: boolean }) => <div className="bd-s" style={{ height: h, gap: 0 }}>{set.map((kg) => <Band key={kg} kg={kg} h={h} free={free} />)}</div>
export const Bar = ({ h }: { h: number }) => <div className="bd-bar" style={{ height: h, backgroundImage: `url(${bar})` }} aria-hidden="true" />
/** Pastilles de couleur : quels élastiques prendre. */
export function BandPic({ kg, s = 1 }: { kg: number; s?: number }) {
  const l = bandSet(kg)
  return <span className="bd-p" style={{ fontSize: 13 * s }} role="img" aria-label={`${kg} kg d’aide : élastiques ${l.map((k) => `${BANDS[k].n} ${k} kg`).join(', ')}`}>{l.map((k) => <i key={k} style={{ background: BANDS[k].c, color: k === 40 ? '#fff' : '#141416' }}>{k}</i>)}</span>
}
