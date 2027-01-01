import { FeelModal } from '../components/SessionFeel'
import { boColor, zoneName } from '../lib/bobos'
import { BandPic } from '../components/Bands'
import { AmrapLine } from '../components/Amrap'
import { LoadPic } from '../components/Load'
import { useEffect, useMemo, useState } from 'react'
import { addDays, categorize, isoDay, parseDay, type AppData } from '../lib/data'
import type { RepoConfig } from '../lib/github'
import { combine, daySuccess, EMPTY_REPS, isOff, loadReps, loadWatchReps, REP_MOVES, targetOn, type RepsFile } from '../lib/reps'
import { doneCount, doneFor, fmtDone, sessionImage, sessionParts, type SItem } from '../lib/sessionModel'
import { usePlan, type PlanCtx } from '../lib/usePlan'
import { canCatchUp, type Instance } from '../lib/plans'
import { FAMILIES } from '../lib/ladder'
import { WMOVES } from '../lib/wod'
import { ItemMedia, useItemVisual } from '../components/ItemMedia'
import { DemoVideo } from '../components/Media'
import { Dot, fmtMin, Ic, MCard, Modal, MRow, NotchCard, Stat, Title, type IconName } from '../components/ui'
import { ACT_COL, KIND_ACT } from './Home'
import { Plans } from './Plans'

