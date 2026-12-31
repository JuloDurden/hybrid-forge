import { useEffect, useRef, type PointerEvent as PE } from 'react'
import bar from '../assets/bands/bar.webp'
import b10 from '../assets/bands/10.webp'
import b15 from '../assets/bands/15.webp'
import b20 from '../assets/bands/20.webp'
import b30 from '../assets/bands/30.webp'
import b40 from '../assets/bands/40.webp'
import { BANDS, bandSet } from '../lib/ladder'
import { cls } from './stage'

/** Élastiques rendus en 3D, passés autour de la barre. Au survol ils ondulent ; attrapés n'importe où, ils suivent la main, s'étirent puis claquent. */

const IMG: Record<number, [string, number]> = { 10: [b10, 40], 15: [b15, 45], 20: [b20, 53], 30: [b30, 68], 40: [b40, 84] } // image, largeur pour 465 de haut
const CAP = 0.155 // part de l'image qui entoure la barre : elle ne bouge pas
const N = 16, SLICES = 36, PAD = 0.62, TALL = 1.6 // nœuds de la corde, bandes dessinées, marges du dessin (en hauteurs)
/** Raideur : le 40 kg cède peu, le 10 kg s'étire et ondule facilement. */
const soft = (kg: number) => 0.32 + (40 - kg) * 0.012

