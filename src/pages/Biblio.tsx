import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { AppData } from '../lib/data'
import type { RepoConfig } from '../lib/github'
import { FAMILIES } from '../lib/ladder'
import { MOVES, PROTOCOLS } from '../lib/mobility'
import { BENCH } from '../lib/wod'
import { MobTab } from './BibMob'
import { WodTab } from './BibWod'
import { Library } from './Library'
import { ProgressTab } from './Progress'

const TABS = [
  { k: 'mouvements', l: 'Mouvements' },
  { k: 'progressions', l: 'Progressions' },
  { k: 'mobilite', l: 'Mobilité et protocoles' },
  { k: 'wod', l: 'Mes WOD' },
] as const

export function Bibliotheque({ config, data, sub, item }: { config: RepoConfig; data: AppData; sub?: string; item?: string }) {
  const tab = TABS.find((t) => t.k === sub)?.k ?? 'mouvements'
  const counts = useMemo(() => ({ mouvements: null, progressions: `${FAMILIES.length} familles`, mobilite: `${Object.keys(MOVES).length} · ${PROTOCOLS.length}`, wod: `${BENCH.length} benchmarks` }), [])
  const nav = useRef<HTMLElement>(null)
  const [pill, setPill] = useState<{ left: number; width: number } | null>(null)
  useLayoutEffect(() => {
    const place = () => {
      const a = nav.current?.querySelector<HTMLElement>('a.on')
      if (a) setPill({ left: a.offsetLeft, width: a.offsetWidth })
    }
    place()
    document.fonts?.ready.then(place).catch(() => {})
    const ro = new ResizeObserver(place)
    nav.current?.querySelectorAll('a').forEach((a) => ro.observe(a))
    return () => ro.disconnect()
  }, [tab])
  return (
    <div className="bib-page">
      <div className="hf-head" style={{ alignItems: 'center' }}>
        <h1 className="hf-rise">Bibliothèque</h1>
        <span className="sub">Mouvements, progressions, mobilité et WOD</span>
        <div style={{ flex: 1 }} />
        <nav ref={nav} className={`jr-periods bib-tabs${pill ? ' slid' : ''}`} aria-label="Rubriques de la bibliothèque">
          {pill && <span className="pill" style={pill} aria-hidden="true" />}
          {TABS.map((t) => (
            <a key={t.k} href={`#bibliotheque/${t.k}`} className={tab === t.k ? 'on' : ''} aria-current={tab === t.k ? 'page' : undefined}>
              {t.l}{counts[t.k] && <small>{counts[t.k]}</small>}
            </a>
          ))}
        </nav>
      </div>
      <div key={tab} className="bib-tabc">
        {tab === 'mouvements' && <Library config={config} />}
        {tab === 'progressions' && <ProgressTab config={config} data={data} fam={item} />}
        {tab === 'mobilite' && <MobTab config={config} />}
        {tab === 'wod' && <WodTab config={config} />}
      </div>
    </div>
  )
}
