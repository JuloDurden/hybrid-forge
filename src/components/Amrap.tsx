import { useEffect, useMemo, useState } from 'react'
import { amrapOf, extra, isAmrap, median, paceOf, scoreText, SHORT, tonText, type Amrap, type Score } from '../lib/amrap'
import type { RepoConfig } from '../lib/github'
import type { Instance } from '../lib/plans'
import { loadSets, type Details, type SetRow } from '../lib/sessions'
import { cls } from './stage'
import { Ic } from './ui'

const mn = (s: number) => `${Math.floor(Math.round(s) / 60)}:${String(Math.round(s) % 60).padStart(2, '0')}`
const pl = (n: number, w: string) => `${w}${n > 1 ? 's' : ''}`
const fr = (x: number, d = 1) => x.toFixed(d).replace('.', ',')
const unit = (u: string) => (u === 'reps' ? 'reps' : u)
type Act = { id: number | string; start: string; name?: string | null }

/** Les séries d'une séance, seulement si c'est un AMRAP. */
function useRows(config: RepoConfig, act: Act | undefined, on: boolean) {
  const [r, setR] = useState<{ id: string; rows: SetRow[] } | null>(null), id = act && on ? String(act.id) : ''
  useEffect(() => { if (!id) return; let ok = true; loadSets(config, Number(id)).then((rows) => ok && setR({ id, rows })).catch(() => ok && setR({ id, rows: [] })); return () => { ok = false } }, [config, id])
  return r?.id === id ? r.rows : null
}

function Big({ c }: { c: Score }) {
  const x = extra(c)
  return <p className="am-big" aria-label={scoreText(c)}><b>{c.r}</b><span>{pl(c.r, 'tour')}</span><b className="ps">+</b><b>{x}</b><span>{pl(x, 'rep')}</span></p>
}

/** Une ligne sous le titre de la séance faite : score, reps, tonnage. */
export function AmrapLine({ config, x, saved, glass }: { config: RepoConfig; x: Instance; saved?: Score | null; glass?: boolean }) {
  const on = isAmrap(x, x.t.title), rows = useRows(config, x.activity, on)
  const a = useMemo(() => (rows ? amrapOf(rows, x, saved) : null), [rows, x, saved])
  if (!a || (!a.watch && !saved)) return null
  return <div className={cls('am-line', glass && 'gl')}><b>{scoreText(a.score)}</b><span>{a.reps} reps{a.tons ? `, ${tonText(a.tons)}` : ''}{a.avg ? `, ${mn(a.avg)} par tour` : ''}</span></div>
}

// ---------- Bilan : « Ton score, c'est bien ça ? » ----------

