import { Fragment, type CSSProperties, type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { addDays, isoDay, mondayOf, parseDay, quickByDay, quickText, sessionsOf, type Activity, type AppData, type Session } from '../lib/data'
import type { RepoConfig } from '../lib/github'
import { buildCalendar, loadState, PLANS, type Instance } from '../lib/plans'
import { boColor, rated, rpeWord, tracks, zoneName } from '../lib/bobos'
import { loadDetails, loadFeel, type Feel } from '../lib/sessions'
import { Ic, Roll, useFlip, Legend, Modal, MCard, NotchCard, Stat, Title, fmtMin, useSize, type IconName } from '../components/ui'
import { ACT, ACT_COL, CAT_ACT } from './Home'
import { useViewport } from '../components/stage'
import { DatePick, rangeLabel, type Range } from '../components/DatePick'
import type { Alert } from '../lib/alerts'
import { Slide } from './Health'
import { SessionStats } from './SessionStats'

/** Journal : tendances d'entraînement (haut) et liste des séances (bas). Une séance s'ouvre en #seances/<id>. */

export const ZC = ['#94A3B8', '#60A5FA', '#4ADE80', '#FB923C', '#F87171']
export const ZL = ['Récupération', 'Endurance', 'Tempo', 'Seuil', 'VO2max']
export const TE_FR: Record<string, [string, string]> = {
  ANAEROBIC_CAPACITY: ['Capacité anaérobie', '#A78BFA'], VO2MAX: ['VO2max', '#F87171'], THRESHOLD: ['Seuil', '#FB923C'], LACTATE_THRESHOLD: ['Seuil', '#FB923C'],
  TEMPO: ['Tempo', '#4ADE80'], AEROBIC_BASE: ['Base aérobie', '#60A5FA'], RECOVERY: ['Récupération', '#94A3B8'], SPEED: ['Vitesse', '#F472B6'], UNKNOWN: ['Sans effet notable', '#52525B'],
}
export const te = (a?: Activity) => TE_FR[a?.teLabel ?? 'UNKNOWN'] ?? TE_FR.UNKNOWN
const MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.']
const JOURS = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.']
const dec = (n: number, d = 1) => n.toFixed(d).replace('.', ',').replace(/,0$/, '')

/** Les courbes des séances sont synchronisées depuis cette date (garmin_sync.py, DETAILS_SINCE). */
export const DETAILS_SINCE = '2026-09-01'

type Period = 'w' | 'pw' | '7' | '4' | '3' | '6' | '1'
const PERIODS: [Period, string, number][] = [['w', 'Semaine en cours', 7], ['pw', 'Semaine précédente', 7], ['7', '7 jours', 7], ['4', '4 semaines', 28], ['3', '3 mois', 91], ['6', '6 mois', 182], ['1', '1 an', 365]]
type Filter = 'tout' | 'Muscu' | 'WOD' | 'Course' | 'Mobilité' | 'Marche · Willow' | 'Quickies'

export const actOf = (s: Session) => CAT_ACT[s.category] ?? 'Muscu'
export const mainAct = (s: Session) => s.activities.find((a) => a.load || a.avgHR) ?? s.activities[0]
export const sessTitle = (s: Session) => (s.category === 'walk' ? 'Marche avec Willow' : s.category === 'quick' ? 'Quickies' : s.activities.filter((a) => !/échauffement|warm/i.test(a.name)).map((a) => a.name).join(' + ') || s.activities[0].name)

export function Journal({ config, data, initial, alerts }: { config: RepoConfig; data: AppData; initial?: string; alerts?: Alert[] | null }) {
  const rules = data.profile?.activityRules
  const all = useMemo(() => quickByDay(sessionsOf(data.activities, rules).filter((s) => s.category !== 'warmup' && s.category !== 'other')).sort((a, b) => b.start.localeCompare(a.start)), [data, rules])
  const [plan, setPlan] = useState<Instance[]>([])
  const [feel, setFeel] = useState<Record<string, Feel>>({})
  useEffect(() => { loadFeel(config).then((r) => setFeel(r.data)).catch(() => {}) }, [config, initial])
  useEffect(() => {
    loadState(config).then((r) => {
      const st = r.data
      const p = st.active && PLANS.find((x) => x.id === st.active!.planId)
      if (p && st.active) setPlan(buildCalendar(p, { ...st, overrides: st.overrides ?? {}, decisions: st.decisions ?? {} }, data).weeks.flatMap((w) => w.inst))
    }).catch(() => {})
  }, [config, data])

  if (initial) {
    const [aid, focus] = initial.split('~'), s = all.find((x) => x.activities.some((a) => String(a.id) === aid))
    if (s) return <SessionStats key={initial} config={config} data={data} s={s} all={all} plan={plan} focus={focus} />
  }
  return <Overview config={config} data={data} all={all} plan={plan} feel={feel} alerts={alerts} />
}

let keep: Range | null = null

function Overview({ config, data, all, plan, feel, alerts }: { feel: Record<string, Feel>; config: RepoConfig; data: AppData; all: Session[]; plan: Instance[]; alerts?: Alert[] | null }) {
  // dates choisies au calendrier : gardées pendant qu'on ouvre une séance et qu'on revient
  const [rg, setRg0] = useState<Range | null>(keep), setRg = (r: Range | null) => { keep = r; setRg0(r) }
  const [period, setPeriod] = useState<Period>(() => (localStorage.getItem('hf.journal.p') as Period) || '3')
  const [filter, setFilter] = useState<Filter>('tout')
  const [allOpen, setAllOpen] = useState(false)
  const [allF, setAllF] = useState<Filter>('tout')
  const [modal, setModal] = useState<string | null>(null)
  const days = rg ? Math.round((parseDay(rg[1]).getTime() - parseDay(rg[0]).getTime()) / 864e5) + 1 : PERIODS.find((p) => p[0] === period)?.[2] ?? 91
  const today = new Date()
  const isW = !rg && (period === 'w' || period === 'pw'), mon1 = addDays(mondayOf(today), period === 'pw' ? -7 : 0)
  const from = rg ? rg[0] : isoDay(isW ? mon1 : addDays(today, -days + 1)), to = rg ? rg[1] : isoDay(isW ? addDays(mon1, 6) : today)
  const inP = all.filter((s) => s.start.slice(0, 10) >= from && s.start.slice(0, 10) <= to)
  const train = inP.filter((s) => s.category !== 'walk' && s.category !== 'quick')
  const rows = useFlip<HTMLDivElement>(`${from}${to}${filter}`)
  const list = inP.filter((s) => filter === 'tout' || actOf(s) === filter)
  const setP = (p: Period) => { setRg(null); setPeriod(p); try { localStorage.setItem('hf.journal.p', p) } catch { /* stockage indisponible */ } }

  const dots = useMemo(() => { const o: Record<string, string[]> = {}; for (const s of all) { const d = s.start.slice(0, 10), c = ACT_COL[actOf(s)]; if (!(o[d] ??= []).includes(c)) o[d].push(c) } return o }, [all])
  // séries à vérifier : leur jour, d'après la séance que l'alerte ouvre
  const warn = useMemo(() => { const o: { day: Record<string, string>; row: Record<string, string> } = { day: {}, row: {} }; for (const a of alerts ?? []) { const id = /^#seances\/([^~]+)/.exec(a.href)?.[1], s = id && all.find((x) => x.activities.some((y) => String(y.id) === id)); if (s) { o.day[s.start.slice(0, 10)] = a.t; o.row[s.start] = a.t } } return o }, [alerts, all])

  // volume : par jour (7 j), par semaine (4 sem., 3 mois) ou par mois (1 an)
  const buckets = useMemo(() => {
    type B = { label: string; cur: boolean; m: Record<string, number> }
    const out: B[] = []
    // dates choisies : par jour jusqu'à trois semaines, par semaine jusqu'à six mois, puis par mois
    const a = parseDay(from), z = parseDay(to), stp = days <= 21 ? 'd' : days <= 190 ? 'w' : 'm'
    if (rg) {
      if (stp === 'd') for (let d = a; d <= z; d = addDays(d, 1)) out.push({ label: days > 9 ? `${d.getDate()}` : `${JOURS[d.getDay()]} ${d.getDate()}`, cur: false, m: {} })
      else if (stp === 'w') for (let d = mondayOf(a); d <= z; d = addDays(d, 7)) out.push({ label: `${d.getDate()}/${d.getMonth() + 1}`, cur: false, m: {} })
      else for (let d = new Date(a.getFullYear(), a.getMonth(), 1); d <= z; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) out.push({ label: MOIS[d.getMonth()], cur: false, m: {} })
    } else     if (isW) for (let k = 0; k < 7; k++) { const d = addDays(mon1, k); out.push({ label: JOURS[d.getDay()], cur: isoDay(d) === isoDay(today), m: {} }) }
    else if (period === '7') for (let k = 6; k >= 0; k--) { const d = isoDay(addDays(today, -k)); out.push({ label: JOURS[parseDay(d).getDay()], cur: k === 0, m: {} }) }
    else if (period === '1') for (let k = 11; k >= 0; k--) { const d = new Date(today.getFullYear(), today.getMonth() - k, 1); out.push({ label: MOIS[d.getMonth()], cur: k === 0, m: {} }) }
    else { const n = period === '4' ? 4 : period === '6' ? 26 : 13; const mon = mondayOf(today); for (let k = n - 1; k >= 0; k--) { const d = addDays(mon, -7 * k); out.push({ label: `${d.getDate()}/${d.getMonth() + 1}`, cur: k === 0, m: {} }) } }
    for (const s of inP) {
      const d = parseDay(s.start)
      let i: number
      if (rg) i = stp === 'd' ? Math.round((d.getTime() - a.getTime()) / 864e5) : stp === 'w' ? Math.round((mondayOf(d).getTime() - mondayOf(a).getTime()) / (7 * 864e5)) : (d.getFullYear() - a.getFullYear()) * 12 + d.getMonth() - a.getMonth()
      else if (isW) i = Math.round((d.getTime() - mon1.getTime()) / 86400000)
      else if (period === '7') i = 6 - Math.round((parseDay(isoDay(today)).getTime() - d.getTime()) / 86400000)
      else if (period === '1') i = 11 - ((today.getFullYear() - d.getFullYear()) * 12 + today.getMonth() - d.getMonth())
      else i = out.length - 1 - Math.round((mondayOf(today).getTime() - mondayOf(d).getTime()) / (7 * 86400000))
      if (i < 0 || i >= out.length) continue
      const k = actOf(s)
      out[i].m[k] = (out[i].m[k] ?? 0) + s.durationS / 60
    }
    return out
  }, [inP, period, rg]) // eslint-disable-line react-hooks/exhaustive-deps
  const totMin = inP.reduce((t, s) => t + s.durationS / 60, 0)
  const weeks = days / 7

  const load = Object.entries(data.health).filter(([d, h]) => h.acuteLoad && d >= isoDay(addDays(today, -Math.max(days, 28) + 1))).sort(([a], [b]) => a.localeCompare(b)).map(([d, h]) => [d, h.acuteLoad!] as [string, number])
  const vo2 = useMemo(() => {
    const m = new Map<string, number>()
    for (const a of data.activities) if (a.vo2max && a.start.slice(0, 10) >= isoDay(addDays(today, -Math.max(days, 91)))) { const k = isoDay(mondayOf(parseDay(a.start))); m.set(k, Math.max(m.get(k) ?? 0, a.vo2max)) }
    return [...m.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([, v]) => v)
  }, [data, days]) // eslint-disable-line react-hooks/exhaustive-deps
  const lb = data.status.loadBalance
  const pastPlan = plan.filter((x) => x.date <= isoDay(today) && x.date <= to && x.date >= from)
  const planDone = pastPlan.filter((x) => x.activity)
  // bilans des séances du plan : non rempli = normale, sans bobo
  const bilOf = useMemo(() => Object.fromEntries(rated(plan, feel).filter((r) => r.x.activity).map((r) => { const V = Object.values(r.bobos), n = V.filter((v) => v > 0).length, c = V.length - n; return [String(r.x.activity!.id), `effort ${r.rpe}${n ? `, ${n} bobo${n > 1 ? 's' : ''}` : ''}${c ? `, ${c} courbature${c > 1 ? 's' : ''}` : ''}`] })), [plan, feel]) as Record<string, string>
  const zones = [0, 1, 2, 3, 4].map((i) => inP.filter((s) => s.category !== 'walk').reduce((t, s) => t + s.activities.reduce((u, a) => u + (a.hrZonesS?.[i] ?? 0), 0), 0))
  const zt = zones.reduce((a, b) => a + b, 0) || 1
  const effects = Object.entries(train.reduce((m, s) => { const k = mainAct(s).teLabel ?? 'UNKNOWN'; m[k] = (m[k] ?? 0) + 1; return m }, {} as Record<string, number>)).sort((a, b) => b[1] - a[1])
  const hrMax = data.profile?.athlete.hrMax ?? 186
  const plabel = rg ? rangeLabel(rg) : isW ? (period === 'w' ? 'semaine en cours' : 'semaine précédente') : PERIODS.find((p) => p[0] === period)?.[1] ?? '3 mois'

  return (
    <div className="jr-page">
      <div className="hf-head" style={{ alignItems: 'center' }}>
        <h1 className="hf-rise">Journal</h1>
        <span className="sub">Tes tendances d'entraînement et toutes tes séances</span>
        <div style={{ flex: 1 }} />
        <Slide items={PERIODS.map(([k, l]) => ({ k, l }))} value={rg ? ('' as Period) : period} onPick={setP} label="Période" className="jr-per" />
        <DatePick value={rg} onPick={setRg} dots={dots} warn={warn.day} first={all.length ? all[all.length - 1].start.slice(0, 10) : isoDay(today)} count={(r) => { const L = all.filter((s) => s.start.slice(0, 10) >= r[0] && s.start.slice(0, 10) <= r[1]); return L.length ? `${L.length} séance${L.length > 1 ? 's' : ''}, ${fmtMin(L.reduce((t, s) => t + s.durationS / 60, 0))}` : 'Rien ce jour-là' }} />
      </div>

      <div className="jr-top">
        <NotchCard notch="tr" knob={{ label: 'Détail du volume', color: 'var(--or2)', onClick: () => setModal('vol') }} inner={{ padding: '20px 22px', display: 'flex', flexDirection: 'column', gap: 10 }}>
          <Title icon="chart" color="var(--or2)">Volume d'entraînement</Title>
          <div className="jr-big"><b><Roll v={fmtMin(totMin)} /></b><span>{rg ? plabel : isW ? (period === 'w' ? 'cette semaine' : 'la semaine précédente') : `sur ${plabel}`}{period !== '7' && !isW && !rg ? ` · ${fmtMin(totMin / (period === '1' ? 12 : weeks))} par ${period === '1' ? 'mois' : 'semaine'}` : ''}</span></div>
          <VolumeChart buckets={buckets} />
          <Legend items={ACT} />
        </NotchCard>
        <NotchCard notch="tr" knob={{ label: 'Comprendre la charge', color: 'var(--or2)', onClick: () => setModal('load') }} inner={{ padding: '20px 22px', display: 'flex', flexDirection: 'column', gap: 10 }}>
          <Title icon="flame" color="var(--or2)">Charge aiguë</Title>
          <div className="jr-big"><b><Roll v={load.at(-1)?.[1] ?? '–'} /></b><span>7 derniers jours</span></div>
          <LoadChart pts={load} />
        </NotchCard>
        <NotchCard notch="tr" knob={{ label: 'Ce que ça veut dire', color: '#A78BFA', onClick: () => setModal('bal') }} inner={{ padding: '20px 22px', display: 'flex', flexDirection: 'column', gap: 12 }}>
          <Title icon="gauge" color="#A78BFA">Équilibre de charge</Title>
          {lb ? <>
            <span className="small muted" style={{ marginTop: -4 }}>4 dernières semaines, cibles Garmin</span>
            <Bal l="Anaérobie" v={lb.monthlyLoadAnaerobic} lo={lb.monthlyLoadAnaerobicTargetMin} hi={lb.monthlyLoadAnaerobicTargetMax} c="#A78BFA" />
            <Bal l="Aérobie intense" v={lb.monthlyLoadAerobicHigh} lo={lb.monthlyLoadAerobicHighTargetMin} hi={lb.monthlyLoadAerobicHighTargetMax} c="#FB923C" />
            <Bal l="Aérobie légère" v={lb.monthlyLoadAerobicLow} lo={lb.monthlyLoadAerobicLowTargetMin} hi={lb.monthlyLoadAerobicLowTargetMax} c="#60A5FA" />
          </> : <span className="small muted">Pas encore synchronisé.</span>}
        </NotchCard>
        <NotchCard notch="tr" knob={{ label: 'Voir le plan', color: '#F87171', href: '#plan' }} inner={{ padding: '20px 22px', display: 'flex', flexDirection: 'column', gap: 10 }}>
          <Title icon="heart" color="#F87171">VO2max</Title>
          <div className="jr-big"><b><Roll v={data.status.vo2max ? dec(data.status.vo2max) : '–'} /></b><span>ml/kg/min{vo2.length > 1 ? ` · ${dec(vo2[0])} au début` : ''}</span></div>
          <Spark vals={vo2} h={64} col="#F87171" fill />
          <div style={{ height: 1, background: 'var(--border)', margin: '2px 0' }} />
          <span className="hf-lab">Plan sur la période</span>
          <div style={{ display: 'flex', gap: 8 }}>
            <Stat l="Séances" v={`${planDone.length} / ${pastPlan.length}`} c={pastPlan.length && planDone.length >= pastPlan.length ? 'var(--lime)' : undefined} />
            <Stat l="Minutes" v={Math.round(planDone.reduce((t, x) => t + (x.activity?.durationS ?? 0) / 60, 0))} u={`/ ${pastPlan.reduce((t, x) => t + x.min, 0)}`} />
          </div>
        </NotchCard>
      </div>

      <div className="jr-bottom">
        <NotchCard notch="br" knob={{ label: 'Tout afficher', color: 'var(--text)', fg: 'var(--bg)', onClick: () => setAllOpen(true) }} inner={{ padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <Title icon="list" color="var(--text)">Séances <span className="muted" style={{ fontWeight: 400 }}>· {list.length}</span></Title>
            <div className="jr-chips">
              <button className={filter === 'tout' ? 'on' : ''} onClick={() => setFilter('tout')}>Tout</button>
              {ACT.map(([k, c]) => <button key={k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k as Filter)}><i style={{ background: c }} />{k.split(' ·')[0]}</button>)}
            </div>
          </div>
          <div className="jr-row head"><span>Date</span><span>Séance</span><span>Durée</span><span>FC moy.</span><span className="jr-sp">FC dans le temps</span><span>Charge</span><span className="jr-te">Effet</span><span /></div>
          <div className="jr-list" ref={rows}>
            {list.length === 0 && <div className="muted small" style={{ padding: 12 }}>Aucune séance sur cette période pour ce filtre.</div>}
            {list.map((s, i) => <Row key={s.start} s={s} config={config} i={i} warn={warn.row[s.start]} bil={bilOf[String(mainAct(s).id)] ?? s.activities.map((x) => bilOf[String(x.id)]).find(Boolean)} />)}
          </div>
        </NotchCard>
        <div className="jr-side">
          <NotchCard notch="tr" knob={{ label: 'Comprendre les zones', color: '#F87171', onClick: () => setModal('zones') }} inner={{ padding: '20px 22px', display: 'flex', flexDirection: 'column', gap: 12 }}>
            <Title icon="heart" color="#F87171" extra={<span className="small muted" style={{ marginRight: 50 }}>{plabel} · {train.length} séances</span>}>Zones cardiaques</Title>
            <ZoneBar z={zones} />
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {zones.map((z, i) => (
                <div key={i} className="jr-zrow"><b style={{ color: ZC[i] }}>Z{i + 1}</b><span className="muted">{ZL[i]} <small>· {Math.round(hrMax * (0.5 + 0.1 * i))}-{Math.round(hrMax * (0.6 + 0.1 * i))}</small></span><b><Roll v={fmtMin(z / 60)} /></b><span className="muted">{Math.round((100 * z) / zt)} %</span></div>
              ))}
            </div>
          </NotchCard>
          <NotchCard notch="br" knob={{ label: 'Comprendre les effets', color: 'var(--or2)', onClick: () => setModal('te') }} inner={{ padding: '20px 22px', display: 'flex', flexDirection: 'column', gap: 12 }}>
            <Title icon="bolt" color="var(--or2)" extra={<span className="small muted">{plabel}</span>}>Effet principal des séances</Title>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {effects.map(([k, n]) => { const [l, c] = TE_FR[k] ?? TE_FR.UNKNOWN; return <div key={k} className="jr-erow"><span><i style={{ background: c }} />{l}</span><span className="jr-track"><i className="hf-growx" style={{ width: `${Math.max(4, (100 * n) / Math.max(1, train.length))}%`, background: c }} /></span><b>{n}</b></div> })}
              {effects.length === 0 && <span className="small muted">Aucune séance sur la période.</span>}
            </div>
            <span className="small muted" style={{ marginTop: 'auto', lineHeight: 1.45, marginRight: 50 }}>Garmin classe chaque séance selon le bénéfice principal mesuré par la montre.</span>
          </NotchCard>
        </div>
      </div>

      <Bilans rows={rated(plan, feel).filter((r) => r.x.date >= from && r.x.date <= to)} />

      <Modal open={allOpen} wide className="jr-allm" onClose={() => setAllOpen(false)} title="Toutes les séances">
        <div className="jr-allm-in">
          <div className="bib-md-h">
            <div>
              <span className="hf-lab">Journal · depuis le {all.length ? parseDay(all[all.length - 1].start).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : '–'}</span>
              <h2>Toutes les séances</h2>
            </div>
            <button className="hf-close" aria-label="Fermer" onClick={() => setAllOpen(false)}><Ic n="close" s={16} /></button>
          </div>
          <div className="jr-chips">
            <button className={allF === 'tout' ? 'on' : ''} onClick={() => setAllF('tout')}>Tout · {all.length}</button>
            {ACT.map(([k, c]) => <button key={k} className={allF === k ? 'on' : ''} onClick={() => setAllF(k as Filter)}><i style={{ background: c }} />{k.split(' ·')[0]} · {all.filter((s) => actOf(s) === k).length}</button>)}
          </div>
          <div className="jr-row head"><span>Date</span><span>Séance</span><span>Durée</span><span>FC moy.</span><span className="jr-sp">FC dans le temps</span><span>Charge</span><span className="jr-te">Effet</span><span /></div>
          <div className="jr-list">
            {(() => {
              const l = all.filter((s) => allF === 'tout' || actOf(s) === allF)
              const out: ReactNode[] = []
              let cur = ''
              l.forEach((s, i) => {
                const m = s.start.slice(0, 7)
                if (m !== cur) {
                  cur = m
                  const inM = l.filter((x) => x.start.startsWith(m))
                  out.push(<div key={'m' + m} className="jr-month">{parseDay(m + '-01').toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })}<span>{inM.length} séance{inM.length > 1 ? 's' : ''} · {fmtMin(inM.reduce((t, x) => t + x.durationS / 60, 0))}</span></div>)
                }
                out.push(<Row key={s.start + i} s={s} config={config} i={Math.min(i, 12)} bil={s.activities.map((x) => bilOf[String(x.id)]).find(Boolean)} />)
              })
              return out.length ? out : <div className="muted small" style={{ padding: 12 }}>Aucune séance pour ce filtre.</div>
            })()}
          </div>
        </div>
      </Modal>
      <Modal open={modal === 'vol'} onClose={() => setModal(null)} title="Volume" icon="chart" color="#FF8B2B">
        <MCard><span className="hf-lab">Par type · {plabel}</span>{ACT.map(([k, c]) => { const m = inP.filter((s) => actOf(s) === k); return <div key={k} className="jr-mrow"><span><i style={{ background: c }} />{k}</span><b>{fmtMin(m.reduce((t, s) => t + s.durationS / 60, 0))}</b><span className="muted">{m.length} séance{m.length > 1 ? 's' : ''}</span></div> })}</MCard>
      </Modal>
      <Modal open={modal === 'load'} onClose={() => setModal(null)} title="Charge aiguë" icon="flame" color="#FF8B2B">
        <MCard><span className="small" style={{ lineHeight: 1.5 }}>Somme de la charge d'entraînement des 7 derniers jours, pondérée vers les plus récents. Garmin la compare à ta charge chronique (les 4 semaines) : trop au-dessus, le risque de blessure monte ; trop en dessous, tu perds en forme.</span></MCard>
      </Modal>
      <Modal open={modal === 'bal'} onClose={() => setModal(null)} title="Équilibre de charge" icon="gauge" color="#A78BFA">
        <MCard><span className="small" style={{ lineHeight: 1.5 }}>Garmin répartit ta charge des 4 dernières semaines en trois types d'effort et propose une cible pour chacun selon ton niveau. Un manque en aérobie intense se comble avec du tempo ou des intervalles (Z3-Z4) ; un manque en anaérobie, avec des efforts courts et très intenses.</span></MCard>
      </Modal>
      <Modal open={modal === 'zones'} onClose={() => setModal(null)} title="Zones cardiaques" icon="heart" color="#F87171">
        <MCard>{ZL.map((l, i) => <div key={l} className="jr-mrow"><span><i style={{ background: ZC[i] }} />Z{i + 1} · {l}</span><b>{50 + 10 * i} à {60 + 10 * i} %</b><span className="muted">de la FC max ({hrMax})</span></div>)}</MCard>
      </Modal>
      <Modal open={modal === 'te'} onClose={() => setModal(null)} title="Effets d'entraînement" icon="bolt" color="#FF8B2B">
        <MCard><span className="small" style={{ lineHeight: 1.5 }}>Après chaque séance, la montre estime l'effet aérobie et anaérobie (0 à 5) et en déduit le bénéfice principal : récupération, base aérobie, tempo, seuil, VO2max, capacité anaérobie ou vitesse.</span></MCard>
      </Modal>
    </div>
  )
}

/** Effort et bobos, séance du plan par séance du plan, avec la tendance et ce qui revient ces jours-là. */
function Bilans({ rows }: { rows: ReturnType<typeof rated> }) {
  const { w } = useViewport(), R = rows.slice(w < 900 ? -6 : w < 1300 ? -8 : -10), T = tracks(R)
  const hd = (x: Instance) => { const d = parseDay(x.date); return `${d.getDate()}/${d.getMonth() + 1}` }
  const cell = (x: Instance, v: string | number, c: string | null, t: string) => { const k = { className: c ? undefined : 'no', style: c ? { background: c } : undefined, title: t }; return x.activity ? <a key={x.id} {...k} href={`#seances/${x.activity.id}`} aria-label={t}>{v}</a> : <i key={x.id} {...k}>{v}</i> }
  return (
    <section className="hf-card jb" style={{ padding: '20px 22px', display: 'flex', flexDirection: 'column', gap: 14 }}>
      <Title icon="heart" color="#FDBA74">Ressenti, courbatures et bobos</Title>
      {!R.length ? <span className="small muted">Aucune séance du plan sur cette période.</span> : <>
        <div className="jb-g"><span /><div className="jb-c">{R.map((r) => <small key={r.x.id}>{hd(r.x)}</small>)}</div><span className="jb-w" />
          <span className="jb-n"><b>Effort</b><small>{String(Math.round((R.reduce((t, r) => t + r.rpe, 0) / R.length) * 10) / 10).replace('.', ',')} en moyenne</small></span>
          <div className="jb-c">{R.map((r) => cell(r.x, r.rpe, r.noted ? (r.rpe <= 3 ? '#C8F26A' : r.rpe <= 6 ? '#FDBA74' : r.rpe <= 8 ? '#FF8B2B' : '#F87171') : null, `${r.x.t.title}, effort ${r.rpe} sur 10, ${r.noted ? rpeWord(r.rpe).toLowerCase() : 'par défaut'}`))}</div>
          <span className="jb-w">En gris : bilan non rempli, compté 5 sur 10</span>
          {T.map((t) => <Fragment key={t.z}><span className="jb-n"><b>{zoneName(t.z)}</b><small>{t.trend}</small></span>
            <div className="jb-c">{R.map((r, i) => { const v = t.vals[i]; return cell(r.x, v ?? '·', v == null ? null : boColor(v), `${zoneName(t.z)}, ${r.x.t.title} : ${v == null ? 'rien' : v ? `${v} sur 10` : 'courbature'}`) })}</div>
            <span className="jb-w">{t.move ?? 'Aucun mouvement en commun'}</span></Fragment>)}</div>
        {!T.length && <span className="small muted">Aucune courbature ni bobo sur ces séances.</span>}{T.some((t) => t.vals.includes(0)) && <span className="small muted">0 : simple courbature, sans effet sur tes séances.</span>}
        {(() => { const n = R.filter((r) => r.note).slice(-2); return n.length > 0 && <div style={{ display: 'grid', gap: 6 }}>{n.map((r) => <span key={r.x.id} className="small"><b>{hd(r.x)}</b> <span className="muted">{r.note}</span></span>)}</div> })()}
      </>}
    </section>
  )
}
function Row({ s, config, i, warn, bil }: { s: Session; config: RepoConfig; i: number; warn?: string; bil?: string }) {
  const a = mainAct(s)
  const k = actOf(s)
  const c = ACT_COL[k]
  const [hr, setHr] = useState<number[] | null>(null)
  const ref = useRef<HTMLAnchorElement>(null)
  // courbe chargée seulement quand la ligne devient visible (et seulement pour les séances qui ont des détails synchronisés)
  useEffect(() => {
    if (!ref.current || s.start < DETAILS_SINCE) return
    let on = true
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return
      io.disconnect()
      // les passages d'une journée de quickies se suivent sur une même courbe
      Promise.all((s.category === 'quick' ? s.activities : [a]).map((x) => loadDetails(config, x.id))).then((L) => on && setHr(L.flatMap((d) => (d?.series.hr ?? []).filter((x): x is number => !!x))))
    }, { rootMargin: '200px' })
    io.observe(ref.current)
    return () => { on = false; io.disconnect() }
  }, [config, a, s])
  const d = parseDay(s.start)
  const [l] = te(a)
  const sub = s.category === 'walk' ? (a.distanceM ? `${dec(a.distanceM / 1000, 2)} km` : 'Marche') : s.category === 'quick' ? quickText(s.activities) : k + (s.activities.length > 1 ? ` · ${s.activities.length} blocs` : '')
  const hrL = s.activities.filter((x) => x.avgHR), hrAvg = s.category === 'quick' && hrL.length ? Math.round(hrL.reduce((t, x) => t + x.avgHR!, 0) / hrL.length) : hrL[0]?.avgHR
  return (
    <a ref={ref} className="jr-row" data-k={s.start} href={`#seances/${a.id}`} style={{ animationDelay: `${Math.min(i, 14) * 30}ms` }}>
      <span className="jr-date"><b>{d.getDate()} {MOIS[d.getMonth()]}</b><small>{JOURS[d.getDay()]} {s.start.slice(11, 16)}</small></span>
      <span className="jr-name"><i className="tl" style={{ ['--k' as string]: c }}><Ic n={iconOf(k)} s={20} /></i><span><b>{sessTitle(s)}</b>{warn ? <small className="wn"><Ic n="warn" s={14} />{warn}</small> : <small>{sub}{bil ? ` · ${bil}` : ''}</small>}</span></span>
      <b>{fmtMin(s.durationS / 60)}</b>
      <span>{hrAvg ?? '–'} <small className="muted">bpm</small></span>
      <span className="jr-sp">{hr && hr.length > 3 ? <Spark vals={hr} h={30} col={c} w={130} /> : null}</span>
      <b>{Math.round(s.load) || '–'}</b>
      <span className="jr-te"><i style={{ background: te(a)[1] }} />{l}</span>
      <Ic n="right" s={16} c="var(--muted)" />
    </a>
  )
}

type Bucket = { label: string; cur: boolean; m: Record<string, number> }
function VolumeChart({ buckets }: { buckets: Bucket[] }) {
  const [ref, { w, h }] = useSize<HTMLDivElement>()
  return <div ref={ref} style={{ flex: 1, minHeight: 90 }}>{w > 0 && h > 0 && <VolumeSvg buckets={buckets} W={w} H={h} />}</div>
}

function VolumeSvg({ buckets, W, H }: { buckets: Bucket[]; W: number; H: number }) {
  const mx = Math.max(1, ...buckets.map((b) => Object.values(b.m).reduce((x, y) => x + y, 0)))
  const step = W / buckets.length, ev = Math.max(1, Math.ceil(38 / step))
  const bw = Math.min(48, step * 0.62)
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label="Minutes d'entraînement par période et par type" style={{ display: 'block', overflow: 'visible' }}>
      {buckets.map((b, i) => {
        const x = i * step + (step - bw) / 2
        let y = H - 20
        const tot = Object.values(b.m).reduce((p, q) => p + q, 0)
        return (
          <g key={i}>
            {ACT.map(([k, c]) => {
              // les barres restent en place d'une période à l'autre : elles changent de taille au lieu de sauter
              const v = b.m[k] ?? 0, h = ((H - 44) * v) / mx
              y -= h
              return <rect key={k} className="hf-grow jr-bar" rx={4} fill={c} style={{ x: `${x}px`, y: `${y}px`, width: `${bw}px`, height: `${v > 0 ? Math.max(h - 2, 1) : 0}px`, animationDelay: `${200 + i * 35}ms` } as CSSProperties}><title>{`${k} : ${fmtMin(v)}`}</title></rect>
            })}
            {tot > 0 && step >= 34 && <text x={x + bw / 2} y={y - 6} textAnchor="middle" fontSize="11" fill="var(--muted)">{tot >= 60 ? `${dec(tot / 60)} h` : `${Math.round(tot)}'`}</text>}
            {(b.cur || (i % ev === 0 && (!buckets.at(-1)!.cur || buckets.length - 1 - i >= ev / 2))) && <text x={x + bw / 2} y={H - 3} textAnchor="middle" fontSize="11" fontWeight={b.cur ? 600 : 400} fill={b.cur ? 'var(--text)' : 'var(--muted)'}>{b.label}</text>}
          </g>
        )
      })}
    </svg>
  )
}

