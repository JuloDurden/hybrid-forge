import { useEffect, useMemo, useRef, useState } from 'react'
import 'leaflet/dist/leaflet.css'
import L from 'leaflet'
import { BodyMap } from '../components/BodyMap'
import { Ic, MCard, Modal, NotchCard, Stat, Title, fmtNum, useSize } from '../components/ui'
import { addDays, categorize, isoDay, parseDay, type Activity, type AppData, type Session } from '../lib/data'
import { writeJson, type RepoConfig } from '../lib/github'
import { buildReverse, loadLibraryData, type ExerciseHistory, type Movement, type Overrides } from '../lib/library'
import type { Instance } from '../lib/plans'
import { AmrapView } from '../components/Amrap'
import { amrapOf, isAmrap } from '../lib/amrap'
import { FeelModal } from '../components/SessionFeel'
import { boColor, zoneName } from '../lib/bobos'
import { blocks, fmtKg, loadCorrections, loadDetails, loadFeel, loadLaps, loadSets, redoSteps, saveFixes, type SetFix, saveFeel, topSet, trend, volume, type Details, type ExerciseBlock, type Feel, type Lap, type SetRow, type Trend } from '../lib/sessions'
import { loadMine, roundMoves, saveMine, WMOVES, type Wod } from '../lib/wod'
import { ACT_COL } from './Home'
import { actOf, DETAILS_SINCE, mainAct, sessTitle, te, ZC, ZoneBar } from './Journal'

/** Page de stats d'une séance faite : au niveau de Garmin Connect (courbes, carte, tours ou séries, impact). */

interface Lib { rev: Map<string, Movement>; fr: Record<string, string>; hist: Record<string, ExerciseHistory> }
type Block = ExerciseBlock & { act: Activity }

