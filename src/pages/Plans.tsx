import { useEffect, useMemo, useRef, useState } from 'react'
import { addDays, categorize, isoDay, parseDay, type AppData } from '../lib/data'
import { triggerSync, type RepoConfig } from '../lib/github'
import { loadFeel, loadSets, type Feel } from '../lib/sessions'
import { PlanSessionDetail } from '../components/PlanSession'
import {
  calendars, COLOR, criteria, EMPTY, gates, KIND_COLOR, loadState, MAIN_PLANS, nextMonday, PLANS, proposals, rehabView, REHAB_PLANS, saveState,
  publishSchedule, scheduleOf, SEND_MODES, walkMinutes, type Adjust, type Calendar, type Instance, type PlanState, type PlanT,
} from '../lib/plans'
import { WMOVES } from '../lib/wod'

type Tab = 'plan' | 'library' | 'goals'
const ST_LABEL: Record<Instance['status'], [string, string]> = {
  ok: ['var(--good)', '✓ Fait'], warn: ['var(--warn)', '! Fait, hors cible'], missed: ['var(--bad)', '✕ Manquée'],
  today: ['var(--text)', '● Aujourd\'hui'], planned: ['var(--muted)', '○ Prévu'], moved: ['var(--muted)', '↷ Déplacée'],
}
const ADJ_COLOR: Record<Adjust['kind'], string> = { missed: 'var(--bad)', target: 'var(--warn)', form: 'var(--run)', pain: 'var(--warn)', week: 'var(--lift)' }
const ADJ_LABEL: Record<Adjust['kind'], string> = { missed: 'Séance manquée', target: 'Objectif non tenu', form: 'État de forme', pain: 'Douleur', week: 'Fin de semaine' }
const fmtDate = (d: string, o: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric' }) => parseDay(d).toLocaleDateString('fr-FR', o)

function PainPicker({ value, onPick }: { value: number | undefined; onPick: (n: number) => void }) {
  return (
    <div className="pain">
      {Array.from({ length: 11 }, (_, i) => (
        <button key={i} className={value === i ? 'on' : ''} style={value === i ? { background: i <= 2 ? 'var(--mobility)' : i <= 4 ? 'var(--warn)' : 'var(--bad)' } : undefined} onClick={() => onPick(i)}>{i}</button>
      ))}
    </div>
  )
}

export function Plans({ config, data }: { config: RepoConfig; data: AppData }) {
  const [tab, setTab] = useState<Tab>('plan')
  const [st, setSt] = useState<PlanState>(EMPTY)
  const [loaded, setLoaded] = useState(false)
  const sha = useRef<string | null>(null)
  const [msg, setMsg] = useState<{ t: string; err?: boolean } | null>(null)
  const [view, setView] = useState<PlanT | null>(null)
  const [sess, setSess] = useState<{ inst?: Instance; t: Instance['t']; rehab?: boolean } | null>(null)
  const [rhOk, setRhOk] = useState(false)
  const [busy, setBusy] = useState(false)
  const [feel, setFeel] = useState<Record<string, Feel>>({})
  const today = isoDay(new Date())

  useEffect(() => { loadState(config).then((r) => { setSt({ ...EMPTY, ...r.data }); sha.current = r.sha; setLoaded(true) }).catch((e) => { setMsg({ t: (e as Error).message, err: true }); setLoaded(true) }) }, [config])
  useEffect(() => { loadFeel(config).then((r) => setFeel(r.data)).catch(() => {}) }, [config])
  const flash = (t: string, err = false) => { setMsg({ t, err }); setTimeout(() => setMsg(null), 5000) }

  async function persist(next: PlanState, m: string, ok?: string) {
    const prev = st
    setSt(next)
    try { sha.current = await saveState(config, next, sha.current, m); if (ok) flash(ok) }
    catch (e) { setSt(prev); flash((e as Error).message, true) }
  }

  // douleur notée sur les séances (écran Séances) : prise en compte au jour de la séance
  const stView = useMemo(() => {
    const pain = { ...st.pain }
    for (const a of data.activities) { const f = feel[String(a.id)]; const d = a.start.slice(0, 10); if (f?.pain != null) pain[d] = Math.max(pain[d] ?? 0, f.pain) }
    return { ...st, pain }
  }, [st, feel, data])
  const { plan, rplan, cal, rcal } = useMemo(() => calendars(stView, data), [stView, data])
  // séries réelles des séances faites (pour voir si les séries prescrites sont bouclées)
  const [setsOf, setSetsOf] = useState<Record<string, Awaited<ReturnType<typeof loadSets>>>>({})
  useEffect(() => {
    const ids = (cal?.weeks ?? []).flatMap((w) => w.inst).filter((x) => x.activity && x.t.wod?.format === 'sets').map((x) => String(x.activity!.id)).filter((id) => !(id in setsOf))
    if (!ids.length) return
    Promise.all(ids.map((id) => loadSets(config, id).then((r) => [id, r] as const).catch(() => [id, []] as const))).then((r) => setSetsOf((o) => ({ ...o, ...Object.fromEntries(r) })))
  }, [cal, config]) // eslint-disable-line react-hooks/exhaustive-deps
  const props = useMemo(() => (plan && cal && !st.active?.paused ? proposals(plan, stView, cal, data, setsOf) : []), [plan, cal, st, data, setsOf])
  const g = useMemo(() => gates(stView, data, PLANS[0]), [stView, data])

  const [painDay, setPainDay] = useState(today)
  const [viewWeek, setViewWeek] = useState<number | null>(null)
  const setPain = (n: number) => persist({ ...st, pain: { ...st.pain, [painDay]: n } }, `douleur ${painDay}: ${n}`)
  const setRehabPain = (n: number) => persist({ ...st, rehabPain: { ...(st.rehabPain ?? {}), [painDay]: n } }, `douleur ${rplan?.zone} ${painDay}: ${n}`)
  const painLabel = painDay === today ? "aujourd'hui" : painDay === isoDay(addDays(new Date(), -1)) ? 'hier' : fmtDate(painDay, { weekday: 'long', day: 'numeric' })
  const painNav = (
    <span className="pain-nav">
      <button aria-label="Jour précédent" disabled={painDay <= isoDay(addDays(new Date(), -13))} onClick={() => setPainDay(isoDay(addDays(parseDay(painDay), -1)))}>‹</button>
      <span>Douleur {painLabel}</span>
      <button aria-label="Jour suivant" disabled={painDay >= today} onClick={() => setPainDay(isoDay(addDays(parseDay(painDay), 1)))}>›</button>
    </span>
  )

  // déplacer une séance (sans la doubler) : l'envoi sur la montre suit tout seul
  async function moveSession(x: Instance, date: string) {
    const next = x.rehab
      ? { ...st, rehabOverrides: { ...(st.rehabOverrides ?? {}), [x.id]: { ...(st.rehabOverrides ?? {})[x.id], date } } }
      : { ...st, overrides: { ...st.overrides, [x.id]: { ...st.overrides[x.id], date } } }
    await persist(next, `plan: ${x.t.title} déplacée au ${date}`, `« ${x.t.title} » déplacée au ${fmtDate(date, { weekday: 'long', day: 'numeric' })}. La montre sera mise à jour d'ici quelques minutes.`)
    setSess(null)
    setTimeout(() => { triggerSync(config).catch(() => {}) }, 4000) // laisse le calendrier se publier, puis synchro
  }
  const decide = (a: Adjust, ok: boolean) => {
    const base = ok ? a.apply(st) : st
    persist({ ...base, decisions: { ...base.decisions, [a.id]: ok ? 'accepted' : 'refused' } }, `plan: ajustement ${ok ? 'accepté' : 'refusé'} (${a.id})`, ok ? 'Ajustement appliqué.' : 'Ajustement refusé.')
  }
  const start = (p: PlanT) => persist({ ...st, active: { planId: p.id, start: nextMonday(), repeats: [] }, decisions: {}, overrides: {} }, `plan: démarrage ${p.name}`, `« ${p.name} » démarre le lundi ${fmtDate(nextMonday(), { day: 'numeric', month: 'long' })}.`)
  // rééducation : démarre aujourd'hui (séances à J1, J3, J5 de chaque semaine), en parallèle du plan principal
  const startRehab = (p: PlanT, when: string) => {
    if (st.rehab && !window.confirm(`Remplacer la rééducation en cours ?`)) return
    const hist = st.rehab ? [...st.history, { planId: st.rehab.planId, start: st.rehab.start, end: today, status: 'remplacée' }] : st.history
    persist({ ...st, rehab: { planId: p.id, start: when, repeats: [] }, rehabPain: {}, rehabOverrides: {}, history: hist }, `rééducation: démarrage ${p.name}`,
      `« ${p.name} » démarre ${when === today ? "aujourd'hui" : 'demain'}. Les séances arrivent sur la 965 comme celles du plan.`)
    setView(null); setTab('plan'); setRhOk(false)
  }
  const stopRehab = (status = 'arrêtée') => {
    if (!st.rehab || !window.confirm(status === 'terminée' ? 'Clore la rééducation ?' : 'Arrêter la rééducation ? Le plan principal reprend ses mouvements habituels.')) return
    persist({ ...st, rehab: null, history: [...st.history, { planId: st.rehab.planId, start: st.rehab.start, end: today, status }] }, `rééducation: ${status}`, status === 'terminée' ? 'Rééducation terminée. Bravo.' : 'Rééducation arrêtée.')
  }
  const repeatRehabWeek = (i: number) => st.rehab && persist({ ...st, rehab: { ...st.rehab, repeats: [...st.rehab.repeats, i] } }, 'rééducation: semaine refaite', 'La semaine est refaite : les suivantes sont décalées.')
  const stop = () => {
    if (!st.active || !window.confirm('Arrêter ce plan ? L\'historique est conservé.')) return
    persist({ ...st, active: null, history: [...st.history, { planId: st.active.planId, start: st.active.start, end: today, status: 'arrêté' }] }, 'plan: arrêt', 'Plan arrêté. Tu repasses en séances libres.')
  }
  // calendrier publié pour l'envoi automatique : mis à jour dès que le plan ou ses ajustements changent
  const sched = useMemo(() => (loaded ? scheduleOf(st, cal, rcal) : null), [loaded, st, cal, rcal])
  useEffect(() => {
    if (!sched || (!st.active && !st.rehab && !sched.jobs.length && !st.history.length)) return
    publishSchedule(config, sched).catch((e) => flash((e as Error).message, true))
  }, [sched, config]) // eslint-disable-line react-hooks/exhaustive-deps
  async function sendNow() {
    setBusy(true)
    try { if (sched) await publishSchedule(config, sched); await triggerSync(config); flash('Synchro lancée : les séances de la période arrivent sur la 965 d\'ici 2 à 3 min.') }
    catch (e) { flash((e as Error).message, true) }
    setBusy(false)
  }

  // 14 derniers jours (séances libres)
  const strip = useMemo(() => Array.from({ length: 14 }, (_, k) => {
    const d = isoDay(addDays(new Date(), k - 13))
    const cats = data.activities.filter((a) => a.start.startsWith(d)).map((a) => categorize(a, data.profile?.activityRules))
    const walk = cats.includes('walk')
    const c = cats.includes('run') ? 'run' : cats.includes('wod') ? 'wod' : cats.includes('strength') ? 'strength' : cats.includes('mobility') || cats.includes('warmup') ? 'mobility' : ''
    return { d, c, walk }
  }), [data])
  const counts = strip.reduce<Record<string, number>>((m, x) => { if (x.c) m[x.c] = (m[x.c] ?? 0) + 1; return m }, {})
  const SC: Record<string, string> = { run: 'var(--run)', wod: 'var(--wod)', strength: 'var(--lift)', mobility: 'var(--mobility)', '': 'var(--surface-3)' }
  const reprise = PLANS[0]
  const allGreen = g.every((x) => x.ok)

  if (!loaded) return <div className="muted">Chargement…</div>

  return (
    <div className="plans">
      <div className="mob-head">
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 22, flexWrap: 'wrap' }}>
          <h1 style={{ margin: 0 }}>Plans</h1>
          <div className="lib-tabs">
            {([['plan', 'Mon plan'], ['library', 'Bibliothèque de plans'], ['goals', 'Objectifs']] as [Tab, string][]).map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}
          </div>
        </div>
      </div>
      {msg && <div className={`notice ${msg.err ? 'err' : 'ok'}`}>{msg.t}</div>}

      {tab === 'plan' && rplan && rcal && st.rehab && (() => {
        const w = rcal.weeks[rcal.cur]
        const rv = rehabView(st)
        const crit = criteria(w, rv)
        const subsUsed = (cal?.weeks.flatMap((x) => x.inst).filter((x) => x.date >= today).flatMap((x) => x.adapted ?? []) ?? [])
        const uniq = [...new Set(subsUsed)].map((x) => x.split('>').map((k) => WMOVES[k]?.fr ?? k).join(' → '))
        const last = rcal.cur === rcal.weeks.length - 1
        return (
          <section className="card rehab-card" style={{ gap: 12 }}>
            <div className="between" style={{ flexWrap: 'wrap', gap: 10 }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <span className="overline" style={{ color: 'var(--warn)' }}>🩹 Rééducation en cours · semaine {rcal.cur + 1} sur {rcal.weeks.length} · {rplan.phases?.find((p) => p.weeks.includes(w.n))?.name}</span>
                <h2 style={{ margin: 0, fontSize: 22 }}>{rplan.name}</h2>
                <span className="muted small">Démarrée le {fmtDate(st.rehab.start, { day: 'numeric', month: 'long' })}{st.rehab.paused ? ' · en pause' : ''}{plan ? ' · en parallèle de ' + plan.name : ''}</span>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button className="btn ghost sm" onClick={() => setView(rplan)}>Voir le plan</button>
                <button className="btn ghost sm" onClick={() => persist({ ...st, rehab: { ...st.rehab!, paused: !st.rehab!.paused } }, 'rééducation: pause')}>{st.rehab.paused ? 'Reprendre' : 'Pause'}</button>
                {rcal.finished ? <button className="btn sm" onClick={() => stopRehab('terminée')}>Terminer ✓</button> : <button className="btn ghost sm" onClick={() => stopRehab()}>Arrêter</button>}
              </div>
            </div>
            {w.inst.map((x) => {
              const [c, l] = ST_LABEL[x.status]
              return (
                <div key={x.id} className={`plan-day ${x.status} clickable`} onClick={() => setSess({ inst: x, t: x.t, rehab: true })}>
                  <span className="plan-date">{fmtDate(x.date)}</span>
                  <span className="plan-kind" style={{ background: 'var(--warn)' }} />
                  <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                    <strong>{x.t.title}</strong>
                    <span className="muted small">{x.t.detail}{x.ov?.date ? ` · déplacée du ${fmtDate(x.baseDate)}` : ''}</span>
                  </div>
                  <span className="small" style={{ color: c, whiteSpace: 'nowrap', fontWeight: 700 }}>{l}</span>
                </div>
              )
            })}
            <div className="pain-row">{painNav}<PainPicker value={(st.rehabPain ?? {})[painDay]} onPick={setRehabPain} /></div>
            <span className="muted small">Douleur {rplan.zone} : note-la après chaque séance et le lendemain matin. ≤ 3/10 et revenue à la normale le lendemain = tu avances.</span>
            <div className="plan-crit">
              <span className="overline">{last ? 'Pour terminer' : `Pour passer à la semaine ${rcal.cur + 2}`}</span>
              {crit.items.filter((x) => !/marche/i.test(x.label)).map((x) => <div key={x.label} className="between small"><span style={{ color: 'var(--soft)' }}>{x.label} <em className="muted">({x.need})</em></span><b style={{ color: x.ok == null ? 'var(--muted)' : x.ok ? 'var(--good)' : 'var(--warn)' }}>{x.value}</b></div>)}
              {crit.pass === false && today >= w.end && <button className="btn ghost sm" style={{ alignSelf: 'flex-start' }} onClick={() => repeatRehabWeek(rcal.cur)}>Refaire cette semaine</button>}
            </div>
            {uniq.length > 0 && <div className="notice small">🔁 Plan principal adapté tant que la rééducation dure : {uniq.join(' · ')}.</div>}
            <span className="muted small">Les autres jours : protocole Bobo en 3' ou 8' (Mobilité › Bobos).</span>
          </section>
        )
      })()}

      {tab === 'plan' && !plan && (
        <div className="mob-hero-row">
          <section className="card" style={{ flex: '3 1 520px', gap: 14 }}>
            <div className="between"><span className="overline">Aucun plan actif</span><span className="pill">Séances libres</span></div>
            <h2 style={{ margin: 0, fontSize: 26 }}>Tu t'entraînes librement</h2>
            <span className="muted small">L'app suit ce que tu fais (Garmin et Apple Watch) sans rien imposer. Les 14 derniers jours :</span>
            <div className="plan-strip">{strip.map((x) => <div key={x.d} title={x.d}><i style={{ background: SC[x.c] }} /><b style={{ background: x.walk ? 'var(--walk)' : 'transparent' }} /><span>{'DLMMJVS'[parseDay(x.d).getDay()]}</span></div>)}</div>
            <div className="small muted" style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
              <span><b style={{ color: 'var(--mobility)' }}>●</b> Mobilité · {counts.mobility ?? 0}</span><span><b style={{ color: 'var(--wod)' }}>●</b> WOD · {counts.wod ?? 0}</span>
              <span><b style={{ color: 'var(--run)' }}>●</b> Course · {counts.run ?? 0}</span><span><b style={{ color: 'var(--lift)' }}>●</b> Muscu · {counts.strength ?? 0}</span><span><b style={{ color: 'var(--walk)' }}>●</b> Marche avec Willow · {strip.filter((x) => x.walk).length} j</span>
            </div>
            <div className="pain-row">{painNav}<PainPicker value={stView.pain[painDay]} onPick={setPain} /></div>
            <span className="muted small">Note de 0 à 10, en 2 secondes. Elle sert à juger quand reprendre, puis à adapter le plan.</span>
          </section>
          <section className="card plan-ready" style={{ flex: '2 1 340px', gap: 12 }}>
            <span className="overline" style={{ color: 'var(--mobility)' }}>Prêt à reprendre ?</span>
            <h2 style={{ margin: 0 }}>{reprise.name}</h2>
            <span className="small" style={{ color: 'var(--soft)' }}>À lancer quand ces feux sont au vert. Rien ne démarre tout seul.</span>
            <ul className="gates">
              {g.map((x) => (
                <li key={x.label}>
                  <button className={`gate ${x.ok ? 'on' : ''}`} disabled={!!x.auto} aria-label={x.label}
                    onClick={() => x.key && persist({ ...st, gates: { ...st.gates, [x.key]: !st.gates[x.key] } }, 'plan: feu de reprise')}>{x.ok ? '✓' : ''}</button>
                  <span>{x.label}{x.info && <em className="muted"> · {x.info}</em>}</span>
                </li>
              ))}
            </ul>
            <span className="muted small">Coche-les toi-même quand c'est le cas.</span>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 'auto' }}>
              <button className="btn ghost" onClick={() => setView(reprise)}>Voir le plan</button>
              <button className="btn" disabled={!allGreen} onClick={() => start(reprise)}>{allGreen ? `Démarrer lundi ${fmtDate(nextMonday(), { day: 'numeric' })}` : `Démarrer (${g.filter((x) => x.ok).length}/${g.length} feux au vert)`}</button>
            </div>
          </section>
        </div>
      )}

      {tab === 'plan' && plan && cal && (() => {
        const cw = cal.weeks[cal.cur]
        const vi = Math.max(0, Math.min(cal.weeks.length - 1, viewWeek ?? cal.cur))
        const w = cal.weeks[vi]
        const ahead = vi > cal.cur
        const crit = criteria(cw, stView)
        const done = cal.weeks.flatMap((x) => x.inst).filter((x) => x.status === 'ok' || x.status === 'warn').length
        const planned = cal.weeks.slice(0, cal.cur + 1).reduce((n, x) => n + x.inst.length, 0)
        return (
          <>
            <section className="card" style={{ gap: 16 }}>
              <div className="between" style={{ alignItems: 'flex-start', flexWrap: 'wrap', gap: 12 }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <span className="overline" style={{ color: COLOR[plan.color] }}>Plan actif · {st.active!.start > today ? `démarre le ${fmtDate(st.active!.start, { day: 'numeric', month: 'long' })}` : `démarré le ${fmtDate(st.active!.start, { day: 'numeric', month: 'long' })}`}{st.active!.paused ? ' · en pause' : ''}</span>
                  <h2 style={{ margin: 0, fontSize: 28 }}>{plan.name}</h2>
                  <span className="muted small">Semaine {cal.cur + 1} sur {cal.weeks.length}{cw.n !== cal.cur + 1 ? ` (contenu de la semaine ${cw.n})` : ''} · {plan.phases?.find((p) => p.weeks.includes(cw.n))?.name} · {done} séances faites sur {planned} prévues</span>
                </div>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                  <button className="btn ghost" onClick={() => persist({ ...st, active: { ...st.active!, paused: !st.active!.paused } }, 'plan: pause')}>{st.active!.paused ? 'Reprendre' : 'Mettre en pause'}</button>
                  <button className="btn ghost" onClick={stop}>Arrêter le plan</button>
                </div>
              </div>
              <div className="plan-weeks">
                {cal.weeks.map((x) => {
                  const d = x.inst.filter((i) => i.status === 'ok' || i.status === 'warn').length
                  const past = x.end < today
                  const color = x.i === cal.cur ? 'var(--run)' : past ? (criteria(x, stView).pass ? 'var(--mobility)' : 'var(--warn)') : 'var(--surface-3)'
                  const ph = plan.phases?.find((p) => p.weeks.includes(x.n))
                  return (
                    <div key={x.i} className={`${x.i === cal.cur ? 'cur' : ''} ${x.i === vi ? 'view' : ''} clickable`} onClick={() => setViewWeek(x.i)} title="Voir les séances de cette semaine">
                      <span className="small" style={{ color: ph ? COLOR[ph.color] : undefined }}>{ph?.name}</span>
                      <div className="plan-wbar"><i style={{ height: `${(d / x.inst.length) * 100}%`, background: color }} /></div>
                      <span className="small"><b>S{x.i + 1}</b>{x.n !== x.i + 1 ? ` (=S${x.n})` : ''} · {d}/{x.inst.length}</span>
                    </div>
                  )
                })}
              </div>
            </section>

            <div className="mob-hero-row" style={{ alignItems: 'flex-start' }}>
              <section className="card" style={{ flex: '3 1 520px', gap: 10 }}>
                <div className="between" style={{ flexWrap: 'wrap', gap: 10 }}>
                  <div className="week-nav">
                    <button aria-label="Semaine précédente" disabled={vi === 0} onClick={() => setViewWeek(vi - 1)}>‹</button>
                    <span className="overline">{vi === cal.cur ? 'Cette semaine' : ahead ? (vi === cal.cur + 1 ? 'Semaine prochaine' : `Semaine ${vi + 1}`) : `Semaine ${vi + 1}`} · {fmtDate(w.monday, { day: 'numeric', month: 'short' })} → {fmtDate(w.end, { day: 'numeric', month: 'short' })}</span>
                    <button aria-label="Semaine suivante" disabled={vi === cal.weeks.length - 1} onClick={() => setViewWeek(vi + 1)}>›</button>
                    {vi !== cal.cur && <button className="link small" onClick={() => setViewWeek(cal.cur)}>Revenir à cette semaine</button>}
                    {ahead && vi < cal.weeks.length - 1 && (
                      <button className="link small" title="Ex. avancer la semaine allégée pour les vacances" onClick={() => {
                        const sw = st.active!.swaps ?? []
                        const on = sw.includes(vi)
                        persist({ ...st, active: { ...st.active!, swaps: on ? sw.filter((x) => x !== vi) : [...sw, vi] } }, `plan: semaines ${vi + 1} et ${vi + 2} échangées`,
                          on ? 'Ordre des semaines rétabli.' : `Semaines ${vi + 1} et ${vi + 2} échangées. La montre suivra.`)
                      }}>⇄ {(st.active!.swaps ?? []).includes(vi) ? 'Annuler l\'échange' : 'Échanger avec la suivante'}</button>
                    )}
                  </div>
                  <div className="send-mode">
                    <span className="muted small">⌚ Envoi sur la 965</span>
                    <div className="seg">{SEND_MODES.map((m) => <button key={m.id} title={m.hint} className={(st.sendMode ?? 'day') === m.id ? 'on' : ''} onClick={() => persist({ ...st, sendMode: m.id }, `plan: envoi ${m.id}`, `Envoi : ${m.label.toLowerCase()} (${m.hint}).`)}>{m.label}</button>)}</div>
                    <button className="btn ghost sm" disabled={busy} onClick={sendNow}>{busy ? '…' : 'Envoyer maintenant'}</button>
                  </div>
                </div>
                {ahead && <div className="notice small">🔮 Prévisionnel : ces séances arrivent si la semaine en cours est validée. Sinon, l'app proposera de la refaire et celles-ci seront décalées. {plan.phases?.find((p) => p.weeks.includes(w.n))?.name ? `Phase : ${plan.phases!.find((p) => p.weeks.includes(w.n))!.name}.` : ''}</div>}
                {w.inst.map((x) => {
                  const [c, l] = ST_LABEL[x.status]
                  const title = x.ov?.mobility ? 'Mobilité sciatique 15\'' : x.t.title
                  return (
                    <div key={x.id} className={`plan-day ${x.status} clickable`} onClick={() => setSess({ inst: x, t: x.t })}>
                      <span className="plan-date">{fmtDate(x.date)}</span>
                      <span className="plan-kind" style={{ background: x.ov?.mobility ? 'var(--mobility)' : KIND_COLOR[x.t.kind] }} />
                      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                        <strong>{title}{x.t.key && <span className="plan-key" title="Séance clé">clé</span>}</strong>
                        <span className="muted small">{x.ov?.mobility ? `remplace « ${x.t.title} »` : x.t.detail}{x.min !== x.t.min ? ` · raccourcie à ${x.min}'` : ''}{x.ov?.date ? ` · déplacée du ${fmtDate(x.baseDate)}` : ''}</span>
                        {x.note && <span className="small" style={{ color: 'var(--warn)' }}>{x.note}</span>}
                        {(x.adapted?.length ?? 0) > 0 && <span className="small" style={{ color: 'var(--warn)' }}>🩹 adaptée : {x.adapted!.map((a) => a.split('>').map((k) => WMOVES[k]?.fr ?? k).join(' → ')).join(', ')}</span>}
                        {walkMinutes(data, x.date) > 0 && <span className="small" style={{ color: 'var(--walk)' }}>+ {walkMinutes(data, x.date)}' de marche avec Willow</span>}
                      </div>
                      <span className="small" style={{ color: c, whiteSpace: 'nowrap', fontWeight: 700 }}>{l}{x.activity?.avgHR && x.t.run ? ` · FC ${x.activity.avgHR}` : ''}</span>
                    </div>
                  )
                })}
                {vi === cal.cur && <>
                <div className="pain-row">{painNav}<PainPicker value={stView.pain[painDay]} onPick={setPain} /></div>
                <div className="plan-crit">
                  <span className="overline">Pour passer à la semaine {cal.cur + 2}</span>
                  {crit.items.map((x) => <div key={x.label} className="between small"><span style={{ color: 'var(--soft)' }}>{x.label} <em className="muted">({x.need})</em></span><b style={{ color: x.ok == null ? 'var(--muted)' : x.ok ? 'var(--good)' : 'var(--warn)' }}>{x.value}</b></div>)}
                  <span className="muted small">Si les critères ne sont pas tenus dimanche, l'app proposera de refaire la semaine plutôt que d'avancer.</span>
                </div>
                </>}
                {vi === cal.cur && vi < cal.weeks.length - 1 && <button className="btn ghost sm" style={{ alignSelf: 'flex-start' }} onClick={() => setViewWeek(vi + 1)}>Voir la semaine prochaine ›</button>}
              </section>
              <aside style={{ flex: '2 1 360px', display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div className="between"><h2 style={{ margin: 0, fontSize: 20 }}>Ajustements proposés</h2>{props.length > 0 && <span className="pill" style={{ background: 'var(--warn)', color: '#000' }}>{props.length}</span>}</div>
                {props.length === 0 && <div className="empty">Rien à ajuster pour l'instant.{st.active!.paused ? ' Plan en pause.' : ''}</div>}
                {props.map((a) => (
                  <div key={a.id} className="adj" style={{ borderLeftColor: ADJ_COLOR[a.kind] }}>
                    <span className="overline" style={{ color: ADJ_COLOR[a.kind] }}>{ADJ_LABEL[a.kind]}</span>
                    <strong>{a.title}</strong>
                    <span className="muted small">{a.why}</span>
                    <span className="adj-change">→ {a.change}</span>
                    <div style={{ display: 'flex', gap: 8 }}><button className="btn sm" onClick={() => decide(a, true)}>Accepter</button><button className="btn ghost sm" onClick={() => decide(a, false)}>Refuser</button></div>
                  </div>
                ))}
                {plan.rules && <div className="card" style={{ gap: 6 }}><span className="overline">Règles du plan</span>{plan.rules.map((r) => <span key={r} className="small" style={{ color: 'var(--soft)' }}>• {r}</span>)}</div>}
              </aside>
            </div>
          </>
        )
      })()}

      {tab === 'library' && <h3 className="mob-h">Plans d'entraînement</h3>}
      {tab === 'library' && (
        <div className="mob-row" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))' }}>
          {MAIN_PLANS.map((p) => (
            <button key={p.id} className="plan-card" style={{ borderColor: p.id === st.active?.planId ? COLOR[p.color] : undefined }} onClick={() => setView(p)}>
              <div className="between"><i style={{ background: COLOR[p.color] }} />{p.id === st.active?.planId ? <span className="pill" style={{ background: COLOR[p.color], color: '#000' }}>En cours</span> : p.draft ? <span className="pill">Contenu à rédiger</span> : p.combinable ? <span className="pill">Combinable</span> : null}</div>
              <strong>{p.name}</strong>
              <span className="small" style={{ color: COLOR[p.color], fontWeight: 700 }}>{p.weeks_label} · {p.per_week}</span>
              <span className="small" style={{ color: 'var(--soft)', lineHeight: 1.5 }}>{p.desc}</span>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 'auto' }}>{p.tags.map((t) => <span key={t} className="chip">{t}</span>)}</div>
            </button>
          ))}
        </div>
      )}

      {tab === 'library' && (
        <>
          <h3 className="mob-h">Rééducation <span className="muted small">2 à 4 semaines, en parallèle du plan principal</span></h3>
          <div className="notice small">🩹 Programmes de reprise pour des bobos sans complication, pas des soins. Chacun liste les signes qui doivent faire consulter avant de commencer.</div>
          <div className="mob-row" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))' }}>
            {REHAB_PLANS.map((p) => (
              <button key={p.id} className="plan-card" style={{ borderColor: p.id === st.rehab?.planId ? 'var(--warn)' : undefined }} onClick={() => { setRhOk(false); setView(p) }}>
                <div className="between"><i style={{ background: 'var(--warn)' }} />{p.id === st.rehab?.planId && <span className="pill" style={{ background: 'var(--warn)', color: '#000' }}>En cours</span>}</div>
                <strong>{p.name}</strong>
                <span className="small" style={{ color: 'var(--warn)', fontWeight: 700 }}>{p.weeks_label} · {p.per_week}</span>
                <span className="small" style={{ color: 'var(--soft)', lineHeight: 1.5 }}>{p.desc}</span>
              </button>
            ))}
          </div>
        </>
      )}

      {tab === 'goals' && (
        <div className="mob-row" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))' }}>
          {(data.profile?.goals ?? []).map((x) => (
            <div key={x.id} className="card" style={{ gap: 6 }}>
              <span className="overline">{x.id === 'semi' ? 'Semi-marathon' : x.id === 'pullups' ? 'Tractions strictes' : 'Poids'}</span>
              <strong style={{ fontSize: 20 }}>{x.id === 'semi' ? `Moins de ${Math.floor(x.targetValue / 3600)} h ${String(Math.round((x.targetValue % 3600) / 60)).padStart(2, '0')}` : x.id === 'pullups' ? `${x.startValue ?? 0} → ${x.targetValue}` : `${x.startValue} → ${x.targetValue} kg`}</strong>
              <span className="muted small">{x.id === 'semi' ? (x.target ? `Visé en ${/^\d{4}-\d{2}/.test(x.target) ? fmtDate(x.target.slice(0, 7) + '-15', { month: 'long', year: 'numeric' }) : x.target}` : 'Repoussé · date à fixer après la reprise') : `Actuel : ${x.currentValue ?? x.startValue}`}</span>
            </div>
          ))}
        </div>
      )}

      {sess && (
        <div className="drawer-bg" onClick={() => setSess(null)}>
          <div className="drawer" onClick={(e) => e.stopPropagation()}>
            <button className="drawer-close" onClick={() => setSess(null)} aria-label="Fermer">✕</button>
            {sess.inst && <span className="muted small" style={{ textTransform: 'capitalize' }}>{fmtDate(sess.inst.date, { weekday: 'long', day: 'numeric', month: 'long' })} · {ST_LABEL[sess.inst.status][1]}</span>}
            {sess.inst && <a className="btn ghost sm" style={{ alignSelf: 'flex-start' }} href="#jour" onClick={() => setSess(null)}>📱 Vue entraînement (plein écran, iPad)</a>}
            <PlanSessionDetail config={config} t={sess.t} min={sess.inst?.min} note={sess.inst?.note} mobilityOverride={sess.inst?.ov?.mobility} />
            {sess.inst && (sess.inst.status === 'planned' || sess.inst.status === 'today' || sess.inst.status === 'missed') && (sess.rehab ? rcal : cal) && (() => {
              const x = sess.inst!
              const cc = (sess.rehab ? rcal : cal) as Calendar
              const wk = cc.weeks.find((w) => w.inst.some((i) => i.id === x.id))!
              const days = Array.from({ length: 7 }, (_, k) => isoDay(addDays(parseDay(wk.monday), k)))
                .concat(Array.from({ length: 3 }, (_, k) => isoDay(addDays(parseDay(wk.end), k + 1))))
                .filter((d) => d >= today && d !== x.date)
              const busyOn = (d: string) => [...(cal?.weeks ?? []), ...(rcal?.weeks ?? [])].flatMap((w) => w.inst).filter((i) => i.date === d && !(i.id === x.id && !!i.rehab === !!x.rehab)).map((i) => i.t.title)
              const prev = isoDay(addDays(parseDay(x.date), -1)), next = isoDay(addDays(parseDay(x.date), 1))
              return (
                <div className="ps-move">
                  <span className="overline">Déplacer cette séance</span>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {prev >= today && <button className="btn ghost sm" onClick={() => moveSession(x, prev)}>← La veille ({fmtDate(prev)})</button>}
                    <button className="btn ghost sm" onClick={() => moveSession(x, next)}>Le lendemain ({fmtDate(next)}) →</button>
                    <select className="fpill" value="" onChange={(e) => e.target.value && moveSession(x, e.target.value)}>
                      <option value="">Autre jour…</option>
                      {days.map((d) => <option key={d} value={d}>{fmtDate(d, { weekday: 'long', day: 'numeric' })}{busyOn(d).length ? ` · déjà : ${busyOn(d).join(', ')}` : ''}</option>)}
                    </select>
                  </div>
                  {busyOn(next).length > 0 && <span className="small" style={{ color: 'var(--warn)' }}>Le {fmtDate(next)}, il y a déjà « {busyOn(next).join(', ')} » : deux séances le même jour. Mieux vaut un jour libre (samedi, dimanche) si tu peux.</span>}
                  {x.ov?.date && <button className="link" onClick={() => moveSession(x, x.baseDate)}>Remettre au jour prévu ({fmtDate(x.baseDate)})</button>}
                </div>
              )
            })()}
            {sess.inst && (sess.inst.status === 'planned' || sess.inst.status === 'today') && st.sendMode !== 'off' && <span className="muted small">⌚ Arrive sur la 965 automatiquement {(st.sendMode ?? 'day') === 'day' ? 'la veille au soir' : 'le dimanche précédent'}, échauffement et retour au calme compris.</span>}
          </div>
        </div>
      )}

      {view && (
        <div className="drawer-bg" onClick={() => setView(null)}>
          <div className="drawer" onClick={(e) => e.stopPropagation()}>
            <button className="drawer-close" onClick={() => setView(null)} aria-label="Fermer">✕</button>
            <span className="overline" style={{ color: COLOR[view.color] }}>{view.weeks_label} · {view.per_week}</span>
            <h2 style={{ margin: 0 }}>{view.name}</h2>
            <span className="small" style={{ color: 'var(--soft)' }}>{view.desc}</span>
            {view.category === 'rehab' && (
              <div className="card" style={{ gap: 8, background: 'var(--surface-2)' }}>
                <span className="overline" style={{ color: 'var(--bad)' }}>🚩 Consulte avant de commencer si…</span>
                {view.gates?.map((x) => <span key={x} className="small">• {x}</span>)}
                <label className="small" style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 4 }}><input type="checkbox" checked={rhOk} onChange={(e) => setRhOk(e.target.checked)} />Je n'ai aucun de ces signes</label>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button className="btn sm" disabled={!rhOk} onClick={() => startRehab(view, today)}>Démarrer aujourd'hui</button>
                  <button className="btn ghost sm" disabled={!rhOk} onClick={() => startRehab(view, isoDay(addDays(new Date(), 1)))}>Démarrer demain</button>
                </div>
                <span className="muted small">3 séances par semaine (jour 1, 3 et 5), en plus du plan principal{plan ? ` « ${plan.name} »` : ''}, qui remplace les mouvements qui chargent la zone.</span>
              </div>
            )}
            {view.draft && <div className="notice">Contenu détaillé pas encore rédigé. Dis-moi quand tu veux le préparer : il sera construit sur le même modèle que « Reprise en douceur ».</div>}
            {view.weeks?.map((wk) => (
              <div key={wk.n} className="plan-week-detail">
                <div className="between"><strong>Semaine {wk.n} · {view.phases?.find((p) => p.weeks.includes(wk.n))?.name}</strong><span className="muted small">{wk.sessions.reduce((n, s) => n + s.min, 0)}' au total</span></div>
                {wk.sessions.map((s, k) => (
                  <div key={k} className="plan-sess clickable" onClick={() => { setView(null); setSess({ t: s }) }}><span className="plan-kind" style={{ background: KIND_COLOR[s.kind] }} /><span className="muted small" style={{ width: 34 }}>{view.category === 'rehab' ? `J${s.d + 1}` : 'LMMJV'[s.d]}</span><div style={{ flex: 1 }}><span className="small"><b>{s.title}</b>{s.key ? ' · clé' : ''}</span><div className="muted small">{s.detail}</div></div><span className="muted small">{s.min}'</span></div>
                ))}
                <span className="muted small">Passage : {wk.criteria.sessions} séances mini, douleur ≤ {wk.criteria.pain}/10{wk.criteria.runHr ? ', au moins la moitié des courses sous la FC cible' : ''}.</span>
              </div>
            ))}
            {view.rules && <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}><span className="overline">Règles</span>{view.rules.map((r) => <span key={r} className="small" style={{ color: 'var(--soft)' }}>• {r}</span>)}</div>}
          </div>
        </div>
      )}
    </div>
  )
}