function LoadChart({ pts }: { pts: [string, number][] }) {
  const [ref, { w, h }] = useSize<HTMLDivElement>()
  return <div ref={ref} style={{ flex: 1, minHeight: 0 }}>{pts.length < 2 ? <span className="small muted">Pas assez de données.</span> : w > 0 && h > 20 && <LoadSvg pts={pts} W={w} H={h - 16} />}</div>
}

function LoadSvg({ pts, W, H }: { pts: [string, number][]; W: number; H: number }) {
  const hi = Math.max(...pts.map((p) => p[1])) * 1.15
  const t0 = parseDay(pts[0][0]).getTime(), t1 = parseDay(pts.at(-1)![0]).getTime()
  const X = (d: string) => 4 + ((W - 8) * (parseDay(d).getTime() - t0)) / Math.max(1, t1 - t0)
  const Y = (v: number) => H - 4 - ((H - 8) * v) / hi
  const d = 'M' + pts.map(([x, v]) => `${X(x).toFixed(1)} ${Y(v).toFixed(1)}`).join(' L')
  const months = pts.filter(([x]) => x.endsWith('-01'))
  const last = pts.at(-1)!
  return (
    <svg viewBox={`0 0 ${W} ${H + 16}`} width={W} height={H + 16} role="img" aria-label="Charge aiguë" style={{ display: 'block' }}>
      <path d={`${d} L${X(last[0])} ${H} L${X(pts[0][0])} ${H} Z`} fill="var(--or2)" opacity=".16" />
      <path d={d} fill="none" stroke="var(--or2)" strokeWidth="2.4" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      <circle cx={X(last[0])} cy={Y(last[1])} r="5" fill="var(--or2)" stroke="var(--surface)" strokeWidth="2" />
      {months.map(([x]) => <text key={x} x={X(x)} y={H + 14} fontSize="11" fill="var(--muted)">{MOIS[parseDay(x).getMonth()]}</text>)}
    </svg>
  )
}

