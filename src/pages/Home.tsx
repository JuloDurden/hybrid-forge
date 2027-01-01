import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { quickText, recoveryLabel, addDays, categorize, isoDay, mondayOf, parseDay, type Activity, type AppData, type Category } from '../lib/data'
import type { RepoConfig } from '../lib/github'
import { FormModal, QuickPodiums, QuickRows } from '../components/QuickForms'
import { combine, EMPTY_REPS, isOff, loadReps, loadWatchReps, REP_MOVES, mondayIso, quickTips, quickWeek, streak, targetOn, type Passage, type QuickTip, type RepsFile, type WatchReps } from '../lib/reps'
import { rated, sores } from '../lib/bobos'
import { AmrapLine } from '../components/Amrap'
import { FeelModal } from '../components/SessionFeel'
import { QuickTips, QuickWeekView } from '../components/QuickWeek'
import { doneFor, fmtDone, sessionImage, sessionParts } from '../lib/sessionModel'
import { usePlan, type PlanCtx } from '../lib/usePlan'
import type { Instance, Kind } from '../lib/plans'
import { WMOVES } from '../lib/wod'
import { FormTipCard, MixModal, PassChips } from '../components/QuickMix'
import { formTip } from '../lib/forms'
import { RepsCard } from '../components/RepsCard'
import { Roll, Dot, fmtMin, fmtNum, Gauge, Ic, Legend, MCard, Modal, MRow, NotchCard, RingG, shapePath, Stat, Title, useSize } from '../components/ui'

// ---------- Couleurs ----------
export const ACT: [string, string][] = [['Muscu', '#ED4F01'], ['WOD', '#F472B6'], ['Course', '#60A5FA'], ['Mobilité', '#A78BFA'], ['Marche · Willow', '#5EEAD4'], ['Quickies', 'var(--qck)']]
export const ACT_COL = Object.fromEntries(ACT) as Record<string, string>
export const CAT_ACT: Partial<Record<Category, string>> = { strength: 'Muscu', wod: 'WOD', run: 'Course', mobility: 'Mobilité', warmup: 'Mobilité', walk: 'Marche · Willow', quick: 'Quickies' }
export const KIND_ACT: Record<Kind, string> = { strength: 'Muscu', pull: 'Muscu', wod: 'WOD', run: 'Course', long: 'Course', mobility: 'Mobilité', rehab: 'Mobilité' }
const ACC = { sleep: '#93C5FD', forme: '#FF8B2B', pas: '#5EEAD4', stress: '#FBBF24', recup: '#C8F26A', energie: '#FB7185', seance: '#FF8B2B', act: '#F5F5F4' }
const STAGE = { awake: ['Éveil', '#F87171'], rem: ['Paradoxal', '#A78BFA'], light: ['Léger', '#60A5FA'], deep: ['Profond', '#4F46E5'] } as const
const scol = (v: number) => (v <= 25 ? '#60A5FA' : v <= 50 ? '#FDBA74' : v <= 75 ? '#FB923C' : '#EA580C')
const READY: Record<string, string> = { POOR: 'Faible', LOW: 'Basse', MODERATE: 'Modérée', HIGH: 'Bonne', PRIME: 'Excellente' }
const FEED: Record<string, string> = { BOOSTED_BY_NAPPING: 'aidée par la sieste', GOOD_SLEEP: 'bon sommeil', POOR_SLEEP: 'sommeil court', HIGH_STRESS: 'stress élevé', LOW_HRV: 'HRV basse' }
const hm = (s?: number | null) => { if (!s) return '–'; const m = Math.round(s / 60); return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` }
const PULL_IMG = 'https://cdn.jsdelivr.net/gh/yuhonas/free-exercise-db@main/exercises/Pullups/1.jpg'

type ModalKey = 'act' | 'sleep' | 'forme' | 'pas' | 'stress' | 'recup' | 'quick' | 'energie' | null

// ---------- Données de la semaine (temps d'exercice par type) ----------
function useWeek(data: AppData, ctx: PlanCtx, today: string) {
  return useMemo(() => {
    const mon = mondayOf(parseDay(today))
    const days = Array.from({ length: 7 }, (_, k) => isoDay(addDays(mon, k)))
    const done: Record<string, Record<string, number>> = {}
    for (const a of data.activities) {
      const d = a.start.slice(0, 10)
      if (!days.includes(d)) continue
      const t = CAT_ACT[categorize(a, data.profile?.activityRules)]
      if (!t || !a.durationS) continue
      done[d] = { ...(done[d] ?? {}), [t]: (done[d]?.[t] ?? 0) + a.durationS / 60 }
    }
    const plan: Record<string, [string, number][]> = {}
    for (const x of ctx.all) if (days.includes(x.date) && (x.status === 'planned' || x.status === 'today')) plan[x.date] = [...(plan[x.date] ?? []), [KIND_ACT[x.t.kind], x.min]]
    const total = Object.values(done).reduce((s, m) => s + Object.values(m).reduce((a, b) => a + b, 0), 0)
    const byType: Record<string, number> = {}
    for (const m of Object.values(done)) for (const [k, v] of Object.entries(m)) byType[k] = (byType[k] ?? 0) + v
    return { days, done, plan, total, byType }
  }, [data, ctx.all, today])
}

function WeekBars({ w, today, h = 200, scale = 1.5 }: { w: ReturnType<typeof useWeek>; today: string; h?: number; scale?: number }) {
  const max = Math.max(1, ...w.days.map((d) => Object.values(w.done[d] ?? {}).reduce((a, b) => a + b, 0) + (w.plan[d] ?? []).reduce((a, [, m]) => a + m, 0)))
  const k = Math.min(scale, (h - 10) / max)
  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
      {w.days.map((d, i) => {
        const done = Object.entries(w.done[d] ?? {})
        const tot = done.reduce((a, [, v]) => a + v, 0)
        return (
          <div key={d} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
            <div style={{ height: h, width: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', gap: 3 }}>
              {tot > 0 && <span style={{ fontSize: 11, color: 'var(--muted)', textAlign: 'center' }}>{Math.round(tot)}'</span>}
              {(w.plan[d] ?? []).map(([t, m], j) => <span key={'p' + j} style={{ height: m * k, borderRadius: 6, border: `2px dashed ${ACT_COL[t]}`, boxSizing: 'border-box', opacity: 0.7 }} />)}
              {done.map(([t, m], j) => <span key={t} className="hf-grow" style={{ height: Math.max(4, m * k), borderRadius: 6, background: ACT_COL[t], animationDelay: `${400 + i * 60 + j * 90}ms` }} />)}
              {!done.length && !(w.plan[d] ?? []).length && <span style={{ height: 6, borderRadius: 3, background: 'var(--surface-2)' }} />}
            </div>
            <span style={{ fontSize: 12, fontWeight: 600, ...(d === today ? { background: 'var(--text)', color: 'var(--bg)', padding: '2px 9px', borderRadius: 999 } : { color: 'var(--muted)' }) }}>{'LMMJVSD'[i]}</span>
          </div>
        )
      })}
    </div>
  )
}

/** Un anneau par quickie, chacun face à son objectif ; le total de la journée au centre. */
const QRING = ['#FFFFFF', '#FFD08A', '#4A1500']
function QuickRings({ list }: { list: { k: string; label: string; n: number; t: number }[] }) {
  // trois anneaux au plus : au-delà, les plus avancés
  const L = list.length > 3 ? [...list].sort((a, b) => b.n / b.t - a.n / a.t).slice(0, 3) : list, S = 156, sw = [16, 16, 15, 13][L.length]
  const [ref, { w, h }] = useSize<HTMLDivElement>(), size = Math.max(84, Math.min(h > 260 ? 230 : S, w || S, h || S))
  return (
    <>
      <div ref={ref} className="qk-ring"><div style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${S} ${S}`} role="img" aria-label={L.map((q) => `${q.label} ${q.n} sur ${q.t}`).join(', ')}>
          {L.map((q, i) => { const r = S / 2 - sw / 2 - 1 - i * (sw + 4), c = 2 * Math.PI * r; return <g key={q.k} fill="none" strokeWidth={sw}><circle cx={S / 2} cy={S / 2} r={r} stroke="rgba(60,16,0,.26)" />{q.n > 0 && <circle className="v" cx={S / 2} cy={S / 2} r={r} stroke={QRING[i]} strokeLinecap="round" strokeDasharray={`${c * Math.min(1, q.n / q.t)} ${c}`} transform={`rotate(-90 ${S / 2} ${S / 2})`} style={{ ['--c' as string]: c, animationDelay: `${0.15 + i * 0.14}s` }} />}</g> })}
        </svg>
        <span><b style={{ fontSize: ((L.length < 3 ? 30 : 25) * size) / S }}><Roll v={list.reduce((t, q) => t + q.n, 0)} /></b>{size > 110 && <small>reps</small>}</span>
      </div></div>
      <div className="qk-rows">{L.map((q, i) => <div key={q.k}><i style={{ background: QRING[i] }} /><span>{w > 0 && w < 200 ? q.label.split(' ')[0] : q.label}</span><b>{q.n}{!(w > 0 && w < 200 && q.n >= q.t) && <small> / {q.t}</small>}</b>{q.n > q.t && <u>+{q.n - q.t}</u>}{q.n >= q.t && !(w > 0 && w < 200 && q.n > q.t) && <Ic n="check" s={16} c="#fff" w={3} />}</div>)}</div>
    </>
  )
}

