import { useMemo } from 'react'
import type { RepoConfig } from '../lib/github'
import { MOVES, PROTOCOLS } from '../lib/mobility'
import { BENCH } from '../lib/wod'
import { MobTab } from './BibMob'
import { WodTab } from './BibWod'
import { Library } from './Library'

const TABS = [
  { k: 'mouvements', l: 'Mouvements' },
  { k: 'mobilite', l: 'Mobilité et protocoles' },
  { k: 'wod', l: 'Mes WOD' },
] as const

export function Bibliotheque({ config, sub }: { config: RepoConfig; sub?: string }) {
  const tab = TABS.find((t) => t.k === sub)?.k ?? 'mouvements'
  const counts = useMemo(() => ({ mouvements: null, mobilite: `${Object.keys(MOVES).length} · ${PROTOCOLS.length}`, wod: `${BENCH.length} benchmarks` }), [])
  return (
    <div className="bib-page">
      <div className="hf-head" style={{ alignItems: 'center' }}>
        <h1 className="hf-rise">Bibliothèque</h1>
        <span className="sub">Mouvements, mobilité et WOD</span>
        <div style={{ flex: 1 }} />
        <nav className="jr-periods bib-tabs" aria-label="Rubriques de la bibliothèque">
          {TABS.map((t) => (
            <a key={t.k} href={`#bibliotheque/${t.k}`} className={tab === t.k ? 'on' : ''} aria-current={tab === t.k ? 'page' : undefined}>
              {t.l}{counts[t.k] && <small>{counts[t.k]}</small>}
            </a>
          ))}
        </nav>
      </div>
      {tab === 'mouvements' && <Library config={config} />}
      {tab === 'mobilite' && <MobTab config={config} />}
      {tab === 'wod' && <WodTab config={config} />}
    </div>
  )
}
