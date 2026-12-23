import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import qrcode from 'qrcode-generator'
import { hrPeaks, lift, RULES, suspects, syncRuns, type Alert, type AlertInput, type Rule, type Suspect, type SyncRun } from '../lib/alerts'
import { addDays, isoDay, parseDay, relativeTime, type Activity, type AppData, type Goal, type Profile } from '../lib/data'
import { checkAccess, clearConfig, connectLink, DEFAULT_REPO, patchJson, readJson, saveConfig, type RepoConfig } from '../lib/github'
import { useMovementLang } from '../lib/lang'
import { SCHEDULE_PATH, STATE_PATH, EMPTY, type PlanState, type SendMode } from '../lib/plans'
import { doable, GEAR, GEAR0, pref, setGear, setPref, setStartPage, startPage, type Gear, type Pref } from '../lib/prefs'
import { EMPTY_REPS, loadReps, MOVES0, offDaysOf, REP_MOVES, REPS_PATH, targetOn, withTarget, type RepsFile } from '../lib/reps'
import { loadCorrections, saveFixes, type SetRow } from '../lib/sessions'
import { saveWeight } from '../lib/weights'
import type { SyncState } from '../components/Layout'
import { Face } from '../components/Avatar'
import { cls } from '../components/stage'
import { Ic, setTheme, useTheme, type Theme } from '../components/ui'

type Sec = 'prof' | 'obj' | 'qck' | 'mat' | 'aff' | 'syn' | 'app' | 'don'
const PATHS: Record<Sec, string> = {
  prof: 'M12 4a4 4 0 1 0 .01 0M4 21c0-4 3.5-7 8-7s8 3 8 7', obj: 'M6 21V4M6 4h11l-2 4 2 4H6', qck: 'M13 3L5 14h6l-1 7 8-11h-6z', mat: 'M4 9v6M7 6v12M17 6v12M20 9v6M7 12h10',
  aff: 'M12 3a9 9 0 1 0 .01 0M12 3v18M12 8h7.5M12 13h9M12 18h6', syn: 'M20 11a8 8 0 0 0-14-4L4 9M4 4v5h5M4 13a8 8 0 0 0 14 4l2-2M20 20v-5h-5', app: 'M7 3h10a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM11 18h2', don: 'M4 6c0-4 16-4 16 0s-16 4-16 0M4 6v12c0 4 16 4 16 0V6M4 12c0 4 16 4 16 0',
}
const SECS: [Sec, string][] = [['prof', 'Profil'], ['obj', 'Objectifs et rythme'], ['qck', 'Quickies'], ['mat', 'Matériel'], ['aff', 'Affichage'], ['syn', 'Synchro'], ['app', 'Appareils'], ['don', 'Données et sources']]
const EFFECT: Record<Sec, [string, string][]> = {
  prof: [['Aujourd’hui', 'prénom et photo'], ['Journal', 'bornes des zones cardiaques'], ['Santé', 'courbe de poids et objectif de pas']],
  obj: [['Plan', 'tes objectifs'], ['Statistiques', 'objectif tractions'], ['État de l’app', 'semaine trop chargée, séance trop longue, volume de course']],
  qck: [['Aujourd’hui', 'compteur du jour et jours réussis'], ['Statistiques', 'ligne d’objectif et mouvements'], ['Montre', 'un quickie prêt à lancer par mouvement choisi']],
  mat: [['Bibliothèque', 'le filtre « Mon matériel »'], ['Créateur de WOD', 'suggestions faisables chez toi'], ['Statistiques', 'la carte « Tes haltères arrivent au bout »']],
  aff: [['Cet appareil seulement', 'tes autres écrans gardent leurs propres choix']],
  syn: [['Toutes les pages', 'elles lisent la dernière synchro'], ['Montre', 'séances à venir dans le calendrier Garmin']],
  app: [['Cet appareil seulement', 'le jeton ne quitte pas ce navigateur']],
  don: [['Statistiques', 'records et courbes, après la prochaine synchro'], ['Journal', 'séries corrigées dans le détail des séances']],
}
const DAYS: [string, string][] = [['mon', 'lundi'], ['tue', 'mardi'], ['wed', 'mercredi'], ['thu', 'jeudi'], ['fri', 'vendredi'], ['sat', 'samedi'], ['sun', 'dimanche']]
const RCOL: Record<string, string> = { pompes: 'var(--k-qck)', squats: 'var(--k-sqt)', pont: 'var(--k-mob)', fentes: 'var(--k-run)', burpees: 'var(--k-rhr)', situps: 'var(--k-oth)' }
const ZONES: [string, string][] = [['Récupération', 'var(--k-wlk)'], ['Endurance', 'var(--k-run)'], ['Tempo', 'var(--k-qck)'], ['Seuil', 'var(--k-str)'], ['VO2max', 'var(--k-rhr)']]
const f1 = (x: number) => String(Math.round(x * 10) / 10).replace('.', ','), nf = (x: number) => Math.round(x).toLocaleString('fr-FR')
const dl = (d: string) => parseDay(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', ...(d.slice(0, 4) === String(new Date().getFullYear()) ? {} : { year: 'numeric' }) })
const pl = (n: number, s: string) => `${n} ${s}${n > 1 ? 's' : ''}`

// ---------- Petits morceaux ----------

const Tr = ({ d, s = 20, c = 'currentColor' }: { d: string; s?: number; c?: string }) => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
const Card = ({ t, x, children, i = 0, className }: { t?: ReactNode; x?: ReactNode; children?: ReactNode; i?: number; className?: string }) => <section className={cls('rg-cd', className)} style={{ '--n': i } as CSSProperties}>{t && <h3>{t}</h3>}{x && <p>{x}</p>}{children}</section>
const Line = ({ t, x, children }: { t: string; x?: ReactNode; children?: ReactNode }) => <div className="rg-ln"><div><b>{t}</b>{x && <small>{x}</small>}</div>{children}</div>
const Switch = ({ on, set, label }: { on: boolean; set: (v: boolean) => void; label: string }) => <button className={cls('rg-sw', on && 'on')} role="switch" aria-checked={on} aria-label={label} onClick={() => set(!on)} />
function Step({ v, set, d = 1, lo, hi, f = String, label, w }: { v: number; set: (v: number) => void; d?: number; lo: number; hi: number; f?: (v: number) => string; label: string; w?: number }) {
  const go = (k: number) => set(Math.round(Math.max(lo, Math.min(hi, v + k * d)) * 100) / 100)
  return <span className="rg-st" role="group" aria-label={label}><button onClick={() => go(-1)} disabled={v <= lo} aria-label={`${label}, moins`}>−</button><b style={{ minWidth: w }} aria-live="polite">{f(v)}</b><button onClick={() => go(1)} disabled={v >= hi} aria-label={`${label}, plus`}>+</button></span>
}
function Pick<K extends string>({ list, cur, set, w = 110, label }: { list: [K, string][]; cur: K; set: (k: K) => void; w?: number; label: string }) {
  return <div className="rg-sg" role="radiogroup" aria-label={label} style={{ gridTemplateColumns: `repeat(${list.length},minmax(0,${w}px))` }}><span style={{ width: `calc((100% - 8px) / ${list.length})`, transform: `translateX(${list.findIndex((x) => x[0] === cur) * 100}%)` }} />{list.map(([k, l]) => <button key={k} role="radio" aria-checked={k === cur} className={cls(k === cur && 'on')} onClick={() => set(k)}>{l}</button>)}</div>
}
const DayRow = ({ on, set, c = 'var(--t)' }: { on: (i: number) => boolean; set: (i: number) => void; c?: string }) => <div className="rg-dy" style={{ '--c': c } as CSSProperties}>{DAYS.map(([, n], i) => <button key={n} className={cls(on(i) && 'on')} aria-pressed={on(i)} aria-label={n} onClick={() => set(i)}>{n[0].toUpperCase()}</button>)}</div>
function Ring({ p, r, w, c, b, s, fs }: { p: number; r: number; w: number; c: string; b: string; s: string; fs: number }) {
  const z = 2 * r + w, len = 2 * Math.PI * r, q = Math.max(0, Math.min(1, p))
  return <div className="rg-rn"><svg width={z} height={z} aria-hidden="true"><circle cx={z / 2} cy={z / 2} r={r} fill="none" stroke="var(--c2)" strokeWidth={w} /><circle cx={z / 2} cy={z / 2} r={r} fill="none" stroke={c} strokeWidth={w} strokeLinecap="round" strokeDasharray={len} strokeDashoffset={len * (1 - q)} opacity={q ? 1 : 0} /></svg><div><b style={{ fontSize: fs }}>{b}</b><small>{s}</small></div></div>
}
/** Compteur qui défile jusqu'à sa nouvelle valeur. */
function Roll({ v }: { v: number }) {
  const [x, setX] = useState(v), cur = useRef(v)
  useEffect(() => {
    const a = cur.current; let r = 0, t0 = 0
    const f = (n: number) => { t0 = t0 || n; const t = Math.min(1, (n - t0) / 600); cur.current = a + (v - a) * (1 - (1 - t) ** 3); setX(cur.current); if (t < 1) r = requestAnimationFrame(f) }
    r = requestAnimationFrame(f); return () => cancelAnimationFrame(r)
  }, [v])
  return <>{nf(x)}</>
}
/** Écriture différée : les gestes rapprochés partent en un seul enregistrement. */
function useWriter<T>(config: RepoConfig, path: string, fallback: T, msg: string, note: (s: 'run' | 'ok' | string) => void, ms = 900) {
  const fns = useRef<((x: T) => T)[]>([]), timer = useRef(0)
  const flush = useCallback(() => {
    window.clearTimeout(timer.current)
    const todo = fns.current; if (!todo.length) return
    fns.current = []; note('run')
    patchJson<T>(config, path, fallback, (x) => todo.reduce((y, f) => f(y), x), msg).then(() => note('ok')).catch((e) => note((e as Error).message))
  }, [config, path]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { window.addEventListener('pagehide', flush); return () => { window.removeEventListener('pagehide', flush); flush() } }, [flush])
  return useCallback((f: (x: T) => T) => { fns.current.push(f); window.clearTimeout(timer.current); timer.current = window.setTimeout(flush, ms) }, [flush, ms])
}
/** Photo recadrée au centre et réduite, pour rester légère dans le dépôt. */
async function shrink(file: File): Promise<string> {
  const url = URL.createObjectURL(file)
  try {
    const im = new Image(); im.src = url; await im.decode()
    const s = Math.min(im.naturalWidth, im.naturalHeight), c = document.createElement('canvas'); c.width = c.height = 192
    c.getContext('2d')!.drawImage(im, (im.naturalWidth - s) / 2, (im.naturalHeight - s) / 2, s, s, 0, 0, 192, 192)
    return c.toDataURL('image/jpeg', 0.84)
  } finally { URL.revokeObjectURL(url) }
}
function download(name: string, rows: (string | number | null | undefined)[][]) {
  const cell = (v: string | number | null | undefined) => { const s = v == null ? '' : typeof v === 'number' ? String(v).replace('.', ',') : v; return /[;"\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s }
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + rows.map((r) => r.map(cell).join(';')).join('\n')], { type: 'text/csv;charset=utf-8' })); a.download = name; a.click()
  window.setTimeout(() => URL.revokeObjectURL(a.href), 5000)
}