const CAT_FR: Record<string, string> = { PUSH_UP: 'Pompes', PULL_UP: 'Tractions', SQUAT: 'Squat', LUNGE: 'Fentes', PLANK: 'Gainage', CRUNCH: 'Abdos', ROW: 'Rowing', DEADLIFT: 'Soulevé de terre', HIP_RAISE: 'Pont fessier', CARRY: 'Porter', SHOULDER_PRESS: 'Développé épaules', BENCH_PRESS: 'Développé couché' }
const TE_MSG: Record<string, string> = {
  MAINTAINING_AEROBIC_FITNESS: 'Entretient ta forme aérobie', IMPROVING_AEROBIC_FITNESS: 'Améliore ta forme aérobie', HIGHLY_IMPROVING_AEROBIC_FITNESS: 'Améliore nettement ta forme aérobie',
  MINOR_AEROBIC_BENEFIT: 'Léger bénéfice aérobie', NO_AEROBIC_BENEFIT: "Pas d'effet aérobie notable", OVERREACHING: 'Effort très au-dessus de ta forme',
  MINOR_ANAEROBIC_BENEFIT: 'Léger bénéfice anaérobie', NO_ANAEROBIC_BENEFIT: "Pas d'effet anaérobie", MAINTAINING_ANAEROBIC_FITNESS: 'Entretient ta capacité anaérobie', IMPROVING_ANAEROBIC_FITNESS: 'Améliore ta capacité anaérobie',
}
const temsg = (s?: string) => TE_MSG[(s ?? '').replace(/_\d+$/, '')] ?? ''
const TREND_C: Record<Trend['kind'], string> = { record: '#FBBF24', first: 'var(--muted)', up: 'var(--lime)', same: 'var(--muted)', down: '#F87171' }
const clock = (s: number) => { s = Math.round(s); return s >= 3600 ? `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }
const pace = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`
const dec = (n: number, d = 1) => n.toFixed(d).replace('.', ',')

/** Met bout à bout les courbes des passages d'une journée de quickies. */
function chain(L: (Details | null)[]): Details | null {
  const ok = L.filter((d): d is Details => !!d?.series?.t?.length)
  if (!ok.length) return null
  const out: Record<string, (number | null)[]> = {}
  let off = 0
  for (const d of ok) {
    const t = d.series.t as number[], n = t.length
    for (const k of new Set([...Object.keys(out), ...Object.keys(d.series)])) { const v = (d.series as Record<string, (number | null)[] | undefined>)[k]; out[k] = [...(out[k] ?? Array(out.t?.length ?? 0).fill(null)), ...(k === 't' ? t.map((x) => x + off) : v ?? Array(n).fill(null))] }
    off = (out.t[out.t.length - 1] ?? 0) + 5
  }
  return { ...ok[0], series: out as Details['series'] }
}

export function SessionStats({ config, data, s, all, plan, focus }: { config: RepoConfig; data: AppData; s: Session; all: Session[]; plan: Instance[]; focus?: string }) {
  const rules = data.profile?.activityRules
  // une journée de quickies se lit comme une seule séance : moyenne, maximum et zones de tous ses passages
  const a = useMemo(() => {
    const m = mainAct(s), L = s.activities.filter((x) => x.avgHR)
    return s.category !== 'quick' || !L.length ? m : { ...m, avgHR: Math.round(L.reduce((t, x) => t + x.avgHR!, 0) / L.length), maxHR: Math.max(...L.map((x) => x.maxHR ?? 0)), hrZonesS: [0, 1, 2, 3, 4].map((i) => L.reduce((t, x) => t + (x.hrZonesS?.[i] ?? 0), 0)) }
  }, [s])
  const k = actOf(s)
  const col = ACT_COL[k]
  const hrMax = data.profile?.athlete.hrMax ?? 186
  const [det, setDet] = useState<Details | null | undefined>(undefined)
  const [sets, setSets] = useState<Record<string, SetRow[]>>({})
  const [fixB, setFixB] = useState<Block | null>(null)
  const [laps, setLaps] = useState<Lap[] | null>(null)
  const [lib, setLib] = useState<Lib | null>(null)
  const [feelAll, setFeelAll] = useState<Record<string, Feel>>({})
  const feelSha = useRef<string | null>(null)
  const [modal, setModal] = useState<string | null>(null)
  const [curve, setCurve] = useState<'hr' | 'bb' | 'resp'>('hr')
  const [openRest, setOpenRest] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [date, setDate] = useState(isoDay(addDays(new Date(), 1)))
  const planId = plan.find((x) => s.activities.some((y) => y.id === x.activity?.id))?.activity?.id
  const fid = String(planId ?? s.activities[0].id)
  const feel = feelAll[fid] ?? {}

  useEffect(() => {
    if (s.start < DETAILS_SINCE) setDet(null); else if (s.category === 'quick') Promise.all(s.activities.map((x) => loadDetails(config, x.id))).then((L) => setDet(chain(L))); else loadDetails(config, a.id).then(setDet)
    s.activities.filter((x) => x.source === 'garmin' && ['strength', 'wod', 'mobility', 'warmup', 'quick'].includes(categorize(x, rules)))
      .forEach((x) => loadSets(config, x.id).then((r) => setSets((m) => ({ ...m, [String(x.id)]: r }))).catch(() => {}))
    if (s.category === 'run') loadLaps(config, a.id).then(setLaps).catch(() => setLaps([]))
    loadLibraryData(config).then((d) => setLib({ rev: buildReverse(d.lib, d.overrides as Overrides), fr: d.garminFr, hist: d.history })).catch(() => {})
    loadFeel(config).then((r) => { setFeelAll(r.data); feelSha.current = r.sha }).catch(() => {})
  }, [config, s, a.id, rules, fid])

  async function saveF(f: Feel) {
    const next = { ...feelAll, [fid]: f }
    setFeelAll(next)
    feelSha.current = await saveFeel(config, next, feelSha.current, `bilan ${fid}`)
  }

  const allBlocks: Block[] = s.activities.flatMap((x) => blocks(sets[String(x.id)] ?? []).map((b) => ({ ...b, act: x })))
  // arrivée depuis une alerte : la série à vérifier s'ouvre toute seule, une fois
  const opened = useRef(false), hit = focus ? allBlocks.find((b) => b.key === focus) : null
  useEffect(() => { if (hit && !opened.current) { opened.current = true; setFixB(hit) } }) // eslint-disable-line react-hooks/exhaustive-deps
  const nameOf = (key: string) => lib?.rev.get(key)?.name ?? lib?.fr[key] ?? (key === 'INCONNU' ? 'Exercice non identifié' : key.split('/')[1] === key.split('/')[0] ? CAT_FR[key.split('/')[0]] ?? key.split('/')[0].toLowerCase().replace(/_/g, ' ') : key.split('/')[1].toLowerCase().replace(/_/g, ' '))
  const inPlan = plan.find((x) => s.activities.some((y) => y.id === x.activity?.id))
  const isTrack = !!det?.track?.length
  const rowsA = sets[String(a.id)], amrap = rowsA && isAmrap(inPlan, sessTitle(s)) ? amrapOf(rowsA, inPlan, feel.score, (r) => nameOf(r.category && r.exercise ? `${r.category}/${r.exercise}` : r.category ? `${r.category}/${r.category}` : 'INCONNU')) : null
  const before = amrap ? plan.filter((x) => x.activity && x.activity.start < s.start && isAmrap(x)).sort((x, y) => y.date.localeCompare(x.date))[0] : undefined
  const prevAm = useMemo(() => (before ? { x: before, saved: feelAll[String(before.activity!.id)]?.score } : null), [before, feelAll])
  // charges prévues par le plan (exercice Garmin -> kg), pour les séries où la montre n'a pas relevé de charge
  const planKg = useMemo(() => {
    const m = new Map<string, { kg: number | null; m: number | null }>()
    const w = inPlan?.t.wod
    if (w?.moves) for (const r of roundMoves({ id: 'p', name: '', format: 'sets', ...w } as Wod, 'rx')) if (r.def.garmin) m.set(r.def.garmin, { kg: r.load ?? null, m: r.def.unit === 'm' ? r.amount : null })
    return m
  }, [inPlan])
  const sum = (f: (x: Activity) => number | null | undefined) => s.activities.reduce((t, x) => t + (f(x) ?? 0), 0)
  const quick = s.category === 'quick'
  const dist = sum((x) => x.distanceM)
  const vol = allBlocks.reduce((t, b) => t + volume(b.sets), 0)

  // repères des parties, d'après l'heure des séries de la montre :
  // début = première série « travail » après la pause qui suit l'échauffement (trou de 75 s ou plus dans la première moitié),
  // fin = dernière série « travail » avant le premier mouvement d'échauffement / étirement qui suit (retour au calme).
  const parts = useMemo(() => {
    const ss = (sets[String(a.id)] ?? []).filter((x) => x.type === 'ACTIVE' && x.start)
    if (ss.length < 3) return null
    const at = (x: SetRow) => Date.parse(x.start + 'Z')
    const t0 = at(ss[0])
    const span = at(ss[ss.length - 1]) - t0
    const work = (x: SetRow) => !!x.category && x.category !== 'WARM_UP' && x.category !== 'UNKNOWN' && ((x.reps ?? 0) > 0 || (x.durationS ?? 0) >= 10)
    let i0 = -1
    for (let i = 1; i < ss.length; i++) {
      const gap = at(ss[i]) - (at(ss[i - 1]) + (ss[i - 1].durationS ?? 0) * 1000)
      if (at(ss[i]) - t0 > span * 0.5) break
      if (gap >= 75000) { i0 = ss.findIndex((x, k) => k >= i && work(x)); break }
    }
    if (i0 < 0) i0 = ss.findIndex(work)
    if (i0 < 0) return null
    const cool = ss.findIndex((x, k) => k > i0 && x.category === 'WARM_UP')
    const lastIdx = (cool < 0 ? ss.length : cool) - 1
    let i1 = -1
    for (let k = lastIdx; k >= i0; k--) if (work(ss[k])) { i1 = k; break }
    if (i1 < 0) return null
    return { m0: (at(ss[i0]) - t0) / 1000, m1: (at(ss[i1]) - t0) / 1000 + (ss[i1].durationS ?? 0), t0 }
  }, [sets, a.id])
  // partie principale : séries de la fenêtre ci-dessus (sinon : mouvements non « échauffement » avec des reps)
  const inMain = (x: SetRow) => { if (!parts) return false; const o = (Date.parse(x.start + 'Z') - parts.t0) / 1000; return o >= parts.m0 - 1 && o <= parts.m1 + 1 }
  const isMain = (b: Block) => (parts && String(b.act.id) === String(a.id) ? b.sets.some(inMain) : !b.key.startsWith('WARM_UP/') && b.sets.some((x) => (x.reps ?? 0) > 0))
  const mainB = s.activities.flatMap((x) => {
    const rows = sets[String(x.id)] ?? []
    const keep = parts && String(x.id) === String(a.id) ? rows.filter((r) => r.type !== 'ACTIVE' || inMain(r)) : rows
    return blocks(keep).map((b) => ({ ...b, act: x }))
  }).filter(isMain).map((b) => ({ ...b, sets: b.sets.filter((x) => (x.reps ?? 0) > 0 || (x.durationS ?? 0) >= 5) })) // séries parasites de la montre (0 rep, 1 à 4 s) retirées
  const restB = s.activities.flatMap((x) => {
    const rows = sets[String(x.id)] ?? []
    const keep = parts && String(x.id) === String(a.id) ? rows.filter((r) => r.type !== 'ACTIVE' || !inMain(r)) : rows
    return blocks(keep).map((b) => ({ ...b, act: x }))
  }).filter((b) => (parts && String(b.act.id) === String(a.id)) || !isMain(b))
  const totReps = mainB.reduce((t, b) => t + b.sets.reduce((u, x) => u + (x.reps ?? 0), 0), 0)
  const ser = det?.series ?? {}
  const t = (ser.t ?? []) as number[]
  const hr = (ser.hr ?? []) as (number | null)[]
  const avgIn = (x0: number, x1: number) => { const v = hr.filter((h, i) => h && t[i] >= x0 && t[i] < x1) as number[]; return v.length ? [Math.round(v.reduce((p, q) => p + q, 0) / v.length), Math.round(Math.max(...v))] : null }

  const strip: [string, string, string?][] = isTrack || s.category === 'run' || s.category === 'walk'
    ? [['Distance', dist ? dec(dist / 1000, 2) : '–', 'km'], ['Durée', clock(s.durationS)], ['Allure moyenne', dist ? pace(s.durationS / (dist / 1000)) : '–', '/km'], ['FC moyenne', String(a.avgHR ?? '–'), 'bpm'],
      ['Dénivelé', a.elevationGainM != null ? `+${Math.round(a.elevationGainM)}` : '–', a.elevLossM != null ? `/ −${Math.round(a.elevLossM)} m` : 'm'], ['Pas', a.steps ? fmtNum(a.steps) : '–', a.avgCadence ? `· ${Math.round(a.avgCadence)} pas/min` : ''], ['Calories', String(Math.round(sum((x) => x.calories))), 'kcal']]
    : [['Durée', clock(s.durationS)], ['Temps actif', a.movingS ? clock(sum((x) => x.movingS ?? x.durationS)) : '–'], ['FC moyenne', String(a.avgHR ?? '–'), 'bpm'], ['Charge', String(Math.round(s.load) || '–')],
      quick ? ['Reps', String(Math.round(sum((x) => x.reps)))] : ['Séries', String(a.sets ?? (allBlocks.reduce((p, b) => p + b.sets.length, 0) || '–')), a.reps ? `· ${a.reps} reps` : totReps ? `· ${totReps} reps` : ''], ['Calories', String(Math.round(sum((x) => x.calories))), 'kcal'],
      a.tempMin != null ? ['Température', `${Math.round(a.tempMin)}-${Math.round(a.tempMax ?? a.tempMin)}`, '°C'] : ['Volume', vol ? `${dec(vol / 1000)}` : '–', vol ? 't' : '']]

  // muscles (pondérés par le nombre de séries)
  const prim = new Map<string, number>(); const sec = new Set<string>()
  if (lib) for (const b of mainB) { const m = lib.rev.get(b.key); m?.pm.forEach((x) => prim.set(x, (prim.get(x) ?? 0) + b.sets.length)); m?.sm.forEach((x) => sec.add(x)) }
  const musc = [...prim.entries()].sort((p, q) => q[1] - p[1])

  async function saveModel() {
    const name = sessTitle(s).slice(0, 40)
    const byGarmin = new Map(Object.values(WMOVES).filter((m) => m.garmin).map((m) => [m.garmin, m.key]))
    const moves = mainB.filter((b) => b.key !== 'INCONNU').map((b) => {
      const top = topSet(b.sets)
      const m = lib?.rev.get(b.key)
      return { key: byGarmin.get(b.key) ?? 'g:' + b.key, g: b.key, label: nameOf(b.key), en: m?.en, reps: top.r || b.sets[0]?.reps || 10, load: top.w || null, sets: b.sets.length }
    })
    const w: Wod = { id: 'w-' + Date.now(), name, format: 'sets', rest: 90, moves, warmup: { protocol: 'act-bas', minutes: 8 }, cooldown: { protocol: 'rec-muscu', minutes: 3 }, level: 'rx', note: `Modèle repris de la séance du ${s.start.slice(0, 10).split('-').reverse().join('/')}` }
    try {
      const cur = await loadMine(config)
      await saveMine(config, { wods: [w, ...cur.data.wods] }, cur.sha, `modèle: ${name}`)
      setMsg(`« ${name} » est enregistré dans WOD › Mes WOD (${moves.length} mouvements).`)
    } catch (e) { setMsg((e as Error).message) }
  }
  async function redo() {
    const steps = redoSteps(allBlocks)
    if (!steps.length) return
    const name = sessTitle(s).slice(0, 40)
    const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)
    try {
      await writeJson(config, `outbox/workouts/${stamp}-redo.json`, { name, date, description: `Hybrid Forge · refaite d'après la séance du ${s.start.slice(0, 10)}`, workouts: [{ name, steps }] }, null, `séance: refaire ${name}`)
      setMsg(`« ${name} » arrive sur la 965 d'ici 1 à 2 min, planifiée le ${date.split('-').reverse().join('/')}.`)
    } catch (e) { setMsg((e as Error).message) }
  }

  const d = parseDay(s.start)
  const src = [...new Set(s.activities.map((x) => (x.source === 'healthfit' ? 'Apple Watch' : 'Forerunner 965')))].join(' + ')
  const prevSame = all.find((x) => x.start < s.start && sessTitle(x) === sessTitle(s) && x.category === s.category)

  const zones = [0, 1, 2, 3, 4].map((i) => sum((x) => x.hrZonesS?.[i]))
  const zt = zones.reduce((p, q) => p + q, 0) || 1

  const impact = (
    <NotchCard notch="br" knob={{ label: 'Comprendre les effets', color: 'var(--or2)', onClick: () => setModal('te') }} inner={{ padding: '20px 22px', display: 'flex', flexDirection: 'column', gap: 12 }}>
      <Title icon="bolt" color="var(--or2)" extra={<span className="ss-pill"><i style={{ background: te(a)[1] }} />{te(a)[0]}</span>}>Impact sur le corps</Title>
      <div style={{ display: 'flex', gap: 10 }}>
        <TeGauge v={a.aerobicTE ?? 0} l="Effet aérobie" m={temsg(a.teMsg)} c="#60A5FA" />
        <TeGauge v={a.anaerobicTE ?? 0} l="Effet anaérobie" m={temsg(a.anTeMsg)} c="#A78BFA" />
      </div>
      {isTrack && zt > 1 && <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}><span className="hf-lab">Zones cardiaques</span><ZoneBar z={zones} /><div className="ss-zleg">{zones.map((z, i) => <span key={i}><b style={{ color: ZC[i] }}>Z{i + 1}</b> {clock(z)}</span>)}</div></div>}
      <div style={{ display: 'flex', flexDirection: 'column' }}>
        <IRow i="battery" c="#4ADE80" l="Body Battery" v={a.bbChange != null ? `${a.bbChange > 0 ? '+' : '−'} ${Math.abs(a.bbChange)}` : '–'} />
        <IRow i="drop" c="#60A5FA" l="Perte hydrique estimée" v={a.waterMl ? `${Math.round(a.waterMl)} ml` : '–'} />
        <IRow i="bolt" c="var(--or2)" l="Minutes intensives" v={a.modMin != null ? `${(a.modMin ?? 0) + 2 * (a.vigMin ?? 0)} min` : '–'} />
        {a.respAvg ? <IRow i="wave" c="#5EEAD4" l="Respiration moyenne" v={`${Math.round(a.respAvg)} resp/min`} /> : null}
        {a.staminaEnd != null ? <IRow i="gauge" c="#FBBF24" l="Endurance restante" v={`${Math.round(a.staminaEnd)} %`} /> : null}
      </div>
    </NotchCard>
  )

  return (
    <div className="ss-page">
      <div className="hf-head" style={{ alignItems: 'center' }}>
        <a className="ss-back" href="#seances" aria-label="Retour au journal" title="Retour au journal"><Ic n="left" s={22} w={2.4} /></a>
        <h1 className="hf-rise">{sessTitle(s)}</h1>
        <span className="sub"><b style={{ color: col }}>{k.split(' ·')[0]}</b> · {d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })} · {s.start.slice(11, 16)}{a.location ? ` · ${a.location}` : ''} · {src}{inPlan ? ` · plan : ${inPlan.t.title}` : ''}</span>
        <div style={{ flex: 1 }} />
        <button className="hf-btn" onClick={() => setModal('feel')}><Ic n="edit" s={15} />{feel.rpe ? `Bilan ${feel.rpe}/10` : 'Bilan'}</button>
        {allBlocks.length > 0 && <button className="hf-btn" onClick={() => setModal('redo')}><Ic n="watch" s={15} />Refaire</button>}
      </div>
      {msg && <div className="hf-fade small" style={{ padding: '10px 14px', borderRadius: 14, background: 'rgba(201,242,107,0.14)', marginBottom: 12 }}>{msg}</div>}

      {(feel.note || Object.keys(feel.bobos ?? {}).length > 0) && <button className="ss-bil hf-card" onClick={() => setModal('feel')}>{Object.entries(feel.bobos ?? {}).sort((x, y) => y[1] - x[1]).map(([z, v]) => <span key={z} className="fb-pill"><i style={{ background: boColor(v) }}>{v}</i>{zoneName(z)}</span>)}{feel.note && <span className="fb-nt">{feel.note}</span>}</button>}
      {amrap && <AmrapView key={fid} config={config} a={amrap} det={det} title={sessTitle(s)} prev={prevAm} onEdit={() => setModal('feel')} />}
      <div className="ss-strip hf-card">{strip.map(([l, v, u], i) => <div key={i}><span>{l}</span><b>{v} {u && <small>{u}</small>}</b></div>)}</div>

      {isTrack ? (
        <div className="ss-track">
          <NotchCard notch="br" knob={{ label: 'Plein écran', color: '#5EEAD4', onClick: () => setModal('map') }} inner={{ padding: '20px 22px', display: 'flex', flexDirection: 'column', gap: 12 }}>
            <Title icon="map" color="#5EEAD4" extra={<span className="small muted">{a.location}</span>}>Parcours</Title>
            <TrackMap track={det!.track} />
            <div className="ss-legend"><span><i style={{ background: '#4ADE80' }} />Départ {s.start.slice(11, 16)}</span><span><i style={{ background: '#F87171' }} />Arrivée {new Date(new Date(s.start.replace(' ', 'T')).getTime() + s.durationS * 1000).toTimeString().slice(0, 5)}</span></div>
          </NotchCard>
          <NotchCard notch="tr" knob={{ label: 'Agrandir', color: '#F87171', onClick: () => setModal('curves') }} inner={{ padding: '20px 22px', display: 'flex', flexDirection: 'column', gap: 6 }}>
            <Title icon="wave" color="#F87171">Dans le temps</Title>
            <Curves ser={ser} hrMax={hrMax} />
          </NotchCard>
          <div className="ss-col">
            <NotchCard notch="tr" knob={{ label: 'Tous les tours', color: '#5EEAD4', onClick: () => setModal('laps') }} inner={{ padding: '20px 22px', display: 'flex', flexDirection: 'column', gap: 10, overflow: 'hidden' }}>
              <Title icon="list" color="#5EEAD4">{laps?.length ? `Tours · ${laps.length}` : 'Tours de 1 km'}</Title>
              <Splits laps={laps?.length ? laps : kmSplits(ser)} max={5} />
            </NotchCard>
            {impact}
          </div>
        </div>
      ) : (
        <>
          <div className="ss-row">
            <NotchCard notch="tr" knob={{ label: 'Agrandir le graphique', color: '#F87171', onClick: () => setModal('curves') }} inner={{ padding: '20px 22px', display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <Title icon="wave" color="#F87171">Dans le temps</Title>
                <div className="jr-chips">
                  <button className={curve === 'hr' ? 'on' : ''} onClick={() => setCurve('hr')}>Fréquence cardiaque</button>
                  {ser.bb?.some((x) => x) && <button className={curve === 'bb' ? 'on' : ''} onClick={() => setCurve('bb')}>Body Battery</button>}
                  {ser.resp?.some((x) => x) && <button className={curve === 'resp' ? 'on' : ''} onClick={() => setCurve('resp')}>Respiration</button>}
                </div>
              </div>
              {det === undefined ? <span className="small muted">Chargement des courbes…</span>
                : !t.length ? <span className="small muted">Courbes pas encore synchronisées pour cette séance : elles arrivent au fil des synchros (30 séances par passage).</span>
                : curve === 'hr' ? <HrChart t={t} hr={hr} hrMax={hrMax} marks={parts ? [[parts.m0, parts.m1, 'Partie principale', col], [parts.m1, t.at(-1)!, 'Retour au calme', '#94A3B8']] : []} />
                : <TimeChart t={t} v={(ser[curve] ?? []) as (number | null)[]} col={curve === 'bb' ? '#4ADE80' : '#5EEAD4'} h={260} />}
              {parts && <span className="small muted">Échauffement 0 à {clock(parts.m0)} · <b style={{ color: col }}>partie principale de {clock(parts.m0)} à {clock(parts.m1)}</b> · retour au calme ensuite · repères tirés des séries de la montre</span>}
            </NotchCard>
            <NotchCard notch="tr" knob={{ label: 'Comprendre les zones', color: '#F87171', onClick: () => setModal('zones') }} inner={{ padding: '20px 22px', display: 'flex', flexDirection: 'column', gap: 10 }}>
              <Title icon="heart" color="#F87171">Zones cardiaques</Title>
              <div style={{ display: 'flex', gap: 8 }}><Stat l="Moyenne" v={a.avgHR ?? '–'} u="bpm" /><Stat l="Max" v={a.maxHR ?? '–'} u="bpm" c="#F87171" /></div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {[4, 3, 2, 1, 0].map((i) => <div key={i} className="ss-zrow"><b style={{ color: ZC[i] }}>Z{i + 1}</b><span className="jr-track"><i className="hf-growx" style={{ width: `${Math.max(2, (100 * zones[i]) / Math.max(...zones, 1))}%`, background: ZC[i] }} /></span><b>{clock(zones[i])}</b><span className="muted">{Math.round((100 * zones[i]) / zt)} %</span></div>)}
              </div>
              {parts && t.length > 0 && <>
                <span className="hf-lab" style={{ marginTop: 4 }}>FC par partie</span>
                <div style={{ display: 'flex', gap: 8 }}>{([['Échauffement', 0, parts.m0, 'var(--muted)'], ['Principale', parts.m0, parts.m1, col], ['Retour au calme', parts.m1, 1e9, 'var(--muted)']] as const).map(([l, x0, x1, c]) => { const v = avgIn(x0, x1); return <div key={l} className="ss-part"><span style={{ color: c }}>{l}</span><b>{v ? v[0] : '–'} <small>moy. · {v ? v[1] : '–'} max</small></b></div> })}</div>
              </>}
            </NotchCard>
          </div>
          <div className="ss-row">
            <NotchCard notch="br" knob={{ label: 'Muscles travaillés', color: col, onClick: () => setModal('musc') }} inner={{ padding: '20px 22px 56px', display: 'flex', flexDirection: 'column', gap: 10, overflowY: 'auto' }}>
              <Title icon="list" color={col} extra={prevSame ? <span className="small muted" style={{ marginRight: 4 }}>face au {parseDay(prevSame.start).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}</span> : undefined}>Séries{mainB.length ? ` · ${mainB.length} mouvements` : ''}</Title>
              {allBlocks.length === 0 ? <span className="small muted">{s.activities.some((x) => x.source === 'healthfit') ? 'Séance Apple Watch : pas de séries enregistrées.' : Object.keys(sets).length ? 'Pas de séries enregistrées pour cette séance.' : 'Chargement des séries…'}</span> : <>
                <div className="ss-srow head"><span>Mouvement</span><span>Séries</span><span>Total</span><span>Évolution</span></div>
                {mainB.map((b, i) => <SetRowView key={i} b={b} name={nameOf(b.key)} lib={lib} date={s.start.slice(0, 10)} planKg={planKg.get(b.key)?.kg ?? undefined} onFix={() => setFixB(b)} />)}
                {restB.length > 0 && <button className="ss-fold" onClick={() => setOpenRest(!openRest)} aria-expanded={openRest}><Ic n="chev" s={15} />{openRest ? 'Replier' : 'Déplier'} l'échauffement et le retour au calme · {restB.length} mouvements</button>}
                {openRest && restB.map((b, i) => <SetRowView key={'r' + i} b={b} name={nameOf(b.key)} lib={lib} date={s.start.slice(0, 10)} planKg={planKg.get(b.key)?.kg ?? undefined} onFix={() => setFixB(b)} />)}
              </>}
            </NotchCard>
            {impact}
          </div>
        </>
      )}

      <FeelModal config={config} acts={s.activities.filter((a) => a.source === 'garmin')} open={modal === 'feel'} onClose={() => setModal(null)} title={sessTitle(s)} min={Math.round(s.durationS / 60)} value={feel} x={inPlan} onSave={(f) => saveF({ ...feel, ...f })} />
      <Modal open={modal === 'redo'} onClose={() => setModal(null)} title="Refaire cette séance" icon="watch" color="#FF8B2B">
        <MCard><span className="hf-lab">Envoyer à la 965</span><label className="small">Le <input type="date" className="select" value={date} onChange={(e) => setDate(e.target.value)} /></label><button className="hf-btn or" onClick={() => { redo(); setModal(null) }}><Ic n="watch" s={15} />Envoyer</button></MCard>
        <MCard><span className="hf-lab">Garder comme modèle</span><span className="small muted">Mouvements et charge de la meilleure série, modifiables ensuite dans le créateur de WOD.</span><button className="hf-btn" onClick={() => { saveModel(); setModal(null) }}>Enregistrer comme modèle</button></MCard>
      </Modal>
      <Modal open={modal === 'musc'} onClose={() => setModal(null)} title="Muscles travaillés" icon="dumb" color={col}>
        <MCard>{musc.length ? <><BodyMap primary={musc.map((x) => x[0])} secondary={[...sec]} />{musc.slice(0, 8).map(([n, v]) => <div key={n} className="jr-mrow"><span>{n}</span><b>{v} séries</b><span /></div>)}</> : <span className="small muted">Pas de muscles identifiés pour ces mouvements.</span>}</MCard>
      </Modal>
      <Modal open={modal === 'zones'} onClose={() => setModal(null)} title="Zones cardiaques" icon="heart" color="#F87171">
        <MCard>{['Récupération', 'Endurance', 'Tempo', 'Seuil', 'VO2max'].map((l, i) => <div key={l} className="jr-mrow"><span><i style={{ background: ZC[i] }} />Z{i + 1} · {l}</span><b>{Math.round(hrMax * (0.5 + 0.1 * i))}-{Math.round(hrMax * (0.6 + 0.1 * i))}</b><span className="muted">bpm</span></div>)}</MCard>
      </Modal>
      <Modal open={modal === 'te'} onClose={() => setModal(null)} title="Effets d'entraînement" icon="bolt" color="#FF8B2B">
        <MCard><span className="small" style={{ lineHeight: 1.5 }}>De 0 à 5. Sous 1 : pas d'effet ; 1 à 2 : léger ; 2 à 3 : entretien ; 3 à 4 : amélioration ; 4 à 5 : forte amélioration ; 5 : surcharge. L'effet aérobie vient du temps passé en endurance et tempo, l'effet anaérobie des efforts courts au-dessus du seuil.</span></MCard>
        <MCard><span className="small" style={{ lineHeight: 1.5 }}>Body Battery : énergie consommée pendant la séance. Perte hydrique : à compenser dans l'heure qui suit.</span></MCard>
      </Modal>
      <Modal open={modal === 'curves'} onClose={() => setModal(null)} title="Dans le temps" icon="wave" color="#F87171" wide head>
        <MCard><Curves ser={ser} hrMax={hrMax} tall /></MCard>
      </Modal>
      {fixB && (
        <Modal open onClose={() => setFixB(null)} title={`Corriger · ${nameOf(fixB.key)}`} icon="edit" color={col}>
          <FixSets b={fixB} plan={planKg.get(fixB.key)} onCancel={() => setFixB(null)} onSave={async (fx) => {
            const id = fixB.act.id
            const cur = (await loadCorrections(config)).data[String(id)] ?? {}
            const next = { ...cur }
            for (const x of fixB.sets) delete next[x.start]
            Object.assign(next, fx)
            await saveFixes(config, id, next)
            const r = await loadSets(config, id)
            setSets((m) => ({ ...m, [String(id)]: r }))
            setFixB(null)
          }} />
        </Modal>
      )}
      <Modal open={modal === 'laps'} onClose={() => setModal(null)} title="Tours" icon="list" color="#5EEAD4">
        <MCard><Splits laps={laps?.length ? laps : kmSplits(ser)} /></MCard>
      </Modal>
      <Modal open={modal === 'map'} onClose={() => setModal(null)} title="Parcours" icon="map" color="#5EEAD4" wide head>
        <MCard style={{ height: '70vh' }}>{det?.track?.length ? <TrackMap track={det.track} /> : null}</MCard>
      </Modal>
    </div>
  )
}

function SetRowView({ b, name, lib, date, planKg, onFix }: { b: Block; name: string; lib: Lib | null; date: string; planKg?: number; onFix: () => void }) {
  const tr = lib && b.key !== 'INCONNU' ? trend(b.key, b.sets, date, lib.hist) : null
  const reps = b.sets.reduce((t, x) => t + (x.reps ?? 0), 0)
  const v = volume(b.sets)
  const timed = b.sets.every((x) => !x.reps)
  const secs = Math.round(b.sets.reduce((t, x) => t + (x.durationS ?? 0), 0))
  const dist = b.sets.reduce((t, x) => t + (x.distanceM ?? 0), 0)
  const kgs = b.sets.map((x) => x.weightKg ?? 0).filter((x) => x > 0)
  const maxKg = kgs.length ? Math.max(...kgs) : 0
  const fixed = b.sets.some((x) => x.fixed)
  const sub = maxKg ? `${fmtKg(maxKg)} kg${timed ? ' · en temps' : ''}` : timed ? (planKg ? `en temps · ${fmtKg(planKg)} kg prévus` : 'en temps') : planKg ? `${fmtKg(planKg)} kg prévus · charge non relevée` : `${b.sets.length} séries · charge non relevée`
  const chip = (x: SetRow) => {
    const amt = x.reps ? String(x.reps) : x.distanceM ? `${x.distanceM} m` : `${Math.round(x.durationS ?? 0)} s`
    return x.weightKg ? `${amt}×${fmtKg(x.weightKg)}` : amt
  }
  return (
    <button className="ss-srow fixable" onClick={onFix} title="Corriger les séries (charge, reps, distance)">
      <span className="nm"><b>{name}</b><small>{sub}{fixed ? ' · corrigé' : ''}</small></span>
      <span className="chips">{b.sets.map((x, i) => <i key={i} className={x.fixed ? 'fx' : ''}>{chip(x)}</i>)}</span>
      <b className="tot">{timed ? (dist ? `${fmtNum(dist)} m` : `${Math.floor(secs / 60)}′${String(secs % 60).padStart(2, '0')}`) : reps || ''}{v ? <small> · {fmtNum(v)} kg</small> : null}</b>
      <span className="ev" style={{ color: tr ? TREND_C[tr.kind] : 'var(--muted)' }} title={tr?.detail}>{tr?.label ?? ''}<Ic n="edit" s={13} c="var(--muted)" /></span>
    </button>
  )
}

/** Saisie des charges, reps et distances que la montre n'a pas relevées. */
function FixSets({ b, plan, onSave, onCancel }: { b: Block; plan?: { kg: number | null; m: number | null }; onSave: (fx: Record<string, SetFix>) => Promise<void>; onCancel: () => void }) {
  const timed = b.sets.every((x) => !x.reps)
  const showM = timed || !!plan?.m || b.sets.some((x) => x.distanceM)
  const [rows, setRows] = useState(() => b.sets.map((x) => ({ start: x.start, dur: x.durationS, reps: x.reps != null ? String(x.reps) : '', kg: x.weightKg ? String(x.weightKg).replace('.', ',') : '', m: x.distanceM ? String(x.distanceM) : '' })))
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const num = (v: string) => { const n = parseFloat(v.replace(',', '.')); return Number.isFinite(n) && n > 0 ? n : null }
  const set = (i: number, k: 'reps' | 'kg' | 'm', v: string) => setRows(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)))
  const fillPlan = () => setRows(rows.map((r) => ({ ...r, kg: r.kg || (plan?.kg ? String(plan.kg).replace('.', ',') : ''), m: r.m || (plan?.m ? String(plan.m) : '') })))
  const fillDown = (k: 'kg' | 'm') => { const v = rows[0][k]; setRows(rows.map((r) => ({ ...r, [k]: v }))) }
  async function save() {
    const fx: Record<string, SetFix> = {}
    rows.forEach((r, i) => {
      const o = b.sets[i]
      const reps = num(r.reps), kg = num(r.kg), m = num(r.m)
      const changed = (!timed && (reps ?? null) !== (o.reps || null)) || (kg ?? null) !== (o.weightKg || null) || (showM && (m ?? null) !== (o.distanceM || null))
      if (changed || o.fixed) fx[o.start] = { ...(timed ? {} : { reps }), kg, ...(showM ? { m } : {}) }
    })
    setBusy(true); setErr(null)
    try { await onSave(fx) } catch (e) { setErr((e as Error).message); setBusy(false) }
  }
  return (
    <>
      <span className="small muted">La montre ne relève pas toujours la charge, surtout pour les séries arrêtées au bouton Lap. Corrige ici : la séance, le plan et ta bibliothèque en tiennent compte.</span>
      <div className="ss-fix">
        <div className="ss-fixr head"><span>Série</span>{!timed && <span>Reps</span>}<span>Charge (kg)</span>{showM && <span>Distance (m)</span>}</div>
        {rows.map((r, i) => (
          <div key={r.start} className="ss-fixr" style={{ animationDelay: `${i * 40}ms` }}>
            <span><b>{i + 1}</b><small>{r.dur ? `${Math.round(r.dur)} s` : ''}</small></span>
            {!timed && <input inputMode="numeric" aria-label={`Reps série ${i + 1}`} value={r.reps} onChange={(e) => set(i, 'reps', e.target.value)} />}
            <input inputMode="decimal" aria-label={`Charge série ${i + 1}`} placeholder={plan?.kg ? String(plan.kg).replace('.', ',') : '–'} value={r.kg} onChange={(e) => set(i, 'kg', e.target.value)} />
            {showM && <input inputMode="numeric" aria-label={`Distance série ${i + 1}`} placeholder={plan?.m ? String(plan.m) : '–'} value={r.m} onChange={(e) => set(i, 'm', e.target.value)} />}
          </div>
        ))}
      </div>
      <span className="small muted">Charge par haltère ou kettlebell, comme sur la montre.</span>
      <div className="bib-act">
        {(plan?.kg || plan?.m) && <button className="hf-btn" onClick={fillPlan}>Reprendre le prévu{plan.kg ? ` · ${fmtKg(plan.kg)} kg` : ''}{plan.m ? ` · ${plan.m} m` : ''}</button>}
        {rows.length > 1 && rows[0].kg && <button className="hf-btn" onClick={() => fillDown('kg')}>Même charge partout</button>}
        {rows.length > 1 && showM && rows[0].m && <button className="hf-btn" onClick={() => fillDown('m')}>Même distance partout</button>}
      </div>
      {err && <div className="notice err">{err}</div>}
      <div className="bib-act">
        <button className="hf-btn or" disabled={busy} onClick={save}>{busy ? 'Enregistrement…' : 'Enregistrer'}</button>
        <button className="hf-btn" onClick={onCancel}>Annuler</button>
      </div>
    </>
  )
}

