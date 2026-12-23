import { createPortal } from 'react-dom'
import { calm } from '../lib/prefs'
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react'

// ---------- Icônes (traits) ----------
export const ICONS = {
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  send: '<path d="M4 12l16-8-6 16-2-6z"/>',
  list: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
  map: '<path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/>',
  drop: '<path d="M12 3s6 7 6 11a6 6 0 0 1-12 0c0-4 6-11 6-11z"/>',
  battery: '<rect x="3" y="7" width="16" height="10" rx="2"/><path d="M21 11v2M7 10v4M11 10v4"/>',
  gauge: '<path d="M4 15a8 8 0 0 1 16 0"/><path d="M12 15l4-5"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',

  arrow: '<path d="M7 17L17 7M9 7h8v8"/>',
  bolt: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
  heart: '<path d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.5-7 10-7 10z"/>',
  moon: '<path d="M20 14A8 8 0 1 1 10 4a6 6 0 0 0 10 10z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M5 19l1.5-1.5M17.5 6.5L19 5"/>',
  sync: '<path d="M4 12a8 8 0 0 1 14-5l2 2"/><path d="M20 4v5h-5"/><path d="M20 12a8 8 0 0 1-14 5l-2-2"/><path d="M4 20v-5h5"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  cal: '<rect x="4" y="5" width="16" height="15" rx="3"/><path d="M8 3v4M16 3v4M4 10h16"/>',
  paw: '<circle cx="7" cy="9" r="2"/><circle cx="12" cy="6" r="2"/><circle cx="17" cy="9" r="2"/><path d="M8 17a4 4 0 0 1 8 0c0 2-2 3-4 3s-4-1-4-3z"/>',
  watch: '<rect x="6" y="6" width="12" height="12" rx="3"/><path d="M9 6l1-3h4l1 3M9 18l1 3h4l1-3"/>',
  play: '<path d="M7 5l12 7-12 7z"/>',
  spark: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M6 18l2.5-2.5M15.5 8.5L18 6"/>',
  check: '<path d="M5 12l5 5 9-10"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  step: '<path d="M8 20c-2 0-3-1.5-3-4s1-5 3-5 3 2 3 4-1 5-3 5z"/><path d="M16 13c-2 0-3-1.5-3-4s1-5 3-5 3 2 3 4-1 5-3 5z"/>',
  walk: '<circle cx="13" cy="4.5" r="1.8"/><path d="M9 21l3-6-2-3 1-5 4 3 3 1M12 15l3 2 1 4"/>',
  wave: '<path d="M3 12h4l3-7 4 14 3-7h4"/>',
  flame: '<path d="M12 21c-4 0-7-3-7-7 0-4 4-6 4-10 3 2 5 5 5 8 1-1 2-2 2-4 2 2 3 4 3 6 0 4-3 7-7 7z"/>',
  dumb: '<path d="M6 7v10M18 7v10M3 10v4M21 10v4M6 12h12"/>',
  yoga: '<circle cx="12" cy="5" r="2"/><path d="M12 8v6M6 11l6 2 6-2M8 21l4-7 4 7"/>',
  band: '<path d="M19 5l-6 6M5 19l6-6"/><circle cx="12" cy="12" r="2"/><path d="M4 9a8 8 0 0 1 5-5M20 15a8 8 0 0 1-5 5"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
  chev: '<path d="M6 9l6 6 6-6"/>',
  left: '<path d="M15 6l-6 6 6 6"/>',
  right: '<path d="M9 6l6 6-6 6"/>',
  warn: '<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17v.5"/>',
  dash: '<path d="M7 12h10"/>',
  swap: '<path d="M7 7h11l-3-3M17 17H6l3 3"/>',
  move: '<path d="M4 12h14M14 7l5 5-5 5"/><path d="M4 6v12"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8v.5"/>',
  logo: '<path d="M5 15l5-5 4 4 5-6"/><path d="M14 8h5v5"/>',
  book: '<path d="M5 4h10a4 4 0 0 1 4 4v12H9a4 4 0 0 1-4-4z"/><path d="M9 8h6"/>',
} as const
export type IconName = keyof typeof ICONS

export function Ic({ n, s = 18, c = 'currentColor', w = 2 }: { n: IconName; s?: number; c?: string; w?: number }) {
  return <svg aria-hidden="true" width={s} height={s} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: ICONS[n] }} />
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
  return <div className="hf-stat" style={style}><span className="l">{l}</span><span className="v" style={{ color: c }}>{v} {u && <span className="u">{u}</span>}</span></div>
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
        <span style={{ fontSize: size * 0.23, fontWeight: 600, lineHeight: 1 }}>{value}</span><span style={{ fontSize: 12, color: 'var(--muted)' }}>{label}</span>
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
      setTimeout(() => g.remove(), 260)
    }
  }, [ref])
}

function ModalIn({ open, onClose, title, icon, color, wide, head, className = '', children }: ModalProps) {
  const box = useRef<HTMLDivElement>(null)
  useCloseGhost(box)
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