// ---------- Connexion (première ouverture, ou remplacement du jeton) ----------

function Connect({ config, onSaved, first }: { config: RepoConfig | null; onSaved: () => void; first?: boolean }) {
  const [token, setToken] = useState(''), [owner, setOwner] = useState(config?.owner ?? DEFAULT_REPO.owner), [repo, setRepo] = useState(config?.repo ?? DEFAULT_REPO.repo), [exp, setExp] = useState('')
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true)
    const c: RepoConfig = { token: token.trim() || config?.token || '', owner: owner.trim(), repo: repo.trim(), ...(exp || (!token.trim() && config?.exp) ? { exp: exp || config?.exp } : {}) }, r = await checkAccess(c)
    setBusy(false); setMsg({ ok: r.ok, text: r.message })
    if (r.ok) { saveConfig(c); onSaved() }
  }
  return (
    <div className="rg-two">
      <form className="rg-fm" onSubmit={submit}>
        <label>Jeton GitHub<input type="password" value={token} onChange={(e) => setToken(e.target.value)} placeholder={config ? 'Garder le jeton actuel' : 'github_pat_…'} autoComplete="off" /></label>
        <label>Date d’expiration<input type="date" value={exp} onChange={(e) => setExp(e.target.value)} /></label>
        <label>Propriétaire du dépôt<input value={owner} onChange={(e) => setOwner(e.target.value)} autoComplete="off" /></label>
        <label>Dépôt<input value={repo} onChange={(e) => setRepo(e.target.value)} autoComplete="off" /></label>
        {msg && <div className={`notice ${msg.ok ? 'ok' : 'err'}`}>{msg.text}</div>}
        <button className="rg-bt p" type="submit" disabled={busy || (!token && !config)}>{busy ? 'Vérification…' : first ? 'Connecter' : 'Enregistrer'}</button>
      </form>
      <div className="rg-how"><b>Créer un jeton</b><ol>
        <li>GitHub, Settings, Developer settings, <b>Fine-grained tokens</b>, Generate new token.</li>
        <li>Expiration : 1 an. Repository access : <b>Only select repositories</b>, <code>hybrid-forge-data</code>.</li>
        <li>Permissions : <b>Contents</b> et <b>Actions</b>, en Read and write.</li>
        <li>Colle le jeton ici.</li>
      </ol><p>Il reste dans ce navigateur. L’app est publique mais ne contient aucune donnée : sans jeton, elle ne voit rien.</p></div>
    </div>
  )
}

// ---------- Page ----------

export interface SettingsProps {
  config: RepoConfig | null; data: AppData | null; sub?: string; input: AlertInput | null; onWeigh: (d: string, kg: number) => void; alerts: Alert[] | null; dismissed: Record<string, string>
  onDismiss: (id: string) => void; onRestore: () => void; onProfile: (p: Profile) => void; onSaved: () => void; onSync: () => void; sync: SyncState; error: string | null
}
export function Settings(p: SettingsProps) {
  if (!p.config || !p.data?.profile) {
    return (
      <div className="rg"><h1 className="rg-h1">Réglages</h1>
        {p.config && !p.error && !p.data ? <div className="muted">Chargement des données…</div> : <div className="rg-pn"><Card t="Connecter l’app à tes données" x={p.error ?? 'Colle ton jeton GitHub, ou scanne le QR code affiché dans Réglages, Appareils, sur un écran déjà connecté.'}><Connect config={p.config} onSaved={p.onSaved} first /></Card></div>}
      </div>
    )
  }
  return <Board {...p} config={p.config} data={p.data} />
}

