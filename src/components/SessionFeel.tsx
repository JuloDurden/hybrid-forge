import { useEffect, useRef, useState } from 'react'
import body from '../data/body.json'
import { backPain, boColor, KIND_FR, kindOf, RPE0, rpeWord, zoneId, zoneName } from '../lib/bobos'
import type { Feel } from '../lib/sessions'
import { saveCuts } from '../lib/forms'
import type { RepoConfig } from '../lib/github'
import type { Instance } from '../lib/plans'
import type { Score } from '../lib/amrap'
import { AmrapScore } from './Amrap'
import { SessionMix, type MixDraft } from './QuickMix'
import { cls, useViewport } from './stage'
import { Ic, Modal } from './ui'

/** Bilan d'une séance du plan : effort, bobos sur la silhouette, note libre. Rien de rempli = séance normale. */

type Side = 'anterior' | 'posterior'
const B = body as unknown as Record<Side, [string, string | null][]>
// repère 100 × 220 du schéma ; de face, la droite du corps est à gauche de l'image
const JT: Record<Side, [string, number, number][]> = {
  anterior: [['épaule', 21, 42], ['épaule', 79, 42], ['coude', 14, 72], ['coude', 86, 72], ['poignet', 5, 102], ['poignet', 95, 102], ['hanche', 37, 97], ['hanche', 63, 97], ['genou', 35, 150], ['genou', 65, 150], ['cheville', 31, 197], ['cheville', 69, 197]],
  posterior: [['nuque', 50, 28], ['coude', 14, 72], ['coude', 86, 72], ['pied', 32, 212], ['pied', 68, 212]],
}
const NV: Record<Side, [string, string, boolean][]> = {
  anterior: [['crural', 'M40 104 C36 118 38 132 39 143', true], ['crural', 'M60 104 C64 118 62 132 61 143', false]],
  posterior: [['sciatique', 'M45 98 C40 112 38 140 37 156 C36 176 34 194 33 205', false], ['sciatique', 'M55 98 C60 112 62 140 63 156 C64 176 66 194 67 205', true], ['bras', 'M44 36 C32 44 23 54 17 66', false], ['bras', 'M56 36 C68 44 77 54 83 66', true]],
}
const midX = (p: string) => { const n = p.trim().split(/[\s,]+/).map(Number).filter((_, i) => i % 2 === 0); return n.reduce((a, b) => a + b, 0) / n.length }

function Figure({ side, v, onPick }: { side: Side; v: Record<string, number>; onPick: (z: string) => void }) {
  const right = (x: number) => (side === 'anterior' ? x < 50 : x > 50)
  const act = (z: string) => ({ role: 'button', tabIndex: 0, 'aria-label': zoneName(z), 'aria-pressed': z in v, onClick: () => onPick(z), onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(z) } } })
  const m = new Map<string, string[]>(), mute: string[] = []
  for (const [p, n] of B[side]) if (n) { const z = zoneId('m', n, right(midX(p))); m.set(z, [...(m.get(z) ?? []), p]) } else mute.push(p)
  return (
    <div className="fb-fig"><svg viewBox="-4 -2 108 222" aria-label={side === 'anterior' ? 'Corps de face' : 'Corps de dos'}>
      {mute.map((p) => <polygon key={p} className="bh" points={p} />)}
      {[...m].map(([z, l]) => <g key={z} className="fb-m" {...act(z)} style={z in v ? { fill: boColor(v[z]) } : undefined}><title>{zoneName(z)}</title>{l.map((p) => <polygon key={p} points={p} />)}</g>)}
      {NV[side].map(([n, d, r]) => { const z = zoneId('n', n, r); return <g key={z + d} className={cls('fb-n', z in v && 'on')} {...act(z)}><title>{zoneName(z)}</title><path className="hit" d={d} /><path d={d} style={z in v ? { stroke: boColor(v[z]) } : undefined} /></g> })}
      {JT[side].map(([n, x, y]) => { const z = zoneId('j', n, right(x)); return <g key={z} className={cls('fb-j', z in v && 'on')} {...act(z)}><title>{zoneName(z)}</title><circle className="hit" cx={x} cy={y} r={8} /><circle cx={x} cy={y} r={z in v ? 5.6 : 3.6} style={z in v ? { fill: boColor(v[z]) } : undefined} /></g> })}
    </svg><span>{side === 'anterior' ? 'Face' : 'Dos'}</span></div>
  )
}

const nums = Array.from({ length: 10 }, (_, i) => i + 1)
const effC = (n: number) => (n <= 3 ? '#C8F26A' : n <= 6 ? '#FDBA74' : n <= 8 ? '#FF8B2B' : '#F87171')