function Bal({ l, v, lo, hi, c }: { l: string; v: number; lo: number; hi: number; c: string }) {
  const mx = Math.max(hi * 1.1, v * 1.05, 1)
  const [st, sc] = v < lo ? ['Manque', '#FBBF24'] : v > hi ? ['Excès', '#F87171'] : ['Dans la cible', '#4ADE80']
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}><b>{l}</b><b style={{ color: sc }}>{st}</b></div>
      <div className="jr-bal"><span className="tgt" style={{ left: `${(100 * lo) / mx}%`, width: `${(100 * (hi - lo)) / mx}%` }} /><i className="hf-growx" style={{ width: `${Math.max(2, (100 * v) / mx)}%`, background: c }} /></div>
      <span className="small muted">{Math.round(v)} · cible {lo} à {hi}</span>
    </div>
  )
}

export function ZoneBar({ z, h = 14 }: { z: number[]; h?: number }) {
  const t = z.reduce((a, b) => a + b, 0) || 1
  return <div className="jr-zbar" style={{ height: h }}>{z.map((v, i) => v > 0 && <i key={i} className="hf-growx" style={{ flex: `${v / t} 1 0`, background: ZC[i] }} />)}</div>
}

export function Spark({ vals, h, col, w, fill }: { vals: number[]; h: number; col: string; w?: number; fill?: boolean }) {
  if (vals.length < 2) return <span style={{ height: h }} />
  const step = Math.max(1, Math.floor(vals.length / 80))
  const v = vals.filter((_, i) => i % step === 0)
  const W = w ?? 300
  const lo = Math.min(...v) - 2, hi = Math.max(...v) + 2
  const d = 'M' + v.map((x, i) => `${((W * i) / (v.length - 1)).toFixed(1)} ${(h - 2 - ((h - 4) * (x - lo)) / (hi - lo)).toFixed(1)}`).join(' L')
  return (
    <svg viewBox={`0 0 ${W} ${h}`} width={w ?? '100%'} height={h} preserveAspectRatio="none" aria-hidden="true">
      {fill && <path d={`${d} L${W} ${h} L0 ${h} Z`} fill={col} opacity=".16" />}
      <path d={d} fill="none" stroke={col} strokeWidth="1.8" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

export const iconOf = (k: string): IconName => (k === 'Course' ? 'run' : k === 'Mobilité' ? 'yoga' : k === 'Marche · Willow' ? 'paw' : k === 'WOD' || k === 'Quickies' ? 'bolt' : 'dumb')
