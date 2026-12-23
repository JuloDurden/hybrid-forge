import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { addDays, isoDay, parseDay } from '../lib/data'
import { calm } from '../lib/prefs'
import { cls } from './stage'
import { Ic } from './ui'

export type Range = [string, string]
const ML = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'], MC = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'], JC = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.']
const dd = (s: string) => { const d = parseDay(s); return `${d.getDate() === 1 ? '1er' : d.getDate()} ${MC[d.getMonth()]}${d.getFullYear() !== new Date().getFullYear() ? ` ${d.getFullYear()}` : ''}` }
// eslint-disable-next-line react-refresh/only-export-components
export const rangeLabel = (r: Range) => (r[0] === r[1] ? dd(r[0]) : `du ${dd(r[0])} au ${dd(r[1])}`)
const ym = (s: string) => Number(s.slice(0, 4)) * 12 + Number(s.slice(5, 7)) - 1

/** Bouton « Choisir des dates » et son calendrier : un appui choisit un jour, un second un intervalle. */
export function DatePick({ value, onPick, dots, warn, first, count }: { value: Range | null; onPick: (r: Range | null) => void; dots: Record<string, string[]>; warn: Record<string, string>; first: string; count: (r: Range) => string }) {
  const [open, setOpen] = useState(false), btn = useRef<HTMLButtonElement>(null)
  return <>
    <button ref={btn} className={cls('dp-b', value && 'on')} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}><Ic n="cal" s={21} line={!value} /><span>{value ? rangeLabel(value) : 'Choisir des dates'}</span></button>
    {value && <button className="dp-x" aria-label="Revenir à la période" onClick={() => onPick(null)}><Ic n="close" s={15} /></button>}
    {open && <Panel btn={btn.current!} {...{ value, dots, warn, first, count }} done={(r) => { setOpen(false); if (r !== undefined) onPick(r) }} />}
  </>
}

