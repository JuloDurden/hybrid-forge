import { useState, type CSSProperties } from 'react'
import dark from '../assets/bands/podium-dark.webp'
import light from '../assets/bands/podium-light.webp'
import { byForm, formNow, formsOf, goalFor, setForm } from '../lib/forms'
import type { RepoConfig } from '../lib/github'
import { combine, EMPTY_REPS, REP_MOVES, targetOn, type Passage, type RepsFile, type WatchReps } from '../lib/reps'
import { addDays, isoDay } from '../lib/data'
import { Mannequin } from './Mannequin'
import { cls } from './stage'
import { Ic, Modal, useTheme } from './ui'
import { PodiumDots, PodiumRail } from './Vary'

const label = (m: string) => REP_MOVES.find((x) => x.id === m)?.label ?? m
/** Mannequin sur son podium : la lumière du socle avance avec les reps. */
export function Podium({ k, p, play, className, style }: { k: string; p: number; play?: boolean; className?: string; style?: CSSProperties }) {
  const img = useTheme()[0] === 'light' ? light : dark
  return <span className={cls('qf-po', className)} style={{ '--p': `${Math.round(Math.max(0, Math.min(1, p)) * 108 - (p > 0 ? 0 : 6))}%`, ...style } as CSSProperties}><img src={img} alt="" className="off" /><img src={img} alt="" className="lit" /><Mannequin k={k} play={play} className="qf-mq" /></span>
}

export interface QuickLine { k: string; label: string; n: number; t: number; s?: number }
/** Mouvements suivis (montre) et ceux faits aujourd'hui, avec leurs reps et leur objectif. */
export function quickLines(f: RepsFile, watch: WatchReps, today: string): QuickLine[] {
  const day = combine(f, watch).log[today] ?? {}
  return [...new Set([...(f.watchMoves ?? EMPTY_REPS.watchMoves ?? []), ...Object.keys(day)])].filter((k) => k !== 'autres').map((k) => ({ k, label: label(k), n: day[k] ?? 0, t: targetOn(f, today, k), s: watch.session?.[today]?.[k] ?? 0 }))
}

/** Les Quickies du jour sur leurs podiums. */
export function QuickPodiums({ f, list, onPick }: { f: RepsFile; list: QuickLine[]; onPick: (m: string) => void }) {
  return (
    <div className="qf-tri">{list.map((q) => { const x = formNow(f, q.k); return (
      <button key={q.k} className="qf-c" onClick={() => onPick(q.k)} aria-label={`${q.label}, ${x?.name} : ${q.n} sur ${q.t}. Changer la variante`}>
        {x && <Podium k={x.key} p={q.n / q.t} play />}
        <span className="qf-t"><b>{q.label}</b><em>{x?.name}</em><small>{q.n > q.t ? `+${q.n - q.t} en avance` : q.s ? `dont ${q.s} en séance` : ' '}</small></span>
        <span className="qf-n">{q.n}<small>/ {q.t}</small></span>
        <span className="qf-go"><Ic n="swap" s={16} />Changer</span>
      </button>) })}</div>
  )
}
/** La même chose en lignes, pour l'iPhone et les colonnes étroites. */
export function QuickRows({ f, list, onPick }: { f: RepsFile; list: QuickLine[]; onPick: (m: string) => void }) {
  return (
    <div className="qf-rows">{list.map((q) => { const x = formNow(f, q.k); return (
      <button key={q.k} onClick={() => onPick(q.k)} aria-label={`${q.label}, ${x?.name} : ${q.n} sur ${q.t}. Changer la variante`}>
        {x && <Podium k={x.key} p={q.n / q.t} />}
        <span className="qf-t"><b>{q.label}</b><em>{x?.name}</em></span><span className="qf-n">{q.n}<small>/ {q.t}</small></span><Ic n="chev" s={16} c="var(--muted)" />
      </button>) })}</div>
  )
}

