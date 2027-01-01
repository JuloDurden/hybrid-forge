import { useEffect, useRef, useState } from 'react'
import dark from '../assets/bands/podium-dark.webp'
import light from '../assets/bands/podium-light.webp'
import { famOf } from '../lib/ladder'
import { varied } from '../lib/progress'
import { WMOVES, type WodMove } from '../lib/wod'
import { Mannequin } from './Mannequin'
import { cls, useViewport } from './stage'
import { Ic, Modal } from './ui'

/** Carrousel de podiums, du plus simple au plus dur : flèches, glissé du doigt ou touche sur un podium voisin. */
export function PodiumRail({ items, i, onGo }: { items: { key: string; name: string; label: string }[]; i: number; onGo: (k: number) => void }) {
  const { w, h } = useViewport(), phone = w < 700, isLight = document.documentElement.classList.contains('light'), drag = useRef<{ x: number; done: boolean } | null>(null), N = items.length
  const go = (k: number) => onGo(Math.max(0, Math.min(N - 1, k))), ref = useRef(go)
  ref.current = go
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'ArrowRight') ref.current(i + 1); if (e.key === 'ArrowLeft') ref.current(i - 1) }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k) }, [i])
  const S = phone ? Math.min(270, w * 0.7) : Math.min(430, h * 0.46), gap = phone ? S * 0.78 : S * 0.86
  const pos = (d: number) => { const a = Math.abs(d); return { width: S, marginLeft: -S / 2, transform: `translateX(${d * gap}px) scale(${d ? 0.56 : 1})`, opacity: a > 2 ? 0 : a > 1 ? 0.3 : 1 } }
  return <>
    <div className="vr-sg" style={{ height: S * 0.98 }} onPointerDown={(e) => { drag.current = { x: e.clientX, done: false } }} onPointerMove={(e) => { const d = drag.current; if (d && !d.done && Math.abs(e.clientX - d.x) > 44) { d.done = true; go(i + (e.clientX < d.x ? 1 : -1)) } }} onPointerUp={() => { window.setTimeout(() => { drag.current = null }, 0) }} onPointerLeave={() => { drag.current = null }}>
      {items.map((l, k) => { const d = k - i, a = Math.abs(d); return (
        <button key={l.key} className={cls('vr-p', !d && 'on')} aria-label={l.label} aria-current={!d} tabIndex={a > 1 ? -1 : 0} onClick={() => { if (!drag.current?.done) go(k) }} style={{ ...pos(d), pointerEvents: a > 1 ? 'none' : undefined }}>
          {a <= 2 && <img src={isLight ? light : dark} alt="" draggable={false} />}</button>) })}
      {/* couche à part : le mannequin se fond dans le podium et dans la fenêtre */}
      {items.map((l, k) => Math.abs(k - i) <= 2 && <div key={l.key} className="vr-l" style={pos(k - i)}><Mannequin k={l.key} play={k === i} className="vr-m" /></div>)}
      {i > 0 && <button className="vr-nv l" aria-label="Plus simple" onPointerDown={(e) => e.stopPropagation()} onClick={() => go(i - 1)}><Ic n="chev" s={20} /></button>}
      {i < N - 1 && <button className="vr-nv r" aria-label="Plus dur" onPointerDown={(e) => e.stopPropagation()} onClick={() => go(i + 1)}><Ic n="chev" s={20} /></button>}
    </div>
  </>
}
export const PodiumDots = ({ items, i, at, onGo }: { items: { key: string; name: string }[]; i: number; at: number; onGo: (k: number) => void }) => <div className="vr-dots"><small>Plus simple</small>{items.map((l, k) => <button key={l.key} aria-label={l.name} className={cls(k === i && 'on', k === at && 'at')} onClick={() => onGo(k)} />)}<small>Plus dur</small></div>

/** Varier un mouvement de la séance : un carrousel de podiums, du plus simple au plus dur. */
export function VaryModal({ m, when, onClose, onPick }: { m: WodMove; when: string; onClose: () => void; onPick: (m: WodMove | null) => Promise<unknown> | void }) {
  const f = famOf(m.key)!, at = f.levels.findIndex((l) => l.key === m.key), [i, setI] = useState(at), [busy, setBusy] = useState(false)
  const dose = (k: number) => { const v = varied(m, f, at, k); return `${v.sets ? `${v.sets} × ` : ''}${v.reps}${WMOVES[v.key]?.unit === 's' ? ' s' : v.sets ? '' : ' reps'}` }
  const word = i === at ? 'Prévu' : i < at ? (at - i > 1 ? 'Bien plus simple' : 'Plus simple') : i - at > 1 ? 'Bien plus dur' : 'Plus dur'
  const ok = () => { setBusy(true); Promise.resolve(onPick(i === at ? null : varied(m, f, at, i))).finally(onClose) }
  return (
    <Modal open wide className="vr-md" onClose={onClose} title="Varier le mouvement">
      <div className="vr-beam" aria-hidden="true" />
      <header className="fb-h"><div><small className="pg-or">{when}</small><h2>Varie le mouvement</h2></div><button className="hf-close" aria-label="Fermer" onClick={onClose}><Ic n="close" s={16} /></button></header>
      <PodiumRail items={f.levels.map((l, k) => ({ key: l.key, name: l.name, label: `${l.name}, ${dose(k)}` }))} i={i} onGo={setI} />
      <div className="vr-tx" key={i}><small>{word}</small><b>{f.levels[i].name}</b><span>{dose(i)}</span></div>
      <PodiumDots items={f.levels} i={i} at={at} onGo={setI} />
      <div className="vr-ok"><button className="mb-cta" disabled={busy} onClick={ok}>{busy ? 'Un instant…' : i === at ? 'Garder ce mouvement' : 'Prendre pour cette séance'}</button></div>
    </Modal>
  )
}
