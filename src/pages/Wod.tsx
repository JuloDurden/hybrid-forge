import { useEffect, useRef, useState } from 'react'
import type { AppData } from '../lib/data'
import { readJson, type RepoConfig } from '../lib/github'
import { Ic } from '../components/ui'
import { BENCH, fmtAmount, fmtKg, formatLine, loadMine, parseWod, roundMoves, saveMine, type CfWod, type MineFile, type Wod } from '../lib/wod'
import { openInCreator, WodCreator } from './WodCreator'

const LISTS = { mine: 'Mes WOD', cf: 'WOD du jour CrossFit.com', bench: 'Benchmarks' } as const
type List = keyof typeof LISTS

/** #wod : créateur ; #wod/mine, #wod/cf, #wod/bench : listes complètes. */
export function WodPage({ config, data, sub }: { config: RepoConfig; data: AppData; sub?: string }) {
  return sub && sub in LISTS ? <WodLists key={sub} config={config} tab={sub as List} /> : <WodCreator config={config} data={data} />
}

function WodLists({ config, tab }: { config: RepoConfig; tab: List }) {
  const [mine, setMine] = useState<MineFile>({ wods: [] })
  const sha = useRef<string | null>(null)
  const [cf, setCf] = useState<CfWod[] | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  useEffect(() => { if (tab === 'mine') loadMine(config).then((r) => { setMine(r.data); sha.current = r.sha }).catch((e: Error) => setMsg(e.message)) }, [config, tab])
  useEffect(() => { if (tab === 'cf') readJson<CfWod[]>(config, 'data/wod/crossfit.json', []).then(setCf).catch(() => setCf([])) }, [tab, config])
  async function remove(x: Wod) {
    const next = { wods: mine.wods.filter((y) => y.id !== x.id) }
    try { sha.current = await saveMine(config, next, sha.current, `wod: suppression ${x.name}`); setMine(next) } catch (e) { setMsg((e as Error).message) }
  }
  return (
    <div className="wod">
      <div className="mob-head">
        <a className="ss-back" href="#bibliotheque/wod" aria-label="Retour à la bibliothèque" title="Retour à la bibliothèque"><Ic n="left" s={22} w={2.4} /></a>
        <h1 style={{ margin: 0, flex: 1, minWidth: 280 }}>{LISTS[tab]}</h1>
        <nav className="seg" aria-label="Listes de WOD">
          <a href="#wod">Créateur</a>
          {(Object.keys(LISTS) as List[]).map((k) => <a key={k} href={`#wod/${k}`} className={tab === k ? 'on' : ''} aria-current={tab === k ? 'page' : undefined}>{LISTS[k]}</a>)}
        </nav>
      </div>
      {msg && <div className="notice err">{msg}</div>}
      {tab === 'mine' && (
        mine.wods.length === 0
          ? <div className="empty">Aucun WOD enregistré. Crée-en un dans le créateur, ou pars d'un benchmark ou du WOD du jour.</div>
          : <div className="mob-row">{mine.wods.map((x) => <WodCard key={x.id} w={x} onOpen={() => openInCreator(x, x.level)} onDelete={() => { if (window.confirm(`Supprimer « ${x.name} » ?`)) remove(x) }} />)}</div>
      )}
      {tab === 'bench' && ['Girl', 'Hero', 'Classique'].map((fam) => (
        <div key={fam}>
          <h3 className="mob-h">{fam === 'Girl' ? 'Les Girls' : fam === 'Hero' ? 'Hero WODs' : 'Classiques'}</h3>
          <div className="mob-row">{BENCH.filter((b) => b.family === fam).map((b) => <WodCard key={b.id} w={b} onOpen={() => openInCreator({ ...b, id: 'w-' + Date.now() })} />)}</div>
        </div>
      ))}
      {tab === 'cf' && (
        cf == null ? <div className="muted">Chargement…</div>
          : cf.length === 0 ? <div className="empty">Pas encore de WOD récupéré : la synchro les télécharge chaque jour.</div>
            : <div className="cf-list">{cf.slice(0, 21).map((c) => <CfCard key={c.id} c={c} onOpen={(text, title) => openInCreator(parseWod(text, title).wod)} />)}</div>
      )}
    </div>
  )
}

function WodCard({ w, onOpen, onDelete }: { w: Wod; onOpen: () => void; onDelete?: () => void }) {
  const rm = roundMoves(w, 'rx')
  return (
    <div className="wod-card" onClick={onOpen}>
      <span className="mob-tag" style={{ color: 'var(--wod)' }}>{formatLine(w)}</span>
      <strong>{w.name}</strong>
      <ul>{rm.map((r, i) => <li key={i}>{w.format === 'sets' ? `${w.moves[i].sets ?? 3} × ` : ''}{w.scheme && w.moves[i].reps == null ? '' : fmtAmount(r) || 'max'} {r.def.fr}{r.load ? <span className="muted"> {fmtKg(r.load)}</span> : null}</li>)}</ul>
      {w.note && <span className="muted small">{w.note}</span>}
      {onDelete && <button className="link" onClick={(e) => { e.stopPropagation(); onDelete() }}>Supprimer</button>}
    </div>
  )
}

function CfCard({ c, onOpen }: { c: CfWod; onOpen: (text: string, title: string) => void }) {
  const [more, setMore] = useState(false)
  const day = new Date(c.date + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })
  const first = c.workout.split('\n')[0]
  const named = !/\d|^for |^complete|^every/i.test(first) && first.length < 30 ? first : null
  return (
    <section className={`card cf-card ${c.rest ? 'rest' : ''}`}>
      <div className="wod-block-head"><span className="overline">{day} · {c.id}</span><a className="small" href={c.url} target="_blank" rel="noreferrer">crossfit.com ↗</a></div>
      {c.rest ? <strong className="muted">Jour de repos</strong> : (
        <>
          <pre className="cf-text">{c.workout}</pre>
          {more && c.stimulus && <p className="small muted"><strong>Stimulus : </strong>{c.stimulus}</p>}
          {more && c.beginner && <pre className="cf-text small muted">{'Option débutant :\n' + c.beginner}</pre>}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'nowrap' }}>
            <button className="btn sm" style={{ whiteSpace: 'nowrap' }} onClick={() => onOpen(c.workout, named ?? `CrossFit ${c.id}`)}>Ouvrir dans le créateur</button>
            {(c.stimulus || c.beginner) && <button className="btn ghost sm" style={{ whiteSpace: 'nowrap' }} onClick={() => setMore(!more)}>{more ? 'Moins' : 'Stimulus et options'}</button>}
          </div>
          {c.resources.length > 0 && <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>{c.resources.slice(0, 3).map((r) => <a key={r.url} className="small" href={r.url} target="_blank" rel="noreferrer">{r.name}</a>)}</div>}
        </>
      )}
    </section>
  )
}
