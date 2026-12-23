/* eslint-disable react-refresh/only-export-components */
import { createPortal } from 'react-dom'
import { calm } from '../lib/prefs'
import { ICONS, type IconName } from './icons'
import { createElement, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react'

// ---------- Icônes ----------
const IcSvg = ({ d, c, className }: { d: string; c?: string; className?: string }) => <svg aria-hidden="true" className={className} viewBox="0 0 256 256" fill={c} dangerouslySetInnerHTML={{ __html: d }} />
/** Une icône : pleine pour un sujet (sommeil, cœur…), trait gras pour l'interface (fermer, flèche…). */
export function Ic({ n, s = 18, c = 'currentColor', line }: { n: IconName; s?: number; c?: string; w?: number; line?: boolean }) {
  const d: readonly string[] = ICONS[n]
  return <svg aria-hidden="true" width={s} height={s} viewBox="0 0 256 256" fill={c} dangerouslySetInnerHTML={{ __html: (line ? undefined : d[1]) ?? d[0] }} />
}
/** Icône de menu : en contour au repos, elle se remplit quand son parent a la classe « on ». */
export function IcDuo({ n, s = 24 }: { n: IconName; s?: number }) {
  const d: readonly string[] = ICONS[n]
  return <span className="ic2" style={{ width: s, height: s }}><IcSvg d={d[0]} c="currentColor" /><IcSvg d={d[1] ?? d[0]} c="currentColor" className="f" /></span>
}

/** Un texte dont les nombres défilent : de zéro à l'arrivée, puis de l'ancienne valeur à la nouvelle. */
export function Roll({ v }: { v: ReactNode }) {
  const t = typeof v === 'string' || typeof v === 'number' ? String(v) : null
  return t == null || !/\d/.test(t) ? <>{v}</> : <RollIn t={t} />
}
const RX = /\d+(?:[\u202f\u00a0]\d{3})*(?:,\d+)?/g
function RollIn({ t }: { t: string }) {
  const el = useRef<HTMLElement>(null), was = useRef<number[]>([])
  useLayoutEffect(() => {
    const e = el.current, tok = t.match(RX) ?? [], to = tok.map((x) => Number(x.replace(/[\u202f\u00a0]/g, '').replace(',', '.'))), from = was.current.length === to.length ? was.current : to.map(() => 0)
    was.current = to
    if (!e || calm() || from.every((x, i) => x === to[i])) { if (e) e.textContent = t; return }
    const t0 = performance.now()
    let r = 0
    const put = (z: number) => { let i = 0; e.textContent = t.replace(RX, (x) => { const k = i++, dec = x.includes(',') ? x.split(',')[1].length : 0, n = from[k] + (to[k] - from[k]) * z, s = n.toFixed(dec).replace('.', ','); return /[\u202f\u00a0]/.test(x) ? s.replace(/\B(?=(\d{3})+(?!\d))/g, x.match(/[\u202f\u00a0]/)![0]) : s.padStart(/^0\d/.test(x) || (k > 0 && x.length === 2 && / h $/.test(t.slice(0, t.lastIndexOf(x)))) ? x.length : 1, '0') }) }
    const f = (n: number) => { const k = Math.min(1, (n - t0) / 850); if (k < 1) { put(1 - (1 - k) ** 4); r = requestAnimationFrame(f) } else e.textContent = t }
    put(0); r = requestAnimationFrame(f)
    return () => { cancelAnimationFrame(r); e.textContent = t }
  }, [t])
  return createElement('hf-n', { ref: el }, t) // élément neutre : aucun style de « span » ne s'y applique
}

export type { IconName }

/** Liste filtrée : les lignes gardées glissent à leur nouvelle place, les nouvelles entrent une à une. */
export function useFlip<T extends HTMLElement>(dep: string) {
  const ref = useRef<T>(null), was = useRef<Map<string, number> | null>(null)
  useLayoutEffect(() => {
    const box = ref.current
    if (!box) return
    const rows = [...box.querySelectorAll<HTMLElement>(':scope > [data-k]')].slice(0, 40), top = box.getBoundingClientRect().top - box.scrollTop, old = was.current
    if (old && !calm()) {
      let n = 0
      rows.forEach((e, i) => {
        if (i > 16) return
        const a = old.get(e.dataset.k!), b = e.getBoundingClientRect().top - top
        e.style.animation = 'none'
        if (a == null) e.animate([{ opacity: 0, transform: 'translateY(24px) scale(.98)' }, { opacity: 1, transform: 'none' }], { duration: 480, delay: 40 + n++ * 28, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'backwards' })
        else if (Math.abs(a - b) > 1) e.animate([{ transform: `translateY(${Math.max(-600, Math.min(600, a - b))}px)` }, { transform: 'none' }], { duration: 560, easing: 'cubic-bezier(.16,1,.3,1)' })
      })
    }
    was.current = new Map(rows.map((e) => [e.dataset.k!, e.getBoundingClientRect().top - top]))
  }, [dep])
  return ref
}

// ---------- Formes ----------
export const KS = 46 // bouton d'encoche
const KG = 8
const KN = KS + KG
const KR = KS / 2 + KG // creux concentrique au bouton
type Pt = [number, number] | [number, number, number]

/** Polygone à coins arrondis (arcs), convexes et concaves ; un point [x, y, r] impose son rayon. */
export function shapePath(pts: Pt[], r = 26): string {
  const n = pts.length
  const out: { a: number[]; b: number[]; rr: number; sw: number }[] = []
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n], v = pts[i], p1 = pts[(i + 1) % n]
    const own = v.length > 2
    const d0 = Math.hypot(p0[0] - v[0], p0[1] - v[1]), d1 = Math.hypot(p1[0] - v[0], p1[1] - v[1])
    const rr = Math.max(0, Math.min(own ? (v[2] as number) : r, own ? d0 : d0 / 2, own ? d1 : d1 / 2))
    const a = [v[0] + ((p0[0] - v[0]) * rr) / (d0 || 1), v[1] + ((p0[1] - v[1]) * rr) / (d0 || 1)]
    const b = [v[0] + ((p1[0] - v[0]) * rr) / (d1 || 1), v[1] + ((p1[1] - v[1]) * rr) / (d1 || 1)]
    const cross = (v[0] - a[0]) * (b[1] - v[1]) - (v[1] - a[1]) * (b[0] - v[0])
    out.push({ a, b, rr, sw: cross > 0 ? 1 : 0 })
  }
  const f = (x: number) => x.toFixed(2)
  let d = `M ${f(out[0].b[0])} ${f(out[0].b[1])} `
  for (const o of [...out.slice(1), out[0]]) d += `L ${f(o.a[0])} ${f(o.a[1])} A ${f(o.rr)} ${f(o.rr)} 0 0 ${o.sw} ${f(o.b[0])} ${f(o.b[1])} `
  return d + 'Z'
}
export const notchTR = (w: number, h: number): Pt[] => [[0, 0], [w - KN, 0, KN - KR], [w - KN, KN, KR], [w, KN, KN - KR], [w, h], [0, h]]
export const notchBR = (w: number, h: number): Pt[] => [[0, 0], [w, 0], [w, h - KN, KN - KR], [w - KN, h - KN, KR], [w - KN, h, KN - KR], [0, h]]
export const rect = (w: number, h: number): Pt[] => [[0, 0], [w, 0], [w, h], [0, h]]