function Panel({ btn, value, done, dots, warn, first, count }: { btn: HTMLElement; value: Range | null; done: (r?: Range | null) => void; dots: Record<string, string[]>; warn: Record<string, string>; first: string; count: (r: Range) => string }) {
  const today = isoDay(new Date()), [pick, setPick] = useState<Range | null>(value), [m, setM] = useState(() => ym(value?.[1] ?? today)), [dir, setDir] = useState(0), [out, setOut] = useState(false)
  const box = useRef<HTMLDivElement>(null), [w, h] = [window.innerWidth, window.innerHeight], two = w >= 780, W = two ? 724 : Math.min(368, w - 24)
  const r = btn.getBoundingClientRect(), left = Math.min(w - W - 16, Math.max(12, r.right - W)), top = Math.max(12, Math.min(r.bottom + 10, h - 590))
  // il sort du bouton, et y rentre
  const close = (v?: Range | null) => {
    if (out) return
    const e = box.current
    if (!e || calm()) { done(v); return }
    setOut(true); e.animate([{ transform: 'none', opacity: 1 }, { transform: 'scale(.3,.12)', opacity: 0 }], { duration: 230, easing: 'cubic-bezier(.4,0,.8,.4)', fill: 'forwards' }).onfinish = () => done(v)
  }
  useLayoutEffect(() => {
    const e = box.current!
    e.focus({ preventScroll: true })
    if (!calm()) { e.animate([{ transform: 'scale(.3,.12)', opacity: 0 }, { opacity: 1, offset: 0.4 }, { transform: 'none', opacity: 1 }], { duration: 520, easing: 'cubic-bezier(.22,1.18,.36,1)' }); [...e.children].forEach((x, i) => x.animate([{ opacity: 0, transform: 'translateY(-14px)' }, { opacity: 1, transform: 'none' }], { duration: 420, delay: 90 + i * 45, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'backwards' })) }
  }, [])
  const go = (n: number) => { const t = Math.max(ym(first) + (two ? 1 : 0), Math.min(ym(today), m + n)); if (t !== m) { setDir(Math.sign(t - m)); setM(t) } }
  const tap = (d: string) => setPick((p) => (!p || p[0] !== p[1] ? [d, d] : d < p[0] ? [d, p[0]] : [p[0], d]))
  const months = useMemo(() => (two ? [m - 1, m] : [m]).map((x) => { const y = Math.floor(x / 12), k = x % 12, f = (new Date(y, k, 1).getDay() + 6) % 7, n = new Date(y, k + 1, 0).getDate(); return { x, t: `${ML[k]} ${y}`, f, days: Array.from({ length: n }, (_, i) => isoDay(new Date(y, k, i + 1))) } }), [m, two])
  const one = pick && pick[0] === pick[1], ok = Object.keys(warn).sort().reverse()
  const key = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') { close(); return }
    const n = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key], d = (document.activeElement as HTMLElement | null)?.dataset.d
    if (n && d) { e.preventDefault(); const t = isoDay(addDays(parseDay(d), n)); if (t <= today && t >= first) { if (ym(t) > m) go(1); if (ym(t) < (two ? m - 1 : m)) go(-1); window.setTimeout(() => box.current?.querySelector<HTMLElement>(`[data-d="${t}"]`)?.focus(), 0) } }
  }
  return createPortal(
    <div className={cls('dp', out && 'out')}><button className="dp-s" aria-label="Fermer" onClick={() => close()} tabIndex={-1} />
      <div ref={box} className="dp-p" role="dialog" aria-modal="true" aria-label="Quelles dates ?" tabIndex={-1} onKeyDown={key} style={{ width: W, left, top, transformOrigin: `${r.left + r.width / 2 - left}px ${r.bottom < top ? 0 : r.top + r.height / 2 - top}px` }}>
        <div className="dp-h"><h3>Quelles dates ?</h3><button onClick={() => go(-1)} aria-label="Mois précédent"><Ic n="left" s={18} /></button><button onClick={() => go(1)} disabled={m >= ym(today)} aria-label="Mois suivant"><Ic n="right" s={18} /></button></div>
        {ok.length > 0 && <div className="dp-w">{ok.map((d) => <button key={d} title={warn[d]} onClick={() => { const t = Math.max(ym(d), ym(first) + (two ? 1 : 0)); setDir(Math.sign(t - m)); setM(t); setPick([d, d]) }}><Ic n="warn" s={17} />À vérifier, {dd(d)}</button>)}</div>}
        <div className="dp-m" key={m} style={{ ['--dx' as string]: `${dir * 90}px` }}>{months.map((o) => (
          <div key={o.x}><h4>{o.t}</h4><div className="dp-g">{'LMMJVSD'.split('').map((l, i) => <em key={i}>{l}</em>)}{Array.from({ length: o.f }, (_, i) => <i key={i} />)}
            {o.days.map((d) => { const a = pick?.[0] === d, z = pick?.[1] === d; return <button key={d} data-d={d} disabled={d > today || d < first} aria-pressed={!!pick && d >= pick[0] && d <= pick[1]} aria-label={`${JC[parseDay(d).getDay()]} ${dd(d)}${warn[d] ? `, ${warn[d]}` : ''}`} onClick={() => tap(d)} className={cls('dp-d', a && 'a', z && 'z', !!pick && d > pick[0] && d < pick[1] && 'in', d === today && 'td', warn[d] && 'w')}><span>{Number(d.slice(8))}</span><u>{(dots[d] ?? []).slice(0, 3).map((c) => <i key={c} style={{ background: c }} />)}</u></button> })}</div></div>))}</div>
        <div className="dp-f"><p aria-live="polite">{pick ? <><b>{one ? `${JC[parseDay(pick[0]).getDay()]} ${dd(pick[0])}` : rangeLabel(pick)}</b>{count(pick)}{one && '. Touche un autre jour pour un intervalle.'}</> : 'Touche un jour, puis un second pour un intervalle.'}</p>{value && <button className="g" onClick={() => close(null)}>Effacer</button>}<button disabled={!pick} onClick={() => close(pick)}>Afficher</button></div>
      </div></div>, document.body)
}