function Hypno({ lv, h, sw = 6 }: { lv: { s: string; e: string; l: keyof typeof STAGE; m: number }[]; h: number; sw?: number }) {
  const W = 300
  const rows: (keyof typeof STAGE)[] = ['awake', 'rem', 'light', 'deep']
  const ys = rows.map((_, k) => 8 + ((h - 16) * k) / (rows.length - 1))
  const tot = lv.reduce((a, x) => a + x.m, 0) || 1
  let x = 0, prev: number | null = null
  const parts: ReactNode[] = []
  lv.forEach((s, i) => {
    const y = ys[rows.indexOf(s.l)], x2 = x + (s.m / tot) * W
    if (prev != null) parts.push(<line key={'v' + i} x1={x} y1={prev} x2={x} y2={y} stroke="var(--muted)" strokeOpacity=".35" strokeWidth="2" />)
    parts.push(<line key={'h' + i} x1={x + 1} y1={y} x2={Math.max(x + 1, x2 - 1)} y2={y} stroke={STAGE[s.l][1]} strokeWidth={sw} strokeLinecap="round" />)
    prev = y; x = x2
  })
  return (
    <div style={{ display: 'flex', gap: 10 }}>
      <div style={{ position: 'relative', width: 62, height: h, flexShrink: 0 }}>{rows.map((r, k) => <span key={r} style={{ position: 'absolute', left: 0, top: ys[k] - 8, fontSize: 11, color: 'var(--muted)' }}>{STAGE[r][0]}</span>)}</div>
      <svg className="hf-fade" role="img" aria-label="Phases de la nuit" width="100%" height={h} viewBox={`0 0 ${W} ${h}`} preserveAspectRatio="none" style={{ flex: 1, minWidth: 0 }}>
        {ys.map((y) => <line key={y} x1="0" y1={y} x2={W} y2={y} stroke="var(--surface-2)" strokeWidth="1" />)}{parts}
      </svg>
    </div>
  )
}

function Bars({ vals, h, color, max, gap = 3 }: { vals: { v: number; c?: string }[]; h: number; color?: string; max?: number; gap?: number }) {
  const mx = max ?? Math.max(1, ...vals.map((x) => x.v))
  return (
    <div aria-hidden="true" style={{ display: 'flex', alignItems: 'flex-end', gap, height: h }}>
      {vals.map((x, k) => <span key={k} className="hf-grow" style={{ flex: 1, height: Math.max(3, (x.v / mx) * h), borderRadius: 3, background: x.c ?? color, animationDelay: `${300 + k * 20}ms` }} />)}
    </div>
  )
}

/** Stress sur la journée entière : 48 créneaux de 30 min, vides pour les heures à venir, pour que l'axe des heures tombe juste. */
function daySlots(pts: { t: string; v: number }[]): { v: number; c?: string }[] {
  const out: { v: number; c?: string }[] = Array.from({ length: 48 }, () => ({ v: 0, c: 'transparent' }))
  for (const x of pts) {
    const [h, m] = x.t.split(':').map(Number)
    const i = h * 2 + (m >= 30 ? 1 : 0)
    if (i >= 0 && i < 48) out[i] = { v: x.v, c: scol(x.v) }
  }
  return out
}