export function AmrapScore({ config, x, act, saved, guess, onChange }: { config: RepoConfig; x?: Instance | null; act?: Act; saved?: Score | null; guess?: Score; onChange: (s: Score | null) => void }) {
  const on = isAmrap(x, x?.t.title ?? act?.name ?? ''), rows = useRows(config, act, on)
  const base = useMemo(() => (on && (rows || !act) ? amrapOf(rows ?? [], x, saved ?? null) : null), [on, rows, act, x, saved])
  const [mine, setMine] = useState<Score | null>(null)
  const start = !base ? null : saved ? base.score : base.watch ?? guess ?? base.score, cur = mine ?? start
  const a = useMemo(() => (cur && on ? amrapOf(rows ?? [], x, cur) : null), [cur, on, rows, x])
  // sans données de la montre, le décompte fait à l'écran sert de réponse
  const auto = !!base && !saved && !base.watch && !!guess && guess.r + extra(guess) > 0
  useEffect(() => { if (auto && !mine) onChange(guess!) }, [auto]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!a || !cur) return null
  const put = (c: Score) => { setMine(c); onChange(base?.watch && JSON.stringify(c) === JSON.stringify(base.watch) ? null : c) }
  const row = (l: string, v: number, set: (n: number) => void, max: number, tail?: string) => <div className="am-st" key={l}><span>{l}{tail && <small>{tail}</small>}</span><div><button aria-label={`Moins, ${l}`} disabled={v <= 0} onClick={() => set(v - 1)}><Ic n="dash" s={16} w={2.4} /></button><b aria-live="polite">{v}</b><button aria-label={`Plus, ${l}`} disabled={v >= max} onClick={() => set(v + 1)}><Ic n="plus" s={16} w={2.4} /></button></div></div>
  return (
    <div className="fb-bx am-q"><h3>Ton score, c’est bien ça ?</h3><p className="fb-sm">{base?.watch ? 'La montre compte les appuis sur Lap, toi tu sais où tu t’es arrêté.' : 'La montre n’a pas encore envoyé la séance. Tu peux déjà noter ton score.'}</p>
      <div className="am-qs"><Big c={cur} /><span>{a.reps} reps{a.tons ? `, ${tonText(a.tons)}` : ''}</span></div>
      {row('Tours complets', cur.r, (r) => put({ ...cur, r }), 60)}
      <p className="fb-sm">Dernier tour entamé</p>
      {a.moves.map((m, j) => row(m.name, cur.x[j], (v) => put({ ...cur, x: cur.x.map((y, i) => (i === j ? v : y)) }), Math.max(0, m.n), `sur ${m.n}${m.unit === 'reps' ? '' : ` ${unit(m.unit)}`}`))}
      {mine && base?.watch && JSON.stringify(mine) !== JSON.stringify(base.watch) && <button className="am-re" onClick={() => put(base.watch!)}>Reprendre le score de la montre : {scoreText(base.watch)}</button>}
    </div>
  )
}

// ---------- Page de la séance ----------