/** Choix de la variante d'un Quickie : un podium par variante, et l'objectif qui va avec. */
export function FormModal({ config, f, move, today, onClose, onDone }: { config: RepoConfig; f: RepsFile; move: string; today: string; onClose: () => void; onDone: (f: RepsFile) => void }) {
  const L = formsOf(move), now = formNow(f, move), at = Math.max(0, L.findIndex((x) => x.key === now?.key)), [i, setI] = useState(at), [keep, setKeep] = useState(false), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const x = L[i], cur = targetOn(f, today, move), goal = goalFor(cur, now, x), ch = i !== at && goal !== cur
  const go = (k: number) => { setI(k); setKeep(false); setErr('') }
  const ok = () => { if (i === at) return onClose(); setBusy(true); setErr(''); setForm(config, move, x, ch && !keep ? goal : null).then((n) => { onDone(n); onClose() }).catch((e: Error) => { setErr(e.message); setBusy(false) }) }
  return (
    <Modal open wide className="vr-md" onClose={onClose} title={`Variante, ${label(move)}`}>
      <div className="vr-beam" aria-hidden="true" />
      <header className="fb-h"><div><small className="pg-or">Quickies, {label(move).toLowerCase()}</small><h2>Choisis ta variante</h2></div><button className="hf-close" aria-label="Fermer" onClick={onClose}><Ic n="close" s={16} /></button></header>
      <PodiumRail items={L.map((y) => ({ key: y.key, name: y.name, label: y.name }))} i={i} onGo={go} />
      <div className="vr-tx qf-tx" key={i}><small>{i === at ? 'Ta variante du moment' : i < at ? 'Plus simple' : 'Plus dur'}</small><b>{x.name}</b><p>{x.text}</p></div>
      <PodiumDots items={L} i={i} at={at} onGo={go} />
      <div className="vr-ok qf-ok">
        <div className="qf-goal"><small>Objectif du jour</small>{ch ? <div className="qf-seg"><button aria-pressed={keep} className={cls(keep && 'on')} onClick={() => setKeep(true)}>Garder {cur}</button><button aria-pressed={!keep} className={cls(!keep && 'on')} onClick={() => setKeep(false)}>Passer à {goal}</button></div> : <b>{cur} reps</b>}</div>
        <button className="mb-cta" disabled={busy} onClick={ok}>{busy ? 'Un instant…' : i === at ? 'Garder cette variante' : 'Prendre dès maintenant'}</button>
      </div>
      {err && <p className="small" style={{ color: '#F87171', textAlign: 'center', margin: '0 0 14px' }}>{err}</p>}
    </Modal>
  )
}

const nameOf = (m: string, k: string) => (k === 'seance' ? 'En séance' : formsOf(m).find((x) => x.key === k)?.name ?? 'Autre')
/** Les 7 derniers jours d'un mouvement, chaque rep avec sa variante. */
export function FormWeek({ f, passes, move, color, part, onPick }: { f: RepsFile; passes: Passage[]; move: string; color: string; part?: 'a' | 'b'; onPick: () => void }) {
  const now = new Date(), days = byForm(f, passes, move, Array.from({ length: 7 }, (_, i) => isoDay(addDays(now, i - 6)))), x = formNow(f, move)
  const used = [...new Set(days.flatMap((d) => d.l.map(([k]) => k)))], top = Math.max(1, ...days.map((d) => d.l.reduce((s, [, n]) => s + n, 0))), forms = used.filter((k) => k !== 'seance')
  const col = (k: string) => (k === 'seance' ? 'var(--k-str)' : `color-mix(in oklab, ${color} ${[100, 48, 30, 70][forms.indexOf(k) % 4]}%, ${forms.indexOf(k) === 2 ? 'var(--t)' : 'var(--surface)'})`)
  return (
    <div className="qf-wk">
      {x && part !== 'b' && <button className="qf-wp" onClick={onPick} aria-label={`${label(move)}, ${x.name}. Changer la variante`}><Podium k={x.key} p={1} play /><span className="qf-t"><b>{x.name}</b><em>Ta variante du moment</em></span><span className="qf-go"><Ic n="swap" s={15} />Changer</span></button>}
      {part !== 'a' && <div className="qf-bars">{days.map(({ d, l }) => <div key={d} title={l.map(([k, n]) => `${nameOf(move, k)} : ${n}`).join(', ') || 'rien'}><span>{[...l].reverse().map(([k, n]) => <i key={k} style={{ height: `${(n / top) * 100}%`, background: col(k) }} />)}</span><small>{'DLMMJVS'[new Date(d + 'T12:00').getDay()]}</small></div>)}</div>}
      {part !== 'a' && used.length > 0 && <div className="qf-lg">{used.map((k) => <span key={k}><i style={{ background: col(k) }} />{nameOf(move, k)}</span>)}</div>}
    </div>
  )
}