function IRow({ i, c, l, v }: { i: 'battery' | 'drop' | 'bolt' | 'wave' | 'gauge'; c: string; l: string; v: string }) {
  return <div className="ss-irow"><span className="ico"><Ic n={i} s={14} c={c} /></span><span className="muted" style={{ flex: 1 }}>{l}</span><b>{v}</b></div>
}

function TeGauge({ v, l, m, c }: { v: number; l: string; m: string; c: string }) {
  const r = 44, C = Math.PI * r, pct = Math.min(1, v / 5)
  return (
    <div className="ss-te">
      <svg width="110" height="62" viewBox="0 0 110 62" aria-hidden="true"><path d="M11 56 A44 44 0 0 1 99 56" fill="none" stroke="var(--border)" strokeWidth="10" strokeLinecap="round" /><path d="M11 56 A44 44 0 0 1 99 56" fill="none" stroke={c} strokeWidth="10" strokeLinecap="round" strokeDasharray={`${C * pct} ${C}`} /></svg>
      <b>{dec(v)}</b><span className="l">{l}</span><span className="m">{m}</span>
    </div>
  )
}

const zoneOf = (h: number, mx: number) => { const p = h / mx; return p < 0.6 ? 0 : p < 0.7 ? 1 : p < 0.8 ? 2 : p < 0.9 ? 3 : 4 }