interface Prev { a: Amrap; title: string; date: string; hr: number | null }
export function AmrapView({ config, a, det, title, prev, onEdit }: { config: RepoConfig; a: Amrap; det: Details | null | undefined; title: string; prev?: { x: Instance; saved?: Score | null } | null; onEdit: () => void }) {
  const R = a.rounds, [sel, setSel] = useState(() => R.reduce((b, r, i) => (r.s > R[b].s ? i : b), 0)), [mode, setMode] = useState<'t' | 'hr'>('t')
  const hr = useMemo(() => {
    const t = (det?.series.t ?? []) as number[], h = (det?.series.hr ?? []) as (number | null)[]
    const on = (p: number, q: number) => { const v = h.filter((y, i) => y && t[i] >= a.t0 + p && t[i] < a.t0 + q) as number[]; return v.length ? { avg: Math.round(v.reduce((m, n) => m + n, 0) / v.length), max: Math.round(Math.max(...v)) } : null }
    return { by: R.map((r) => on(r.start, r.end)), all: R.length ? on(0, R[R.length - 1].end) : null }
  }, [det, a.t0, R])
  const prow = useRows(config, prev?.x.activity, !!prev)
  const P = useMemo((): Prev | null => { const b = prev && prow ? amrapOf(prow, prev.x, prev.saved) : null; return b?.rounds.length ? { a: b, title: prev!.x.t.title, date: prev!.x.date, hr: prev!.x.activity?.avgHR ?? null } : null }, [prev, prow])
  const pace = paceOf(a), i = Math.min(sel, R.length - 1), r = R[i], fast = R.length ? Math.min(...R.map((q) => q.s)) : 0, slow = R.length ? Math.max(...R.map((q) => q.s)) : 0
  const which = (v: number) => { const L = R.flatMap((q, k) => (Math.round(q.s) === Math.round(v) ? [k + 1] : [])); return `${pl(L.length, 'tour')} ${L.join(' et ')}` }
  const cardio = mode === 'hr' && !!hr.all, top = cardio ? 200 : slow * 1.06, ref = cardio ? hr.all!.avg : a.avg ?? 0, D = r && a.avg ? r.s - a.avg : 0
  const kgs = [...new Set(a.moves.filter((m) => m.kg).map((m) => `${fr(m.kg!, m.kg! % 1 ? 1 : 0)} kg`))].join(' et ')
  const spread = (b: Amrap) => mn(Math.max(...b.rounds.map((q) => q.s)) - Math.min(...b.rounds.map((q) => q.s)))
  const weird = a.moves.some((_, j) => R.some((q) => q.dur[j] < SHORT))
  const tiles: [string, string, string][] = [['Reps au total', String(a.reps), a.rpm ? `${fr(a.rpm)} par minute` : ''], ['Tonnage', a.tons ? tonText(a.tons) : '–', kgs ? `charges de ${kgs}` : 'poids de corps'],
    ...(R.length ? [['Tour moyen', mn(a.avg!), `dernier bouclé à ${mn(R[R.length - 1].end)}`], ['Le plus rapide', mn(fast), which(fast)], ['Le plus lent', mn(slow), which(slow)]] as [string, string, string][] : []),
    ...(hr.all ? [['FC moyenne', String(hr.all.avg), `${hr.all.max} au plus haut`]] as [string, string, string][] : [])]
  return (
    <div className="am">
      <div className="am-top">
        <section className="am-hero hf-card hf-rise"><div><small>{title}</small><Big c={a.score} />{a.edited ? <p>Score corrigé à la main{a.watch ? `. La montre comptait ${scoreText(a.watch)}` : ''}.</p> : a.cap ? <p>À {a.minutes}:00 pile, tu en étais à {scoreText(a.cap)}.</p> : null}</div><button className="hf-btn" onClick={onEdit}><Ic n="edit" s={15} />Corriger le score</button></section>
        <section className="am-tl">{tiles.map(([l, v, e], k) => <div key={l} className="hf-card hf-rise" style={{ animationDelay: `${k * 50}ms` }}><small>{l}</small><b>{v}</b><em>{e}</em></div>)}</section>
      </div>
      {r && <div className="am-mid">
        <section className="hf-card am-cd"><header><h3>Tour par tour</h3>{hr.all && <div className="am-sg" role="radiogroup" aria-label="Mesure">{([['t', 'Temps'], ['hr', 'Cardio']] as const).map(([k, l]) => <button key={k} role="radio" aria-checked={mode === k} className={cls(mode === k && 'on')} onClick={() => setMode(k)}>{l}</button>)}</div>}</header>
          <div className={cls('am-pl', cardio && 'car', R.length > 9 && 'many')}><div className="am-av" style={{ bottom: `calc(32px + (100% - 76px) * ${(ref / top).toFixed(4)})` }} />
            {R.map((q, k) => { const h = hr.by[k], v = cardio ? h?.avg ?? 0 : q.s, T = q.dur.reduce((m, n) => m + n, 0) || 1; return <button key={k} className={cls(k === i && 'on')} aria-pressed={k === i} aria-label={`Tour ${k + 1}, ${mn(q.s)}${h ? `, ${h.avg} battements par minute` : ''}`} onClick={() => setSel(k)}>
              <strong>{cardio ? h?.avg ?? '–' : mn(q.s)}</strong><span style={{ height: `calc((100% - 76px) * ${(v / top).toFixed(4)})`, animationDelay: `${k * 60}ms` }}>{a.moves.map((_, j) => <i key={j} className={`am-k${j % 8}`} style={{ flexGrow: Math.max(0.008, q.dur[j] / T) }} />).reverse()}<i className="hr" /></span><em>{k + 1}</em></button> })}</div>
          <div className="am-lg"><span><u />{cardio ? `FC moyenne ${ref}` : `Tour moyen ${mn(ref)}`}</span>{!cardio && a.moves.map((m, j) => <span key={j}><i className={`am-k${j % 8}`} />{m.name}</span>)}</div>
        </section>
        <section className="hf-card am-cd am-de" key={i}><h3>Tour {i + 1}</h3><p className="am-kx"><b>{mn(r.s)}</b><span className={D > 0 ? 'up' : 'dw'}>{Math.abs(D) < 0.5 ? 'pile la moyenne' : `${D > 0 ? '+' : '−'}${mn(Math.abs(D))} sur la moyenne`}</span></p>{hr.by[i] && <p className="am-sm">FC {hr.by[i]!.avg} en moyenne, {hr.by[i]!.max} au plus haut</p>}
          <div>{a.moves.map((m, j) => <div key={j} className="am-dr"><i className={`am-k${j % 8}`} /><span>{m.name}</span><em>{r.n[j]} {unit(m.unit)}</em><b>{mn(r.dur[j])}</b></div>)}</div>
          {r.dur.some((d) => d < SHORT) && <p className="am-sm nx">Des appuis sur Lap sont trop rapprochés : la répartition entre mouvements est approximative.</p>}</section>
      </div>}
      {r && <div className="am-lo">
        <section className="hf-card am-cd"><h3>Mouvement par mouvement</h3><div className="am-mt"><div className="h"><span>Mouvement</span><span>Total</span><span>Porté</span><span>Par passage</span><span className="sp">{R.length > 1 ? `Du tour 1 au tour ${R.length}` : ''}</span></div>
          {a.moves.map((m, j) => { const v = R.map((q) => q.dur[j]), mx = Math.max(...v, 1), md = median(v.filter((d) => d >= SHORT)), kg = m.unit === 'reps' ? a.counts[j] * (m.kg ?? 0) * (m.two ? 2 : 1) : 0; return <div key={j}><span>{m.name}</span><b>{a.counts[j]}{m.unit === 'reps' ? '' : ` ${unit(m.unit)}`}</b><b>{kg ? `${Math.round(kg).toLocaleString('fr-FR')} kg` : '–'}</b><b>{md ? mn(md) : '–'}</b><span className="sp" aria-label={v.map(mn).join(', ')}>{v.map((d, k) => <i key={k} className={cls(`am-k${j % 8}`, d < SHORT && 'od')} style={{ height: `${Math.max(8, (100 * d) / mx)}%` }} />)}</span></div> })}</div>
          {weird && <p className="am-sm">Les barres estompées sont des appuis sur Lap trop rapprochés (moins de {SHORT} s) : elles ne comptent pas dans le temps par passage.</p>}</section>
        <div className="am-rt">
          {pace && <section className="hf-card am-cd"><h3>Ton allure</h3><div className="am-hv"><div><small>{pace.h > 1 ? `Tours 1 à ${pace.h}` : 'Tour 1'}</small><b>{mn(pace.A)}</b></div><div><small>{pace.h > 1 ? `Tours ${R.length - pace.h + 1} à ${R.length}` : `Tour ${R.length}`}</small><b>{mn(pace.B)}</b></div><div><small>Écart</small><b className={pace.pct > 10 ? 'up' : 'dw'}>{pace.pct > 0 ? '+' : pace.pct < 0 ? '−' : ''}{Math.abs(pace.pct)} %</b></div></div>
            {pace.lost >= 20 && <p>Le tour {pace.slow + 1} t’a coûté {mn(pace.lost)} de plus que le précédent{pace.move && pace.by >= 10 ? `, dont ${Math.round(pace.by)} s sur «\u00a0${pace.move.name}\u00a0»` : ''}.</p>}
            {pace.pct > 5 && pace.proj ? <p>En gardant l’allure du début, tu aurais fait <b>{pace.proj.r} {pl(pace.proj.r, 'tour')} + {pace.proj.x} {pl(pace.proj.x, 'rep')}</b> en {a.minutes}:00.</p> : pace.pct <= 5 && <p>Allure tenue du début à la fin. Tu peux partir un peu plus vite la prochaine fois.</p>}</section>}
          {P && <section className="hf-card am-cd"><h3>Face au {new Date(P.date + 'T12:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}</h3><div className="am-vs"><span /><em>{P.title}</em><em>Cette séance</em><span>Score</span><b>{P.a.score.r} + {extra(P.a.score)}</b><b>{a.score.r} + {extra(a.score)}</b><span>Reps par minute</span><b>{P.a.rpm ? fr(P.a.rpm) : '–'}</b><b>{a.rpm ? fr(a.rpm) : '–'}</b><span>Écart entre tours</span><b>{spread(P.a)}</b><b>{spread(a)}</b></div>
            {P.a.moves.map((m) => m.name + m.n).join() !== a.moves.map((m) => m.name + m.n).join() && <p className="am-sm">Mouvements différents : à lire comme un repère, pas comme un record.</p>}</section>}
        </div>
      </div>}
    </div>
  )
}
