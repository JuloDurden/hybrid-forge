import { useEffect, useState } from 'react'
import body from '../data/body.json'

type Poly = [string, string | null]
const B = body as { anterior: Poly[]; posterior: Poly[] }

/** Silhouette face + dos colorée selon l'intensité (0 à 1 par zone). Les couleurs glissent d'une valeur à l'autre. */
export function BodyHeat({ zones }: { zones: Record<string, number> }) {
  const [ready, setReady] = useState(false) // départ en gris, puis montée en couleur
  useEffect(() => { const t = setTimeout(() => setReady(true), 250); return () => clearTimeout(t) }, [])
  return (
    <>
      <div className="heat">
        {(['anterior', 'posterior'] as const).map((side) => (
          <div key={side}>
            <svg viewBox="-4 -2 108 226" role="img" aria-label={`Muscles travaillés, ${side === 'anterior' ? 'face' : 'dos'}`}>
              {B[side].map(([pts, z], i) => {
                if (!z) return <polygon key={i} className="bh" points={pts} />
                const v = Math.round((zones[z] ?? 0) * 100)
                return <polygon key={i} className="hz" points={pts} style={{ fill: `color-mix(in srgb, #ED4F01 ${ready ? v : 0}%, var(--heat0))` }}><title>{v ? `${z} · ${v} %` : `${z} · peu sollicité`}</title></polygon>
              })}
            </svg>
            <span>{side === 'anterior' ? 'Face' : 'Dos'}</span>
          </div>
        ))}
      </div>
      <div className="heat-leg"><span>Peu</span><i /><span>Beaucoup</span></div>
    </>
  )
}