export function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setSize({ w: Math.round(e.contentRect.width), h: Math.round(e.contentRect.height) }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, size] as const
}

export interface Knob { label: string; color: string; fg?: string; icon?: IconName; onClick?: () => void; href?: string }

let seq = 0
/** Carte à encoche : le bouton (même couleur que le widget) se loge dans le creux. */
export function NotchCard({ notch, knob, bg, className = '', style, inner, children, delay }: {
  notch?: 'tr' | 'br'; knob?: Knob; bg?: string; className?: string; style?: CSSProperties; inner?: CSSProperties; children: ReactNode; delay?: number
}) {
  const [ref, { w, h }] = useSize<HTMLDivElement>()
  const [d] = useState(() => delay ?? (seq++ % 12) * 55)
  const pts = !w || !h ? null : notch === 'tr' ? notchTR(w, h) : notch === 'br' ? notchBR(w, h) : rect(w, h)
  const k = knob && notch
  const kst: CSSProperties = { width: KS, height: KS, borderRadius: KS / 2, background: knob?.color, color: knob?.fg ?? '#14110F', right: 0, ...(notch === 'tr' ? { top: 0 } : { bottom: 0 }) }
  const kin = <><span className="kl">{knob?.label}</span><Ic n={knob?.icon ?? 'arrow'} s={18} c={knob?.fg ?? '#14110F'} w={2.4} /></>
  return (
    <div ref={ref} className={`hf-card ${className}`} style={{ height: '100%', animationDelay: `${d}ms`, ...style }}>
      <section className="hf-card-in" style={{ background: bg, clipPath: pts ? `path('${shapePath(pts)}')` : undefined, borderRadius: pts ? undefined : 26, ...inner }}>{children}</section>
      {k && (knob!.href
        ? <a className={`hf-knob k-${knob!.icon ?? 'arrow'}`} href={knob!.href} aria-label={knob!.label} style={kst}>{kin}</a>
        : <button className={`hf-knob k-${knob!.icon ?? 'arrow'}`} onClick={knob!.onClick} aria-label={knob!.label} style={kst}>{kin}</button>)}
    </div>
  )
}

