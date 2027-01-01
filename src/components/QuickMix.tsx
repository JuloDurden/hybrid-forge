import { useEffect, useMemo, useRef, useState } from 'react'
import { cutOf, formsOf, saveCuts, sessionPasses, skipForm, type Cut, type FormTip } from '../lib/forms'
import type { RepoConfig } from '../lib/github'
import { EMPTY_REPS, loadReps, REP_MOVES, targetOn, type Passage, type RepsFile } from '../lib/reps'
import { loadSets } from '../lib/sessions'
import { parseDay } from '../lib/data'
import { Podium } from './QuickForms'
import { cls } from './stage'
import { Ic, Modal } from './ui'

/** Mélange de variantes noté après coup : passage par passage, ou dans le bilan d'une séance. */
const label = (m: string) => REP_MOVES.find((x) => x.id === m)?.label ?? m
const nameOf = (m: string, k: string) => formsOf(m).find((x) => x.key === k)?.name ?? ''
const low = (t: string) => (t ? t[0].toLowerCase() + t.slice(1) : t)
const many = (m: string, k: string, n: number) => { const t = low(nameOf(m, k)); return n > 1 && /^(pompe|squat|burpee|sit-up|crunch)$/.test(t) ? t + 's' : t }
export const hour = (at: string) => at.slice(11, 16).replace(':', ' h ').replace(/^0/, '')
const say = (p: Passage, c: Cut) => (c.n === 0 ? nameOf(p.move, c.b) : c.n === p.n ? nameOf(p.move, c.a) : `${c.n} ${many(p.move, c.a, c.n)}, ${p.n - c.n} ${many(p.move, c.b, p.n - c.n)}`)

/** Les reps en rang : on glisse, on touche ou on utilise les flèches pour placer la limite entre les deux variantes. */
function RepRow({ n, k, onSet, name }: { n: number; k: number; onSet: (k: number) => void; name: string }) {
  const ref = useRef<HTMLDivElement>(null), down = useRef<number | null>(null)
  const at = (x: number) => { const r = ref.current!.getBoundingClientRect(); return Math.max(0, Math.min(n, Math.ceil(((x - r.left) / r.width) * n))) }
  return (
    <div ref={ref} className="qx-row" role="slider" tabIndex={0} aria-label={`Reps, ${name}`} aria-valuemin={0} aria-valuemax={n} aria-valuenow={k} style={{ gap: n > 60 ? 1 : n > 30 ? 2 : 4 }}
      onKeyDown={(e) => { const d = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : 0; if (d) { e.preventDefault(); onSet(Math.max(0, Math.min(n, k + d))) } }}
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); const v = Math.max(1, at(e.clientX)); down.current = v; onSet(v === k && v === 1 ? 0 : v) }}
      onPointerMove={(e) => { if (down.current == null) return; const v = at(e.clientX); if (v !== down.current) { down.current = v; onSet(v) } }} onPointerUp={() => { down.current = null }} onPointerCancel={() => { down.current = null }}>
      {Array.from({ length: n }, (_, i) => <i key={i} className={cls(i < k && 'a')} />)}
    </div>
  )
}
const Mini = ({ n, k }: { n: number; k: number }) => <span className="qx-mini" aria-hidden="true"><i className="a" style={{ flexGrow: k }} /><i style={{ flexGrow: n - k }} /></span>

/** Deux podiums, leurs variantes, et la limite entre les deux. */
function Splitter({ p, cut, onCut, small }: { p: Passage; cut: Cut; onCut: (c: Cut) => void; small?: boolean }) {
  const L = formsOf(p.move)
  const turn = (q: 'a' | 'b', d: number) => { const o = cut[q === 'a' ? 'b' : 'a']; let i = L.findIndex((x) => x.key === cut[q]) + d; if (L[i]?.key === o) i += d; if (L[i]) onCut({ ...cut, [q]: L[i].key }) }
  const can = (q: 'a' | 'b', d: number) => { const o = cut[q === 'a' ? 'b' : 'a']; let i = L.findIndex((x) => x.key === cut[q]) + d; if (L[i]?.key === o) i += d; return !!L[i] }
  const side = (q: 'a' | 'b', n: number) => (
    <div className={cls('qx-s', q, !n && 'z')}>
      <Podium k={cut[q]} p={n / p.n} play={!small} />
      <div className="qx-nm"><button aria-label="Variante plus simple" disabled={!can(q, -1)} onClick={() => turn(q, -1)}><Ic n="chev" s={16} /></button><span>{nameOf(p.move, cut[q])}</span><button className="r" aria-label="Variante plus dure" disabled={!can(q, 1)} onClick={() => turn(q, 1)}><Ic n="chev" s={16} /></button></div>
      <b>{n}</b>
    </div>)
  return (
    <div className={cls('qx-sp', small && 'sm')}>
      <div className="qx-2">{side('a', cut.n)}{side('b', p.n - cut.n)}</div>
      <RepRow n={p.n} k={cut.n} name={nameOf(p.move, cut.a)} onSet={(n) => onCut({ ...cut, n })} />
      <div className="qx-pm"><button aria-label="Une de moins" disabled={!cut.n} onClick={() => onCut({ ...cut, n: cut.n - 1 })}>−</button><p>Touche la dernière rep de la première variante, ou glisse le long des reps.</p><button aria-label="Une de plus" disabled={cut.n >= p.n} onClick={() => onCut({ ...cut, n: cut.n + 1 })}>+</button></div>
    </div>
  )
}