function Board({ config, data, sub, input, onWeigh, alerts, dismissed, onDismiss, onRestore, onProfile, onSaved, onSync, sync }: SettingsProps & { config: RepoConfig; data: AppData }) {
  const at = SECS.findIndex((x) => x[0] === sub), sec: Sec = at < 0 ? 'prof' : SECS[at][0], pos = Math.max(0, at), prev = useRef(pos), dir = pos >= prev.current ? 1 : -1
  useEffect(() => { prev.current = pos }, [pos])
  const [note, setNote] = useState<'' | 'run' | 'ok' | string>(''), nt = useRef(0)
  const say = useCallback((s: string) => { setNote(s); window.clearTimeout(nt.current); if (s === 'ok') nt.current = window.setTimeout(() => setNote(''), 1800) }, [])
  const strip = useRef<HTMLElement>(null)
  useEffect(() => { strip.current?.querySelector('.on')?.scrollIntoView({ inline: 'center', block: 'nearest' }) }, [sec])

  // profil : affiché tout de suite, écrit juste après
  const prof = data.profile!, ath = prof.athlete, writeProf = useWriter<Profile>(config, 'data/profile.json', prof, 'réglages: profil', say)
  const pr = useRef(prof)
  useEffect(() => { pr.current = prof }, [prof])
  const upd = (f: (x: Profile) => Profile) => { const n = f(pr.current); pr.current = n; setGear(n.gear); onProfile(n); writeProf(f) }
  const updA = (q: Partial<Profile['athlete']>) => upd((x) => ({ ...x, athlete: { ...x.athlete, ...q } }))
  const goal = (m: string) => prof.goals.find((g) => g.metric === m), updG = (m: string, q: Partial<Goal>) => upd((x) => ({ ...x, goals: x.goals.map((g) => (g.metric === m ? { ...g, ...q } : g)) }))
  const cons = { sessionsPerWeekMax: 5, sessionMinutesMax: 60, trainingDays: ['mon', 'tue', 'wed', 'thu', 'fri'], weeklyVolumeIncreaseMaxPct: 10, noHeavyLegsHoursBeforeLongRun: 36, ...prof.constraints }
  const updC = (q: Partial<typeof cons>) => upd((x) => ({ ...x, constraints: { ...cons, ...x.constraints, ...q } }))
  const gear: Gear = { ...GEAR0, ...prof.gear }, updE = (q: Partial<Gear>) => upd((x) => ({ ...x, gear: { ...GEAR0, ...x.gear, ...q } }))

  // quickies
  const [reps, setReps] = useState<RepsFile>(EMPTY_REPS), writeReps = useWriter<RepsFile>(config, REPS_PATH, EMPTY_REPS, 'réglages: quickies', say)
  useEffect(() => { loadReps(config).then((r) => setReps({ ...EMPTY_REPS, ...r.data })).catch(() => {}) }, [config])
  const updR = (f: (x: RepsFile) => RepsFile) => { setReps(f); writeReps(f) }

  // pesée du jour
  const last = input?.weights[input.weights.length - 1], today = isoDay(new Date()), [kg, setKg] = useState<number | null>(null), kt = useRef(0), kv = kg ?? last?.kg ?? ath.weightKg ?? 80
  const weigh = (v: number) => {
    setKg(v); window.clearTimeout(kt.current)
    kt.current = window.setTimeout(() => { say('run'); saveWeight(config, today, v).then(() => { onWeigh(today, v); updG('weightKg', { currentValue: v }); say('ok') }).catch((e) => say((e as Error).message)) }, 1300)
  }

  // synchro et envoi
  const [runs, setRuns] = useState<SyncRun[] | null>(null), [mode, setMode] = useState<SendMode | null>(null)
  useEffect(() => { if (sec === 'syn') syncRuns(config).then(setRuns).catch(() => setRuns([])) }, [sec, config, data])
  useEffect(() => { readJson<PlanState>(config, STATE_PATH, EMPTY).then((s) => setMode(s.sendMode ?? 'day')).catch(() => {}) }, [config])
  const send = (m: SendMode) => {
    setMode(m); say('run')
    patchJson<PlanState>(config, STATE_PATH, EMPTY, (x) => ({ ...x, sendMode: m }), `plan: envoi ${m}`).then(() => patchJson<{ mode: string; jobs: unknown[] }>(config, SCHEDULE_PATH, { mode: m, jobs: [] }, (x) => ({ ...x, mode: m }), `plan: envoi ${m}`)).then(() => say('ok')).catch((e) => say((e as Error).message))
  }

  // affichage
  const [, , theme] = useTheme(), [lang, setLang] = useMovementLang(), [start, setStart] = useState(startPage), [, bump] = useState(0)
  const flip = (k: Pref) => (on: boolean) => { setPref(k, !on); bump((n) => n + 1) }

  // matériel : combien de mouvements de la bibliothèque sont faisables
  const [lib, setLib] = useState<{ eq: string; mine: boolean }[] | null>(null)
  useEffect(() => { if (sec === 'mat') import('../data/library.json').then((m) => setLib(m.default as unknown as { eq: string; mine: boolean }[])) }, [sec])
  const can = lib ? lib.filter((m) => doable(m, gear)).length : 0

  const [qr, setQr] = useState<string | null>(null), [edit, setEdit] = useState(false), [sure, setSure] = useState(false), [exp, setExp] = useState(config.exp ?? '')
  useEffect(() => { if (!qr) return; const t = window.setTimeout(() => setQr(null), 60000); return () => window.clearTimeout(t) }, [qr])
  useEffect(() => { setQr(null); setEdit(false); setSure(false) }, [sec])
  const showQr = () => { const q = qrcode(0, 'M'); q.addData(connectLink(config)); q.make(); setQr(q.createSvgTag({ cellSize: 6, margin: 2, scalable: true })) }

  // charges à vérifier
  const odd = useMemo(() => (input ? suspects(input.hist).filter((s) => !dismissed[`loads:${s.activityId}-${s.key}-${s.from}`]) : []), [input, dismissed]), [busy, setBusy] = useState('')
  const fix = async (s: Suspect) => {
    const id = `loads:${s.activityId}-${s.key}-${s.from}`; setBusy(id); say('run')
    try {
      const [rows, cur] = await Promise.all([readJson<SetRow[]>(config, `data/activities/sets/${s.activityId}.json`, []), loadCorrections(config)])
      const hit = rows.filter((r) => r.type === 'ACTIVE' && `${r.category}/${r.exercise ?? ''}` === s.key && (s.what === 'kg' ? r.weightKg : r.reps) === s.from)
      if (!hit.length) throw new Error('Série introuvable : elle a peut-être déjà été corrigée.')
      const old = cur.data[String(s.activityId)] ?? {}
      await saveFixes(config, s.activityId, { ...old, ...Object.fromEntries(hit.map((r) => [r.start, { ...old[r.start], [s.what]: s.to }])) })
      onDismiss(id); say('ok')
    } catch (e) { say((e as Error).message) }
    setBusy('')
  }

  const peak = useMemo(() => hrPeaks(data), [data]), hr = ath.hrMax, best = peak.best?.maxHR ?? 0, semi = goal('halfMarathonS'), trac = goal('strictPullUps'), poids = goal('weightKg')
  const off = offDaysOf(reps), own = reps.moves ?? MOVES0, watch = reps.watchMoves ?? EMPTY_REPS.watchMoves!
  const [mv, setMv] = useState('pompes')
  const passOf = (k: string) => { const l = REP_MOVES.find((m) => m.id === k)?.label.toLowerCase(), q = data.activities.filter((a) => a.reps && /^\s*reps ·/i.test(a.name) && a.name.split('·').pop()!.trim().toLowerCase() === l).slice(-30); return q.length ? Math.round(q.reduce((t, a) => t + a.reps!, 0) / q.length) : null }
  const strong = useMemo(() => { let b = { kg: 0, d: '' }, d = { kg: 0, d: '' }; for (const [k, e] of Object.entries(input?.hist ?? {})) for (const s of e.sessions) for (const [, w] of s.sets) { if (!w) continue; if (/BARBELL|DEADLIFT|BACK_SQUAT/.test(k) && !/DUMBB?ELL/.test(k) && w > b.kg) b = { kg: w, d: s.date }; if (/DUMBB?ELL/.test(k) && w <= 45 && s.date >= isoDay(addDays(new Date(), -365)) && w <= gear.dbMax * 1.35 && w > d.kg) d = { kg: w, d: s.date } } return { b, d } }, [input, gear.dbMax])
  const val: Record<Sec, string> = {
    prof: `FC max ${hr}, ${f1(kv)} kg`, obj: `${cons.sessionsPerWeekMax} séances de ${cons.sessionMinutesMax} min`, qck: REP_MOVES.filter((m) => watch.includes(m.id)).map((m) => `${targetOn(reps, today, m.id)} ${m.label.toLowerCase()}`).join(', ') || 'Aucun sur la montre', mat: pl(gear.own.length, 'équipement'),
    aff: `${{ dark: 'Sombre', light: 'Clair', auto: 'Automatique' }[theme]}, noms ${lang === 'en' ? 'anglais' : 'français'}`, syn: sync.state === 'run' ? 'En cours…' : `${relativeTime(data.status.syncedAt)[0]?.toUpperCase() ?? ''}${relativeTime(data.status.syncedAt).slice(1)}`, app: 'Cet appareil est connecté', don: `${nf(data.activities.length)} activités`,
  }

  // ---------- contenu des rubriques ----------
  const panel = (): ReactNode => {
    if (sec === 'prof') return <>
      <Card t="Toi" i={0}>
        <div className="rg-me">
          <label className="rg-ph"><Face name={ath.firstName} photo={ath.photo} className="hf-avatar xl" /><input type="file" accept="image/*" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) shrink(f).then((photo) => updA({ photo })).catch(() => say('Cette image ne s’ouvre pas. Essaie un JPEG ou un PNG.')) }} /><span>{ath.photo ? 'Changer' : 'Ajouter une photo'}</span></label>
          <div className="rg-fs">
            <label className="rg-f"><small>Prénom</small><input value={ath.firstName} maxLength={24} onChange={(e) => updA({ firstName: e.target.value })} /></label>
            <div className="rg-f"><small>Année de naissance</small><Step label="Année de naissance" v={ath.birthYear ?? 1983} lo={1930} hi={2015} set={(birthYear) => updA({ birthYear })} /></div>
            <div className="rg-f"><small>Taille</small><Step label="Taille" v={ath.heightCm ?? 175} lo={130} hi={220} f={(v) => `${(v / 100).toFixed(2).replace('.', ',')} m`} set={(heightCm) => updA({ heightCm })} /></div>
            <div className="rg-f"><small>Poids aujourd’hui</small><Step label="Poids" v={kv} d={0.5} lo={40} hi={200} f={(v) => `${f1(v)} kg`} set={weigh} /></div>
          </div>
        </div>
        <p className="rg-mt">{kg != null ? `Pesée du ${dl(today)} : ${f1(kg)} kg. Elle rejoint ta courbe de poids, dans Santé.` : last ? `Dernière pesée le ${dl(last.d)}. Change la valeur pour noter celle d’aujourd’hui.` : 'Change la valeur pour noter ta première pesée.'}{ath.photo && <> <button className="rg-lk" onClick={() => updA({ photo: undefined })}>Retirer la photo</button></>}</p>
      </Card>
      <Card t="Fréquence cardiaque maximale" x="Les zones de l’app en partent. Celles de la montre se règlent dans Garmin Connect." i={1}>
        <div className="rg-hr"><div><div className="rg-bn"><b>{hr}</b><small>bpm</small></div><Step label="FC max" v={hr} lo={140} hi={220} f={(v) => `${v} bpm`} set={(hrMax) => updA({ hrMax })} /></div>
          <div className="rg-zn">{ZONES.map(([n, c], i) => { const lo = Math.round(hr * (0.5 + 0.1 * i)) + (i ? 1 : 0), hi = Math.round(hr * (0.6 + 0.1 * i)); return <div key={n}><i style={{ height: 24 + i * 24, background: c }} /><b>{i ? `${lo} à ${hi}` : `moins de ${hi + 1}`}</b><small>{n}</small></div> })}</div></div>
        {peak.best && <Line t={best > hr ? `Ta montre a relevé ${best} bpm le ${dl(peak.best.start.slice(0, 10))}` : `Ton maximum couvre tout ce que la montre a relevé en deux ans`} x={<>{best > hr ? `« ${peak.best.name} ».` : `Le plus haut : ${best} bpm, le ${dl(peak.best.start.slice(0, 10))}.`}{peak.odd.length > 0 && ` Laissé de côté : ${peak.odd.map((a) => `${a.maxHR} bpm (${a.name.slice(0, 24)}, ${dl(a.start.slice(0, 10))})`).join(', ')}, un pic isolé sans doute dû au capteur.`}</>}>{best > hr && <button className="rg-bt p" onClick={() => updA({ hrMax: Math.round(best) })}>Passer à {Math.round(best)}</button>}</Line>}
      </Card>
      <Card t="Objectif de pas" i={2}><Line t={ath.stepsGoal ? `${nf(ath.stepsGoal)} pas par jour` : 'Celui de Garmin'} x={ath.stepsGoal ? 'Le même chaque jour. La montre garde le sien.' : 'Il change chaque jour selon ce que tu as marché la veille.'}><div className="rg-rw">{ath.stepsGoal ? <Step label="Objectif de pas" v={ath.stepsGoal} d={500} lo={2000} hi={30000} f={nf} set={(stepsGoal) => updA({ stepsGoal })} /> : null}<Pick label="Objectif de pas" w={96} cur={ath.stepsGoal ? 'me' : 'g'} list={[['g', 'Garmin'], ['me', 'Le mien']]} set={(k) => updA(k === 'me' ? { stepsGoal: 8000, stepsFrom: today } : { stepsGoal: null })} /></div></Line></Card>
    </>
    if (sec === 'obj') {
      const c0 = trac?.currentValue ?? 0, g0 = trac?.targetValue ?? 5, s0 = poids?.startValue ?? kv, s1 = poids?.targetValue ?? kv, live = !!semi?.target
      return <>
        <div className="rg-g3" style={{ '--n': 0 } as CSSProperties}>
          {trac && <Card className="c"><Ring r={62} w={13} c="var(--k-str)" p={c0 / g0} b={String(c0)} s={`sur ${g0}`} fs={32} /><h3>Tractions strictes</h3><p>Note ici ta meilleure série sans élastique.</p><div className="rg-cs"><Step label="Réussies" v={c0} lo={0} hi={50} w={104} f={(v) => pl(v, 'réussie')} set={(currentValue) => updG('strictPullUps', { currentValue })} /><Step label="Tractions visées" v={g0} lo={1} hi={50} w={104} f={(v) => `Viser ${v}`} set={(targetValue) => updG('strictPullUps', { targetValue })} /></div></Card>}
          {poids && <Card className="c"><Ring r={62} w={13} c="var(--k-mob)" p={s0 === s1 ? 0 : (s0 - kv) / (s0 - s1)} b={f1(Math.abs(kv - s1))} s={kv > s1 ? 'kg à perdre' : kv < s1 ? 'kg sous l’objectif' : 'atteint'} fs={32} /><h3>Poids</h3><p>{f1(kv)} kg {last || kg != null ? `à la dernière pesée` : 'au départ'}.</p><div className="rg-cs"><Step label="Poids visé" v={s1} lo={50} hi={150} w={104} f={(v) => `Viser ${v} kg`} set={(targetValue) => updG('weightKg', { targetValue })} /></div></Card>}
          {semi && <Card className="c"><Ring r={62} w={13} c="var(--k-run)" p={0} b={live ? `${Math.floor(semi.targetValue / 3600)} h ${String(Math.round((semi.targetValue % 3600) / 60)).padStart(2, '0')}` : 'Pause'} s={live ? parseDay(semi.target!.slice(0, 7) + '-15').toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }) : 'sans date'} fs={live ? 28 : 26} /><h3>Semi-marathon</h3><p>{live ? 'Change le chrono visé, ou mets-le en pause.' : semi.postponed ? `Repoussé depuis le ${dl(semi.postponed)}. Choisis un mois pour le reprendre.` : 'Choisis un mois pour le lancer.'}</p><div className="rg-cs">{live ? <><Step label="Chrono visé" v={semi.targetValue / 60} lo={70} hi={180} w={104} f={(v) => `${Math.floor(v / 60)} h ${String(v % 60).padStart(2, '0')}`} set={(m) => updG('halfMarathonS', { targetValue: m * 60 })} /><button className="rg-bt" onClick={() => updG('halfMarathonS', { target: undefined, postponed: today })}>Mettre en pause</button></> : <input className="rg-in" type="month" min={today.slice(0, 7)} aria-label="Mois de la course" onChange={(e) => { if (/^20\d\d-\d\d$/.test(e.target.value)) updG('halfMarathonS', { target: e.target.value }) }} />}</div></Card>}
        </div>
        <Card t="Ton rythme" x="L’app te prévient quand le plan en sort." i={1}>
          <Line t="Jours d’entraînement" x={cons.trainingDays.length < cons.sessionsPerWeekMax ? `${pl(cons.trainingDays.length, 'jour')} pour ${cons.sessionsPerWeekMax} séances : ça ne tient pas.` : cons.trainingDays.length === cons.sessionsPerWeekMax ? 'Un jour pour chaque séance.' : `${cons.trainingDays.length} jours possibles pour ${cons.sessionsPerWeekMax} séances.`}><DayRow c="var(--k-str)" on={(i) => cons.trainingDays.includes(DAYS[i][0])} set={(i) => { const d = DAYS[i][0]; updC({ trainingDays: cons.trainingDays.includes(d) ? cons.trainingDays.filter((x) => x !== d) : [...cons.trainingDays, d] }) }} /></Line>
          <Line t="Séances par semaine, au plus" x="Sans compter la mobilité et les quickies."><Step label="Séances par semaine" v={cons.sessionsPerWeekMax} lo={1} hi={10} set={(sessionsPerWeekMax) => updC({ sessionsPerWeekMax })} /></Line>
          <Line t="Durée d’une séance, au plus" x="Échauffement compris."><Step label="Durée d’une séance" v={cons.sessionMinutesMax} d={5} lo={15} hi={150} f={(v) => `${v} min`} set={(sessionMinutesMax) => updC({ sessionMinutesMax })} /></Line>
        </Card>
        <Card t="Garde-fous" i={2}>
          <Line t="Hausse du volume de course" x="Au plus, face à tes trois semaines d’avant. En minutes, pas en kilomètres."><Step label="Hausse du volume de course" v={cons.weeklyVolumeIncreaseMaxPct} d={5} lo={5} hi={50} f={(v) => `${v} %`} set={(weeklyVolumeIncreaseMaxPct) => updC({ weeklyVolumeIncreaseMaxPct })} /></Line>
          <Line t="Pas de jambes lourdes avant une sortie longue" x="Délai minimal entre les deux."><Step label="Délai avant la sortie longue" v={cons.noHeavyLegsHoursBeforeLongRun} d={12} lo={12} hi={72} f={(v) => `${v} h`} set={(noHeavyLegsHoursBeforeLongRun) => updC({ noHeavyLegsHoursBeforeLongRun })} /></Line>
        </Card>
      </>
    }
    if (sec === 'qck') {
      const L = REP_MOVES.filter((m) => own.includes(m.id)), cur = L.find((m) => m.id === mv) ?? L[0], T = (k: string) => targetOn(reps, today, k), ct = cur ? T(cur.id) : 0, avg = cur ? passOf(cur.id) : null, z = Math.ceil(ct / (avg ?? 25))
      const chips = (on: string[], set: (l: string[]) => void) => <div className="rg-ch">{REP_MOVES.filter((m) => m.id !== 'autres').map((m) => <button key={m.id} aria-pressed={on.includes(m.id)} className={cls(on.includes(m.id) && 'on')} style={{ '--c': RCOL[m.id] } as CSSProperties} onClick={() => set(on.includes(m.id) ? on.filter((x) => x !== m.id) : [...on, m.id])}><i />{m.label}</button>)}</div>
      return <>
        <Card t="Objectif de chaque quickie" x="La journée est réussie dès qu’un mouvement atteint le sien. Les jours passés gardent l’objectif de l’époque." i={0}>{cur ? <div className="rg-qk"><div><Ring r={84} w={17} c={RCOL[cur.id]} p={ct / Math.max(100, ...L.map((m) => T(m.id)))} b={String(ct)} s={cur.label.toLowerCase()} fs={50} /><p>{pl(z, 'passage')} de {avg ?? 25}{avg ? ', ta taille habituelle' : ' pour y arriver'}.</p></div>
          <div className="rg-ql">{L.map((m) => <div key={m.id} className={cls(m.id === cur.id && 'on')} style={{ '--c': RCOL[m.id] } as CSSProperties} onPointerDown={() => setMv(m.id)} onFocus={() => setMv(m.id)}><i /><div><b>{m.label}</b><small>{m.note ? m.note[0].toUpperCase() + m.note.slice(1) : `${nf(T(m.id) * (7 - off.length))} par semaine, ${off.length ? `${pl(off.length, 'jour')} de repos` : 'sans repos'}`}</small></div><Step label={`Objectif, ${m.label}`} v={T(m.id)} d={T(m.id) < 50 ? 5 : 10} lo={5} hi={500} set={(n) => updR((x) => withTarget(x, m.id, n, today))} /></div>)}</div></div> : <p>Choisis au moins un mouvement ci-dessous.</p>}</Card>
        <Card t="Jours de repos" x="Ces jours-là, ta série de jours réussis ne casse pas et rien ne part sur la montre." i={1}><div className="rg-mt"><DayRow c="var(--k-qck)" on={(i) => off.includes((i + 1) % 7)} set={(i) => { const d = (i + 1) % 7; updR((x) => { const o = offDaysOf(x); return { ...x, offDays: o.includes(d) ? o.filter((y) => y !== d) : [...o, d] } }) }} /></div></Card>
        <Card t="Mouvements proposés" x="Dans l’app et dans les statistiques, chacun avec sa couleur." i={2}>{chips(own, (l) => updR((x) => ({ ...x, moves: l })))}</Card>
        <Card t="Sur la montre" x="Un entraînement prêt à lancer par mouvement, chaque jour." i={3}>{chips(watch, (l) => updR((x) => ({ ...x, watchMoves: l })))}<Line t="Compter les reps des séances" x="Celles d’un AMRAP ou d’une séance de muscu s’ajoutent au total du jour."><Switch label="Compter les reps des séances" on={reps.countSessions !== false} set={(v) => updR((x) => ({ ...x, countSessions: v }))} /></Line></Card>
      </>
    }
    if (sec === 'mat') return <>
      <Card i={0}><div className="rg-rw big"><div className="rg-bn"><b><Roll v={can} /></b></div><div><h3>mouvements faisables chez toi</h3><p>Sur les {nf(lib?.length ?? 2718)} de la bibliothèque. Touche un équipement pour l’ajouter ou le retirer.</p></div></div><div className="rg-pg"><i style={{ width: `${lib ? (can / lib.length) * 100 : 0}%`, background: 'var(--k-str)' }} /></div></Card>
      <Card i={1}><div className="rg-eq">{GEAR.map((g) => { const on = gear.own.includes(g.id), n = lib && g.eq ? lib.filter((m) => m.eq === g.eq && (g.eq !== 'cable' || m.mine)).length : 0; return <button key={g.id} aria-pressed={on} className={cls(on && 'on')} onClick={() => updE({ own: on ? gear.own.filter((x) => x !== g.id) : [...gear.own, g.id] })}><b>{g.n}</b><small>{g.eq ? `${n} mouvements` : 'support'}</small></button> })}</div></Card>
      <Card t="Charges maximales" i={2}>
        <Line t="Haltères, par main" x={strong.d.kg > gear.dbMax ? `Tu as pourtant soulevé ${f1(strong.d.kg)} kg le ${dl(strong.d.d)}. À corriger ?` : strong.d.kg ? `Ta plus lourde série cette année : ${f1(strong.d.kg)} kg, le ${dl(strong.d.d)}.` : 'Sert à repérer les séries mal notées.'}><Step label="Haltères" v={gear.dbMax} d={0.5} lo={2} hi={60} f={(v) => `${f1(v)} kg`} set={(dbMax) => updE({ dbMax })} /></Line>
        <Line t="Barre, disques compris" x={strong.b.kg ? `Ta plus lourde série : ${f1(strong.b.kg)} kg, le ${dl(strong.b.d)}.` : undefined}><Step label="Barre" v={gear.barMax} d={5} lo={20} hi={300} f={(v) => `${f1(v)} kg`} set={(barMax) => updE({ barMax })} /></Line>
      </Card>
    </>
    if (sec === 'aff') return <>
      <Card t="Thème" i={0}><div className="rg-th">{([['dark', 'Sombre', 'Fond noir, couleurs vives'], ['light', 'Clair', 'Plus lisible en plein soleil'], ['auto', 'Automatique', 'Suit le réglage de l’appareil']] as [Theme, string, string][]).map(([k, n, x]) => <button key={k} aria-pressed={theme === k} className={cls(theme === k && 'on')} onClick={() => setTheme(k)}><Mini k={k} /><b>{n}</b><small>{x}</small></button>)}</div></Card>
      <Card i={1}>
        <Line t="Noms des mouvements" x={lang === 'en' ? '« Romanian Deadlift », « Goblet Squat »' : '« Soulevé de terre roumain », « Goblet squat »'}><Pick label="Noms des mouvements" cur={lang} list={[['fr', 'Français'], ['en', 'Anglais']]} set={setLang} /></Line>
        <Line t="Page d’ouverture" x="Sur cet appareil. L’iPad peut s’ouvrir sur la séance du jour."><Pick label="Page d'ouverture" w={134} cur={start} list={[['resume', 'Accueil'], ['jour', 'Séance du jour'], ['plan', 'Plan']]} set={(k) => { setStart(k); setStartPage(k) }} /></Line>
        <Line t="Animations" x="Les points qui glissent, les transitions entre écrans."><Switch label="Animations" on={!pref('calm')} set={flip('calm')} /></Line>
      </Card>
      <Card t="Pendant une séance" i={2}>
        <Line t="Bips du chrono" x="Trois bips avant la fin d’un repos ou d’un effort."><Switch label="Bips du chrono" on={!pref('nobeep')} set={flip('nobeep')} /></Line>
        <Line t="Garder l’écran allumé" x="Le temps de la séance, si l’appareil le permet."><Switch label="Garder l'écran allumé" on={!pref('nowake')} set={flip('nowake')} /></Line>
      </Card>
      <Card i={3}><Line t="Remettre l’affichage à zéro" x="Oublie les choix faits sur cet appareil : thème, filtres, dernière page. Le jeton et tes données restent."><button className="rg-bt" onClick={() => { Object.keys(localStorage).filter((k) => k.startsWith('hf.') && k !== 'hf.repo').forEach((k) => localStorage.removeItem(k)); location.reload() }}>Remettre à zéro</button></Line></Card>
    </>
    if (sec === 'syn') {
      const day0 = runs?.filter((r) => isoDay(new Date(r.at)) === today) ?? [], day1 = isoDay(addDays(new Date(), -1)), few = day0.length < 3, L = few ? runs?.filter((r) => isoDay(new Date(r.at)) === day1) ?? [] : day0, bad = L.filter((r) => r.done && !r.ok).length
      const hf = data.activities.filter((a) => a.source === 'healthfit').map((a) => a.start.slice(0, 10)).sort().pop(), nG = data.activities.filter((a) => a.source === 'garmin').length
      return <>
        <Card i={0}><div className="rg-rw top"><div><h3>{sync.state === 'run' ? 'Synchro en cours' : `Dernière synchro ${relativeTime(data.status.syncedAt)}`}</h3><p>{sync.state === 'err' ? sync.msg : 'Toutes les heures, de 6 h à 23 h. Ton PC prend le relais quand il est allumé.'}</p></div><button className={cls('rg-bt p', sync.state === 'run' && 'spin')} disabled={sync.state === 'run'} onClick={onSync}><Tr d={PATHS.syn} s={17} />{sync.state === 'run' ? '1 à 3 min' : 'Synchroniser'}</button></div>
          <div className="rg-tl"><hr />{L.map((r, i) => { const d = new Date(r.at), h = d.getHours() + d.getMinutes() / 60; return <i key={r.at} className={cls(r.done && !r.ok && 'ko')} title={`${d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}${r.done ? (r.ok ? '' : ', échec') : ', en cours'}`} style={{ left: `${(h / 24) * 100}%`, animationDelay: `${i * 22}ms` }} /> })}{[0, 6, 12, 18, 24].map((h) => <span key={h} style={{ left: `${(h / 24) * 100}%` }}>{h} h</span>)}</div>
          <p>{runs == null ? 'Lecture des synchros…' : L.length ? `${pl(L.length, 'synchro')} ${few ? 'hier' : 'aujourd’hui'}${bad ? `, dont ${pl(bad, 'échec')}` : ', sans échec'}.` : 'Aucune synchro lisible : le jeton n’a peut-être pas le droit « Actions ».'}</p></Card>
        <Card t="Ce qui arrive" i={1}><Line t="Garmin Connect" x={`Séances, séries, santé, sommeil. ${nf(nG)} activités.`} /><Line t="HealthFit" x={hf ? `Séances de l’Apple Watch, par le dossier du PC. Dernière importée : ${dl(hf)}.` : 'Séances de l’Apple Watch, par le dossier du PC. Rien pour l’instant.'} /><Line t="CrossFit.com" x="Le WOD du jour, à chaque synchro." /></Card>
        <Card t="Ce qui part vers la montre" i={2}><Line t="Séances du plan" x={{ day: 'Celle du jour et celle du lendemain, à chaque synchro.', week: 'Toutes celles de la semaine d’un coup.', off: 'Rien ne part tout seul.' }[mode ?? 'day']}>{mode && <Pick label="Envoi des séances" w={104} cur={mode} list={[['day', 'Au jour'], ['week', 'La semaine'], ['off', 'Jamais']]} set={send} />}</Line><Line t="Quickies" x={watch.length ? `${pl(watch.length, 'mouvement')} chaque jour, sauf les jours de repos.` : 'Aucun mouvement choisi.'}><a className="rg-bt" href="#reglages/qck">Choisir</a></Line></Card>
      </>
    }
    if (sec === 'app') {
      const n = exp ? Math.ceil((parseDay(exp).getTime() - Date.now()) / 864e5) : null
      return <>
        <Card i={0}><div className="rg-qr"><div className={cls('rg-qb', qr && 'on')}>{qr ? <div dangerouslySetInnerHTML={{ __html: qr }} /> : <><i /><button className="rg-bt" onClick={showQr}>Afficher</button></>}</div><div><h3>Connecter un iPad ou un iPhone</h3><p>Affiche le code, vise-le avec l’appareil photo : l’app s’ouvre déjà connectée, sur la séance du jour.</p><p className="wrn">Ce code contient ton jeton. Ne le photographie pas, ne le partage pas.</p>{qr && <button className="rg-lk" onClick={() => setQr(null)}>Masquer (il disparaît seul après une minute)</button>}</div></div></Card>
        <Card t="Jeton d’accès" x="Il ouvre ton dépôt privé. GitHub ne dit pas à l’app quand il expire : note la date et elle te préviendra deux semaines avant." i={1}>
          <Line t={n == null ? 'Date d’expiration à noter' : n > 0 ? `Encore ${pl(n, 'jour')}` : 'Expiré'} x="Tu la retrouves sur GitHub, dans la liste de tes jetons."><input className="rg-in" type="date" value={exp} aria-label="Date d'expiration du jeton" onChange={(e) => { setExp(e.target.value); saveConfig({ ...config, exp: e.target.value || undefined }); config.exp = e.target.value || undefined; say('ok') }} /></Line>
          {n != null && <div className="rg-pg"><i style={{ width: `${Math.max(2, Math.min(100, (n / 365) * 100))}%`, background: n <= 14 ? 'var(--am)' : 'var(--gn)' }} /></div>}
          <Line t="Remplacer le jeton ou changer de dépôt" x={`${config.owner} / ${config.repo}`}><button className="rg-bt" aria-expanded={edit} onClick={() => setEdit(!edit)}>{edit ? 'Fermer' : 'Modifier'}</button></Line>
          {edit && <Connect config={config} onSaved={onSaved} />}
        </Card>
        <Card i={2}><Line t="Déconnecter cet appareil" x="Efface le jeton de ce navigateur. Tes données restent dans le dépôt."><button className="rg-bt ko" onClick={() => { if (!sure) { setSure(true); return } clearConfig(); location.reload() }}>{sure ? 'Confirmer' : 'Déconnecter'}</button></Line></Card>
      </>
    }
    const by: Record<string, number> = {}; for (const a of data.activities) by[a.start.slice(0, 4)] = (by[a.start.slice(0, 4)] ?? 0) + 1
    const Y = Object.entries(by).sort(), top = Math.max(...Y.map((y) => y[1]), 1), sets = Object.values(input?.hist ?? {}).reduce((t, h) => t + h.totalSets, 0), H = Object.keys(data.health).sort()
    const num = (k: keyof Activity) => (a: Activity) => a[k] as number | null
    return <>
      <div className="rg-g2" style={{ '--n': 0 } as CSSProperties}>
        <Card t={`${nf(data.activities.length)} activités`} x={`${sets ? `${nf(sets)} séries et ` : ''}${nf(H.length)} jours de santé, dans ton dépôt privé.`}><div className="rg-yr" style={{ gridTemplateColumns: `repeat(${Y.length},1fr)` }}>{Y.map(([y, n], i) => <div key={y}><b>{n}</b><i style={{ height: Math.max(6, (n / top) * 88), animationDelay: `${i * 90}ms`, opacity: 0.45 + (0.55 * (i + 1)) / Y.length }} /><small>{y}</small></div>)}</div></Card>
        <Card t="Emporter tes données" x="Des fichiers CSV, lisibles dans Excel."><div className="rg-ex">
          <button className="rg-bt" onClick={() => download('hybrid-forge-seances.csv', [['date', 'heure', 'nom', 'type', 'minutes', 'km', 'fc moyenne', 'fc max', 'charge', 'calories'], ...data.activities.map((a) => [a.start.slice(0, 10), a.start.slice(11, 16), a.name, a.type, a.durationS ? Math.round(a.durationS / 6) / 10 : null, a.distanceM ? Math.round(a.distanceM / 10) / 100 : null, num('avgHR')(a), num('maxHR')(a), num('load')(a), num('calories')(a)])])}>Séances</button>
          <button className="rg-bt" disabled={!input} onClick={() => input && download('hybrid-forge-series.csv', [['date', 'seance', 'mouvement', 'serie', 'reps', 'kg', 'secondes'], ...Object.entries(input.hist).flatMap(([k, h]) => h.sessions.flatMap((x) => x.sets.map((r, i) => [x.date, x.activity, input.names?.[k] ?? lift(k), i + 1, r[0], r[1], r[2] ? Math.round(r[2]) : null] as (string | number | null)[]))).sort((a, b) => String(a[0]).localeCompare(String(b[0])))])}>Séries</button>
          <button className="rg-bt" onClick={() => { const K = ['steps', 'sleepS', 'sleepScore', 'hrv', 'rhr', 'stressAvg', 'bbChange', 'readiness'] as const; download('hybrid-forge-sante.csv', [['date', 'pas', 'sommeil (h)', 'score sommeil', 'hrv', 'fc repos', 'stress', 'recharge', 'forme'], ...H.map((d) => [d, ...K.map((k) => { const v = data.health[d][k] as number | null | undefined; return v == null ? null : k === 'sleepS' ? Math.round(v / 360) / 10 : v })])]) }}>Santé</button>
        </div></Card>
      </div>
      <Card t={!input ? 'Relecture des charges…' : odd.length ? (odd.length > 1 ? `${odd.length} séries à vérifier` : 'Une série à vérifier') : 'Aucune série suspecte'} x="L’app relit toutes tes séries à chaque chargement et repère celles sans rapport avec le reste. La correction reste ici : Garmin n’est pas modifié." i={1}>{odd.slice(0, 6).map((s) => { const id = `loads:${s.activityId}-${s.key}-${s.from}`; return <Line key={id} t={`${input?.names?.[s.key] ?? lift(s.key)}, ${dl(s.date)}`} x={s.what === 'kg' ? `Une série à ${f1(s.from)} kg, les autres autour de ${f1(s.to)} kg.` : `Une série à ${s.from} reps, les autres autour de ${s.to}.`}><div className="rg-rw"><button className="rg-bt" onClick={() => onDismiss(id)}>C’est juste</button><button className="rg-bt p" disabled={busy === id} onClick={() => fix(s)}>{busy === id ? 'Correction…' : `Mettre ${s.what === 'kg' ? `${f1(s.to)} kg` : `${s.to} reps`}`}</button></div></Line> })}</Card>
      <Card t="Sources" i={2}><div className="rg-sr">
        <div><b><a href="https://movekit.com" target="_blank" rel="noopener">MoveKit</a></b><small>Exercise data by MoveKit, licensed under <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener nofollow">CC BY 4.0</a>. Vidéos et images 3D : aperçus MoveKit.</small></div>
        <div><b><a href="https://github.com/yuhonas/free-exercise-db" target="_blank" rel="noopener">free-exercise-db</a></b><small>Images et consignes, domaine public.</small></div>
        <div><b><a href="https://www.youtube.com/@gowod_mobilityfirst" target="_blank" rel="noopener">GoWOD</a></b><small>Vidéos de mobilité, sur leur chaîne YouTube.</small></div>
        <div><b><a href="https://www.crossfit.com/movements" target="_blank" rel="noopener">CrossFit.com</a></b><small>Vidéos de mouvements et WOD du jour.</small></div>
        <div><b>Garmin Connect</b><small>Tes séances et le catalogue d’exercices de la montre.</small></div>
        <div><b><a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a></b><small>Fond de carte de tes marches et de tes courses.</small></div>
      </div></Card>
    </>
  }

  const n = alerts?.length ?? 0, hot = new Set((alerts ?? []).map((a) => a.rule)), calmRules = (Object.keys(RULES) as Rule[]).filter((r) => !hot.has(r)), nd = Object.keys(dismissed).length
  return (
    <div className="rg">
      <div className="rg-top"><h1 className="rg-h1">Réglages</h1><span className={cls('rg-nt', note && 'on', note && !['run', 'ok'].includes(note) && 'ko')} role="status">{note === 'run' ? 'Enregistrement…' : note === 'ok' ? <><Ic n="check" s={16} />Enregistré</> : note}</span></div>
      <div className="rg-gr">
        <nav className="rg-ls" aria-label="Rubriques" ref={strip}><span className="rg-bk" style={{ transform: `translateY(${pos * 82}px)` }} />{SECS.map(([k, l]) => <a key={k} href={`#reglages/${k}`} className={cls(k === sec && 'on')} aria-current={k === sec ? 'page' : undefined}><span><Tr d={PATHS[k]} /></span><div><b>{l}</b><small>{val[k]}</small></div>{(alerts ?? []).some((a) => a.href === `#reglages/${k}`) && <i aria-label="à regarder" />}</a>)}</nav>
        <div className="rg-pn" key={sec} style={{ '--d': dir } as CSSProperties}>{panel()}</div>
        <aside className="rg-rt">
          <div className="mb-sdh"><Ic n="heart" s={16} />État de l’app</div>
          <h2>{!alerts ? 'Vérification…' : n ? `${pl(n, 'point')} à regarder` : 'Tout va bien'}</h2>
          {(alerts ?? []).map((a) => <div className="rg-al" key={a.id}><i /><div><b>{a.t}</b><small>{a.x}</small><div>{a.href !== `#reglages/${sec}` && <a href={a.href}>Voir</a>}<button onClick={() => onDismiss(a.id)}>C’est normal</button></div></div></div>)}
          {alerts && <p className="rg-ok"><Ic n="check" s={15} />{n ? 'Rien d’autre à signaler : ' : ''}{calmRules.map((r) => RULES[r]).join(', ')}.</p>}
          {nd > 0 && <button className="rg-lk" onClick={onRestore}>Revoir {nd > 1 ? `les ${nd} points écartés` : 'le point écarté'}</button>}
          <div className="mb-sdh rg-mt2"><Ic n="star" s={16} />Ce que ça change</div>
          <div className="rg-ef" key={sec}>{EFFECT[sec].map(([a, b]) => <div key={a}><b>{a}</b> : {b}</div>)}</div>
        </aside>
      </div>
    </div>
  )
}