function HrChart(p: { t: number[]; hr: (number | null)[]; hrMax: number; marks: [number, number, string, string][]; h?: number }) {
  const [ref, { w }] = useSize<HTMLDivElement>()
  return <div ref={ref} style={{ width: '100%' }}>{w > 0 && <HrSvg {...p} W={w} />}</div>
}

function HrSvg({ t, hr, hrMax, marks, h = 280, W }: { t: number[]; hr: (number | null)[]; hrMax: number; marks: [number, number, string, string][]; h?: number; W: number }) {
  const T = t.at(-1) || 1
  const vals = hr.filter((x): x is number => !!x)
  if (!vals.length) return <span className="small muted">Pas de fréquence cardiaque enregistrée.</span>
  const lo = Math.min(60, Math.min(...vals) - 5), hi = Math.max(...vals) + 10
  const X = (s: number) => 40 + ((W - 50) * s) / T
  const Y = (v: number) => 8 + (h - 34) * (1 - (v - lo) / (hi - lo))
  return (
    <svg viewBox={`0 0 ${W} ${h}`} width={W} height={h} role="img" aria-label="Fréquence cardiaque pendant la séance" style={{ display: 'block' }}>
      {[0, 1, 2, 3, 4].map((i) => { const a = hrMax * (0.5 + 0.1 * i), b = hrMax * (0.6 + 0.1 * i); if (b < lo || a > hi) return null; const y1 = Y(Math.min(b, hi)), y2 = Y(Math.max(a, lo)); return <g key={i}><rect x={40} y={y1} width={W - 50} height={y2 - y1} fill={ZC[i]} opacity=".07" /><text x={34} y={(y1 + y2) / 2 + 4} textAnchor="end" fontSize="11" fontWeight="700" fill={ZC[i]}>Z{i + 1}</text></g> })}
      {marks.map(([a, b, l, c]) => <g key={l}><rect x={X(a)} y={8} width={Math.max(0, X(Math.min(b, T)) - X(a))} height={h - 34} fill={c} opacity=".06" /><path d={`M${X(a)} 8 V${h - 26}`} stroke={c} strokeWidth="1.5" strokeDasharray="4 4" opacity=".7" vectorEffect="non-scaling-stroke" /><text x={X(a) + 6} y={22} fontSize="12" fontWeight="600" fill={c}>{l}</text></g>)}
      {hr.map((v, i) => (i > 0 && v && hr[i - 1] ? <line key={i} x1={X(t[i - 1])} y1={Y(hr[i - 1]!)} x2={X(t[i])} y2={Y(v)} stroke={ZC[zoneOf(v, hrMax)]} strokeWidth="2.4" strokeLinecap="round" vectorEffect="non-scaling-stroke" /> : null))}
      {Array.from({ length: Math.floor(T / 300) + 1 }, (_, m) => <text key={m} x={X(m * 300)} y={h - 6} textAnchor="middle" fontSize="11" fill="var(--muted)">{m * 5}'</text>)}
    </svg>
  )
}

function smooth(v: (number | null)[], k = 4) {
  return v.map((_, i) => { const w = v.slice(Math.max(0, i - k), i + k + 1).filter((x): x is number => x != null); return w.length ? w.reduce((p, q) => p + q, 0) / w.length : null })
}

type TCP = { t: number[]; v: (number | null)[]; col: string; h?: number; inv?: boolean; fmt?: (x: number) => string; fill?: boolean }
function TimeChart(p: TCP) {
  const [ref, { w }] = useSize<HTMLDivElement>()
  return <div ref={ref} style={{ width: '100%' }}>{w > 0 && <TimeSvg {...p} W={w} />}</div>
}

function TimeSvg({ t, v, col, h = 120, inv, fmt = (x: number) => String(Math.round(x)), fill = true, W }: TCP & { W: number }) {
  const T = t.at(-1) || 1
  const pts = t.map((x, i) => [x, v[i]] as const).filter((p): p is readonly [number, number] => p[1] != null)
  if (pts.length < 2) return null
  let lo = Math.min(...pts.map((p) => p[1])), hi = Math.max(...pts.map((p) => p[1]))
  if (hi - lo < 1e-6) hi += 1
  const pad = (hi - lo) * 0.15
  const X = (s: number) => 40 + ((W - 50) * s) / T
  const Y = (x: number) => 6 + (h - 26) * (inv ? (x - lo + pad) / (hi - lo + 2 * pad) : 1 - (x - lo + pad) / (hi - lo + 2 * pad))
  const d = 'M' + pts.map(([x, y]) => `${X(x).toFixed(1)} ${Y(y).toFixed(1)}`).join(' L')
  return (
    <svg viewBox={`0 0 ${W} ${h}`} width={W} height={h} role="img" style={{ display: 'block' }}>
      {fill && <path d={`${d} L${X(pts.at(-1)![0])} ${h - 20} L${X(pts[0][0])} ${h - 20} Z`} fill={col} opacity=".14" />}
      <path d={d} fill="none" stroke={col} strokeWidth="2.2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      <text x={34} y={Y(hi) + 4} textAnchor="end" fontSize="11" fill="var(--muted)">{fmt(hi)}</text>
      <text x={34} y={Y(lo) + 4} textAnchor="end" fontSize="11" fill="var(--muted)">{fmt(lo)}</text>
      {Array.from({ length: Math.floor(T / 300) + 1 }, (_, m) => <text key={m} x={X(m * 300)} y={h - 4} textAnchor="middle" fontSize="11" fill="var(--muted)">{m * 5}'</text>)}
    </svg>
  )
}

function Curves({ ser, hrMax, tall }: { ser: Details['series']; hrMax: number; tall?: boolean }) {
  const t = (ser.t ?? []) as number[]
  if (!t.length) return <span className="small muted">Courbes pas encore synchronisées pour cette séance.</span>
  const spd = (ser.spd ?? []) as (number | null)[]
  const paceV = smooth(spd.map((v) => (v && v > 0.4 ? Math.min(25, 1000 / v / 60) : null)))
  const cads = ((ser.cad ?? []) as (number | null)[]).filter((c): c is number => !!c && c > 20).sort((p, q) => p - q)
  const cmax = cads.length ? cads[Math.floor(cads.length * 0.98)] : 220
  const h = tall ? 150 : 104
  const blocks: [string, string, (number | null)[], string, boolean?, ((x: number) => string)?][] = [
    ['Fréquence cardiaque', 'bpm', (ser.hr ?? []) as (number | null)[], '#F87171'],
    ['Allure', 'min/km', paceV, '#5EEAD4', true, (x) => `${Math.floor(x)}:${String(Math.round((x % 1) * 60)).padStart(2, '0')}`],
    ['Altitude', 'm', (ser.ele ?? []) as (number | null)[], '#A78BFA'],
    ['Cadence', 'pas/min', smooth(((ser.cad ?? []) as (number | null)[]).map((c) => (c && c > 20 ? Math.min(c, cmax) : null)), 2), '#FBBF24'],
    ['Puissance', 'W', (ser.pow ?? []) as (number | null)[], '#FB923C'],
    ['Respiration', 'resp/min', (ser.resp ?? []) as (number | null)[], '#5EEAD4'],
  ]
  void hrMax
  return <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minHeight: 0, overflowY: 'auto' }}>{blocks.filter((b) => b[2].some((x) => x)).map(([n, u, v, c, inv, f]) => <div key={n}><span className="small"><b>{n}</b> <span className="muted">· {u}</span></span><TimeChart t={t} v={v} col={c} h={h} inv={inv} fmt={f} fill={n !== 'Cadence'} /></div>)}</div>
}

function kmSplits(ser: Details['series']): Lap[] {
  const t = (ser.t ?? []) as number[], dist = (ser.dist ?? []) as (number | null)[], hr = (ser.hr ?? []) as (number | null)[]
  const out: Lap[] = []
  let s0 = 0
  for (let k = 1; k < dist.length; k++) {
    if ((dist[k] ?? 0) - (dist[s0] ?? 0) >= 1000 || k === dist.length - 1) {
      const dd = (dist[k] ?? 0) - (dist[s0] ?? 0), tt = t[k] - t[s0]
      const h = hr.slice(s0, k).filter((x): x is number => !!x)
      if (dd > 100) out.push({ durationS: tt, movingS: tt, distanceM: dd, avgHR: h.length ? Math.round(h.reduce((p, q) => p + q, 0) / h.length) : null, maxHR: h.length ? Math.max(...h) : null, paceS: tt / (dd / 1000), cadence: null, elevGainM: null, intensity: 'KM' })
      s0 = k
    }
  }
  return out
}

function Splits({ laps, max }: { laps: Lap[]; max?: number }) {
  if (!laps.length) return <span className="small muted">Pas de tours pour cette séance.</span>
  const shown = max ? laps.slice(0, max) : laps
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div className="ss-lap head"><span>#</span><span>Distance</span><span>Allure</span><span>FC</span></div>
      {shown.map((l, i) => <div key={i} className="ss-lap"><b>{i + 1}</b><span className="muted">{dec(l.distanceM / 1000, 2)} km</span><b>{l.paceS ? pace(l.paceS) : '–'}</b><span className="muted">{l.avgHR ?? '–'} bpm</span></div>)}
      {max && laps.length > max && <span className="small muted">+ {laps.length - max} tours</span>}
    </div>
  )
}

function TrackMap({ track }: { track: [number, number][] }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!ref.current || track.length < 2) return
    const light = document.documentElement.classList.contains('light')
    const map = L.map(ref.current, { zoomControl: true, attributionControl: true, scrollWheelZoom: false })
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '© OpenStreetMap', maxZoom: 19, className: light ? '' : 'osm-dark' }).addTo(map)
    L.polyline(track, { color: '#0F766E', weight: 9, opacity: 0.35 }).addTo(map)
    const line = L.polyline(track, { color: '#5EEAD4', weight: 4 }).addTo(map)
    L.circleMarker(track[0], { radius: 7, color: '#1C1C21', weight: 3, fillColor: '#4ADE80', fillOpacity: 1 }).addTo(map)
    L.circleMarker(track[track.length - 1], { radius: 7, color: '#1C1C21', weight: 3, fillColor: '#F87171', fillOpacity: 1 }).addTo(map)
    map.fitBounds(line.getBounds(), { padding: [24, 24] })
    const ro = new ResizeObserver(() => map.invalidateSize())
    ro.observe(ref.current)
    return () => { ro.disconnect(); map.remove() }
  }, [track])
  return <div ref={ref} className="ss-map" role="img" aria-label="Carte du parcours" />
}