/** Passages du jour, en pastilles : touche pour dire comment tu les as faits. */
export function PassChips({ f, passes, moves, today, onPick }: { f: RepsFile; passes: Passage[]; moves: string[]; today: string; onPick: (p: Passage) => void }) {
  const L = moves.map((m) => ({ m, l: passes.filter((p) => p.move === m && p.at.startsWith(today) && cutOf(f, p)) })).filter((x) => x.l.length)
  if (!L.length) return <p className="qx-no">Tes passages du jour apparaîtront ici après la synchro. Tu pourras dire si tu as mélangé deux variantes.</p>
  return <div className="qx-ch">{L.map(({ m, l }) => <div key={m}>{moves.length > 1 && <small>{label(m)}</small>}<div>{l.map((p) => { const c = cutOf(f, p)!; return <button key={p.id} onClick={() => onPick(p)} aria-label={`${label(m)}, ${hour(p.at)}, ${p.n} reps : ${say(p, c)}. Répartir`}><span>{p.session ? 'Séance' : hour(p.at)}<b>{p.n}</b></span><Mini n={p.n} k={c.n} /></button> })}</div></div>)}</div>
}

/** Fenêtre « Comment tu les as faites ? » : les passages d'un mouvement, jour par jour. */
export function MixModal({ config, f, passes, start, onClose, onDone }: { config: RepoConfig; f: RepsFile; passes: Passage[]; start: Passage; onClose: () => void; onDone: (f: RepsFile) => void }) {
  const move = start.move, all = useMemo(() => passes.filter((p) => p.move === move && cutOf(f, p)), []) // eslint-disable-line react-hooks/exhaustive-deps
  const days = [...new Set(all.map((p) => p.at.slice(0, 10)))].sort(), [cuts, setCuts] = useState<Record<string, Cut>>(() => Object.fromEntries(all.map((p) => [p.id, cutOf(f, p)!])))
  const [id, setId] = useState(start.id), [touched, setTouched] = useState<string[]>([]), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const p = all.find((x) => x.id === id) ?? all[0], day = p.at.slice(0, 10), di = days.indexOf(day), list = all.filter((x) => x.at.startsWith(day)), cut = cuts[p.id]
  const put = (o: Record<string, Cut>) => { setCuts((c) => ({ ...c, ...o })); setTouched((t) => [...new Set([...t, ...Object.keys(o)])]); setErr('') }
  const quick = list.filter((x) => !x.session), same = quick.every((x) => { const c = cuts[x.id]; return c.a === cut.a && c.b === cut.b && c.n === Math.min(x.n, cut.n) })
  const go = (d: number) => { const l = all.filter((x) => x.at.startsWith(days[di + d])); setId(l[l.length - 1].id) }
  const tot = new Map<string, number>()
  for (const x of list) { const c = cuts[x.id]; for (const [k, n] of [[c.a, c.n], [c.b, x.n - c.n]] as [string, number][]) if (n) tot.set(k, (tot.get(k) ?? 0) + n) }
  const sum = list.reduce((s, x) => s + x.n, 0), goal = targetOn(f, day, move), T = [...tot.entries()].sort((a, b) => formsOf(move).findIndex((x) => x.key === b[0]) - formsOf(move).findIndex((x) => x.key === a[0]))
  const save = () => { if (!touched.length) return onClose(); setBusy(true); saveCuts(config, all.filter((x) => touched.includes(x.id)).map((x) => ({ p: x, cut: cuts[x.id] }))).then((n) => { onDone(n); onClose() }).catch((e: Error) => { setErr(e.message); setBusy(false) }) }
  const dayTxt = parseDay(day).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })
  return (
    <Modal open wide className="qx-md" onClose={onClose} title={`Répartir, ${label(move)}`}>
      <div className="qx-l">
        <div className="qx-d"><div><small className="pg-or">{label(move)}, {dayTxt}</small><h2>Tes passages</h2></div>{days.length > 1 && <span><button aria-label="Jour précédent" disabled={!di} onClick={() => go(-1)}><Ic n="chev" s={16} /></button><button className="r" aria-label="Jour suivant" disabled={di === days.length - 1} onClick={() => go(1)}><Ic n="chev" s={16} /></button></span>}</div>
        <div className="qx-ps">{list.map((x) => <button key={x.id} className={cls(x.id === p.id && 'on')} aria-pressed={x.id === p.id} onClick={() => setId(x.id)}><span>{x.session ? 'Séance' : hour(x.at)}</span><Mini n={x.n} k={cuts[x.id].n} /><b>{x.n}</b><em>{say(x, cuts[x.id])}</em></button>)}</div>
        <div className="qx-t"><div><span>Total du jour</span><b>{sum}<small>/ {goal}</small></b></div><div className="qx-tb">{T.map(([k, n], i) => <i key={k} className={`c${T.length < 2 ? 1 : i % 3}`} style={{ width: `${(n / Math.max(goal, sum)) * 100}%` }} />)}</div><div className="qx-lg">{T.map(([k, n], i) => <span key={k}><i className={`c${T.length < 2 ? 1 : i % 3}`} />{n} {many(move, k, n)}</span>)}</div></div>
      </div>
      <div className="qx-r">
        <header><div><small className="pg-or">{p.session ? 'En séance' : `Passage de ${hour(p.at)}`}, {p.n} reps</small><h2>Comment tu les as faites ?</h2></div><button className="hf-close" aria-label="Fermer" onClick={onClose}><Ic n="close" s={16} /></button></header>
        <Splitter p={p} cut={cut} onCut={(c) => put({ [p.id]: c })} />
        <div className="qx-ok">{quick.length > 1 && !p.session && <button className="hf-btn" disabled={same} onClick={() => put(Object.fromEntries(quick.map((x) => [x.id, { ...cut, n: Math.min(x.n, cut.n) }])))}>{same ? 'Tous les passages sont pareils' : 'Pareil pour tout le jour'}</button>}<button className="mb-cta" disabled={busy} onClick={save}>{busy ? 'Un instant…' : touched.length ? 'Enregistrer' : 'Fermer'}</button></div>
        {err && <p className="small" style={{ color: '#F87171', textAlign: 'center' }}>{err}</p>}
      </div>
    </Modal>
  )
}

