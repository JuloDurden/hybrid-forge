import body from '../data/body.json'

type Poly = [string, string | null]
const B = body as { anterior: Poly[]; posterior: Poly[] }

type Joint = { label: string; side: 'anterior' | 'posterior'; pts: [number, number][] }

/** Points d'articulation (repère 100 × 220 du schéma). */
// eslint-disable-next-line react-refresh/only-export-components
export const JOINTS: Joint[] = [
  { label: 'Hanches', side: 'anterior', pts: [[37, 97], [63, 97]] },
  { label: 'Genoux', side: 'anterior', pts: [[35, 150], [65, 150]] },
  { label: 'Chevilles', side: 'anterior', pts: [[31, 197], [69, 197]] },
  { label: 'Poignets', side: 'anterior', pts: [[5, 102], [95, 102]] },
  { label: 'Pieds', side: 'posterior', pts: [[32, 216], [68, 216]] },
]

/**
 * Silhouette face + dos cliquable.
 * zoneOf : zone du schéma -> libellé du filtre (null = non cliquable).
 * joints : articulations proposées (points).
 */
export function BodyPick({ selected, onToggle, zoneOf = (z) => z, joints = [], counts }: {
  selected: string[]; onToggle: (label: string) => void; zoneOf?: (z: string) => string | null; joints?: string[]; counts?: Record<string, number>
}) {
  const tip = (l: string) => (counts?.[l] != null ? `${l} · ${counts[l]}` : l)
  return (
    <div className="bodysel" role="group" aria-label="Choisir une zone sur la silhouette">
      {(['anterior', 'posterior'] as const).map((side) => (
        <div className="bfig" key={side}>
          <svg viewBox="-4 -2 108 226" role="img" aria-label={side === 'anterior' ? 'Face' : 'Dos'}>
            {B[side].map(([pts, z], i) => {
              const l = z ? zoneOf(z) : null
              if (!l) return <polygon key={i} className="bh" points={pts} />
              const on = selected.includes(l)
              return (
                <polygon key={i} className={`bz${on ? ' on' : ''}`} points={pts} onClick={() => onToggle(l)}>
                  <title>{tip(l)}</title>
                </polygon>
              )
            })}
            {JOINTS.filter((j) => j.side === side && joints.includes(j.label)).map((j) =>
              j.pts.map(([cx, cy], k) => {
                const on = selected.includes(j.label)
                return (
                  <circle key={j.label + k} className={`bj${on ? ' on' : ''}`} cx={cx} cy={cy} r={on ? 5.5 : 4.5} onClick={() => onToggle(j.label)}>
                    <title>{tip(j.label)}</title>
                  </circle>
                )
              }),
            )}
          </svg>
          <span>{side === 'anterior' ? 'Face' : 'Dos'}</span>
        </div>
      ))}
      {/* accès clavier : mêmes zones en liste */}
      <div className="sr">
        {[...new Set(B.anterior.concat(B.posterior).map(([, z]) => (z ? zoneOf(z) : null)).filter(Boolean) as string[]), ...joints].map((l) => (
          <button key={l} aria-pressed={selected.includes(l)} onClick={() => onToggle(l)}>{l}</button>
        ))}
      </div>
    </div>
  )
}

/** Pastilles des zones choisies, avec une croix pour retirer. */
export function ZoneChips({ selected, counts, onRemove, hint }: { selected: string[]; counts?: Record<string, number>; onRemove: (l: string) => void; hint: string }) {
  return (
    <div className="bib-zsel">
      {selected.map((z) => (
        <button key={z} className="fc on" onClick={() => onRemove(z)} aria-label={`Retirer ${z}`}>
          {z}{counts?.[z] != null && <small>{counts[z]}</small>}
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
      ))}
      <span>{selected.length ? hint : 'Touche un muscle sur la silhouette'}</span>
    </div>
  )
}