const PH_COL: Record<string, string> = { lime: '#C8F26A', blue: '#60A5FA', pink: '#F472B6', orange: '#FF8B2B' }
const fmt = (d: string, o: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric' }) => parseDay(d).toLocaleDateString('fr-FR', o)
const dayName = (d: string) => fmt(d, { weekday: 'long' }).replace(/^./, (c) => c.toUpperCase())
const jour = (d: string) => fmt(d).replace(/^./, (c) => c.toUpperCase())
const DARK = '#14110F'

/** Écran Plan : vue d'ensemble (prévu et réalisé). Le choix du plan et la rééducation s'ouvrent depuis la carte du plan (sub = « gerer »). */
export function PlanPage({ config, data, sub }: { config: RepoConfig; data: AppData; sub?: string }) {
  const ctx = usePlan(config, data)
  if (sub === 'gerer') return (
    <>
      <div className="hf-head" style={{ alignItems: 'center' }}>
        <a className="hf-btn" href="#plan" aria-label="Retour au plan"><Ic n="left" s={16} />Plan</a>
        <h1 className="hf-rise" style={{ marginLeft: 8 }}>Changer de plan</h1>
      </div>
      <div className="hf-old"><Plans config={config} data={data} /></div>
    </>
  )
  return (
    <>
      <div className="hf-head" style={{ alignItems: 'center' }}>
        <h1 className="hf-rise">Plan</h1>
        <span className="sub">{ctx.plan ? `${ctx.plan.name} · semaine ${(ctx.cal?.cur ?? 0) + 1} sur ${ctx.cal?.weeks.length}` : 'Aucun plan actif'}</span>
        <div style={{ flex: 1 }} />
        {ctx.msg && <span className={`small ${ctx.msg.err ? 'bad' : 'muted'}`}>{ctx.msg.t}</span>}
      </div>
      {!ctx.loaded ? <div className="muted">Chargement…</div>
        : !ctx.plan || !ctx.cal ? <div className="empty">Aucun plan actif. <a className="hf-btn" href="#plan/gerer">Choisir un plan</a></div>
        : <Overview ctx={ctx} config={config} data={data} />}
    </>
  )
}

function useQuick(config: RepoConfig, data: AppData) {
  const [f, setF] = useState<RepsFile>(EMPTY_REPS)
  const [watch, setWatch] = useState<Record<string, Record<string, number>>>({})
  useEffect(() => { loadReps(config).then((r) => { const x = { ...EMPTY_REPS, ...r.data }; setF(x); return loadWatchReps(config, data, isoDay(addDays(new Date(), -70)), x).then(setWatch) }).catch(() => {}) }, [config, data])
  const both = combine(f, watch)
  // le mouvement le plus avancé du jour face à son propre objectif
  const lead = (d: string): [string, number] => Object.entries(both.log[d] ?? {}).filter(([k, v]) => k !== 'autres' && v > 0).sort(([a, x], [b, y]) => y / targetOn(f, d, b) - x / targetOn(f, d, a))[0] ?? [(f.watchMoves ?? ['pompes'])[0] ?? 'pompes', 0]
  // tous les quickies d'un jour : ceux qui ont été faits, plus ceux de la montre pour aujourd'hui et la suite
  const today = isoDay(new Date())
  const moves = (d: string) => {
    const l = both.log[d] ?? {}, ks = [...new Set([...(d >= today ? f.watchMoves ?? [] : []), ...Object.keys(l).filter((k) => l[k] > 0)])].filter((k) => k !== 'autres')
    return (ks.length ? ks : [lead(d)[0]]).map((k) => ({ k, label: REP_MOVES.find((m) => m.id === k)?.label ?? k, n: l[k] ?? 0, t: targetOn(f, d, k) }))
  }
  return { f, both, moves, ok: (d: string) => daySuccess(both, d), off: (d: string) => isOff(f, d) }
}

function Overview({ ctx, config, data }: { ctx: PlanCtx; config: RepoConfig; data: AppData }) {
  const plan = ctx.plan!, cal = ctx.cal!
  const today = ctx.today
  const [wk, setWk] = useState(cal.cur)
  const w = cal.weeks[wk]
  const [sel, setSel] = useState<string | null>(null)
  const selInst = w.inst.find((x) => x.id === sel) ?? w.inst.find((x) => x.status === 'today') ?? [...w.inst].reverse().find((x) => x.activity) ?? w.inst[0]
  const [modal, setModal] = useState<'plan' | 'pain' | 'adj' | null>(null)
  const q = useQuick(config, data)
  const phase = (n: number) => plan.phases?.find((p) => p.weeks.includes(n))
  const go = (i: number) => { setWk(Math.max(0, Math.min(cal.weeks.length - 1, i))); setSel(null) }

  const sesDone = cal.weeks.flatMap((x) => x.inst).filter((x) => x.activity)
  const toDate = cal.weeks.flatMap((x) => x.inst).filter((x) => x.date < today)
  const painDays = Array.from({ length: 14 }, (_, k) => isoDay(addDays(parseDay(today), k - 13)))
  const pains = painDays.map((d) => ctx.view.pain[d])
  const pmax14 = Math.max(0, ...pains.filter((x): x is number => x != null))
  const critPain = w.week.criteria.pain

  // ajustements : décisions passées et propositions en attente
  const adjLabel = (id: string) => {
    if (id.startsWith('hold-')) { const k = id.slice(5).split('-').slice(0, -3).join('-'); return `Progression tenue : ${(WMOVES[k]?.fr ?? k).toLowerCase()}` }
    if (id.startsWith('hrv-')) return 'Alléger, HRV basse'
    if (id.startsWith('bobo-')) return `Séance adaptée : ${id.slice(id.indexOf(':') - 1).split('+').map((z) => zoneName(z.slice(0, -1)).toLowerCase()).join(', ')}`
    if (id.startsWith('pain-')) return 'Douleur : mobilité à la place'
    if (id.startsWith('move-')) return 'Séance manquée déplacée'
    if (id.startsWith('slow-')) return 'Allure à ralentir'
    if (id.startsWith('prog-')) {
      const f = FAMILIES.find((y) => id.startsWith(`prog-${y.id}-`)), i = f?.levels.findIndex((y) => id.slice(6 + f.id.length).replace(/\d*-\d{4}-\d{2}-\d{2}$/, '') === y.key) ?? -1, n = f && ctx.st.trial?.[f.id] ? f.levels[i + 1] : null
      return f ? (n && i >= 0 ? `${f.name} : on essaie « ${n.name} »` : `${f.name} : changement de palier`) : 'Changement de palier'
    }
    return id
  }
  const adjDate = (id: string) => id.match(/\d{4}-\d{2}-\d{2}/)?.[0]
  const decisions = Object.entries(ctx.st.decisions).map(([id, v]) => ({ id, v, label: adjLabel(id), date: adjDate(id) })).reverse()
  const swaps = ctx.st.active?.swaps ?? []

  const maxPl = Math.max(...cal.weeks.map((x) => x.inst.reduce((a, i) => a + i.min, 0)), 1)
  return (
    <>
      <div className="plan-top">
        <NotchCard notch="br" knob={{ label: 'Le plan en détail', color: '#C8F26A', onClick: () => setModal('plan') }} inner={{ padding: '20px 22px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <Title icon="bolt" color="var(--or2)" extra={<span className="pill">depuis le {fmt(ctx.st.active!.start, { day: 'numeric', month: 'short' })}</span>}>{plan.name}</Title>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 14, flexWrap: 'wrap' }}><span style={{ fontSize: 42, fontWeight: 600, lineHeight: 1 }}>S{cal.cur + 1}<span style={{ fontSize: 17, fontWeight: 400, color: 'var(--muted)' }}> / {cal.weeks.length} · {phase(cal.weeks[cal.cur].n)?.name ?? ''}</span></span><span className="small muted">{sesDone.length} séances sur {toDate.length} prévues jusqu'ici</span></div>
          <div className="seg8" style={{ marginRight: 56 }}>
            {cal.weeks.map((x, i) => {
              const ph = phase(x.n), fill = x.inst.length ? x.inst.filter((s) => s.activity).length / x.inst.length : 0
              return (
                <button key={i} className={i === wk ? 'on' : ''} onClick={() => go(i)} aria-label={`Semaine ${i + 1} · ${ph?.name ?? ''}`}>
                  <span className="bar" style={{ background: PH_COL[ph?.color ?? 'blue'], opacity: x.monday <= today ? 1 : 0.35 }}><span className="hf-growx" style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${fill * 100}%`, background: 'rgba(0,0,0,0.28)' }} />{i === cal.cur && <span style={{ position: 'absolute', right: 6, top: 6, width: 8, height: 8, borderRadius: 4, background: DARK }} />}</span>
                  <span style={{ fontSize: 13, fontWeight: 600, textAlign: 'center' }}>S{i + 1}</span>
                </button>
              )
            })}
          </div>
        </NotchCard>
        <NotchCard bg="var(--grad)" className="ondark" inner={{ padding: '20px 22px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', color: '#F9F9F9' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><Ic n="chart" s={18} c="#fff" /><strong style={{ fontSize: 15, flex: 1 }}>Prévu et réalisé, en minutes</strong><span className="small" style={{ padding: '4px 10px', borderRadius: 999, background: 'rgba(0,0,0,0.22)' }}>{sesDone.reduce((a, x) => a + Math.round((x.activity!.durationS ?? 0) / 60), 0)} / {toDate.reduce((a, x) => a + x.min, 0)} à date</span></div>
          <div style={{ display: 'flex', gap: 8 }}>
            {cal.weeks.map((x, i) => {
              const pl = x.inst.reduce((a, s) => a + s.min, 0), dn = x.inst.reduce((a, s) => a + Math.round((s.activity?.durationS ?? 0) / 60), 0)
              return (
                <button key={i} onClick={() => go(i)} style={{ flex: 1, border: 'none', background: 'none', padding: 0, cursor: 'pointer', color: '#fff', font: 'inherit', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
                  <span style={{ fontSize: 11, opacity: 0.9, height: 13 }}>{dn || ''}</span>
                  <span style={{ position: 'relative', width: '100%', height: 100, display: 'flex', alignItems: 'flex-end' }}><span style={{ position: 'absolute', bottom: 0, width: '100%', height: (pl / maxPl) * 100, borderRadius: 8, background: 'rgba(0,0,0,0.25)' }} /><span className="hf-grow" style={{ position: 'relative', width: '100%', height: (dn / maxPl) * 100, borderRadius: 8, background: '#F9F9F9', animationDelay: `${300 + i * 70}ms` }} /></span>
                  <span style={{ fontSize: 12, fontWeight: 600, ...(i === cal.cur ? { background: '#F9F9F9', color: '#1A0700', padding: '1px 7px', borderRadius: 999 } : {}) }}>S{i + 1}</span>
                </button>
              )
            })}
          </div>
          <div style={{ display: 'flex', gap: 14, fontSize: 12, opacity: 0.9 }}><span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><Dot c="#F9F9F9" />Réalisé</span><span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><Dot c="rgba(0,0,0,0.3)" />Prévu</span></div>
        </NotchCard>
        <NotchCard notch="tr" knob={{ label: 'Noter et voir la douleur', color: '#FDBA74', onClick: () => setModal('pain') }} inner={{ padding: 20, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <Title icon="heart" color="#FDBA74">Douleur</Title>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}><span style={{ fontSize: 34, fontWeight: 600, lineHeight: 1 }}>{pmax14}</span><span className="small muted">/ 10 · max sur 14 j · seuil {critPain}</span></div>
          <div style={{ display: 'flex', gap: 2 }}>
            {painDays.map((d, k) => { const v = pains[k]; return (
              <div key={d} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
                <div style={{ height: 90, display: 'flex', alignItems: 'flex-end' }}><span className="hf-grow" style={{ width: 12, height: 12 + (v ?? 0) * 14, borderRadius: 6, animationDelay: `${300 + k * 40}ms`, ...(v != null ? { background: v > critPain ? '#F87171' : v ? '#FDBA74' : '#5EEAD4' } : { border: '2px dashed var(--muted)', boxSizing: 'border-box' }) }} /></div>
                <span style={{ fontSize: 10, color: 'var(--muted)' }}>{parseDay(d).getDate()}</span>
              </div>) })}
          </div>
        </NotchCard>
        <NotchCard notch="tr" knob={{ label: 'Historique des ajustements', color: '#FF8B2B', onClick: () => setModal('adj') }} inner={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <Title icon="spark" color="var(--or2)">Ajustements</Title>
          {ctx.props.length > 0 && <AdjRow icon="spark" c="#FF8B2B" a={ctx.props[0].title} b={`à valider · ${ctx.props.length > 1 ? `${ctx.props.length} en attente` : ctx.props[0].change}`} />}
          {decisions.slice(0, ctx.props.length ? 2 : 3).map((x) => <AdjRow key={x.id} icon={x.v === 'accepted' ? 'check' : 'dash'} c={x.v === 'accepted' ? '#C8F26A' : 'var(--surface-2)'} a={x.label} b={`${x.v === 'accepted' ? 'accepté' : 'refusé'}${x.date ? ` · ${fmt(x.date, { day: 'numeric', month: 'numeric' })}` : ''}`} />)}
          {swaps.length > 0 && decisions.length < 3 && <AdjRow icon="swap" c="#93C5FD" a={`S${swaps[0] + 1} et S${swaps[0] + 2} échangées`} b="semaine allégée déplacée" />}
        </NotchCard>
      </div>

      <div className="plan-bottom">
        <div className="plan-left">
          <div style={{ flex: 2, minHeight: 400 }}>
            <NotchCard inner={{ padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: 14 }} className="static">
              <WeekBoard ctx={ctx} w={w} wk={wk} go={go} q={q} sel={selInst?.id} pick={setSel} phase={phase(w.n)?.name} data={data} />
            </NotchCard>
          </div>
          <div style={{ flex: 1, minHeight: 190 }}>
            <NotchCard notch="br" knob={{ label: 'Voir la semaine dans le journal', color: '#FF8B2B', href: '#seances' }} inner={{ padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: 12 }}>
              <Bilan w={w} today={today} q={q} pain={ctx.view.pain} />
            </NotchCard>
          </div>
        </div>
        <NotchCard notch="tr" knob={{ label: selInst && selInst.activity ? 'Voir dans le journal' : 'Ouvrir la séance', color: '#FF8B2B', href: selInst && selInst.activity ? `#seances/${selInst.activity.id}` : '#jour' }} inner={{ padding: '22px 24px', overflowY: 'auto', display: 'flex', flexDirection: 'column' }}>
          {selInst ? <Detail key={selInst.id} ctx={ctx} x={selInst} config={config} w={w} /> : <span className="muted">Aucune séance cette semaine.</span>}
        </NotchCard>
      </div>

      <Modal open={modal === 'plan'} onClose={() => setModal(null)} title="Le plan" icon="bolt" color="#C8F26A">
        <MCard><span style={{ fontSize: 15, color: 'var(--muted)', lineHeight: 1.45 }}>{plan.desc}</span></MCard>
        {plan.phases && <MCard><span className="hf-lab">Les phases</span>{plan.phases.map((p) => <div key={p.name} style={{ display: 'flex', gap: 12, padding: '10px 0', borderTop: '1px solid var(--surface-2)' }}><span style={{ width: 6, borderRadius: 3, background: PH_COL[p.color] }} /><span style={{ flex: 1, display: 'flex', justifyContent: 'space-between', fontSize: 15, fontWeight: 600 }}>{p.name}<span className="small muted" style={{ fontWeight: 400 }}>{p.weeks.map((n) => `S${cal.weeks.findIndex((x) => x.n === n) + 1}`).join(', ')}</span></span></div>)}</MCard>}
        <MCard><span className="hf-lab">Pour passer à la semaine suivante</span><MRow a="Séances faites" b={`${w.week.criteria.sessions} cette semaine`} /><MRow a="Douleur max" b={`${critPain} sur 10`} /><MRow a="Sinon" b="on refait la semaine" c="var(--muted)" /></MCard>
        {plan.rules?.length ? <MCard><span className="hf-lab">Règles</span>{plan.rules.map((r) => <span key={r} className="small" style={{ lineHeight: 1.45 }}>• {r}</span>)}</MCard> : null}
        <a className="hf-btn" href="#plan/gerer" style={{ alignSelf: 'flex-start' }}>Changer de plan</a>
      </Modal>
      <PainModal open={modal === 'pain'} close={() => setModal(null)} ctx={ctx} days={painDays} crit={critPain} />
      <Modal open={modal === 'adj'} onClose={() => setModal(null)} title="Ajustements" icon="spark" color="#FF8B2B">
        {ctx.props.length > 0 && <MCard><span className="hf-lab">À valider</span>{ctx.props.map((a) => (
          <div key={a.id} style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: '10px 0', borderTop: '1px solid var(--surface-2)' }}>
            <b>{a.title}</b><span className="small muted">{a.why}</span>{a.diff ? <Diffs list={a.diff} /> : <span className="small">{a.change}</span>}
            <div style={{ display: 'flex', gap: 8 }}><button className="hf-btn or" onClick={() => ctx.decide(a, true)}>Valider</button><button className="hf-btn" onClick={() => ctx.decide(a, false)}>Ignorer</button></div>
          </div>))}</MCard>}
        <MCard><span className="hf-lab">Historique</span>
          {decisions.map((x) => <MRow key={x.id} a={x.label} b={x.v === 'accepted' ? 'accepté' : 'refusé'} c={x.v === 'accepted' ? 'var(--lime)' : 'var(--muted)'} n={x.date ? fmt(x.date, { day: 'numeric', month: 'numeric' }) : undefined} />)}
          {swaps.map((s) => <MRow key={s} a={`S${s + 1} et S${s + 2} échangées`} b="fait" c="#93C5FD" />)}
          {!decisions.length && !swaps.length && <span className="small muted">Aucun ajustement pour l'instant.</span>}
        </MCard>
      </Modal>
    </>
  )
}

const Diffs = ({ list }: { list: { n: string; a: string; b: string }[] }) => <div className="fb-df">{list.map((d) => <div key={d.n}><span>{d.n}</span><b>{d.a && <s>{d.a}</s>}{d.b}</b></div>)}</div>
const AdjRow = ({ icon, c, a, b }: { icon: IconName; c: string; a: string; b: string }) => (
  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
    <span style={{ width: 24, height: 24, flexShrink: 0, borderRadius: 12, background: c, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Ic n={icon} s={13} c={DARK} w={2.6} /></span>
    <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}><span style={{ fontSize: 14, fontWeight: 600 }}>{a}</span><span className="small muted" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{b}</span></div>
  </div>
)

function WeekBoard({ ctx, w, wk, go, q, sel, pick, phase, data }: { ctx: PlanCtx; w: PlanCtx['cal'] extends infer C ? C extends { weeks: (infer W)[] } ? W : never : never; wk: number; go: (i: number) => void; q: ReturnType<typeof useQuick>; sel?: string; pick: (id: string) => void; phase?: string; data: AppData }) {
  const today = ctx.today
  const days = Array.from({ length: 7 }, (_, k) => isoDay(addDays(parseDay(w.monday), k)))
  const [open, setOpen] = useState<Record<string, boolean>>({})
  const done = w.inst.filter((x) => x.activity).length
  const pains = Object.entries(ctx.view.pain).filter(([d]) => d >= w.monday && d <= w.end).map(([, v]) => v)
  const qPast = days.filter((d) => d <= today && !q.off(d))
  const walk = (d: string) => Math.round(data.activities.filter((a) => a.start.startsWith(d) && categorize(a, data.profile?.activityRules) === 'walk').reduce((s, a) => s + (a.durationS ?? 0), 0) / 60)
  const swapped = w.n !== w.i + 1
  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <button className="hf-close" aria-label="Semaine précédente" onClick={() => go(wk - 1)} disabled={wk === 0}><Ic n="left" s={18} /></button>
        <div style={{ display: 'flex', flexDirection: 'column' }}><span style={{ fontSize: 22, fontWeight: 600 }}>Semaine {w.i + 1}{phase ? ` · ${phase}` : ''}{swapped && <span className="small muted" style={{ fontWeight: 500 }}> (contenu de la S{w.n})</span>}</span><span className="small muted">{fmt(w.monday, { day: 'numeric', month: 'short' })} → {fmt(w.end, { day: 'numeric', month: 'short' })}{w.monday > today ? ' · prévisionnel' : ''}</span></div>
        <button className="hf-close" aria-label="Semaine suivante" onClick={() => go(wk + 1)} disabled={wk === (ctx.cal?.weeks.length ?? 1) - 1}><Ic n="right" s={18} /></button>
        <div style={{ flex: 1 }} />
        {([['Quickies', qPast.length ? `${qPast.filter(q.ok).length} / ${qPast.length} j` : '–', 'var(--or2)'], ['Séances', `${done} / ${w.week.criteria.sessions}`, done >= w.week.criteria.sessions ? 'var(--lime)' : 'var(--or2)'], ['Douleur max', pains.length ? `${Math.max(...pains)} / ${w.week.criteria.pain}` : '–', 'var(--lime)'], ['Marche', w.walkMin ? fmtMin(w.walkMin) : '–', '#5EEAD4']] as const).map(([a, b, c]) => (
          <span key={a} style={{ display: 'flex', gap: 6, alignItems: 'baseline', padding: '7px 12px', borderRadius: 999, background: 'var(--surface-2)', fontSize: 12, color: 'var(--muted)' }}>{a}<b style={{ fontSize: 14, color: c }}>{b}</b></span>
        ))}
      </div>
      <div className="wk-days" ref={(e) => { const t = e?.querySelector<HTMLElement>('.today'); if (e && t && e.scrollWidth > e.clientWidth && !e.dataset.ok) { e.dataset.ok = '1'; e.scrollLeft = t.offsetLeft - e.offsetLeft - 170 } }}>
        {days.map((d, k) => {
          const ss = w.inst.filter((x) => x.date === d)
          const shown = open[d] ? ss : ss.slice(0, 1)
          const wk_ = walk(d)
          return (
            <div key={d} className={`wk-day${d === today ? ' today' : ''}`}>
              <span style={{ fontSize: 13, fontWeight: 600, color: d === today ? 'var(--or2)' : 'var(--muted)' }}>{jour(d)}</span>
              {shown.map((x) => <SessCard key={x.id} x={x} late={canCatchUp(x, today)} on={x.id === sel} pick={() => pick(x.id)} />)}
              {ss.length > 1 && <button className="wk-more" onClick={() => setOpen({ ...open, [d]: !open[d] })}><span className={`hf-chev${open[d] ? ' on' : ''}`} style={{ display: 'flex' }}><Ic n="chev" s={14} /></span>{open[d] ? 'Replier' : `+ ${ss.length - 1} séance${ss.length > 2 ? 's' : ''}`}</button>}
              {!ss.length && <span style={{ fontSize: 12, color: 'var(--muted)', padding: 12, borderRadius: 18, border: '1px dashed var(--border)', textAlign: 'center' }}>Repos</span>}
              <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
                {q.off(d) ? <span style={{ padding: '9px 10px', borderRadius: 14, border: '1px dashed var(--border)', fontSize: 12, color: 'var(--muted)', display: 'flex', gap: 6, alignItems: 'center' }}><Ic n="bolt" s={13} />Quickies off</span>
                  : d > today ? <span style={{ padding: '9px 10px', borderRadius: 14, border: '1px dashed rgba(237,79,1,0.45)', fontSize: 12, color: 'var(--muted)', display: 'flex', gap: 6, alignItems: 'center' }}><Ic n="bolt" s={13} c="var(--or2)" /><span>{q.moves(d).map((m) => `${m.label} ${m.t}`).join(', ')}</span></span>
                  : <div className="wk-qk"><span className="h" style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--or2)' }}><Ic n="bolt" s={13} c="var(--or2)" /><span>Quickies</span></span>{q.moves(d).map((m) => <span key={m.k} style={{ display: 'grid', gap: 5 }}><span style={{ display: 'flex', justifyContent: 'space-between', gap: 6, fontSize: 12, color: 'var(--muted)' }}><span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.label}</span><span style={{ whiteSpace: 'nowrap' }}><b style={{ fontSize: 14, color: 'var(--text)' }}>{m.n}</b><span className="o"> / {m.t}</span></span></span><span style={{ height: 6, borderRadius: 3, background: 'var(--surface-2)', overflow: 'hidden' }}><span className="hf-growx" style={{ display: 'block', height: '100%', width: `${Math.min(100, (m.n / m.t) * 100)}%`, borderRadius: 3, background: m.n >= m.t ? 'var(--qck)' : '#ED4F01' }} /></span></span>)}</div>}
                {wk_ > 0 && <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#5EEAD4', padding: '8px 10px', borderRadius: 12, background: 'rgba(94,234,212,0.12)' }}><Ic n="paw" s={13} c="#5EEAD4" />{wk_}'</span>}
              </div>
              {k === -1 && null}
            </div>
          )
        })}
      </div>
    </>
  )
}

function SessCard({ x, on, late, pick }: { x: Instance; on: boolean; late: boolean; pick: () => void }) {
  const t = KIND_ACT[x.t.kind], c = x.rehab ? '#FBBF24' : ACT_COL[t]
  const a = x.activity
  const diff = a ? Math.round((a.durationS ?? 0) / 60) - x.min : 0
  return (
    <button className={`wk-sess${on ? ' on' : ''}`} onClick={pick}>
      <span style={{ height: 6, background: c }} />
      <span style={{ padding: '12px 12px 14px', display: 'flex', flexDirection: 'column', gap: 6 }}>
        <span style={{ fontSize: 11, fontWeight: 600, letterSpacing: 0.5, textTransform: 'uppercase', color: c }}>{x.rehab ? 'Rééducation' : t}</span>
        <span style={{ fontSize: 15, fontWeight: 600, lineHeight: 1.2 }}>{x.ov?.mobility ? 'Mobilité sciatique' : x.t.title}</span>
        <span className="small muted">Prévu {x.min}'{x.date !== x.baseDate ? ' · déplacée' : ''}</span>
        <span style={{ height: 1, background: 'var(--border)', margin: '2px 0' }} />
        {a ? <><span style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 600, color: 'var(--lime)' }}><Ic n="check" s={14} c="var(--lime)" w={3} />{Math.round((a.durationS ?? 0) / 60)}'<span className="muted" style={{ fontWeight: 400 }}>({diff >= 0 ? '+' : ''}{diff})</span></span><span className="small muted">FC {a.avgHR ?? '–'} · {Math.round(a.calories ?? 0)} kcal</span></>
          : x.status === 'today' ? <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--or2)' }}>Aujourd'hui</span>
          : x.status === 'missed' ? <span style={{ fontSize: 13, fontWeight: 600, color: '#F87171' }}>{late ? 'À rattraper' : 'Manquée'}</span>
          : <span className="small muted">À venir</span>}
      </span>
    </button>
  )
}

function Bilan({ w, today, q, pain }: { w: NonNullable<PlanCtx['cal']>['weeks'][number]; today: string; q: ReturnType<typeof useQuick>; pain: Record<string, number> }) {
  const need = w.week.criteria.sessions
  const done = w.inst.filter((x) => x.activity)
  const pl = w.inst.reduce((a, x) => a + x.min, 0), dn = done.reduce((a, x) => a + Math.round((x.activity!.durationS ?? 0) / 60), 0)
  const hr = done.length ? Math.round(done.reduce((a, x) => a + (x.activity!.avgHR ?? 0), 0) / done.length) : null
  const kc = done.reduce((a, x) => a + Math.round(x.activity!.calories ?? 0), 0)
  const days = Array.from({ length: 7 }, (_, k) => isoDay(addDays(parseDay(w.monday), k)))
  const qtot = days.reduce((a, d) => a + Object.entries(q.both.log[d] ?? {}).filter(([k]) => k !== 'autres').reduce((s, [, v]) => s + v, 0), 0)
  const qDays = days.filter((d) => !q.off(d)).length, qOk = days.filter(q.ok).length
  const ps = Object.entries(pain).filter(([d]) => d >= w.monday && d <= w.end).map(([, v]) => v)
  const pmax = ps.length ? Math.max(...ps) : null
  const left = w.inst.filter((x) => x.status === 'today' || x.status === 'planned')
  let vt: string, vc: string, vx: string
  if (w.end < today) { const ok = done.length >= need && (pmax == null || pmax <= w.week.criteria.pain); vt = ok ? 'Semaine validée' : 'Semaine à refaire'; vc = ok ? 'var(--lime)' : 'var(--or2)'; vx = `${done.length} séances sur ${need} demandées, douleur max ${pmax ?? '–'} sur 10. ${ok ? 'On passe à la suivante.' : 'Le plan propose de la refaire.'}` }
  else if (w.monday <= today) { vt = 'En cours'; vc = 'var(--or2)'; vx = `${done.length} séance${done.length > 1 ? 's' : ''} faite${done.length > 1 ? 's' : ''} sur ${need} demandées. Encore ${left.length} prévue${left.length > 1 ? 's' : ''} d'ici dimanche.` }
  else { vt = 'Prévisionnel'; vc = 'var(--muted)'; vx = `${w.inst.length} séances, ${pl} min. Le contenu peut encore s'ajuster.` }
  const tiles: [string, string, string][] = [['Entraînement', done.length ? `${dn}'` : '–', `sur ${pl}' prévues`], ['Séances', `${done.length} / ${w.inst.length}`, `${need} demandées`], ['Marche · Willow', w.walkMin ? fmtMin(w.walkMin) : '–', 'cette semaine'], ['Quickies', qtot ? String(qtot) : '–', `reps, ${qOk} jour${qOk > 1 ? 's' : ''} réussi${qOk > 1 ? 's' : ''} sur ${qDays}`], ['FC moyenne', hr ? String(hr) : '–', kc ? `${kc} kcal` : 'en séance']]
  return (
    <>
      <Title icon="chart" color="var(--or2)">Bilan de la semaine {w.i + 1}</Title>
      <div style={{ flex: 1, display: 'flex', gap: 8, marginRight: 54, minHeight: 0 }}>
        {tiles.map(([a, b, c]) => <div key={a} className="hf-stat"><span className="l">{a}</span><span className="v" style={{ fontSize: 24 }}>{b}</span><span className="small muted">{c}</span></div>)}
        <div style={{ flex: 1.6, minWidth: 0, borderRadius: 16, padding: '12px 14px', border: `1px solid ${vc}`, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 4 }}><span style={{ fontSize: 15, fontWeight: 600, color: vc }}>{vt}</span><span className="small muted" style={{ lineHeight: 1.35 }}>{vx}</span></div>
      </div>
    </>
  )
}

function Detail({ ctx, x, config, w }: { ctx: PlanCtx; x: Instance; config: RepoConfig; w: NonNullable<PlanCtx['cal']>['weeks'][number] }) {
  const [bil, setBil] = useState(false), fl = ctx.feelOf(x)
  const t = KIND_ACT[x.t.kind], c = ACT_COL[t]
  const a = x.activity
  const sets = a ? ctx.setsOf[String(a.id)] : undefined
  const parts = useMemo(() => sessionParts(x.t, x.ov?.mobility), [x])
  const main = parts.find((p) => p.key === 'main' || p.key === 'mob' || p.key === 'run')
  const [open, setOpen] = useState<Record<string, boolean>>({})
  const late = canCatchUp(x, ctx.today), canMove = late || x.status === 'today' || x.status === 'planned'
  const days = Array.from({ length: 7 }, (_, k) => isoDay(addDays(parseDay(w.monday), k)))
  const shift = (n: number) => isoDay(addDays(parseDay(x.date), n))
  const tomorrow = isoDay(addDays(parseDay(ctx.today), 1))
  // « Un autre jour » : les jours restants de la semaine, hors ceux déjà proposés en bouton
  const others = days.filter((d) => d >= ctx.today && d !== x.date && (late ? d > tomorrow : d !== shift(1) && !(x.date !== ctx.today && d === shift(-1))))
  const rows = (main?.items ?? []).map((it) => {
    const d = a && sets && it.key ? doneFor(it.key, sets) : null
    const ok = d ? doneCount(d) >= (it.sets ?? 1) && (x.t.wod?.format !== 'sets' || !d.reps.length || Math.min(...d.reps) >= Number(it.amount ?? 0) * (it.key === 'reverse-lunge' ? 2 : 1)) : null
    return { it, txt: a ? (it.key ? fmtDone(it.key, d, x.t.wod?.format, it.load) ?? (sets ? 'non relevé' : '…') : 'fait') : null, ok }
  })
  const bad = rows.filter((r) => r.ok === false)
  const img = sessionImage(x.t, parts)
  const move = canMove && (
        <div className={`plan-move${late ? ' late' : ''}`}>
          <span className="lab"><Ic n="move" s={16} c="var(--or2)" />{late ? 'Reprogrammer' : 'Reporter'}</span>
          {x.date !== x.baseDate && !late && <button className="hf-btn ghost" title={`Revenir au ${fmt(x.baseDate, { weekday: 'long' })}`} onClick={() => ctx.moveSession(x, x.baseDate)}>Annuler</button>}
          {late ? <>
              <button className="hf-btn or" onClick={() => ctx.moveSession(x, ctx.today)}>Aujourd'hui</button>
              {tomorrow <= w.end && <button className="hf-btn" onClick={() => ctx.moveSession(x, tomorrow)}>Demain</button>}
            </> : x.date === ctx.today
            ? <button className="hf-btn" onClick={() => ctx.moveSession(x, shift(1))}>Demain</button>
            : <>
              {shift(-1) >= ctx.today && <button className="hf-btn" onClick={() => ctx.moveSession(x, shift(-1))}>{dayName(shift(-1))}</button>}
              <button className="hf-btn" onClick={() => ctx.moveSession(x, shift(1))}>{dayName(shift(1))}</button>
            </>}
          {others.length > 0 && (
            <select className="hf-btn plan-move-pick" value="" aria-label="Reporter à un autre jour" onChange={(e) => e.target.value && ctx.moveSession(x, e.target.value)}>
              <option value="" disabled>Un autre jour</option>
              {others.map((d) => <option key={d} value={d}>{dayName(d)}</option>)}
            </select>
          )}
        </div>
      )
  return (
    <div className="sj-view" style={{ flex: '1 0 auto' }}>
      <div className="plan-det-hero" key={img}>
        <img src={img} alt="" />
        <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', gap: 4, paddingRight: 56 }}>
          <span className="hf-lab" style={{ color: c }}>{t} · {fmt(x.date, { weekday: 'long', day: 'numeric', month: 'long' })}</span>
          <span style={{ fontSize: 30, fontWeight: 600, lineHeight: 1.1 }}>{x.ov?.mobility ? 'Mobilité sciatique' : x.t.title}</span>
        </div>
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        {a ? <><Stat l="Durée" v={`${Math.round((a.durationS ?? 0) / 60)}'`} u={`prévu ${x.min}'`} /><Stat l="FC moyenne" v={a.avgHR ?? '–'} u="bpm" /><Stat l="Énergie" v={Math.round(a.calories ?? 0)} u="kcal" /></>
          : <><Stat l="Durée prévue" v={`${x.min}'`} /><Stat l="Statut" v={x.status === 'today' ? "Aujourd'hui" : x.status === 'missed' ? 'Manquée' : 'À venir'} c={x.status === 'today' ? 'var(--or2)' : undefined} /><Stat l="Mouvements" v={parts.reduce((s, p) => s + p.items.length, 0)} /></>}
      </div>
      {a && <AmrapLine config={config} x={x} saved={fl?.score} />}
      {late && move}
      {main && (
        <div>
          <div className="hf-lab" style={{ display: 'grid', gridTemplateColumns: '30px 1.45fr 0.95fr 1.45fr 20px', gap: 10, padding: '0 12px 6px' }}><span /><span>Mouvement</span><span>Prévu</span><span>{a ? 'Réalisé' : rows.some((r) => r.it.take) ? 'À prendre' : ''}</span><span /></div>
          {rows.map(({ it, txt, ok }) => (
            <div key={it.id}>
              <button className={`mv-row${open[it.id] ? ' on' : ''}`} onClick={() => setOpen({ ...open, [it.id]: !open[it.id] })} aria-expanded={!!open[it.id]}>
                <span style={{ width: 24, height: 24, borderRadius: 12, background: ok === true ? 'var(--lime)' : ok === false ? '#FF8B2B' : 'var(--surface-3)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Ic n={ok === true ? 'check' : ok === false ? 'warn' : 'dash'} s={14} c={ok == null ? 'var(--muted)' : DARK} w={2.6} /></span>
                <span style={{ fontWeight: 600, fontSize: 14 }}>{it.name}{it.role && <small className="mv-s">{it.role}</small>}</span>
                <span style={{ fontSize: 14, fontWeight: 500 }}>{it.dose}{it.load && <small className="mv-s">{it.load}{it.take?.two ? ' par main' : ''}</small>}</span>
                <span style={{ fontWeight: 600, fontSize: 14, color: ok === false ? 'var(--or2)' : txt === 'non relevé' ? 'var(--muted)' : 'var(--text)' }}>{txt ?? (!a && it.band ? <BandPic kg={it.band} /> : !a && it.take ? <LoadPic l={it.take} s={0.9} label={it.mount ?? it.load ?? ''} /> : '')}</span>
                <span className="ch" style={{ display: 'flex' }}><Ic n="chev" s={16} c="var(--muted)" /></span>
              </button>
              {open[it.id] && a && it.take && <div style={{ padding: '10px 12px 0 52px' }}><LoadPic l={it.take} label={it.mount ?? it.load ?? ''} /></div>}
              {open[it.id] && <MoveExpand config={config} it={it} />}
            </div>
          ))}
        </div>
      )}
      {x.note && <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '12px 14px', borderRadius: 14, background: 'rgba(237,79,1,0.14)', fontSize: 13 }}><Ic n="spark" s={16} c="var(--or2)" /><span>{x.note}</span></div>}
      {a && main?.key === 'main' && <span className="small muted">{rows.length - bad.length} mouvements sur {rows.length} conformes{bad.length ? ` · écart sur ${bad.map((r) => r.it.name.toLowerCase()).join(', ')}` : ''}</span>}
      {a && <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <a className="hf-btn or" href={`#seances/${a.id}`}><Ic n="chart" s={16} c="currentColor" />Stats complètes</a>
        <button className="hf-btn" onClick={() => setBil(true)}><Ic n="edit" s={16} />{fl?.rpe ? `Bilan ${fl.rpe}/10` : 'Faire le bilan'}</button>
      </div>}
      {a && Object.keys(fl?.bobos ?? {}).length > 0 && <div className="fb-ps">{Object.entries(fl!.bobos!).map(([z, v]) => <span key={z} className="fb-pill"><i style={{ background: boColor(v) }}>{v}</i>{zoneName(z)}</span>)}</div>}
      <FeelModal config={config} acts={a ? [a] : []} open={bil} onClose={() => setBil(false)} title={x.t.title} min={a?.durationS ? Math.round(a.durationS / 60) : null} value={fl} x={x} onSave={(f) => ctx.rate(x, f)} />
      {!late && move}
    </div>
  )
}

function MoveExpand({ config, it }: { config: RepoConfig; it: SItem }) {
  const v = useItemVisual(config, it)
  return (
    <div className="mv-x">
      {v.video ? <div className="video" style={{ flexShrink: 0 }}><DemoVideo url={v.video} /></div> : v.img?.length ? <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>{v.img.slice(0, 2).map((s) => <img key={s} src={s} alt={it.name} loading="lazy" />)}</div> : null}
      <ol style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, lineHeight: 1.4 }}>
        {v.how.slice(0, 4).map((h) => <li key={h}>{h}</li>)}
        {!v.how.length && <li className="muted" style={{ listStyle: 'none', marginLeft: -18 }}>{v.loading ? 'Chargement…' : 'Pas encore de fiche pour ce mouvement.'}</li>}
      </ol>
    </div>
  )
}
export { ItemMedia }

function PainModal({ open, close, ctx, days, crit }: { open: boolean; close: () => void; ctx: PlanCtx; days: string[]; crit: number }) {
  const [day, setDay] = useState(ctx.today)
  const v = ctx.view.pain[day] ?? 0
  return (
    <Modal open={open} onClose={close} title="Douleur" icon="heart" color="#FDBA74">
      <MCard>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button className="hf-close" aria-label="Jour précédent" onClick={() => setDay(isoDay(addDays(parseDay(day), -1)))} disabled={day <= days[0]}><Ic n="left" s={16} /></button>
          <span style={{ flex: 1, textAlign: 'center', fontSize: 15, fontWeight: 600 }}>{day === ctx.today ? "Aujourd'hui" : fmt(day, { weekday: 'long', day: 'numeric' })}</span>
          <button className="hf-close" aria-label="Jour suivant" onClick={() => setDay(isoDay(addDays(parseDay(day), 1)))} disabled={day >= ctx.today}><Ic n="right" s={16} /></button>
        </div>
        <span className="small muted">Sur 10. Un jour non noté compte 0 : change-le seulement quand tu as senti quelque chose. Le plan avance tant que tu restes à {crit} ou moins.</span>
        <div className="pain-pick">{Array.from({ length: 11 }, (_, k) => <button key={k} onClick={() => ctx.setPain(day, k)} style={v === k ? { background: k <= crit ? '#C8F26A' : k <= 4 ? '#FDBA74' : '#F87171', color: DARK } : undefined}>{k}</button>)}</div>
      </MCard>
      <MCard><span className="hf-lab">14 derniers jours</span>{[...days].reverse().map((d) => { const p = ctx.view.pain[d]; return <MRow key={d} a={fmt(d, { weekday: 'short', day: 'numeric', month: 'short' })} b={p != null ? `${p}` : '–'} c={p == null ? 'var(--muted)' : p > crit ? '#F87171' : p ? '#FDBA74' : 'var(--lime)'} /> })}</MCard>
    </Modal>
  )
}