/** Un élastique : une corde de N nœuds pendue à la barre. L'image est découpée en tranches qui suivent la corde. */
function Band({ kg, h, free }: { kg: number; h: number; free?: boolean }) {
  const el = useRef<HTMLDivElement>(null), rest = useRef<HTMLDivElement>(null), cv = useRef<HTMLCanvasElement>(null), im = useRef<HTMLImageElement | null>(null)
  const [src, w0] = IMG[kg], w = (w0 / 465) * h, y0 = h * CAP, L = (h - y0) / (N - 1)
  const p = useRef({ x: [] as number[], y: [] as number[], px: [] as number[], py: [] as number[], s: 0, vs: 0, hold: null as null | { k: number; ox: number; oy: number; tx: number; ty: number }, raf: 0, last: 0, still: 0 })
  const calm = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches
  const reset = () => { const q = p.current; q.x = Array(N).fill(0); q.y = Array.from({ length: N }, (_, i) => y0 + i * L); q.px = [...q.x]; q.py = [...q.y]; q.s = q.vs = 0 }
  const step = (dt: number) => {
    const q = p.current, g = 22 * h, keep = Math.exp(-(q.hold ? 9 : 2.6) * dt), hard = 0.955 + kg * 0.00055, vmax = 5.5 * h * dt, H = q.hold
    // étirement : suit la main, puis claque et revient
    let ts = 0
    if (H) { const d = Math.hypot(H.tx, H.ty - y0) / (H.k * L), m = soft(kg); ts = d > 1 ? m * (1 - Math.exp(-(d - 1) / m)) : 0 }
    const ks = H ? 900 : 620 + kg * 9, cs = H ? 46 : 9
    q.vs += (-ks * (q.s - ts) - cs * q.vs) * dt; q.s = Math.max(-0.08, q.s + q.vs * dt)
    const l = L * (1 + q.s)
    for (let i = 1; i < N; i++) {
      let vx = (q.x[i] - q.px[i]) * keep, vy = (q.y[i] - q.py[i]) * keep
      const v = Math.hypot(vx, vy); if (v > vmax) { vx *= vmax / v; vy *= vmax / v }
      q.px[i] = q.x[i]; q.py[i] = q.y[i]; q.x[i] += vx; q.y[i] += vy + g * dt * dt
    }
    let hx = 0, hy = 0
    if (H) { const d = Math.hypot(H.tx, H.ty - y0) || 1, r = Math.min(1, (H.k * l) / d); hx = H.tx * r; hy = y0 + (H.ty - y0) * r }
    for (let n = 0; n < 14; n++) {
      if (H) { q.x[H.k] = hx; q.y[H.k] = hy }
      for (let i = 1; i < N; i++) {
        const dx = q.x[i] - q.x[i - 1], dy = q.y[i] - q.y[i - 1], d = Math.hypot(dx, dy) || 1e-6, e = (d - l) / d, a = i === 1 || (H && i - 1 === H.k) ? 0 : H && i === H.k ? 1 : 0.5
        q.x[i - 1] += dx * e * a; q.y[i - 1] += dy * e * a; q.x[i] -= dx * e * (1 - a); q.y[i] -= dy * e * (1 - a)
      }
      // tenue du caoutchouc : la courbure est limitée, la bande ondule sans se plier
      for (let i = -2; i + 4 < N; i++) {
        const j = i + 4, ax = i < 0 ? 0 : q.x[i], ay = i < 0 ? y0 + i * l : q.y[i], dx = q.x[j] - ax, dy = q.y[j] - ay, d = Math.hypot(dx, dy) || 1e-6, m = 4 * l * hard
        if (d >= m) continue
        const e = ((d - m) / d) * 0.5, fix = i <= 0 || (H && i === H.k), u = H && j === H.k ? 0 : fix ? 1 : 0.5
        if (!fix) { q.x[i] += dx * e * (1 - u); q.y[i] += dy * e * (1 - u) }
        q.x[j] -= dx * e * u; q.y[j] -= dy * e * u
      }
    }
  }
  const draw = () => {
    const c = cv.current, i0 = im.current, q = p.current
    if (!c || !i0?.complete || !i0.naturalWidth) return false
    const r = Math.min(2, window.devicePixelRatio || 1), W = Math.round((w + 2 * PAD * h) * r), Hh = Math.round(h * TALL * r)
    if (c.width !== W || c.height !== Hh) { c.width = W; c.height = Hh }
    const t = c.getContext('2d')!, iw = i0.naturalWidth, ih = i0.naturalHeight, sy = ih / h, cx = PAD * h + w / 2, thin = 1 - Math.max(0, q.s) * 0.2
    t.setTransform(1, 0, 0, 1, 0, 0); t.clearRect(0, 0, W, Hh)
    const at = (u: number): [number, number] => { // Catmull-Rom le long de la corde
      const f = Math.min(N - 1.0001, Math.max(0, u * (N - 1))), i = Math.floor(f), v = f - i, G = (A: number[]) => { const b = A[i], d = A[i + 1], a = A[i - 1] ?? 2 * b - d, e = A[i + 2] ?? 2 * d - b; return 0.5 * (2 * b + (d - a) * v + (2 * a - 5 * b + 4 * d - e) * v * v + (3 * b - a - 3 * d + e) * v * v * v) }
      return [G(q.x), G(q.y)]
    }
    // bande texturée : chaque tranche partage ses bords avec la suivante, aucun jour dans les courbes
    const hs = (h - y0) / SLICES, P = Array.from({ length: SLICES + 1 }, (_, k) => at(k / SLICES)), hw = (w / 2) * thin
    const E = P.map((o, k) => { const a = P[Math.max(0, k - 1)], b = P[Math.min(SLICES, k + 1)], dx = k ? b[0] - a[0] : 0, dy = k ? b[1] - a[1] : 1, d = Math.hypot(dx, dy) || 1e-6, nx = (dy / d) * hw, ny = (-dx / d) * hw; return [cx + o[0] - nx, o[1] - ny, cx + o[0] + nx, o[1] + ny] })
    for (let k = 0; k < SLICES; k++) {
      const [a, b, c1, d] = E[k], [e, f, g, o] = E[k + 1], mx = (e + g - a - c1) / 2, my = (f + o - b - d) / 2, m = Math.hypot(mx, my) || 1e-6, vx = (mx / m) * 0.7, vy = (my / m) * 0.7, u = k ? 1 : 8
      t.save(); t.setTransform(r, 0, 0, r, 0, 0); t.beginPath(); t.moveTo(a - vx * u, b - vy * u); t.lineTo(c1 - vx * u, d - vy * u); t.lineTo(g + vx, o + vy); t.lineTo(e + vx, f + vy); t.closePath(); t.clip()
      // l'image déborde sous la découpe : le bord extérieur d'une courbe reste plein
      const nx = (c1 + g - a - e) / 2 / w, ny = (d + o - b - f) / 2 / w, o0 = 7, o1 = k < SLICES - 1 ? 7 : 0
      t.transform(nx, ny, mx / hs, my / hs, (a + e - mx) / 2, (b + f - my) / 2)
      t.drawImage(i0, 0, (y0 + k * hs - o0) * sy, iw, (hs + o0 + o1) * sy, 0, -o0, w, hs + o0 + o1); t.restore()
    }
    return true
  }
  const show = (on: boolean) => { if (rest.current) rest.current.style.visibility = on ? 'hidden' : ''; if (cv.current) cv.current.style.display = on ? 'block' : 'none' }
  const tick = (now: number) => {
    const q = p.current, dt = Math.min(0.032, (now - q.last) / 1000 || 0.016), n = 4; q.last = now
    // pas constant : la vitesse est portée par l'écart entre deux positions
    for (let i = 0; i < n; i++) step(dt > 0.024 ? 0.006 : 0.004)
    const m = Math.max(...q.x.map((v, i) => Math.abs(v) + Math.abs(v - q.px[i]) * 30)) + Math.abs(q.s) * h
    q.still = !q.hold && m < 0.6 ? q.still + 1 : 0
    if (q.still > 6) { q.raf = 0; q.still = 0; show(false); return }
    if (draw()) show(true)
    q.raf = requestAnimationFrame(tick)
  }
  const wake = () => { const q = p.current; if (q.raf) return; if (!im.current) { im.current = new Image(); im.current.src = src } reset(); q.last = performance.now(); q.raf = requestAnimationFrame(tick) }
  useEffect(() => { const q = p.current; return () => { cancelAnimationFrame(q.raf); q.raf = 0 } }, [h])
  const local = (e: PE) => { const b = el.current!.getBoundingClientRect(); return { x: e.clientX - b.left - w / 2, y: e.clientY - b.top } }
  const brush = (e: PE) => {
    if (calm || p.current.hold || e.pointerType === 'touch') return
    const v = Math.max(-24, Math.min(24, e.movementX || 0)); if (!v) return
    wake(); const q = p.current, y = local(e).y
    for (let i = 1; i < N; i++) q.px[i] -= v * 0.05 * Math.exp(-(((q.y[i] - y) / (h * 0.2)) ** 2)) * (0.35 + i / N)
  }
  const down = (e: PE) => {
    if (!free) return
    e.preventDefault(); e.stopPropagation(); el.current?.setPointerCapture(e.pointerId); wake()
    const q = p.current, o = local(e), k = Math.max(3, Math.min(N - 1, q.y.reduce((b, v, i) => (Math.abs(v - o.y) < Math.abs(q.y[b] - o.y) ? i : b), 1)))
    q.hold = { k, ox: q.x[k] - o.x, oy: q.y[k] - o.y, tx: q.x[k], ty: q.y[k] }
  }
  const move = (e: PE) => { const H = p.current.hold; if (!H) return brush(e); const o = local(e); H.tx = o.x + H.ox; H.ty = Math.max(y0 + h * 0.05, o.y + H.oy) }
  const up = () => { p.current.hold = null }
  const bgi = { backgroundImage: `url(${src})`, backgroundSize: `${w}px ${h}px` }
  return (
    <div ref={el} className={cls('bd', free && 'free')} style={{ width: w, height: h }} title={`${kg} kg`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onLostPointerCapture={up}>
      <div ref={rest} className="bd-l" style={{ ...bgi, top: y0, height: h - y0, backgroundPosition: `0 ${-y0}px` }} />
      <canvas ref={cv} className="bd-v" style={{ left: -PAD * h, width: w + 2 * PAD * h, height: h * TALL }} aria-hidden="true" />
      <div className="bd-c" style={{ ...bgi, height: y0 + 0.5 }} />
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
