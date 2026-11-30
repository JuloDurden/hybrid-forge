import { useEffect, useRef, useState } from 'react'
import { addDays, isoDay, type AppData } from '../lib/data'
import type { RepoConfig } from '../lib/github'
import { combine, dayTotal, EMPTY_REPS, loadReps, loadWatchReps, REP_MOVES, saveReps, streak, targetOn, type RepsFile } from '../lib/reps'

export function RepsCard({ config, data }: { config: RepoConfig; data: AppData }) {
  const [f, setF] = useState<RepsFile>(EMPTY_REPS)
  const [loaded, setLoaded] = useState(false)
  const sha = useRef<string | null>(null)
  const timer = useRef<number | null>(null)
  const [saving, setSaving] = useState<'idle' | 'pending' | 'saved' | 'error'>('idle')
  const [move, setMove] = useState(() => { try { return localStorage.getItem('hf.reps.move') ?? 'pompes' } catch { return 'pompes' } })
  const [custom, setCustom] = useState('')
  const today = isoDay(new Date())

  const [watch, setWatch] = useState<Record<string, Record<string, number>>>({})
  useEffect(() => { loadWatchReps(config, data, isoDay(addDays(new Date(), -30))).then(setWatch).catch(() => {}) }, [config, data])

  useEffect(() => { loadReps(config).then((r) => { setF({ ...EMPTY_REPS, ...r.data }); sha.current = r.sha; setLoaded(true) }).catch(() => setLoaded(true)) }, [config])

  // enregistrement groupé : on attend 2 s après le dernier ajout
  const persist = (next: RepsFile) => {
    setF(next)
    setSaving('pending')
    if (timer.current) window.clearTimeout(timer.current)
    timer.current = window.setTimeout(async () => {
      try {
        const fresh = await loadReps(config) // une autre fenêtre (téléphone / PC) a pu écrire entre-temps
        const merged = { ...fresh.data, ...next, log: { ...fresh.data.log, [today]: next.log[today] ?? {} } }
        sha.current = await saveReps(config, merged, fresh.sha, `reps du jour : ${dayTotal(merged, today)}`)
        setSaving('saved')
      } catch { setSaving('error') }
    }, 2000)
  }
  const add = (n: number) => {
    if (!n) return
    const day = { ...(f.log[today] ?? {}) }
    day[move] = Math.max(0, (day[move] ?? 0) + n)
    persist({ ...f, log: { ...f.log, [today]: day } })
  }
  const pick = (id: string) => { setMove(id); try { localStorage.setItem('hf.reps.move', id) } catch { /* */ } }

  const both = combine(f, watch)
  const target = targetOn(f, today)
  const total = dayTotal(both, today)
  const watchToday = Object.values(watch[today] ?? {}).reduce((a, b) => a + b, 0)
  const pct = Math.min(1, total / target)
  const s = streak(both, new Date())
  const week = Array.from({ length: 7 }, (_, i) => isoDay(addDays(new Date(), i - 6)))
  const R = 40, C = 2 * Math.PI * R
  const doneDays14 = Array.from({ length: 14 }, (_, i) => isoDay(addDays(new Date(), -i - 1))).filter((d) => dayTotal(both, d) >= targetOn(f, d)).length
  const suggestUp = doneDays14 >= 14 && target < 300

  const setTarget = (t: number) => persist({ ...f, target: t, history: [...(f.history ?? []), { from: today, target: t }] })
  const mv = REP_MOVES.find((m) => m.id === move)

  return (
    <section className="card reps">
      <div className="between"><span className="overline">{target} reps du jour</span><span className="muted small">{saving === 'pending' ? 'enregistrement…' : saving === 'error' ? 'échec, réessaie' : s > 0 ? `🔥 ${s} jour${s > 1 ? 's' : ''} d'affilée` : ''}</span></div>
      {!loaded ? <span className="muted small">Chargement…</span> : (
        <>
          <div className="reps-top">
            <div className="reps-ring">
              <svg viewBox="0 0 100 100" width="100" height="100">
                <circle cx="50" cy="50" r={R} stroke="var(--surface-2)" strokeWidth="10" fill="none" />
                <circle cx="50" cy="50" r={R} stroke={pct >= 1 ? 'var(--good)' : 'var(--lift)'} strokeWidth="10" fill="none" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - pct)} transform="rotate(-90 50 50)" style={{ transition: 'stroke-dashoffset .4s' }} />
              </svg>
              <div><strong>{total}</strong><span>/ {target}</span></div>
            </div>
            <div className="reps-split">
              {Object.entries(both.log[today] ?? {}).filter(([, v]) => v > 0).map(([k, v]) => <span key={k}>{REP_MOVES.find((m) => m.id === k)?.label ?? k} <b>{v}</b></span>)}
              {total === 0 && <span className="muted small">Découpe comme tu veux dans la journée : chaque ajout compte.</span>}
              {watchToday > 0 && <span className="muted small">⌚ dont {watchToday} enregistrées sur la montre</span>}
              {total >= target && <span style={{ color: 'var(--good)', fontWeight: 700 }}>✓ Objectif du jour atteint</span>}
            </div>
          </div>
          <div className="reps-moves">{REP_MOVES.filter((m) => m.id !== 'autres').map((m) => <button key={m.id} className={move === m.id ? 'on' : ''} onClick={() => pick(m.id)}>{m.label}</button>)}</div>
          {mv?.note && <span className="small" style={{ color: 'var(--warn)' }}>{mv.note}</span>}
          <div className="reps-add">
            {[5, 10, 20, 25].map((n) => <button key={n} onClick={() => add(n)}>+{n}</button>)}
            <input type="number" inputMode="numeric" placeholder="autre" value={custom} onChange={(e) => setCustom(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { add(+custom); setCustom('') } }} />
            <button className="ghost" onClick={() => { add(+custom || 0); setCustom('') }} disabled={!custom}>OK</button>
            <button className="ghost" title="Annuler 5" onClick={() => add(-5)}>−5</button>
          </div>
          <div className="reps-week">
            {week.map((d) => {
              const t = dayTotal(both, d), tg = targetOn(f, d)
              return <div key={d} title={`${d} : ${t} reps`}><i style={{ height: `${Math.min(100, (t / tg) * 100)}%`, background: t >= tg ? 'var(--good)' : 'var(--lift)' }} /><span>{'DLMMJVS'[new Date(d + 'T12:00').getDay()]}</span></div>
            })}
          </div>
          {suggestUp && <div className="notice">14 jours d'affilée à {target} : prêt à passer à {target + 50} ? <button className="link" onClick={() => setTarget(target + 50)}>Passer à {target + 50}</button></div>}
          <span className="muted small">⌚ Sur la 965 : l'entraînement « {target} reps du jour » est planifié chaque jour. Lance-le autant de fois que tu veux, Lap = mouvement suivant. Les reps arrivent ici à la synchro suivante.</span>
          <details className="small muted"><summary>Régler l'objectif</summary>
            <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>{[50, 100, 150, 200, 250, 300].map((t) => <button key={t} className={`fchip ${t === target ? 'on' : ''}`} onClick={() => setTarget(t)}>{t}</button>)}</div>
          </details>
        </>
      )}
    </section>
  )
}