function Mini({ k }: { k: Theme }) {
  const P = { dark: ['#0F0F11', '#26262C', '#F9F9F9', '#FF7A2F'], light: ['#EEEDE9', '#FFFFFF', '#141416', '#D9480F'] }
  const pic = ([bg, c, t, a]: string[]) => <g><rect width="300" height="170" fill={bg} /><rect x="14" y="14" width="26" height="142" rx="13" fill={c} /><rect x="52" y="14" width="104" height="16" rx="8" fill={t} opacity=".85" /><rect x="52" y="44" width="150" height="112" rx="12" fill={c} /><rect x="214" y="44" width="72" height="50" rx="12" fill={c} /><rect x="214" y="106" width="72" height="50" rx="12" fill={a} />{[26, 44, 66, 34, 54].map((h, i) => <rect key={i} x={70 + i * 24} y={142 - h} width="12" height={h} rx="6" fill={i === 2 || i === 4 ? a : t} opacity={i === 2 || i === 4 ? 1 : 0.25} />)}</g>
  return <svg viewBox="0 0 300 170" aria-hidden="true">{pic(P[k === 'light' ? 'light' : 'dark'])}{k === 'auto' && <><clipPath id="rg-half"><path d="M300 0V170H0Z" /></clipPath><g clipPath="url(#rg-half)">{pic(P.light)}</g></>}</svg>
}
