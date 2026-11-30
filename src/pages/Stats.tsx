import { useEffect, useMemo, useState } from 'react'
import { LineChart, StackedBars } from '../components/Charts'
import { addDays, CATEGORY_META, categorize, isoDay, mondayOf, parseDay, type AppData, type Category } from '../lib/data'
import { readJson, type RepoConfig } from '../lib/github'
import { combine, daySuccess, loadReps, loadWatchReps, REP_MOVES, type RepsFile } from '../lib/reps'
import { buildReverse, loadLibraryData, type ExerciseHistory, type Overrides } from '../lib/library'

type Period = 12 | 26 | 52
const CATS: Category[] = ['run', 'strength', 'wod', 'mobility', 'quick']
const wk = (d: string) => isoDay(mondayOf(parseDay(d)))
const short = (d: string) => `${+d.slice(8)}/${+d.slice(5, 7)}`
const fr1 = (v: number) => String(Math.round(v * 10) / 10).replace('.', ',')
const hmin = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} h ${String(Math.round(m % 60)).padStart(2, '0')}` : `${Math.round(m)} min`)
const RUN_TYPES = new Set(['running', 'treadmill_running', 'trail_running', 'track_running', 'street_running', 'indoor_running'])

/** Moyenne glissante centrée sur 7 jours, pour lisser les séries quotidiennes. */
function smooth(pts: { x: string; y: number | null }[], k = 7) {
  return pts.map((p, i) => {
    const w = pts.slice(Math.max(0, i - Math.floor(k / 2)), i + Math.ceil(k / 2)).map((q) => q.y).filter((v): v is number => v != null)
    return { x: p.x, y: w.length >= 3 ? w.reduce((a, b) => a + b, 0) / w.length : null }
  })
}

export function Stats({ config, data }: { config: RepoConfig; data: AppData }) {
  const rules = data.profile?.activityRules
  const [period, setPeriod] = useState<Period>(26)
  const [weight, setWeight] = useState<Record<string, { kg: number }>>({})
  const [lib, setLib] = useState<{ hist: Record<string, ExerciseHistory>; name: (k: string) => string } | null>(null)
  const [ex, setEx] = useState<string>('')
  const [reps, setReps] = useState<RepsFile | null>(null)

  useEffect(() => {
    readJson<Record<string, { kg: number }>>(config, 'data/health/weight.json', {}).then(setWeight).catch(() => {})
    Promise.all([loadReps(config), loadWatchReps(config, data, '2026-01-01')]).then(([r, w]) => setReps(combine(r.data, w))).catch(() => {})
    loadLibraryData(config).then((d) => {
      const rev = buildReverse(d.lib, d.overrides as Overrides)
      setLib({ hist: d.history, name: (k) => rev.get(k)?.name ?? d.garminFr[k] ?? k })
    }).catch(() => {})
  }, [config])

  const today = new Date()
  const from = isoDay(addDays(mondayOf(today), -7 * (period - 1)))
  const weeks = Array.from({ length: period }, (_, i) => isoDay(addDays(mondayOf(today), -7 * (period - 1 - i))))
  const acts = data.activities.filter((a) => a.start.slice(0, 10) >= from)

  // ---- volume par semaine
  const vol = useMemo(() => {
    const m = new Map(weeks.map((w) => [w, { train: {} as Record<string, number>, walk: 0, load: 0, n: 0 }]))
    for (const a of acts) {
      const c = categorize(a, rules)
      const b = m.get(wk(a.start))
      if (!b) continue
      const min = (a.durationS ?? 0) / 60
      b.load += a.load ?? 0
      if (c === 'walk') b.walk += min
      else if (c !== 'other') { const cc = c === 'warmup' ? 'mobility' : c; b.train[CATEGORY_META[cc].label] = (b.train[CATEGORY_META[cc].label] ?? 0) + min; b.n++ }
    }
    return weeks.map((w) => ({ x: w, ...m.get(w)! }))
  }, [acts, rules, weeks.join()]) // eslint-disable-line react-hooks/exhaustive-deps

  const last4 = vol.slice(-4)
  const avgTrain = last4.reduce((t, w) => t + Object.values(w.train).reduce((a, b) => a + b, 0), 0) / 4
  const avgWalk = last4.reduce((t, w) => t + w.walk, 0) / 4

  // ---- santé quotidienne
  const days = Object.keys(data.health).filter((d) => d >= from).sort()
  const hrv = days.map((d) => ({ x: d, y: data.health[d].hrv ?? null }))
  const hrvBand = days.map((d) => ({ x: d, lo: data.health[d].hrvBaseLow ?? null, hi: data.health[d].hrvBaseHigh ?? null }))
  const rhr = days.map((d) => ({ x: d, y: data.health[d].rhr ?? null }))
  const sleep = days.map((d) => ({ x: d, y: data.health[d].sleepS ? data.health[d].sleepS! / 3600 : null }))
  const lastVal = (pts: { y: number | null }[]) => [...pts].reverse().find((p) => p.y != null)?.y ?? null

  // ---- course
  const runs = acts.filter((a) => RUN_TYPES.has(a.type) && categorize(a, rules) === 'run').sort((a, b) => a.start.localeCompare(b.start))
  const vo2 = data.activities.filter((a) => a.vo2max && RUN_TYPES.has(a.type) && a.start.slice(0, 10) >= from).sort((a, b) => a.start.localeCompare(b.start))
  const vo2pts = [...new Map(vo2.map((a) => [a.start.slice(0, 10), a.vo2max!])).entries()].map(([x, y]) => ({ x, y }))
  // efficacité aérobie : mètres parcourus par battement cardiaque (plus haut = plus économique)
  const eff = runs.filter((a) => a.avgHR && a.distanceM && (a.movingS ?? a.durationS) && (a.durationS ?? 0) >= 20 * 60)
    .map((a) => ({ x: a.start.slice(0, 10), y: Math.round((a.distanceM! / (a.avgHR! * ((a.movingS ?? a.durationS)! / 60))) * 100) / 100 }))
  const runMin = vol.map((w) => ({ x: w.x, v: { Course: w.train[CATEGORY_META.run.label] ?? 0 } }))

  // ---- poids
  const wpts = Object.entries(weight).filter(([d]) => d >= from).sort().map(([x, v]) => ({ x, y: v.kg }))

  // ---- progrès par mouvement
  const exList = useMemo(() => (lib ? Object.entries(lib.hist).filter(([, h]) => h.sessions.filter((s) => s.sets.some(([r, w]) => r && w)).length >= 2)
    .sort((a, b) => b[1].sessions.length - a[1].sessions.length).map(([k, h]) => ({ k, n: h.sessions.length, name: lib.name(k) })) : []), [lib])
  const exKey = ex || exList[0]?.k || ''
  const exPts = useMemo(() => {
    const h = lib?.hist[exKey]
    if (!h) return { top: [], e1rm: [] }
    const ss = [...h.sessions].filter((s) => s.sets.some(([r, w]) => r && w)).sort((a, b) => a.date.localeCompare(b.date))
    const top = ss.map((s) => ({ x: s.date, y: Math.max(...s.sets.map(([, w]) => w ?? 0)) }))
    const e1rm = ss.map((s) => ({ x: s.date, y: Math.round(Math.max(...s.sets.map(([r, w]) => (r && w && r <= 15 ? w * (1 + r / 30) : 0))) * 2) / 2 || null }))
    return { top, e1rm }
  }, [lib, exKey])

  const stacks = CATS.map((c) => ({ name: CATEGORY_META[c].label, color: CATEGORY_META[c].color }))
  const hrvNow = lastVal(hrv), rhrNow = lastVal(rhr)
  const vo2Now = vo2pts[vo2pts.length - 1]?.y, vo2First = vo2pts[0]?.y
  const base = [...days].reverse().map((d) => data.health[d]).find((h) => h.hrvBaseLow)

  return (
    <div className="stats">
      <div className="mob-head">
        <div><h1 style={{ margin: 0 }}>Statistiques</h1><span className="muted small">Garmin et Apple Watch réunis · survole un graphique pour le détail</span></div>
        <div className="seg">{([[12, '3 mois'], [26, '6 mois'], [52, '1 an']] as [Period, string][]).map(([p, l]) => <button key={p} className={period === p ? 'on' : ''} onClick={() => setPeriod(p)}>{l}</button>)}</div>
      </div>

      <div className="stat-tiles">
        <div className="card"><span className="muted small">Entraînement / semaine</span><strong>{hmin(avgTrain)}</strong><span className="muted small">moyenne des 4 dernières semaines</span></div>
        <div className="card"><span className="muted small">Marche avec Willow / semaine</span><strong style={{ color: 'var(--walk)' }}>{hmin(avgWalk)}</strong><span className="muted small">moyenne des 4 dernières semaines</span></div>
        <div className="card"><span className="muted small">VO2max</span><strong>{vo2Now ?? '–'}</strong><span className="muted small">{vo2Now && vo2First ? `${vo2Now - vo2First >= 0 ? '+' : ''}${fr1(vo2Now - vo2First)} sur la période` : 'pas de mesure'}</span></div>
        <div className="card"><span className="muted small">HRV nuit</span><strong>{hrvNow ?? '–'} <small>ms</small></strong><span className="muted small">{base ? `normale ${base.hrvBaseLow} à ${base.hrvBaseHigh} ms` : ''}</span></div>
        <div className="card"><span className="muted small">FC repos</span><strong>{rhrNow ?? '–'} <small>bpm</small></strong><span className="muted small">dernière nuit</span></div>
      </div>

      <section className="card stat-card">
        <div className="between"><span className="overline">Volume d'entraînement par semaine</span><span className="muted small">minutes, hors marche</span></div>
        <StackedBars rows={vol.map((w) => ({ x: w.x, v: w.train }))} stacks={stacks} unit=" min" fmt={(v) => String(Math.round(v))} xLabel={short} />
      </section>

      <div className="stat-grid">
        <section className="card stat-card">
          <div className="between"><span className="overline">Marche avec Willow</span><span className="muted small">minutes par semaine</span></div>
          <StackedBars rows={vol.map((w) => ({ x: w.x, v: { Marche: w.walk } }))} stacks={[{ name: 'Marche', color: 'var(--walk)' }]} unit=" min" fmt={(v) => String(Math.round(v))} xLabel={short} height={180} />
        </section>
        <section className="card stat-card">
          <div className="between"><span className="overline">Charge Garmin par semaine</span><span className="muted small">marche comprise</span></div>
          <StackedBars rows={vol.map((w) => ({ x: w.x, v: { Charge: Math.round(w.load) } }))} stacks={[{ name: 'Charge', color: 'var(--soft)' }]} xLabel={short} height={180} />
        </section>
      </div>

      {reps && Object.keys(reps.log).length > 0 && (() => {
        const ds = Object.keys(reps.log).sort()
        const start = ds[0] > from ? ds[0] : from
        const rows: { x: string; v: Record<string, number> }[] = []
        for (let d = parseDay(start); isoDay(d) <= isoDay(today); d = addDays(d, 1)) {
          const k = isoDay(d)
          rows.push({ x: k, v: Object.fromEntries(REP_MOVES.map((m) => [m.label, reps.log[k]?.[m.id] ?? 0])) })
        }
        const all = Object.values(reps.log).reduce((t, day) => t + Object.values(day).reduce((a, b) => a + b, 0), 0)
        const colors = ['var(--lift)', 'var(--run)', 'var(--wod)', 'var(--mobility)', 'var(--walk)', 'var(--soft)', 'var(--muted)']
        return (
          <section className="card stat-card">
            <div className="between"><span className="overline">Reps du jour</span><span className="muted small">{all.toLocaleString('fr-FR')} reps au total · objectif {reps.target} par mouvement · {rows.filter((r) => daySuccess(reps, r.x)).length} jours réussis</span></div>
            <StackedBars rows={rows} stacks={REP_MOVES.map((m, i) => ({ name: m.label, color: colors[i] }))} unit=" reps" fmt={(v) => String(Math.round(v))} xLabel={short} height={180} />
          </section>
        )
      })()}

      <h3 className="mob-h">Récupération</h3>
      <div className="stat-grid">
        <section className="card stat-card">
          <div className="between"><span className="overline">HRV nuit</span><span className="muted small">ms · bande = ta normale</span></div>
          <LineChart series={[{ name: 'HRV', color: 'var(--good)', pts: hrv }, { name: 'Moyenne 7 j', color: 'var(--soft)', pts: smooth(hrv), dashed: true }]} band={hrvBand} unit=" ms" fmt={(v) => String(Math.round(v))} xLabel={short} />
        </section>
        <section className="card stat-card">
          <div className="between"><span className="overline">FC repos</span><span className="muted small">bpm · plus bas = mieux récupéré</span></div>
          <LineChart series={[{ name: 'FC repos', color: 'var(--bad)', pts: rhr }, { name: 'Moyenne 7 j', color: 'var(--soft)', pts: smooth(rhr), dashed: true }]} unit=" bpm" fmt={(v) => String(Math.round(v))} xLabel={short} />
        </section>
        <section className="card stat-card">
          <div className="between"><span className="overline">Sommeil</span><span className="muted small">heures par nuit</span></div>
          <LineChart series={[{ name: 'Sommeil', color: 'var(--lift)', pts: sleep }, { name: 'Moyenne 7 j', color: 'var(--soft)', pts: smooth(sleep), dashed: true }]} unit=" h" fmt={fr1} xLabel={short} />
        </section>
        <section className="card stat-card">
          <div className="between"><span className="overline">Poids</span><span className="muted small">kg · objectif 95-97</span></div>
          {wpts.length ? <LineChart series={[{ name: 'Poids', color: 'var(--run)', pts: wpts, dots: true }]} unit=" kg" fmt={fr1} xLabel={short} />
            : <div className="chart-empty muted small">Aucune pesée dans Garmin Connect sur la période. Une balance connectée ou une saisie dans Garmin Connect suffit.</div>}
        </section>
      </div>

      <h3 className="mob-h">Course</h3>
      <div className="stat-grid">
        <section className="card stat-card">
          <div className="between"><span className="overline">Minutes de course par semaine</span><span className="muted small">{runs.length} sorties sur la période</span></div>
          <StackedBars rows={runMin} stacks={[{ name: 'Course', color: 'var(--run)' }]} unit=" min" fmt={(v) => String(Math.round(v))} xLabel={short} height={180} />
        </section>
        <section className="card stat-card">
          <div className="between"><span className="overline">VO2max</span><span className="muted small">estimation Garmin</span></div>
          <LineChart series={[{ name: 'VO2max', color: 'var(--run)', pts: vo2pts, dots: vo2pts.length < 30 }]} fmt={fr1} xLabel={short} />
        </section>
        <section className="card stat-card" style={{ gridColumn: '1 / -1' }}>
          <div className="between"><span className="overline">Économie de course</span><span className="muted small">mètres par battement de cœur · sorties de 20 min et plus · plus haut = mieux</span></div>
          <LineChart series={[{ name: 'Par sortie', color: 'var(--run)', pts: eff, dots: true }, { name: 'Tendance', color: 'var(--soft)', pts: smooth(eff, 5), dashed: true }]} unit=" m/batt." fmt={(v) => v.toFixed(2).replace('.', ',')} xLabel={short} />
        </section>
      </div>

      <h3 className="mob-h">Progrès par mouvement</h3>
      <section className="card stat-card">
        <div className="between" style={{ flexWrap: 'wrap', gap: 10 }}>
          <select className="fpill" value={exKey} onChange={(e) => setEx(e.target.value)}>
            {exList.map((x) => <option key={x.k} value={x.k}>{x.name} · {x.n} séances</option>)}
          </select>
          <span className="muted small">depuis avril · 1RM estimé = charge × (1 + reps / 30)</span>
        </div>
        <LineChart series={[{ name: 'Charge max', color: 'var(--lift)', pts: exPts.top, dots: true }, { name: '1RM estimé', color: 'var(--wod)', pts: exPts.e1rm, dots: true, dashed: true }]} unit=" kg" fmt={fr1} xLabel={short} yMin={0} />
      </section>
    </div>
  )
}
