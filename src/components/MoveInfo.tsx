import { useEffect, useState } from 'react'
import { BodyMap } from './BodyMap'
import { AnimatedFrames, DemoVideo } from './Media'
import { buildReverse, loadLibraryData, type Movement, type Overrides } from '../lib/library'
import type { RepoConfig } from '../lib/github'
import { KIND_FR, MOVES, type MobMove } from '../lib/mobility'

/** Bibliothèque chargée une seule fois pour toutes les fiches ouvertes. */
let libCache: Promise<{ byId: Map<string, Movement>; byGarmin: Map<string, Movement>; videos: Record<string, string> }> | null = null
function lib(c: RepoConfig) {
  libCache ??= loadLibraryData(c).then((d) => ({
    byId: new Map(d.lib.map((m) => [m.id, m])),
    byGarmin: buildReverse(d.lib, d.overrides as Overrides),
    videos: (d.overrides as Overrides).video ?? {},
  }))
  return libCache
}

/** Mouvement de la bibliothèque relié à un mouvement de WOD ou de plan : par son id, sinon par son exercice Garmin. */
export function useLibMove(c: RepoConfig, libId: string | null | undefined, garmin: string | null | undefined) {
  const [m, setM] = useState<{ mv: Movement | null; video?: string } | null>(null)
  useEffect(() => {
    let live = true
    lib(c).then((l) => {
      const mv = (libId && l.byId.get(libId)) || (garmin && l.byGarmin.get(garmin)) || null
      if (live) setM({ mv, video: mv ? l.videos[mv.id] : undefined })
    }).catch(() => live && setM({ mv: null }))
    return () => { live = false }
  }, [c, libId, garmin])
  return m
}

export function LibMoveInfo({ config, libId, garmin, fallback, mob, how }: { config: RepoConfig; libId?: string | null; garmin?: string | null; fallback: string; mob?: string; how?: string[] }) {
  const r = useLibMove(config, libId, garmin)
  if (!r) return <div className="move-info muted small">Chargement de la fiche…</div>
  const m = r.mv
  const video = m ? r.video ?? m.video ?? (m.yt ? `https://youtu.be/${m.yt}` : undefined) : undefined
  // pas de visuel en bibliothèque : fiche mobilité équivalente, sinon les consignes
  if (!m || (!video && !m.img?.length)) {
    if (mob && MOVES[mob]) return <MobMoveInfo m={MOVES[mob]} />
    if (how?.length) return <div className="move-info"><strong>{fallback}</strong><ol className="small move-info-how">{how.map((h) => <li key={h}>{h}</li>)}</ol></div>
    if (!m) return <div className="move-info muted small">« {fallback} » n'est pas encore relié à la bibliothèque.</div>
  }
  if (!m) return null
  return (
    <div className="move-info">
      <div className="between"><strong>{m.name}</strong><span className="muted small">{m.en}</span></div>
      <div className="move-info-media">
        {m.img?.length ? <AnimatedFrames frames={m.img} alt={m.name} /> : null}
        {video && <DemoVideo url={video} />}
      </div>
      {(m.pm.length > 0 || m.sm.length > 0) && (
        <div className="move-info-body">
          <BodyMap primary={m.pm} secondary={m.sm} />
          <div className="small"><b>Muscles :</b> {m.pm.join(', ')}{m.sm.length ? <span className="muted"> · {m.sm.join(', ')}</span> : null}</div>
        </div>
      )}
      {m.how?.length > 0 && <ol className="small move-info-how">{m.how.slice(0, 6).map((h) => <li key={h}>{h}</li>)}</ol>}
      <span className="muted small">Bibliothèque de mouvements{m.g?.[0] ? ` · ⌚ ${m.g[0].n}` : ''}</span>
    </div>
  )
}

export function MobMoveInfo({ m }: { m: MobMove }) {
  return (
    <div className="move-info">
      <div className="between"><strong>{m.name}</strong><span className="muted small">{KIND_FR[m.kind]}{m.sides ? ' · des deux côtés' : ''} · {m.zones.join(', ')}</span></div>
      {m.yt ? <DemoVideo url={`https://youtu.be/${m.yt}`} /> : m.vid ? <DemoVideo url={m.vid} /> : m.img?.length ? <div className="sb-imgs">{m.img.map((x) => <img key={x} src={x} alt="" />)}</div> : null}
      <div className="move-info-fiche small">
        <div><b>Pourquoi</b><p>{m.why}</p></div>
        <div><b>Comment</b><ol>{m.how.map((h) => <li key={h}>{h}</li>)}</ol></div>
        <div><b>À éviter</b><ul>{m.avoid.map((h) => <li key={h}>{h}</li>)}</ul></div>
      </div>
      <span className="muted small">Bibliothèque mobilité · ⌚ {m.garminName ?? m.garmin} · 📚 aussi dans la Bibliothèque (même exercice Garmin), utilisable en partie principale</span>
    </div>
  )
}

export const mobMove = (id: string) => MOVES[id]

/** Fiche mobilité correspondant à un mouvement de la bibliothèque (même exercice Garmin). */
export const mobOfLib = (m: Pick<Movement, 'g'>) => {
  const g = m.g?.[0]
  return g ? Object.values(MOVES).find((x) => x.garmin === `${g.c}/${g.e}`) : undefined
}
