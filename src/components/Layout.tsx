import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { relativeTime } from '../lib/data'
import { barOf } from './stage'
import { Ic, IcDuo, useTheme, type IconName } from './ui'

/** Toutes les pages, dans l'ordre des menus (il donne aussi le sens des transitions). */
// eslint-disable-next-line react-refresh/only-export-components
export const NAV: { to: string; label: string; short: string; icon: IconName; tool?: boolean; phone?: boolean }[] = [
  { to: 'resume', label: "Aujourd'hui", short: 'Accueil', icon: 'home' },
  { to: 'plan', label: 'Plan', short: 'Plan', icon: 'cal' },
  { to: 'seances', label: 'Journal', short: 'Journal', icon: 'note' },
  { to: 'sante', label: 'Santé', short: 'Santé', icon: 'heart' },
  { to: 'bibliotheque', label: 'Bibliothèque', short: 'Biblio', icon: 'book' },
  { to: 'wod', label: 'Créer un WOD', short: 'WOD', icon: 'dumb', tool: true },
  { to: 'mobilite', label: 'Mobilité et bobos', short: 'Mobilité', icon: 'yoga', tool: true, phone: true },
  { to: 'stats', label: 'Statistiques', short: 'Stats', icon: 'chart', tool: true, phone: true },
  { to: 'jour', label: 'Séance du jour', short: 'Séance', icon: 'watch', tool: true, phone: true },
  { to: 'reglages', label: 'Réglages', short: 'Réglages', icon: 'gear', phone: true },
]
const TABS = NAV.filter((n) => !n.tool && n.to !== 'reglages'), TOOLS = NAV.filter((n) => n.tool), PHONE = [...NAV.filter((n) => n.to === 'jour'), ...NAV.filter((n) => n.phone && n.to !== 'jour')]

export type SyncState = { state: 'idle' | 'run' | 'ok' | 'err'; msg?: string }

/** Pastille qui glisse sous l'élément choisi. */
function usePill(ref: RefObject<HTMLElement | null>, dep: unknown) {
  const [p, set] = useState<{ left: number; top: number; width: number; height: number } | null>(null)
  useLayoutEffect(() => {
    const put = () => { const a = ref.current?.querySelector<HTMLElement>(':scope > a.on'); set((o) => { const n = a ? { left: a.offsetLeft, top: a.offsetTop, width: a.offsetWidth, height: a.offsetHeight } : null; return o && n && o.left === n.left && o.top === n.top && o.width === n.width && o.height === n.height ? o : n }) }
    put()
    document.fonts?.ready.then(put).catch(() => {})
    const ro = new ResizeObserver(put)
    if (ref.current) ro.observe(ref.current)
    return () => ro.disconnect()
  }, [ref, dep])
  return p
}

export function Layout({ route, syncedAt, onSync, sync = { state: 'idle' }, who, children }: { route: string; syncedAt?: string; onSync?: () => void; sync?: SyncState; who?: ReactNode; children: ReactNode }) {
  const [mode, toggle] = useTheme()
  const [bar, setBar] = useState(barOf)
  useLayoutEffect(() => { const f = () => setBar(barOf()); window.addEventListener('resize', f); return () => window.removeEventListener('resize', f) }, [])
  const tabs = useRef<HTMLElement>(null), tools = useRef<HTMLElement>(null), all = useRef<HTMLElement>(null)
  const pt = usePill(tabs, `${route}${bar}`), po = usePill(tools, `${route}${bar}`), pa = usePill(all, `${route}${bar}`)
  const syncT = sync.state === 'run' ? 'Synchro en cours…' : sync.state === 'ok' ? 'Synchro terminée' : sync.state === 'err' ? 'Synchro impossible' : `Synchro ${relativeTime(syncedAt)}`
  return (
    <div className={`hf-shell${bar ? ` hf-b hf-b-${bar}` : ''}`}>
      {bar ? (
        <nav className="hf-bar" ref={all} aria-label="Navigation">
          {pa && <span className="pil" style={pa} />}
          {(bar === 'phone' ? PHONE : NAV).map((t) => <a key={t.to} href={`#${t.to}`} className={route === t.to ? 'on' : ''} aria-label={t.label} aria-current={route === t.to ? 'page' : undefined}><IcDuo n={t.icon} s={bar === 'phone' ? 25 : 24} /><small>{t.short}</small></a>)}
        </nav>
      ) : (
        <aside className="hf-rail" aria-label="Outils">
          <a className="hf-logo" href="#resume" aria-label="Hybrid Forge, accueil"><Ic n="logo" s={24} c="#fff" /></a>
          <nav className="hf-tools" ref={tools} aria-label="Outils">
            {po && <span className="pil" style={po} />}
            {TOOLS.map((t) => (
              <a key={t.to} href={`#${t.to}`} className={route === t.to ? 'on' : ''} aria-label={t.label}><span className="hf-tip">{t.label}</span><IcDuo n={t.icon} s={23} /></a>
            ))}
          </nav>
          <div style={{ flex: 1 }} />
          <a href="#reglages" className={route === 'reglages' ? 'on' : ''} aria-label="Réglages"><span className="hf-tip">Réglages</span><IcDuo n="gear" s={24} /></a>
        </aside>
      )}
      <div className="hf-body">
        <header className="hf-top">
          {!bar && <><nav className="hf-tabs" ref={tabs} aria-label="Navigation principale">
            {pt && <span className="pil" style={pt} />}
            {TABS.map((t) => <a key={t.to} href={`#${t.to}`} className={route === t.to ? 'on' : ''} aria-current={route === t.to ? 'page' : undefined}>{t.label}</a>)}
          </nav>
          <div style={{ flex: 1 }} /></>}
          <button className={`hf-sync ${sync.state}`} onClick={onSync} disabled={sync.state === 'run'} aria-live="polite" aria-label={syncT}
            title={sync.state === 'err' ? sync.msg : sync.state === 'run' ? 'Synchro en cours (1 à 3 min)' : bar ? syncT : 'Lancer une synchro Garmin'}>
            <Ic n="sync" s={bar ? 20 : 15} c={sync.state === 'err' ? 'var(--bad, #ff5a5a)' : 'var(--lime)'} />
            {!bar && syncT}
          </button>
          <button className="hf-toggle" onClick={toggle} aria-label={mode === 'dark' ? 'Passer en mode clair' : 'Passer en mode sombre'}>
            <span className="k"><Ic n={mode === 'dark' ? 'moon' : 'sun'} s={bar ? 20 : 15} c={bar ? 'var(--text)' : '#fff'} /></span>
          </button>
          {who ?? <span className="hf-avatar" aria-hidden="true">J</span>}
        </header>
        {children}
      </div>
    </div>
  )
}
