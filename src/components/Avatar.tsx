import { useEffect, useRef, useState } from 'react'
import type { Alert } from '../lib/alerts'
import { Ic } from './ui'

export const Face = ({ name, photo, className = 'hf-avatar' }: { name: string; photo?: string; className?: string }) => (
  <span className={className} aria-hidden="true">{photo ? <img src={photo} alt="" /> : (name[0] ?? 'J').toUpperCase()}</span>
)

/** Photo de profil avec la pastille des points à regarder ; un clic ouvre la liste. */
export function Avatar({ name, photo, alerts, onDismiss }: { name: string; photo?: string; alerts: Alert[] | null; onDismiss: (id: string) => void }) {
  const [open, setOpen] = useState(false), ref = useRef<HTMLDivElement>(null), n = alerts?.length ?? 0
  useEffect(() => {
    if (!open) return
    const out = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }, esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', out); document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('pointerdown', out); document.removeEventListener('keydown', esc) }
  }, [open])
  const title = !alerts ? 'Vérification en cours' : n ? `${n} point${n > 1 ? 's' : ''} à regarder` : 'Tout va bien'
  return (
    <div className="av" ref={ref}>
      <button className="av-b" onClick={() => setOpen(!open)} aria-expanded={open} aria-label={`${name}. ${title}`}><Face name={name} photo={photo} />{n > 0 && <span className="av-n" key={n}>{n > 9 ? '9+' : n}</span>}</button>
      <div className={`av-p${open ? ' on' : ''}`} role="dialog" aria-label="État de l'app" aria-hidden={!open}>
        <div className="av-h"><Face name={name} photo={photo} className="hf-avatar big" /><div><b>{name}</b><small>{title}</small></div></div>
        <div className="av-l">
          {(alerts ?? []).map((a) => (
            <div key={a.id} className="av-i"><i /><div><a href={a.href} onClick={() => setOpen(false)}><b>{a.t}</b><small>{a.x}</small></a></div><button onClick={() => onDismiss(a.id)} title="C'est normal, ne plus me le signaler" aria-label={`Écarter : ${a.t}`}><Ic n="check" s={15} /></button></div>
          ))}
          {alerts && !n && <p>Rien ne sort du lot. L’app relit tes données après chaque synchro.</p>}
        </div>
        <a className="av-f" href="#reglages" onClick={() => setOpen(false)}><Ic n="gear" s={16} />Ouvrir les réglages</a>
      </div>
    </div>
  )
}
