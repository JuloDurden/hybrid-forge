import { useEffect, useRef, useState } from 'react'
import { addDays, isoDay, type AppData } from '../lib/data'
import type { RepoConfig } from '../lib/github'
import { combine, dayBest, dayTotal, daySuccess, EMPTY_REPS, isOff, loadReps, loadWatchReps, offDaysOf, REP_MOVES, saveReps, streak, targetOn, type RepsFile } from '../lib/reps'

/** Défi à la carte : chaque mouvement choisi dans la journée vise l'objectif (100 au départ), découpé librement. */
export function RepsCard({ config, data }: { config: RepoConfig; data: AppData }) {
  const [f, setF] = useState<RepsFile>(EMPTY_REPS)
  const [loaded, setLoaded] = useState(false)
  const timer = useRef<number | null>(null)
  const [saving, setSaving] = useState<'idle' | 'pending' | 'saved' | 'error'>('idle')
  const [move, setMove] = useState(() => { try { return localStorage.getItem('hf.reps.move') ?? 'pompes' } catch { return 'pompes' } })
  const [custom, setCustom] = useState('')
  const [watch, setWatch] = useState<Record<string, Record<string, number>> & { session?: Record<string, Record<string, number>> }>({})
  const today = isoDay(new Date())

  useEffect(() => { loadReps(config).then((r) => { setF({ ...EMPTY_REPS, ...r.data }); setLoaded(true) }).catch(() => setLoaded(true)) }, [config])
  useEffect(() => { if (loaded) loadWatchReps(config, data, isoDay(addDays(new Date(), -30)), f).then(setWatch).catch(() => {}) }, [config, data, loaded, (f.watchMoves ?? []).join()])

  // enregistrement groupé : 2 s après le dernier changement, fusionné avec ce que l'autre appareil a pu écrire
  const persist = (next: RepsFile) => {
    setF(next)
    setSaving('pending')
    if (timer.current) window.clearTimeout(timer.current)
    timer.current = window.setTimeout(async () => {
      try {
        const fresh = await loadReps(config)
        const merged = { ...fresh.data, ...next, log: { ...fresh.data.log, [today]: next.log[today] ?? {} } }
        await saveReps(config, merged, fresh.sha, `reps du jour : ${dayTotal(merged, today)}`)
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
  const toggleWatch = (id: string) => {
    const cur = f.watchMoves ?? EMPTY_REPS.watchMoves!
    persist({ ...f, watchMoves: cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id] })
  }
  const toggleOff = (k: number) => {
    const cur = offDaysOf(f)
    persist({ ...f, offDays: cur.includes(k) ? cur.filter((x) => x !== k) : [...cur, k].sort() })
  }
  const setTarget = (t: number) => persist({ ...f, target: t, history: [...(f.history ?? []), { from: today, target: t }] })

  const both = combine(f, watch)
  const target = targetOn(f, today)
  const todayMoves = Object.entries(both.log[today] ?? {}).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1])
  const total = dayTotal(both, today)
  const s = streak(both, new Date())
  const week = Array.from({ length: 7 }, (_, i) => isoDay(addDays(new Date(), i - 6)))
  const past = Array.from({ length: 21 }, (_, i) => isoDay(addDays(new Date(), -i - 1))).filter((d) => !isOff(f, d)).slice(0, 14)
  const ok14 = past.filter((d) => daySuccess(both, d)).length
  const offToday = isOff(f, today)
  const label = (id: string) => REP_MOVES.find((m) => m.id === id)?.label ?? id
  const mv = REP_MOVES.find((m) => m.id === move)
  const wm = f.watchMoves ?? EMPTY_REPS.watchMoves!

  return (
    <section className="card reps">
      <div className="between"><span className="overline">Quickies · {target} reps par mouvement</span><span className="muted small">{saving === 'pending' ? 'enregistrement…' : saving === 'error' ? 'échec, réessaie' : s > 0 ? `🔥 ${s} jour${s > 1 ? 's' : ''} d'affilée` : ''}</span></div>
      {!loaded ? <span className="muted small">Chargement…</span> : (
        <>
          {offToday && todayMoves.length === 0
            ? <div className="reps-off">😴 Jour off : récupération. Rien sur la montre aujourd'hui, ta série continue.</div>
            : todayMoves.length === 0
            ? <span className="muted small">Choisis un mouvement et vise {target} reps dans la journée, en autant de fois que tu veux. Tu peux en faire plusieurs.</span>
            : (
              <div className="reps-list">
                {todayMoves.map(([k, v]) => {
                  const w = watch[today]?.[k] ?? 0
                  return (
                    <div key={k}>
                      <div className="between small"><b>{label(k)}{v >= target ? ' ✓' : ''}</b><span className="muted">{v} / {target}{w ? ` · ⌚ ${w}` : ''}{watch.session?.[today]?.[k] ? ` (dont ${watch.session[today][k]} en séance)` : ''}</span></div>
                      <div className="bar"><div style={{ width: `${Math.min(100, (v / target) * 100)}%`, background: v >= target ? 'var(--good)' : 'var(--lift)' }} /></div>
                    </div>
                  )
                })}
                <span className="muted small">{total} reps au total aujourd'hui</span>
              </div>
            )}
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
              const b = dayBest(both, d), tg = targetOn(f, d)
              if (isOff(f, d) && !b) return <div key={d} title={`${d} : jour off`}><i style={{ height: '100%', background: 'var(--surface-3)' }} /><span>😴</span></div>
              return <div key={d} title={`${d} : ${dayTotal(both, d)} reps (meilleur mouvement ${b})`}><i style={{ height: `${Math.min(100, (b / tg) * 100)}%`, background: b >= tg ? 'var(--good)' : 'var(--lift)' }} /><span>{'DLMMJVS'[new Date(d + 'T12:00').getDay()]}</span></div>
            })}
          </div>
          {ok14 >= 14 && target < 300 && <div className="notice">14 jours d'affilée à {target} : prêt à passer à {target + 50} ? <button className="link" onClick={() => setTarget(target + 50)}>Passer à {target + 50}</button></div>}
          <details className="small muted">
            <summary>Sur la montre et objectif</summary>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 8 }}>
              <span>⌚ Un entraînement par mouvement (« Reps · Pompes »…), planifié chaque jour. Relance-le autant de fois que tu veux : Lap pour terminer la série. Les reps arrivent ici à la synchro suivante.</span>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>{REP_MOVES.filter((m) => m.id !== 'autres').map((m) => <button key={m.id} className={`fchip ${wm.includes(m.id) ? 'on' : ''}`} onClick={() => toggleWatch(m.id)}>{wm.includes(m.id) ? '⌚ ' : ''}{m.label}</button>)}</div>
              <span>Jour off (repos, rien sur la montre, la série n'est pas cassée) :</span>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>{[1, 2, 3, 4, 5, 6, 0].map((k) => <button key={k} className={`fchip ${offDaysOf(f).includes(k) ? 'on' : ''}`} onClick={() => toggleOff(k)}>{['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'][k]}</button>)}</div>
              <span>Objectif par mouvement :</span>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>{[50, 100, 150, 200, 250, 300].map((t) => <button key={t} className={`fchip ${t === target ? 'on' : ''}`} onClick={() => setTarget(t)}>{t}</button>)}</div>
            </div>
          </details>
        </>
      )}
    </section>
  )
}
