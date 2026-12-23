import type { ReactNode } from 'react'
import { relativeTime } from '../lib/data'
import { Ic, useTheme, type IconName } from './ui'

// écrans principaux (onglets) et outils (rail de gauche) : deux menus distincts
const TABS = [
  { to: 'resume', label: "Aujourd'hui" },
  { to: 'plan', label: 'Plan' },
  { to: 'seances', label: 'Journal' },
  { to: 'sante', label: 'Santé' },
  { to: 'bibliotheque', label: 'Bibliothèque' },
]
const TOOLS: { to: string; label: string; icon: IconName }[] = [
  { to: 'wod', label: 'Créer un WOD', icon: 'dumb' },
  { to: 'mobilite', label: 'Mobilité et bobos', icon: 'yoga' },
  { to: 'stats', label: 'Statistiques', icon: 'chart' },
  { to: 'jour', label: 'Séance du jour', icon: 'watch' },
]

export type SyncState = { state: 'idle' | 'run' | 'ok' | 'err'; msg?: string }

export function Layout({ route, syncedAt, onSync, sync = { state: 'idle' }, who, children }: { route: string; syncedAt?: string; onSync?: () => void; sync?: SyncState; who?: ReactNode; children: ReactNode }) {
  const [mode, toggle] = useTheme()
  return (
    <div className="hf-shell">
      <aside className="hf-rail" aria-label="Outils">
        <a className="hf-logo" href="#resume" aria-label="Hybrid Forge, accueil"><Ic n="logo" s={24} c="#fff" w={2.6} /></a>
        <nav className="hf-tools" aria-label="Outils">
          {TOOLS.map((t) => (
            <a key={t.to} href={`#${t.to}`} className={route === t.to ? 'on' : ''} aria-label={t.label}><span className="hf-tip">{t.label}</span><Ic n={t.icon} s={21} /></a>
          ))}
        </nav>
        <div style={{ flex: 1 }} />
        <a href="#reglages" className={route === 'reglages' ? 'on' : ''} aria-label="Réglages"><span className="hf-tip">Réglages</span><Ic n="gear" s={21} /></a>
      </aside>
      <div className="hf-body">
        <header className="hf-top">
          <nav className="hf-tabs" aria-label="Navigation principale">
            {TABS.map((t) => <a key={t.to} href={`#${t.to}`} className={route === t.to ? 'on' : ''} aria-current={route === t.to ? 'page' : undefined}>{t.label}</a>)}
          </nav>
          <div style={{ flex: 1 }} />
          <button className={`hf-sync ${sync.state}`} onClick={onSync} disabled={sync.state === 'run'} aria-live="polite"
            title={sync.state === 'err' ? sync.msg : sync.state === 'run' ? 'Synchro en cours (1 à 3 min)' : 'Lancer une synchro Garmin'}>
            <Ic n="sync" s={15} c={sync.state === 'err' ? 'var(--bad, #ff5a5a)' : 'var(--lime)'} />
            {sync.state === 'run' ? 'Synchro en cours…' : sync.state === 'ok' ? 'Synchro terminée' : sync.state === 'err' ? 'Synchro impossible' : `Synchro ${relativeTime(syncedAt)}`}
          </button>
          <button className="hf-toggle" onClick={toggle} aria-label={mode === 'dark' ? 'Passer en mode clair' : 'Passer en mode sombre'}>
            <span className="k"><Ic n={mode === 'dark' ? 'moon' : 'sun'} s={14} c="#fff" /></span>
          </button>
          {who ?? <span className="hf-avatar" aria-hidden="true">J</span>}
        </header>
        {children}
      </div>
    </div>
  )
}