export function Title({ icon, color, children, extra }: { icon: IconName; color: string; children: ReactNode; extra?: ReactNode }) {
  return <div className="hf-title"><span className="ico"><Ic n={icon} s={16} c={color} /></span><span className="t">{children}</span>{extra}</div>
}

export function Stat({ l, v, u, c, style }: { l: string; v: ReactNode; u?: string; c?: string; style?: CSSProperties }) {
  return <div className="hf-stat" style={style}><span className="l">{l}</span><span className="v" style={{ color: c }}><Roll v={v} /> {u && <span className="u">{u}</span>}</span></div>
}

export function Legend({ items }: { items: [string, string][] }) {
  return <div className="hf-legend">{items.map(([a, c]) => <span key={a}><i style={{ background: c }} />{a}</span>)}</div>
}

/** Jauge en arc 240°, dégradé orange vers vert. */
export function Gauge({ value, pct, label, size = 180 }: { value: ReactNode; pct: number; label: string; size?: number }) {
  const r = size / 2 - 10, cx = size / 2
  const p = (deg: number) => [cx + r * Math.cos((deg * Math.PI) / 180), cx + r * Math.sin((deg * Math.PI) / 180)]
  const [x0, y0] = p(150), [x1, y1] = p(150 + 240 * Math.max(0.001, Math.min(1, pct))), [xe, ye] = p(390)
  const id = `g${++seq}`
  return (
    <div style={{ position: 'relative', width: size, height: size, margin: '0 auto' }}>
      <svg role="img" aria-label={`${label} ${value}`} width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <defs><linearGradient id={id} x1="0" y1="1" x2="1" y2="0"><stop offset="0" stopColor="#ED4F01" /><stop offset="1" stopColor="#C9F26B" /></linearGradient></defs>
        <path d={`M ${x0} ${y0} A ${r} ${r} 0 1 1 ${xe} ${ye}`} fill="none" stroke="var(--surface-2)" strokeWidth="12" strokeLinecap="round" />
        <path className="hf-draw" d={`M ${x0} ${y0} A ${r} ${r} 0 ${240 * pct > 180 ? 1 : 0} 1 ${x1} ${y1}`} fill="none" stroke={`url(#${id})`} strokeWidth="12" strokeLinecap="round" />
      </svg>
      <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
        <span style={{ fontSize: size * 0.23, fontWeight: 600, lineHeight: 1 }}><Roll v={value} /></span><span style={{ fontSize: 12, color: 'var(--muted)' }}>{label}</span>
      </div>
    </div>
  )
}