type Acts = { id: number | string; start: string; name?: string | null }[]
interface Props { onClose: () => void; title: string; min?: number | null; value?: Feel; onSave: (f: Feel) => Promise<unknown>; config: RepoConfig; acts?: Acts; x?: Instance | null; guess?: Score }
export function FeelModal(p: Props & { open: boolean }) { return p.open ? <Inner {...p} /> : null }
function Inner({ onClose, title, min, value, onSave, config, acts, x, guess }: Props) {
  const score = useRef<Score | null | undefined>(undefined)
  const mix = useRef<MixDraft>([])
  const { w } = useViewport(), phone = w < 760
  const [rpe, setRpe] = useState(value?.rpe ?? RPE0), [bo, setBo] = useState<Record<string, number>>(value?.bobos ?? {}), [note, setNote] = useState(value?.note ?? '')
  const [step, setStep] = useState(0), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  useEffect(() => { if (!value) return; setRpe(value.rpe ?? RPE0); setBo(value.bobos ?? {}); setNote(value.note ?? '') }, [value])
  const pick = (z: string) => setBo((o) => { const n = { ...o }; if (z in n) delete n[z]; else n[z] = kindOf(z) === 'm' ? 0 : 2; return n })
  const save = () => { setBusy(true); setErr(''); onSave({ rpe, bobos: bo, note: note.trim(), pain: backPain(bo), ...(score.current !== undefined ? { score: score.current } : {}) }).then(() => (mix.current.length ? saveCuts(config, mix.current) : undefined)).then(onClose).catch((e: Error) => { setErr(e.message); setBusy(false) }) }
  const effort = <div className="fb-bx" key="e"><h3>Comment s’est passée la séance ?</h3><p className="fb-big">{rpe} <span style={{ color: effC(rpe) === '#C8F26A' ? 'var(--lime)' : 'var(--or2)' }}>{rpeWord(rpe)}</span></p>
    <div className="fb-ef" role="radiogroup" aria-label="Effort de 1 à 10">{nums.map((n) => <button key={n} role="radio" aria-checked={n === rpe} aria-label={`${n}, ${rpeWord(n)}`} onClick={() => setRpe(n)}><i style={{ height: `calc((100% - 28px) * ${(0.3 + 0.07 * n).toFixed(2)})`, background: n <= rpe ? effC(rpe) : undefined }} /><b>{n}</b></button>)}</div>
    <div className="fb-en"><small>Facile</small><small>Modéré</small><small>Difficile</small><small>Maximal</small></div></div>
  const L = Object.entries(bo)
  const bobo = <div className="fb-bx" key="b"><h3>Une courbature ou un bobo ?</h3><p className="fb-sm">Touche la zone. Un muscle part en courbature, monte la note si c’est une vraie douleur. Rien à signaler : ne touche à rien.</p>
    <div className="fb-fs"><Figure side="anterior" v={bo} onPick={pick} /><Figure side="posterior" v={bo} onPick={pick} /></div>
    <div className="fb-lg"><span><i />Muscles</span><span><i className="dt" />Articulations</span><span><i className="ln" />Nerfs</span></div>
    {L.map(([z, v]) => <div className="fb-z" key={z}><div><b>{zoneName(z)}</b><small>{v === 0 ? 'Courbature' : KIND_FR[kindOf(z)]}</small><button aria-label={`Retirer ${zoneName(z)}`} onClick={() => pick(z)}><Ic n="close" s={14} /></button></div>
      <div className="fb-pk" role="radiogroup" aria-label={`Intensité, ${zoneName(z)}`}>{kindOf(z) === 'm' && <button role="radio" className="zero" aria-checked={v === 0} style={v === 0 ? { background: boColor(0), color: '#141416' } : undefined} onClick={() => setBo((o) => ({ ...o, [z]: 0 }))}>0, simple courbature</button>}{nums.map((n) => <button key={n} role="radio" aria-checked={n === v} style={n === v ? { background: boColor(v), color: '#141416' } : undefined} onClick={() => setBo((o) => ({ ...o, [z]: n }))}>{n}</button>)}</div></div>)}
    {L.some(([, v]) => v >= 7) && <p className="fb-sm wa">À ce niveau, prends l’avis d’un médecin ou d’un kiné avant de recharger la zone.</p>}</div>
  const free = <div className="fb-bx" key="n"><h3>Autre chose à noter ?</h3><textarea className="textarea" rows={3} aria-label="Note" placeholder="Matériel, sommeil, charge à reprendre…" value={note} onChange={(e) => setNote(e.target.value)} /></div>
  const how = acts?.length ? <SessionMix config={config} acts={acts} onChange={(d) => { mix.current = d }} /> : null
  const sc = <AmrapScore config={config} x={x} act={acts?.[0]} saved={value?.score} guess={guess} onChange={(c) => { score.current = c }} />
  const ok = <button className="hf-btn or" disabled={busy} onClick={save}>{busy ? 'Un instant…' : 'Enregistrer'}</button>
  const panes = [effort, bobo, free]
  return (
    <Modal open wide className="fb-md" onClose={onClose} title={`Bilan : ${title}`}>
      <header className="fb-h"><div><small>Bilan de séance{min ? `, ${min} min` : ''}</small><h2>{title}</h2></div><button className="hf-close" aria-label="Fermer" onClick={onClose}><Ic n="close" s={16} /></button></header>
      {phone && <div className="fb-st" aria-label={`Étape ${step + 1} sur 3`}>{panes.map((_, i) => <button key={i} aria-label={`Étape ${i + 1}`} className={cls(i <= step && 'on')} onClick={() => setStep(i)} />)}</div>}
      <div className="fb-in">{phone ? <>{panes.map((x, i) => <div className="fb-pn" key={i} hidden={i !== step}>{x}{i === 0 && <>{sc}{how}</>}</div>)}</> : <div className="fb-tw"><div>{effort}{sc}{how}{free}<div className="fb-ft">{ok}<button className="hf-btn" onClick={onClose}>Plus tard</button></div><p className="fb-sm">Sans bilan, la séance compte comme normale : 5 sur 10, sans bobo.</p></div>{bobo}</div>}
        {err && <p className="fb-sm wa">{err}</p>}</div>
      {phone && <div className="fb-ft">{step ? <button className="hf-btn" onClick={() => setStep(step - 1)}>Retour</button> : null}{step < 2 ? <><button className="hf-btn or" onClick={() => setStep(step + 1)}>Suivant</button></> : ok}</div>}
    </Modal>
  )
}