function HourAxis({ step = 6 }: { step?: number }) {
  const hours = Array.from({ length: 24 / step + 1 }, (_, k) => k * step)
  return (
    <div aria-hidden="true" className="small muted" style={{ position: 'relative', height: 16, fontSize: 11 }}>
      {hours.map((h) => (
        <span key={h} style={{ position: 'absolute', whiteSpace: 'nowrap', left: `${(h / 24) * 100}%`, transform: h === 0 ? 'none' : h === 24 ? 'translateX(-100%)' : 'translateX(-50%)' }}>{h} h</span>
      ))}
    </div>
  )
}

/** Dernière fois qu'un mouvement a été fait dans le plan (séries Garmin des séances faites). */
export function useLastTime(ctx: PlanCtx, before: string) {
  return (key: string) => {
    for (const x of [...ctx.all].reverse()) {
      if (x.date >= before || !x.activity) continue
      const sets = ctx.setsOf[String(x.activity.id)]
      if (!sets) continue
      const d = doneFor(key, sets)
      if (d) return { txt: fmtDone(key, d, x.t.wod?.format) ?? '', date: parseDay(x.date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'numeric' }), inst: x }
    }
    return null
  }
}

// ---------- Page ----------
export function Home({ config, data }: { config: RepoConfig; data: AppData }) {
  const ctx = usePlan(config, data)
  const today = ctx.today
  const hd = data.health[today] ?? {}
  const intra = data.intraday?.date === today ? data.intraday : {}
  const [modal, setModal] = useState<ModalKey>(null)
  const close = () => setModal(null)
  const [bil, setBil] = useState(false)
  const week = useWeek(data, ctx, today)

  // quickies (montre + séances + saisies)
  const [reps, setReps] = useState<RepsFile>(EMPTY_REPS)
  const [watch, setWatch] = useState<Record<string, Record<string, number>>>({})
  useEffect(() => { loadReps(config).then((r) => { const f = { ...EMPTY_REPS, ...r.data }; setReps(f); return loadWatchReps(config, data, isoDay(addDays(new Date(), -30)), f).then(setWatch) }).catch(() => {}) }, [config, data])
  const both = combine(reps, watch)
  const qMoves = [...new Set([...(reps.watchMoves ?? []), ...Object.keys(both.log[today] ?? {})])].filter((k) => k !== 'autres')
  const qToday = qMoves.map((k) => ({ k, label: REP_MOVES.find((m) => m.id === k)?.label ?? k, t: targetOn(reps, today, k), n: both.log[today]?.[k] ?? 0, s: (watch as { session?: Record<string, Record<string, number>> }).session?.[today]?.[k] ?? 0 }))
  const qStreak = streak(both, new Date())
  const offToday = isOff(reps, today)
  // l'effort noté a-t-il monté cette semaine ? (ou une vraie douleur)
  const harder = useMemo(() => {
    const cut = isoDay(addDays(parseDay(today), -7)), old = isoDay(addDays(parseDay(today), -14)), R = rated(ctx.all, ctx.feel), avg = (l: typeof R) => (l.length ? l.reduce((s, r) => s + r.rpe, 0) / l.length : 5), now = R.filter((r) => r.x.date > cut), was = R.filter((r) => r.x.date > old && r.x.date <= cut)
    return avg(now) > avg(was) + 0.5 || sores(ctx.all, ctx.feel, today).some((h) => /épaule|coude|poignet|genou|lombaire/.test(h.z))
  }, [ctx.all, ctx.feel, today])
  const qTips = Object.keys(watch).length ? quickTips(both, today, ctx.view.pain) : [], qAsk = qTips.some((t) => t.to !== t.from)

  // séance du jour, et la dernière fois
  const inst = ctx.all.find((x) => x.date === today && !x.rehab) ?? ctx.all.find((x) => x.date === today)
  const next = ctx.all.find((x) => x.date > today && !x.rehab)
  const parts = useMemo(() => (inst ? sessionParts(inst.t, inst.ov?.mobility) : []), [inst])
  const lastOf = useLastTime(ctx, today)
  const main = parts.find((p) => p.key === 'main')
  const walksToday = Math.round(data.activities.filter((a) => a.start.startsWith(today) && categorize(a, data.profile?.activityRules) === 'walk').reduce((s, a) => s + (a.durationS ?? 0), 0) / 60)
  const prop = ctx.props[0]

  // ---------- Disposition : maquette 1800 × 912 mise à l'échelle de l'écran ----------
  const [ref, { w: W }] = useSize<HTMLDivElement>()
  const wide = W >= 1300
  const H = wide ? Math.max(760, Math.round(window.innerHeight - 170)) : 0
  const sx = W / 1800, sy = wide ? H / 912 : 0.6
  const R = (x: number, y: number, w: number, h: number) => ({ position: 'absolute' as const, left: x * sx, top: y * sy, width: w * sx - 0.5, height: h * sy })
  const heroPath = useMemo(() => wide ? shapePath([[344 * sx + 14 * (sx - 1), 0], [718 * sx, 0], [718 * sx, 912 * sy], [0, 912 * sy], [0, 610 * sy], [344 * sx + 14 * (sx - 1), 610 * sy]]) : '', [wide, sx, sy])

  const hrvLow = hd.hrv != null && hd.hrvBaseLow != null && hd.hrv < hd.hrvBaseLow
  const stressPts = daySlots(intra.stress ?? [])
  const nowH = new Date().getHours()
  const stepsPts = (intra.steps ?? []).filter((x) => x.h <= nowH).map((x) => ({ v: x.n }))
  const weekInt = week.days.reduce((s, d) => s + (data.health[d]?.intensityMin ?? 0), 0)
  const lv = intra.sleep?.levels ?? []

  const cards: Record<string, ReactNode> = {
    act: (
      <NotchCard notch="br" knob={{ label: 'Activités de la semaine', color: 'var(--text)', fg: 'var(--bg)', onClick: () => setModal('act') }} inner={{ padding: '20px 22px', display: 'flex', flexDirection: 'column', gap: 14 }}>
        <Title icon="bolt" color="var(--or2)">Activités</Title>
        <span style={{ fontSize: 46, fontWeight: 600, lineHeight: 1 }}><Roll v={fmtMin(week.total)} /><span style={{ fontSize: 15, fontWeight: 400, color: 'var(--muted)' }}> cette semaine</span></span>
        {ctx.plan && ctx.cal && <div style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13 }}><span style={{ padding: '5px 11px', borderRadius: 999, background: 'var(--surface-2)' }}>{ctx.plan.name.split(':')[0]} · S{ctx.cal.cur + 1} / {ctx.cal.weeks.length}</span><span style={{ color: 'var(--muted)' }}>{ctx.cal.weeks[ctx.cal.cur].inst.filter((x) => x.activity).length} / {ctx.cal.weeks[ctx.cal.cur].inst.length} séances</span></div>}
        <div style={{ flex: 1, display: 'flex', alignItems: 'flex-end' }}><div style={{ width: '100%' }}><WeekBars w={week} today={today} h={wide ? Math.max(80, 200 * sy) : W > 900 ? 190 : 84} /></div></div>
        <div style={{ marginRight: 50 }}><Legend items={ACT.filter(([a]) => week.byType[a] || Object.values(week.plan).some((p) => p.some(([t]) => t === a)))} /></div>
      </NotchCard>
    ),
    sleep: (
      <NotchCard notch="tr" knob={{ label: 'Détail du sommeil', color: ACC.sleep, onClick: () => setModal('sleep') }} inner={{ padding: '22px 22px 24px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 12 }}>
        <Title icon="moon" color={ACC.sleep}>Sommeil · cette nuit</Title>
        {lv.length ? <Hypno lv={lv} h={Math.max(90, 150 * (sy || 1))} /> : <span className="muted small">Phases de la nuit à la prochaine synchro.</span>}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', paddingTop: 6, borderTop: '1px solid var(--surface-2)' }}>
          <span style={{ display: 'flex', flexDirection: 'column' }}><span style={{ fontSize: 34, fontWeight: 600, lineHeight: 1.1 }}><Roll v={hd.sleepScore ?? '–'} /></span><span className="small muted">score</span></span>
          <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}><span style={{ fontSize: 34, fontWeight: 600, lineHeight: 1.1 }}><Roll v={hm(hd.sleepS)} /></span><span className="small muted">profond {Math.round((hd.deepS ?? 0) / 60)} · paradoxal {Math.round((hd.remS ?? 0) / 60)} min</span></span>
        </div>
      </NotchCard>
    ),
    forme: (
      <NotchCard notch="tr" knob={{ label: `Pourquoi ${hd.readiness ?? ''} ?`, color: ACC.forme, onClick: () => setModal('forme') }} inner={{ padding: 20, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
        <Title icon="heart" color="var(--or2)">Forme</Title>
        <Gauge value={hd.readiness ?? '–'} pct={(hd.readiness ?? 0) / 100} label="sur 100" size={Math.min(180, 170 * (sy || 1) + 10)} />
        <span style={{ textAlign: 'center', fontSize: 14, color: 'var(--muted)' }}>{READY[hd.readinessLevel ?? ''] ?? '–'}{hd.readinessFeedback && FEED[hd.readinessFeedback] ? ` · ${FEED[hd.readinessFeedback]}` : ''}</span>
      </NotchCard>
    ),
    pas: (
      <NotchCard notch="tr" knob={{ label: 'Détail des pas', color: ACC.pas, onClick: () => setModal('pas') }} inner={{ padding: 20, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 10 }}>
        <Title icon="step" color={ACC.pas}>Pas</Title>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}><span style={{ fontSize: 38, fontWeight: 600, lineHeight: 1 }}><Roll v={fmtNum(hd.steps)} /></span><span className="small muted">/ {fmtNum(hd.stepsGoal)}</span></div>
        <Bars vals={stepsPts} h={Math.max(40, 70 * (sy || 1))} color={ACC.pas} />
        <div className="small muted" style={{ display: 'flex', justifyContent: 'space-between' }}><span>0 h</span><span>{nowH} h</span></div>
      </NotchCard>
    ),
    quick: (
      <NotchCard notch="br" bg="var(--grad)" className="ondark" knob={{ label: 'Détail des quickies', color: '#FFFFFF', fg: '#ED4F01', onClick: () => setModal('quick') }} inner={{ padding: '22px 20px 24px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 14, color: '#F9F9F9' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><Ic n="bolt" s={18} c="#fff" /><strong style={{ fontSize: 16, flex: 1 }}>Quickies</strong>{qAsk ? <button onClick={() => setModal('quick')} style={{ border: 0, cursor: 'pointer', fontSize: 12, fontWeight: 600, padding: '6px 10px', borderRadius: 999, background: '#fff', color: '#B33A00' }}>Suggestion</button> : qStreak > 0 && <span style={{ fontSize: 12, padding: '4px 10px', borderRadius: 999, background: 'rgba(0,0,0,0.22)' }}>série {qStreak} j</span>}</div>
        {offToday && !qToday.some((q) => q.n) ? <span style={{ fontSize: 15 }}>Jour off : récupération, ta série continue.</span> : (
          <QuickRings list={qToday} />
        )}
      </NotchCard>
    ),
    stress: (
      <NotchCard notch="tr" knob={{ label: 'Détail du stress', color: ACC.stress, onClick: () => setModal('stress') }} inner={{ padding: 20, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 10 }}>
        <Title icon="wave" color={ACC.stress}>Stress</Title>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}><span style={{ fontSize: 38, fontWeight: 600, lineHeight: 1 }}><Roll v={hd.stressAvg ?? '–'} /></span><span className="small muted">moyen du jour</span></div>
        <div><Bars vals={stressPts} h={Math.max(44, 80 * (sy || 1))} max={80} gap={1} /><HourAxis /></div>
        <Legend items={[['Repos', '#60A5FA'], ['Faible', '#FDBA74'], ['Moyen', '#FB923C'], ['Élevé', '#EA580C']]} />
      </NotchCard>
    ),
    recup: (
      <NotchCard notch="tr" knob={{ label: 'Détail récupération', color: ACC.recup, onClick: () => setModal('recup') }} inner={{ padding: '20px 20px 22px', display: 'flex', flexDirection: 'column', gap: 10 }}>
        <Title icon="sync" color="var(--lime)">Récupération</Title>
        <div style={{ flex: 1, display: 'flex', gap: 8 }}><Stat l="Body Battery" v={hd.bbNow ?? '–'} u={hd.bbChange != null ? `+${hd.bbChange} la nuit` : ''} c="var(--lime)" /><Stat l="FC repos" v={hd.rhr ?? '–'} u="bpm" /></div>
        <div style={{ flex: 1, display: 'flex', gap: 8 }}><Stat l="HRV nuit" v={hd.hrv ?? '–'} u={hrvLow ? 'ms · bas' : 'ms'} c={hrvLow ? 'var(--or2)' : undefined} /><Stat l="Récup." v={recoveryLabel(hd)} u="restante" /></div>
      </NotchCard>
    ),
    table: (
      <NotchCard notch="tr" knob={{ label: 'Voir toute la séance', color: ACC.seance, href: '#jour' }} inner={{ padding: '18px 22px', display: 'flex', flexDirection: 'column', gap: 8, overflow: 'hidden' }}>
        <Title icon="chart" color="var(--or2)">{inst ? 'Ta séance face à la dernière fois' : 'Pas de séance du plan aujourd’hui'}</Title>
        {inst && main ? (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: '1.7fr 1.2fr 1.2fr 64px', gap: 8, padding: '0 14px' }} className="hf-lab"><span>Mouvement</span><span>Prévu</span><span>Dernière fois</span><span>Le</span></div>
            {main.items.map((it, i) => {
              const l = it.key ? lastOf(it.key) : null
              return (
                <div key={it.id} className="hf-rise" style={{ display: 'grid', gridTemplateColumns: '1.7fr 1.2fr 1.2fr 64px', gap: 8, alignItems: 'center', padding: '6px 14px', borderRadius: 12, background: i % 2 ? 'transparent' : 'var(--surface-2)', fontSize: 14, animationDelay: `${500 + i * 70}ms` }}>
                  <span style={{ fontWeight: 600 }}>{it.name}</span><span className="muted">{it.dose}{it.load ? ` · ${it.load}` : ''}</span><span style={{ fontWeight: 600, color: l ? 'var(--text)' : 'var(--muted)' }}>{l?.txt ?? 'nouveau'}</span><span className="small muted">{l?.date ?? ''}</span>
                </div>
              )
            })}
          </>
        ) : <span className="muted">{next ? `Prochaine : « ${next.t.title} », ${parseDay(next.date).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric' })}.` : 'Aucune séance prévue.'}</span>}
      </NotchCard>
    ),
    energie: (
      <NotchCard notch="tr" knob={{ label: "Détail de l'énergie", color: ACC.energie, onClick: () => setModal('energie') }} inner={{ padding: '20px 20px 22px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 12 }}>
        <Title icon="flame" color={ACC.energie}>Énergie</Title>
        <div style={{ display: 'flex', justifyContent: 'center' }}><RingG pct={(hd.activeKcal ?? 0) / 750} size={Math.max(80, 116 * (sy || 1))} color={ACC.energie} label={`Calories actives ${hd.activeKcal ?? 0}`}><span style={{ fontSize: 26, fontWeight: 600, lineHeight: 1 }}>{fmtNum(hd.activeKcal)}</span><span className="small muted">kcal actives</span></RingG></div>
        <div style={{ display: 'flex', gap: 8 }}><Stat l="Minutes intensives" v={hd.intensityMin ?? '–'} u="auj." /><Stat l="Total brûlé" v={fmtNum(hd.totalKcal)} u="kcal" /></div>
      </NotchCard>
    ),
  }

  const mainImg = inst ? sessionImage(inst.t, parts) : PULL_IMG
  const heroInner = (
    <>
      <img src={mainImg} alt="" style={{ objectPosition: wide ? '21% 0%' : '50% 30%' }} />
      <span aria-hidden="true" style={{ position: 'absolute', inset: 0, background: 'linear-gradient(200deg, rgba(255,138,42,0.25), rgba(237,79,1,0.9) 65%)', mixBlendMode: 'multiply' }} />
      <span aria-hidden="true" style={{ position: 'absolute', inset: 0, background: 'linear-gradient(0deg, rgba(15,15,17,0.88), transparent 42%)' }} />
    </>
  )
  const heroText = (
    <>
      <span style={{ fontSize: 13, color: 'rgba(255,255,255,0.85)' }}>{inst ? `Séance du jour · S${inst.seq + 1} · ${inst.min} min` : 'Repos du plan aujourd’hui'}</span>
      <h2 style={{ margin: 0, fontSize: wide ? Math.round(50 * Math.min(sx, sy)) : 38, fontWeight: 600, lineHeight: 1, letterSpacing: -1.5 }}>{inst ? (inst.ov?.mobility ? 'Mobilité sciatique' : inst.t.title) : next ? `Prochaine : ${next.t.title}` : 'Profite'}</h2>
      {inst && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{parts.map((p) => <span key={p.key} className="pill" style={{ fontSize: 13 }}>{p.title} · {p.items.length}</span>)}</div>}
    </>
  )
  const glass = inst && (
    <>
      {prop && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '12px 14px', borderRadius: 14, background: 'rgba(237,79,1,0.28)', fontSize: 14 }}>
          <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}><Ic n="spark" s={16} c="#FF8A2A" /><b>{prop.title}</b></span>
          <span>{prop.change}</span>
          <div style={{ display: 'flex', gap: 8 }}><button className="hf-btn light" onClick={() => ctx.decide(prop, true)}>Valider</button><button className="hf-btn ghost" onClick={() => ctx.decide(prop, false)}>Ignorer</button></div>
        </div>
      )}
      {inst.note && !prop && <div style={{ display: 'flex', gap: 8, fontSize: 13, padding: '10px 12px', borderRadius: 14, background: 'rgba(255,255,255,0.1)' }}><Ic n="spark" s={15} c="#FF8A2A" />{inst.note}</div>}
      {inst.activity && <AmrapLine glass config={config} x={inst} saved={ctx.feelOf(inst)?.score} />}
      {inst.activity && <button className="hf-btn ghost" onClick={() => setBil(true)}><Ic n="edit" s={16} c="#fff" />{ctx.feelOf(inst)?.rpe ? `Bilan ${ctx.feelOf(inst)!.rpe}/10` : 'Faire le bilan'}</button>}
      {inst.activity && (inst.status === 'ok' || inst.status === 'warn')
        ? <a className="hf-go done" href={`#seances/${inst.activity.id}`}><Ic n="chart" s={18} c="#fff" />Voir les stats de la séance</a>
        : <a className="hf-go" href="#jour"><Ic n="play" s={18} c="#fff" />Commencer la séance</a>}
    </>
  )

  return (
    <>
      <div className="hf-head"><h1 className="hf-rise">Bonjour {data.profile?.athlete.firstName ?? 'Julien'}</h1><span className="sub">{new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}</span>{ctx.msg && <span className={`small ${ctx.msg.err ? 'bad' : 'muted'}`}>{ctx.msg.t}</span>}</div>
      <div ref={ref} className="home" style={{ height: wide ? H : undefined }}>
        {wide ? (
          <>
            <div style={R(0, 0, 360, 520)}>{cards.act}</div>
            <div style={R(0, 534, 360, 378)}>{cards.sleep}</div>
            <div style={R(374, 0, 300, 276)}>{cards.forme}</div>
            <div style={R(374, 290, 300, 240)}>{cards.pas}</div>
            <div style={R(374, 544, 300, 368)}>{cards.quick}</div>
            <div style={R(688, 0, 380, 276)}>{cards.stress}</div>
            <div style={R(1082, 0, 330, 276)}>{cards.recup}</div>
            <div style={R(688, 290, 724, 306)}>{cards.table}</div>
            <div style={R(688, 610, 380, 302)}>{cards.energie}</div>
            <section className="home-hero" aria-label="Séance du jour" style={{ ...R(1082, 0, 718, 912), clipPath: `path('${heroPath}')` }}>
              {heroInner}
              <div style={{ position: 'absolute', left: 358 * sx + 4, top: 18, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {inst && <span className="pill"><Ic n="watch" s={13} c="#fff" />sur la 965</span>}
                {walksToday > 0 && <span className="pill"><Ic n="paw" s={13} c="#5EEAD4" />{walksToday} min avec Willow</span>}
              </div>
              {glass && <div className="glass" style={{ left: 358 * sx + 2, right: 16, bottom: 16 }}>{glass}</div>}
              <div className="hf-rise" style={{ position: 'absolute', left: 26, width: 344 * sx - 36, top: 610 * sy, bottom: 0, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 10, animationDelay: '500ms' }}>{heroText}</div>
            </section>
          </>
        ) : (
          <div className="home-stack">
            <section className="home-hero" aria-label="Séance du jour">{heroInner}<div style={{ position: 'absolute', left: 24, right: 24, bottom: 20, display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'flex-end' }}><div style={{ flex: '1 1 300px', display: 'flex', flexDirection: 'column', gap: 10 }}>{heroText}</div>{glass && <div className="glass" style={{ position: 'relative', flex: '0 1 340px' }}>{glass}</div>}</div></section>
            {Object.entries(cards).map(([k, c]) => <div key={k} className={`c-${k}`}>{c}</div>)}
          </div>
        )}
      </div>
      {inst && <FeelModal config={config} acts={inst.activity ? [inst.activity] : []} open={bil} onClose={() => setBil(false)} title={inst.t.title} min={inst.activity?.durationS ? Math.round(inst.activity.durationS / 60) : null} value={ctx.feelOf(inst)} x={inst} onSave={(f) => ctx.rate(inst, f)} />}
      <HomeModals config={config} modal={modal} close={close} data={data} today={today} week={week} qToday={qToday} qStreak={qStreak} passes={(watch as WatchReps).passes ?? []} harder={harder} reps={reps} both={both} tips={qTips} onReps={setReps} weekInt={weekInt} inst={inst} walksToday={walksToday} />
    </>
  )
}

function HomeModals({ passes, harder, config, modal, close, data, today, week, qToday, qStreak, both, tips, onReps, weekInt, inst, walksToday }: {
  passes: Passage[]; harder: boolean; tips: QuickTip[]; onReps: (f: RepsFile) => void
  config: RepoConfig; modal: ModalKey; close: () => void; data: AppData; today: string; week: ReturnType<typeof useWeek>; qToday: { k: string; label: string; n: number; s: number; t: number }[]; qStreak: number; reps: RepsFile; both: RepsFile; weekInt: number; inst?: Instance; walksToday: number
}) {
  const [form, setForm] = useState<string | null>(null), [mix, setMix] = useState<Passage | null>(null), ftip = modal === 'quick' ? formTip(both, passes, qToday.map((q) => q.k), today, harder) : null
  const hd = data.health[today] ?? {}
  const intra = data.intraday?.date === today ? data.intraday : {}
  const lv = intra.sleep?.levels ?? []
  const stageMin = (l: string) => lv.filter((x) => x.l === l).reduce((a, x) => a + x.m, 0)
  const tot = lv.reduce((a, x) => a + x.m, 0) || 1
  const nowH = new Date().getHours()
  const peak = (intra.stress ?? []).reduce<{ t: string; v: number } | null>((m, x) => (!m || x.v > m.v ? x : m), null)
  const qActs = data.activities.filter((a) => a.start.startsWith(today) && categorize(a, data.profile?.activityRules) === 'quick')
  const walkAct = (a: Activity) => categorize(a, data.profile?.activityRules) === 'walk'
  return (
    <>
      <Modal open={modal === 'act'} onClose={close} title="Activités" icon="bolt" color={ACC.act}>
        <MCard><div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}><span style={{ fontSize: 15, fontWeight: 600 }}>Cette semaine</span><span className="pill">{fmtMin(week.total)}</span></div><WeekBars w={week} today={today} h={220} scale={1.7} /><Legend items={ACT} /></MCard>
        <MCard><span className="hf-lab">Temps par activité</span>{ACT.map(([a, c]) => <MRow key={a} a={<><Dot c={c} />{a}</>} b={week.byType[a] ? fmtMin(week.byType[a]) : '–'} />)}</MCard>
        <MCard><span className="hf-lab">Aujourd'hui</span>
          {data.activities.filter((a) => a.start.startsWith(today) && categorize(a, data.profile?.activityRules) !== 'quick').map((a) => <MRow key={a.id} a={<><Ic n={walkAct(a) ? 'paw' : 'bolt'} s={15} c={walkAct(a) ? '#5EEAD4' : '#ED4F01'} />{walkAct(a) ? 'Marche avec Willow' : a.name}</>} b={fmtMin((a.durationS ?? 0) / 60)} />)}
          {qActs.length > 0 && <MRow a={<><Ic n="bolt" s={15} c="var(--qck)" />Quickies</>} b={fmtMin(qActs.reduce((t, a) => t + (a.durationS ?? 0), 0) / 60)} n={quickText(qActs)} />}
          {inst && !inst.activity && <MRow a={<><Ic n="bolt" s={15} c="#ED4F01" />{inst.t.title}</>} b="prévue" c="var(--muted)" n={`${inst.min} min`} />}
        </MCard>
      </Modal>
      <Modal open={modal === 'sleep'} onClose={close} title="Sommeil" icon="moon" color={ACC.sleep}>
        <MCard>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}><span style={{ display: 'flex', flexDirection: 'column' }}><span style={{ fontSize: 44, fontWeight: 600, lineHeight: 1 }}>{hd.sleepScore ?? '–'}</span><span className="small muted">score</span></span><span style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}><span style={{ fontSize: 30, fontWeight: 600, lineHeight: 1 }}>{hm(hd.sleepS)}</span><span className="small muted">{intra.sleep?.start ?? '–'} → {intra.sleep?.end ?? '–'}</span></span></div>
          {lv.length > 0 && <Hypno lv={lv} h={150} sw={7} />}
        </MCard>
        <MCard><span className="hf-lab">Phases</span>
          {(['deep', 'rem', 'light', 'awake'] as const).map((l) => { const m = stageMin(l); return (
            <div key={l} style={{ display: 'flex', flexDirection: 'column', gap: 6, paddingTop: 6 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14 }}><span>{STAGE[l][0]}</span><span style={{ fontWeight: 600 }}>{fmtMin(m)}<span className="muted" style={{ fontWeight: 400 }}> · {Math.round((m / tot) * 100)} %</span></span></div>
              <div style={{ height: 8, borderRadius: 4, background: 'var(--surface-2)' }}><span className="hf-growx" style={{ display: 'block', height: '100%', width: `${(m / tot) * 100}%`, borderRadius: 4, background: STAGE[l][1] }} /></div>
            </div>) })}
        </MCard>
        <MCard><span className="hf-lab">Pendant la nuit</span><MRow a="FC au repos" b={`${hd.rhr ?? '–'} bpm`} /><MRow a="HRV" b={`${hd.hrv ?? '–'} ms`} c={hd.hrv != null && hd.hrvBaseLow != null && hd.hrv < hd.hrvBaseLow ? 'var(--or2)' : undefined} n={hd.hrvBaseLow ? `zone ${hd.hrvBaseLow}-${hd.hrvBaseHigh}` : undefined} /><MRow a="Body Battery" b={hd.bbChange != null ? `+${hd.bbChange}` : '–'} c="var(--lime)" /></MCard>
      </Modal>
      <Modal open={modal === 'forme'} onClose={close} title="Forme du jour" icon="heart" color={ACC.forme}>
        <MCard><div style={{ display: 'flex', alignItems: 'center', gap: 16 }}><Gauge value={hd.readiness ?? '–'} pct={(hd.readiness ?? 0) / 100} label="sur 100" size={150} /><div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}><span style={{ fontSize: 20, fontWeight: 600 }}>{READY[hd.readinessLevel ?? ''] ?? '–'}</span><span className="small muted">Score Training Readiness de la 965{hd.readinessFeedback && FEED[hd.readinessFeedback] ? `, ${FEED[hd.readinessFeedback]}` : ''}.</span></div></div></MCard>
        <MCard><span className="hf-lab">Ce qui fait le score</span>
          <MRow a="Sommeil" b={hd.sleepScore ?? '–'} n={hm(hd.sleepS)} />
          <MRow a="HRV" b={`${hd.hrv ?? '–'} ms`} c={hd.hrvStatus === 'LOW' ? 'var(--or2)' : undefined} n={hd.hrvStatus === 'LOW' ? 'sous la zone' : hd.hrvStatus === 'BALANCED' ? 'dans la zone' : undefined} />
          <MRow a="Charge aiguë" b={hd.acuteLoad ?? '–'} />
          <MRow a="Récupération restante" b={recoveryLabel(hd)} />
          <MRow a="Stress de la journée" b={hd.stressAvg ?? '–'} />
        </MCard>
      </Modal>
      <Modal open={modal === 'pas'} onClose={close} title="Pas" icon="step" color={ACC.pas}>
        <MCard><div style={{ display: 'flex', alignItems: 'center', gap: 16 }}><RingG pct={(hd.steps ?? 0) / (hd.stepsGoal || 8000)} size={120} color={ACC.pas} label="Pas du jour"><span style={{ fontSize: 20, fontWeight: 600 }}>{Math.round(((hd.steps ?? 0) / (hd.stepsGoal || 8000)) * 100)} %</span></RingG><div style={{ display: 'flex', flexDirection: 'column' }}><span style={{ fontSize: 36, fontWeight: 600, lineHeight: 1 }}>{fmtNum(hd.steps)}</span><span className="small muted">sur {fmtNum(hd.stepsGoal)} pas</span></div></div>
          <Bars vals={(intra.steps ?? []).filter((x) => x.h <= nowH).map((x) => ({ v: x.n }))} h={110} color={ACC.pas} /><div className="small muted" style={{ display: 'flex', justifyContent: 'space-between' }}><span>0 h</span><span>{nowH} h</span></div></MCard>
        <MCard><span className="hf-lab">Aujourd'hui</span><MRow a="Distance" b={hd.distanceM != null ? `${(hd.distanceM / 1000).toFixed(1).replace('.', ',')} km` : '–'} /><MRow a="Étages montés" b={hd.floors ?? '–'} /><MRow a="Marche avec Willow" b={walksToday ? fmtMin(walksToday) : '–'} c="#5EEAD4" /><MRow a="Temps assis" b={hd.sedentaryS ? hm(hd.sedentaryS) : '–'} c="var(--muted)" /></MCard>
      </Modal>
      <Modal open={modal === 'stress'} onClose={close} title="Stress" icon="wave" color={ACC.stress}>
        <MCard><div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}><span style={{ fontSize: 44, fontWeight: 600, lineHeight: 1 }}>{hd.stressAvg ?? '–'}</span><span className="muted">moyenne du jour</span></div><div><Bars vals={daySlots(intra.stress ?? [])} h={140} max={90} gap={1} /><HourAxis step={3} /></div></MCard>
        <MCard><span className="hf-lab">Répartition</span>{([['Repos', hd.stressRestS, '#60A5FA'], ['Faible', hd.stressLowS, '#FDBA74'], ['Moyen', hd.stressMedS, '#FB923C'], ['Élevé', hd.stressHighS, '#EA580C']] as [string, number | null | undefined, string][]).map(([a, s, c]) => <MRow key={a} a={<><Dot c={c} />{a}</>} b={s != null ? hm(s) : '–'} />)}</MCard>
        {peak && <MCard><span className="hf-lab">Pic</span><MRow a="Plus haut" b={hd.stressMax ?? peak.v} c="#FB923C" n={`vers ${peak.t}`} /></MCard>}
      </Modal>
      <Modal open={modal === 'recup'} onClose={close} title="Récupération" icon="sync" color={ACC.recup}>
        <MCard><div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}><Stat l="Body Battery" v={hd.bbNow ?? '–'} u="maintenant" c="var(--lime)" /><Stat l="Cette nuit" v={hd.bbChange != null ? `+${hd.bbChange}` : '–'} c="var(--lime)" /><Stat l="FC repos" v={hd.rhr ?? '–'} u="bpm" /><Stat l="Récupération" v={recoveryLabel(hd)} u="restante" /></div></MCard>
        {(intra.bb?.length ?? 0) > 1 && <MCard><span className="hf-lab">Body Battery dans la journée</span><Bars vals={intra.bb!.map((x) => ({ v: x.v }))} h={110} color="#C8F26A" max={100} gap={2} /><div className="small muted" style={{ display: 'flex', justifyContent: 'space-between' }}><span>0 h</span><span>plus haut {hd.bbHigh ?? '–'} · plus bas {hd.bbLow ?? '–'}</span></div></MCard>}
        <MCard><span className="hf-lab">Variabilité</span><MRow a="HRV cette nuit" b={`${hd.hrv ?? '–'} ms`} n={hd.hrvBaseLow ? `zone ${hd.hrvBaseLow}-${hd.hrvBaseHigh}` : undefined} /><MRow a="Moyenne 7 jours" b={`${hd.hrvWeekly ?? '–'} ms`} /><MRow a="Charge aiguë" b={hd.acuteLoad ?? '–'} /></MCard>
      </Modal>
      <Modal open={modal === 'quick' && !form && !mix} onClose={close} title="Quickies" icon="bolt" color={ACC.forme} wide head className="qf-md">
        {window.innerWidth < 700 ? <QuickRows f={both} list={qToday} onPick={setForm} /> : <QuickPodiums f={both} list={qToday} onPick={setForm} />}
        <div className="qf-2">
          <div>
            <MCard><span className="hf-lab">Tes passages du jour</span><PassChips f={both} passes={passes} moves={qToday.map((q) => q.k)} today={today} onPick={setMix} /></MCard>
            {ftip && <MCard><span className="hf-lab">Ta variante</span><FormTipCard t={ftip} config={config} today={today} onSee={() => setForm(ftip.move)} onDone={onReps} /></MCard>}
            {tips.length > 0 && <MCard><span className="hf-lab">Pour la suite</span><QuickTips list={tips} config={config} today={today} onDone={onReps} /></MCard>}
            <MCard><span className="hf-lab">Ma semaine de Quickies</span><QuickWeekView list={quickWeek(both, mondayIso(today), today)} /></MCard>
            <MCard><span className="hf-lab">Suivi</span><MRow a="Série en cours" b={`${qStreak} jour${qStreak > 1 ? 's' : ''}`} c="var(--lime)" />{qToday.map((q) => <MRow key={q.k} a={`Objectif, ${q.label.toLowerCase()}`} b={q.t} />)}</MCard>
          </div>
          <div className="hf-old" style={{ padding: 0 }}><RepsCard key={JSON.stringify([both.weeks, both.targets, both.forms])} config={config} data={data} /></div>
        </div>
      </Modal>
      {modal === 'quick' && mix && <MixModal config={config} f={both} passes={passes} start={mix} onClose={() => setMix(null)} onDone={onReps} />}
      {modal === 'quick' && form && <FormModal config={config} f={both} move={form} today={today} onClose={() => setForm(null)} onDone={onReps} />}
      <Modal open={modal === 'energie'} onClose={close} title="Énergie" icon="flame" color={ACC.energie}>
        <MCard><div style={{ display: 'flex', alignItems: 'center', gap: 16 }}><RingG pct={(hd.activeKcal ?? 0) / 750} size={130} color={ACC.energie} label="Calories actives"><span style={{ fontSize: 28, fontWeight: 600, lineHeight: 1 }}>{fmtNum(hd.activeKcal)}</span><span className="small muted">kcal actives</span></RingG><div style={{ display: 'flex', flexDirection: 'column' }}><span style={{ fontSize: 30, fontWeight: 600 }}>{fmtNum(hd.totalKcal)}</span><span className="small muted">kcal au total aujourd'hui</span></div></div></MCard>
        <MCard><span className="hf-lab">Séances du jour</span>{data.activities.filter((a) => a.start.startsWith(today) && a.calories).map((a) => <MRow key={a.id} a={walkAct(a) ? 'Marche avec Willow' : a.name} b={`${Math.round(a.calories!)} kcal`} />)}</MCard>
        <MCard><span className="hf-lab">Minutes intensives</span><MRow a="Aujourd'hui" b={`${hd.intensityMin ?? '–'} min`} /><MRow a="Cette semaine" b={`${weekInt} / ${hd.intensityGoal ?? 150}`} c="var(--or2)" /></MCard>
      </Modal>
    </>
  )
}
export const wmFr = (k: string) => WMOVES[k]?.fr ?? k