export function RingG({ pct, size, color, track = 'var(--surface-2)', sw = 12, label, children }: { pct: number; size: number; color: string; track?: string; sw?: number; label: string; children?: ReactNode }) {
  const r = size / 2 - sw / 2 - 1, c = 2 * Math.PI * r
  return (
    <div style={{ position: 'relative', width: size, height: size, flexShrink: 0 }}>
      <svg role="img" aria-label={label} width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={track} strokeWidth={sw} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeDasharray={`${c * Math.max(0, Math.min(1, pct))} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} style={{ transition: 'stroke-dasharray .6s' }} />
      </svg>
      <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>{children}</div>
    </div>
  )
}

// ---------- Modale façon écran de mobile ----------
type ModalProps = { open: boolean; onClose: () => void; title: string; icon?: IconName; color?: string; wide?: boolean; head?: boolean; className?: string; children: ReactNode }
export function Modal(p: ModalProps) { return p.open ? <ModalIn {...p} /> : null }

// ce que le doigt vient de toucher : les modales partent de là et y retournent
let origin: Element | null = null
if (typeof document !== 'undefined') document.addEventListener('pointerdown', (e) => { const t = e.target as Element; if (!t.closest?.('.hf-modal-root')) origin = t.closest?.('.hf-card, .jr-row, .cd, article, button, a') ?? null }, true)
const fromOrigin = (to: DOMRect): Keyframe | null => {
  const o = origin?.isConnected ? origin.getBoundingClientRect() : null
  if (!o?.width || !to.width || o.bottom < 0 || o.top > window.innerHeight) return null
  return { transform: `translate(calc(-50% + ${o.left + o.width / 2 - to.left - to.width / 2}px), calc(-50% + ${o.top + o.height / 2 - to.top - to.height / 2}px)) scale(${Math.max(0.08, o.width / to.width)}, ${Math.max(0.08, o.height / to.height)})`, opacity: 0.35, borderRadius: '26px' }
}

/** Au démontage, une copie figée de la modale se referme en fondu : ça marche quelle que soit la façon dont la page la ferme. */
function useCloseGhost(ref: RefObject<HTMLDivElement | null>) {
  useLayoutEffect(() => {
    const el = ref.current
    return () => {
      if (!el?.isConnected || calm()) return
      const g = el.cloneNode(true) as HTMLElement
      g.querySelectorAll('iframe, video').forEach((x) => { const d = document.createElement('div'); d.className = x.className; const r = el.querySelector(x.tagName)?.getBoundingClientRect(); d.style.height = `${r?.height ?? 0}px`; x.replaceWith(d) })
      g.querySelectorAll('[id]').forEach((x) => x.removeAttribute('id'))
      g.classList.add('hf-ghost'); g.setAttribute('aria-hidden', 'true'); g.inert = true
      document.body.appendChild(g)
      const from = el.querySelectorAll<HTMLElement>('*'), to = g.querySelectorAll<HTMLElement>('*')
      if (from.length === to.length) from.forEach((x, i) => { if (x.scrollTop) to[i].scrollTop = x.scrollTop })
      const m = g.querySelector<HTMLElement>('.hf-modal'), k = m && fromOrigin(m.getBoundingClientRect())
      if (m && k) m.animate([{ transform: 'translate(-50%, -50%)', opacity: 1 }, { ...k, opacity: 0 }], { duration: 300, easing: 'cubic-bezier(.4,0,.6,1)', fill: 'forwards' })
      setTimeout(() => g.remove(), 290)
    }
  }, [ref])
}

function ModalIn({ open, onClose, title, icon, color, wide, head, className = '', children }: ModalProps) {
  const box = useRef<HTMLDivElement>(null)
  useCloseGhost(box)
  useLayoutEffect(() => {
    const m = box.current?.querySelector<HTMLElement>('.hf-modal')
    if (!m || calm()) return
    m.style.animation = 'none'
    const k = fromOrigin(m.getBoundingClientRect())
    m.animate(k ? [k, { transform: 'translate(-50%, -50%)', opacity: 1 }] : [{ transform: 'translate(-50%, -48%) scale(.94)', opacity: 0 }, { transform: 'translate(-50%, -50%)', opacity: 1 }], { duration: 520, easing: 'cubic-bezier(.2,1.08,.3,1)' })
  }, [])
  useEffect(() => {
    if (!open) return
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [open, onClose])
  // rendu dans <body> : un parent animé (transform) décalerait la modale et la passerait sous le reste
  return createPortal(
    <div ref={box} className="hf-modal-root">
      <button className="hf-scrim" aria-label="Fermer" onClick={onClose} />
      <div className={`hf-modal${wide ? ' wide' : ''} ${className}`} role="dialog" aria-modal="true" aria-label={title}>
        {(!wide || head) && (
          <div className="hf-modal-head">
            {icon && <span style={{ width: 40, height: 40, borderRadius: 20, background: color, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Ic n={icon} s={20} c="#14110F" /></span>}
            <span className="t">{title}</span>
            <button className="hf-close" aria-label="Fermer" onClick={onClose}><Ic n="close" s={16} /></button>
          </div>
        )}
        {wide && !head ? children : <div className="hf-modal-body">{children}</div>}
      </div>
    </div>,
    document.body,
  )
}
export const MCard = ({ children, style }: { children: ReactNode; style?: CSSProperties }) => <div className="hf-mcard" style={style}>{children}</div>
export const MRow = ({ a, b, c, n }: { a: ReactNode; b: ReactNode; c?: string; n?: ReactNode }) => (
  <div className="hf-mrow"><span className="a">{a}</span><span className="b" style={{ color: c }}>{b}</span>{n != null && <span className="n">{n}</span>}</div>
)
export const Dot = ({ c, s = 10 }: { c: string; s?: number }) => <span style={{ width: s, height: s, borderRadius: 3, background: c, display: 'inline-block', flexShrink: 0 }} />

// ---------- Thème ----------
export type Theme = 'dark' | 'light' | 'auto'
const TEVT = 'hf-theme', sysLight = () => !!window.matchMedia?.('(prefers-color-scheme: light)').matches
const readTheme = (): Theme => { const t = localStorage.getItem('hf.theme'); return t === 'light' || t === 'auto' ? t : 'dark' }
const shown = (t: Theme) => (t === 'auto' ? (sysLight() ? 'light' : 'dark') : t)
export function setTheme(t: Theme) { localStorage.setItem('hf.theme', t); window.dispatchEvent(new Event(TEVT)) }
/** Thème affiché, bascule clair/sombre, et choix enregistré (« auto » suit l'appareil). */
export function useTheme() {
  const [choice, setChoice] = useState<Theme>(readTheme), [mode, setMode] = useState<'dark' | 'light'>(() => shown(readTheme()))
  useEffect(() => {
    const on = () => { const t = readTheme(); setChoice(t); setMode(shown(t)) }, q = window.matchMedia?.('(prefers-color-scheme: light)')
    window.addEventListener(TEVT, on); q?.addEventListener('change', on)
    return () => { window.removeEventListener(TEVT, on); q?.removeEventListener('change', on) }
  }, [])
  useEffect(() => { document.documentElement.classList.toggle('light', mode === 'light') }, [mode])
  return [mode, () => setTheme(mode === 'dark' ? 'light' : 'dark'), choice] as const
}

export const fmtMin = (m: number) => { const r = Math.round(m); return r >= 60 ? `${Math.floor(r / 60)} h ${String(r % 60).padStart(2, '0')}` : `${r} min` }
export const fmtNum = (n: number | null | undefined) => (n == null ? '–' : Math.round(n).toLocaleString('fr-FR'))
