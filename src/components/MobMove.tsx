import { useState } from 'react'
import { DemoVideo } from './Media'
import { KIND_FR, type MobMove, type Protocol } from '../lib/mobility'

/** Fiche d'un mouvement de mobilité (Bibliothèque). */
export function MoveDetail({ m, perso, onAdd }: { m: MobMove; perso: Protocol[]; onAdd: (pid: string) => void }) {
  const [pid, setPid] = useState(perso[0]?.id ?? '')
  return (
    <>
      <span className="overline">{KIND_FR[m.kind]}{m.sides ? ' · des deux côtés' : ''}</span>
      <h2 style={{ margin: 0 }}>{m.name}</h2>
      {m.en && <span className="muted">{m.en}</span>}
      {m.yt ? <DemoVideo url={`https://youtu.be/${m.yt}`} /> : m.vid ? <DemoVideo url={m.vid} /> : m.img?.length ? <div className="sb-imgs">{m.img.map((x) => <img key={x} src={x} alt="" />)}</div> : null}
      <div className="fpills">{m.zones.map((z) => <span key={z} className="pill">{z}</span>)}</div>
      <div className="player-fiche col">
        <div><h4>Pourquoi</h4><p>{m.why}</p></div>
        <div><h4>Comment</h4><ol>{m.how.map((h) => <li key={h}>{h}</li>)}</ol></div>
        <div><h4>À éviter</h4><ul>{m.avoid.map((h) => <li key={h}>{h}</li>)}</ul></div>
      </div>
      <span className="muted small">Sur la Garmin : {m.garminName ?? m.garmin}</span>
      {m.url && <a className="small" href={m.url} target="_blank" rel="noreferrer">Fiche d'origine sur gowod.app</a>}
      {perso.length > 0 && (
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <select className="select" value={pid} onChange={(e) => setPid(e.target.value)} style={{ flex: 1 }}>
            {perso.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
          </select>
          <button className="btn sm" onClick={() => pid && onAdd(pid)}>Ajouter</button>
        </div>
      )}
    </>
  )
}