/** Dans le bilan d'une séance : la même question, seulement s'il y a un mouvement à variantes. */
export type MixDraft = { p: Passage; cut: Cut }[]
export function SessionMix({ config, acts, onChange }: { config: RepoConfig; acts: { id: number | string; start: string }[]; onChange: (d: MixDraft) => void }) {
  const [L, setL] = useState<Passage[]>([]), [cuts, setCuts] = useState<Record<string, Cut>>({}), [open, setOpen] = useState<string | null>(null), [hit, setHit] = useState<string[]>([]), ids = acts.map((a) => a.id).join()
  useEffect(() => {
    let ok = true
    Promise.all([loadReps(config).then((r) => ({ ...EMPTY_REPS, ...r.data })), ...acts.map((a) => loadSets(config, Number(a.id)).then((s) => sessionPasses(String(a.id), a.start.slice(0, 16).replace(' ', 'T'), s)).catch(() => [] as Passage[]))]).then(([f, ...ps]) => {
      if (!ok) return
      const l = (ps as Passage[][]).flat(), c = Object.fromEntries(l.map((p) => [p.id + p.move, cutOf(f as RepsFile, p)!]))
      setL(l); setCuts(c)
    }).catch(() => {})
    return () => { ok = false }
  }, [config, ids]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!L.length) return null
  const put = (p: Passage, c: Cut) => { const k = p.id + p.move, n = { ...cuts, [k]: c }, h = [...new Set([...hit, k])]; setCuts(n); setHit(h); onChange(L.filter((x) => h.includes(x.id + x.move)).map((x) => ({ p: x, cut: n[x.id + x.move] }))) }
  return <div className="fb-bx qx-bx"><h3>Comment tu les as faites ?</h3><p className="fb-sm">Facultatif. Sans réponse, tout compte comme prévu.</p>{L.map((p) => { const k = p.id + p.move, c = cuts[k], on = open === k || c.n > 0; return (
    <div key={k} className="qx-q"><div className="qx-h"><div><b>{label(p.move)}</b><small>{p.n} reps{c.n ? ` : ${low(say(p, c))}` : ''}</small></div><div className="qf-seg"><button aria-pressed={!on} className={cls(!on && 'on')} onClick={() => { setOpen(null); if (c.n) put(p, { ...c, n: 0 }) }}>{nameOf(p.move, c.b)}</button><button aria-pressed={on} className={cls(on && 'on')} onClick={() => setOpen(k)}>J’ai mélangé</button></div></div>{on && <Splitter small p={p} cut={c} onCut={(x) => put(p, x)} />}</div>) })}</div>
}

/** Proposition : passer à la variante plus dure. */
export function FormTipCard({ t, config, today, onSee, onDone }: { t: FormTip; config: RepoConfig; today: string; onSee: () => void; onDone: (f: RepsFile) => void }) {
  const [busy, setBusy] = useState(false)
  return <div className="qw-g"><b>{label(t.move)}<em>{t.to.name}</em></b><p>{t.pct} % de tes reps cette semaine avec une variante plus dure, contre {t.was} % la semaine d’avant, sans que l’effort monte. Tu peux en faire ta variante du moment.</p><div><button className="hf-btn or" onClick={onSee}>Voir la variante</button><button className="hf-btn" disabled={busy} onClick={() => { setBusy(true); skipForm(config, t.move, today).then(onDone).finally(() => setBusy(false)) }}>Plus tard</button></div></div>
}
