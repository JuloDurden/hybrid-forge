import { useEffect, useMemo, useState } from 'react'
import { addDays, isoDay, parseDay, type AppData } from '../lib/data'
import type { RepoConfig } from '../lib/github'
import { calendars, EMPTY, KIND_COLOR, loadState, type PlanState } from '../lib/plans'
import { SessionBoard } from '../components/SessionBoard'

const KIND_FR: Record<string, string> = { run: 'Course', long: 'Sortie longue', strength: 'Muscu', pull: 'Tractions', mobility: 'Mobilité', wod: 'WOD', rehab: 'Rééducation' }
const fmt = (d: string) => parseDay(d).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })

/** Page plein écran (iPad) : la séance du jour, tous les mouvements visibles. Lien fixe : #jour */
export function Today({ config, data }: { config: RepoConfig; data: AppData }) {
  const today = isoDay(new Date())
  const [day, setDay] = useState(today)
  const [st, setSt] = useState<PlanState | null>(null)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => { loadState(config).then((r) => setSt({ ...EMPTY, ...r.data })).catch((e) => setErr((e as Error).message)) }, [config])
  // l'écran reste allumé pendant la séance quand le navigateur le permet
  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null
    const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } }
    nav.wakeLock?.request('screen').then((l) => { lock = l }).catch(() => {})
    return () => { lock?.release().catch(() => {}) }
  }, [])

  const { plan, rplan, cal, rcal } = useMemo(() => (st ? calendars(st, data) : { plan: null, rplan: null, cal: null, rcal: null }), [st, data])
  const all = [...(cal?.weeks ?? []), ...(rcal?.weeks ?? [])].flatMap((w) => w.inst).sort((a, b) => a.date.localeCompare(b.date))
  const insts = all.filter((i) => i.date === day)
  const next = all.find((i) => i.date > day)

  return (
    <div className="today-page">
      <header className="today-head">
        <a className="btn ghost sm" href="#plan">‹ Plans</a>
        <div className="today-nav">
          <button onClick={() => setDay(isoDay(addDays(parseDay(day), -1)))} aria-label="Jour précédent">‹</button>
          <span>{day === today ? "Aujourd'hui · " : ''}{fmt(day)}</span>
          <button onClick={() => setDay(isoDay(addDays(parseDay(day), 1)))} aria-label="Jour suivant">›</button>
        </div>
        {day !== today ? <button className="btn ghost sm" onClick={() => setDay(today)}>Aujourd'hui</button> : <span />}
      </header>
      {err && <div className="notice err">{err}</div>}
      {!st ? <div className="muted">Chargement…</div>
        : !plan && !rplan ? <div className="empty">Aucun plan actif.</div>
        : !insts.length ? (
          <div className="empty">
            Pas de séance du plan ce jour-là.
            {next && <> Prochaine : <button className="link" onClick={() => setDay(next.date)}>« {next.t.title} », {fmt(next.date)}</button></>}
          </div>
        ) : insts.map((x) => (
          <article key={(x.rehab ? "r" : "") + x.id} className="today-sess">
            <span className="overline" style={{ color: KIND_COLOR[x.t.kind] }}>{(x.rehab ? rplan : plan)?.name} · S{x.seq + 1} · {KIND_FR[x.t.kind]} · {x.min}'</span>
            {(x.adapted?.length ?? 0) > 0 && <span className="small" style={{ color: 'var(--warn)' }}>🩹 Adaptée pour la rééducation en cours</span>}
            <h1>{x.ov?.mobility ? 'Mobilité sciatique' : x.t.title}</h1>
            {x.note && <span className="small" style={{ color: 'var(--warn)' }}>{x.note}</span>}
            <SessionBoard config={config} t={x.t} mobilityOverride={x.ov?.mobility} />
          </article>
        ))}
    </div>
  )
}
