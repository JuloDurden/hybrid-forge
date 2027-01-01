import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Layout, NAV, type SyncState } from './components/Layout'
import { isoDay, loadAll, type Activity, type AppData } from './lib/data'
import { consumeConnectLink, GitHubError, loadConfig, readJson, runSync, type RepoConfig } from './lib/github'
import { registerCustomMoves } from './lib/wod'
import { buildAlerts, loadAlertInput, saveDismissed, type AlertInput } from './lib/alerts'
import { applyPrefs, calm, startPage } from './lib/prefs'
import { Avatar } from './components/Avatar'

consumeConnectLink()
applyPrefs()
// iPhone : trois pages seulement, plus les réglages
const PHONE = ['jour', 'mobilite', 'stats', 'reglages']
if (!window.location.hash && kindOf(window.innerWidth) === 'ph') history.replaceState(null, '', '#jour')
if (!window.location.hash && startPage() !== 'resume') history.replaceState(null, '', `#${startPage()}`)
import { Bibliotheque } from './pages/Biblio'
import { barOf, kindOf } from './components/stage'
import { MobilityPage } from './pages/Mobility'
import { WodPage } from './pages/Wod'
import { PlanPage } from './pages/PlanPage'
import { Journal } from './pages/Journal'
import { Stats } from './pages/Stats'
import { Settings } from './pages/Settings'
import { Home } from './pages/Home'
import { Today } from './pages/Today'
import { HealthPage } from './pages/Health'

function useRoute() {
  const get = () => window.location.hash.replace('#', '') || 'resume'
  const [route, setRoute] = useState(get)
  useEffect(() => {
    let cur = get()
    const on = () => {
      const next = get(), a = cur.split('/')[0], b = next.split('/')[0], ord = NAV.findIndex((n) => n.to === b) - NAV.findIndex((n) => n.to === a)
      const deep = a === b ? next.split('/').length - cur.split('/').length : 0, root = document.documentElement
      cur = next
      const doc = document as Document & { startViewTransition?: (f: () => void) => { finished: Promise<void> } }
      // d'une page à l'autre, ou vers le détail d'une séance : l'ancienne sort d'un côté, la nouvelle arrive de l'autre
      if (!doc.startViewTransition || calm() || (a === b && !(a === 'seances' && deep))) { setRoute(next); return }
      root.dataset.go = (deep || ord) >= 0 ? 'next' : 'prev'; root.dataset.axis = barOf() === 'side' && a !== b ? 'y' : 'x'
      window.scrollTo(0, 0)
      doc.startViewTransition(() => { flushSync(() => setRoute(next)) }).finished.catch(() => {})
    }
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  return route
}

export default function App() {
  const route = useRoute()
  const [config, setConfig] = useState<RepoConfig | null>(() => loadConfig())
  const [data, setData] = useState<AppData | null>(null)
  const [sync, setSync] = useState<SyncState>({ state: 'idle' })
  const [error, setError] = useState<string | null>(null)

  const [input, setInput] = useState<AlertInput | null>(null), [dismissed, setDismissed] = useState<Record<string, string>>({}), dsha = useRef<string | null>(null), loadedAt = useRef(0)

  const refresh = useCallback(async (c: RepoConfig) => {
    setError(null)
    loadedAt.current = Date.now()
    try {
      await readJson<Parameters<typeof registerCustomMoves>[0]>(c, 'data/library/custom.json', []).then(registerCustomMoves).catch(() => {})
      const d = await loadAll(c)
      setData(d)
      // ce qui sort du lot : relu à chaque chargement, sans retarder l'affichage
      loadAlertInput(c, d).then((x) => { dsha.current = x.sha; setDismissed(x.dismissed); setInput(x) }).catch(() => {})
    } catch (e) {
      setError(e instanceof GitHubError && e.status === 401 ? 'Jeton refusé : mets-le à jour dans Réglages.' : (e as Error).message)
    }
  }, [])

  useEffect(() => {
    if (config) refresh(config)
  }, [config, refresh])

  // app laissée ouverte : relit les données en revenant dessus, après une demi-heure, hors séance en cours
  useEffect(() => {
    const on = () => { if (config && document.visibilityState === 'visible' && Date.now() - loadedAt.current > 18e5 && !document.body.classList.contains('mb-playing') && !window.location.hash.startsWith('#reglages')) refresh(config) }
    document.addEventListener('visibilitychange', on)
    return () => document.removeEventListener('visibilitychange', on)
  }, [config, refresh])
  const alerts = useMemo(() => (input && data ? buildAlerts({ ...input, data }).filter((a) => !dismissed[a.id]) : null), [input, data, dismissed])
  const writeDis = (next: Record<string, string>) => {
    const old = dismissed
    setDismissed(next)
    dq.current = dq.current.then(async () => { dsha.current = await saveDismissed(config!, next, dsha.current) }).catch(() => setDismissed(old))
  }
  const dq = useRef<Promise<void>>(Promise.resolve())

  // séance de mobilité terminée dans l'app : visible tout de suite, sans attendre une synchro
  const addLog = useCallback((a: Activity) => setData((d) => (d ? { ...d, activities: [...d.activities.filter((x) => x.id !== a.id), a] } : d)), [])
  const [ph, setPh] = useState(() => kindOf(window.innerWidth) === 'ph')
  useEffect(() => { const f = () => setPh(kindOf(window.innerWidth) === 'ph'); window.addEventListener('resize', f); return () => window.removeEventListener('resize', f) }, [])

  const [base, param] = route.split('/')
  const effectiveRoute = !config ? 'reglages' : ph && !PHONE.includes(base) && !(base === 'seances' && param) ? 'jour' : base

  const dismiss = (id: string) => writeDis({ ...dismissed, [id]: isoDay(new Date()) })
  let content
  if (effectiveRoute === 'reglages') {
    content = <Settings config={config} data={data} sub={param} input={input} onWeigh={(d, kg) => setInput((i) => i && { ...i, weights: [...i.weights.filter((w) => w.d !== d), { d, kg }].sort((a, b) => a.d.localeCompare(b.d)) })} alerts={alerts} dismissed={dismissed} error={error} sync={sync} onSync={() => onSync()}
      onDismiss={dismiss} onRestore={() => writeDis({})} onProfile={(profile) => setData((d) => (d ? { ...d, profile } : d))} onSaved={() => { setConfig(loadConfig()); window.location.hash = 'resume' }} />
  } else if (error) {
    content = <div className="notice err">{error}</div>
  } else if (!data) {
    content = <div className="muted">Chargement des données…</div>
  } else if (effectiveRoute === 'bibliotheque') {
    content = <Bibliotheque config={config!} data={data} sub={param} item={route.split('/')[2]} />
  } else if (effectiveRoute === 'stats') {
    content = <Stats config={config!} data={data} />
  } else if (effectiveRoute === 'seances') {
    content = <Journal key={param ?? ''} config={config!} data={data} initial={route.slice(8) || undefined} alerts={alerts} />
  } else if (effectiveRoute === 'plan') {
    content = <PlanPage key={param ?? ''} config={config!} data={data} sub={param} />
  } else if (effectiveRoute === 'wod') {
    content = <WodPage config={config!} data={data} sub={param} />
  } else if (effectiveRoute === 'sante') {
    content = <HealthPage config={config!} data={data} sub={param} />
  } else if (effectiveRoute === 'mobilite') {
    content = <MobilityPage config={config!} data={data} onLog={addLog} />
  } else if (effectiveRoute === 'jour') {
    content = <Today config={config!} data={data} />
  } else if (effectiveRoute === 'resume') {
    content = <Home key="home" data={data} config={config!} />
  } else {
    content = (
      <>
        <h1>Bientôt</h1>
        <div className="empty">Cet écran arrive dans une prochaine version (maquettes validées).</div>
      </>
    )
  }

  // iPad et iPhone : plein écran, sans menu

  function onSync() {
    if (!config || sync.state === 'run') return
    setSync({ state: 'run' })
    runSync(config).then((res) => {
      if (res === 'ok') { refresh(config); setSync({ state: 'ok' }); window.setTimeout(() => setSync({ state: 'idle' }), 6000) }
      else setSync({ state: 'err', msg: res })
    }).catch(() => setSync({ state: 'err', msg: 'Pas de réponse de GitHub (connexion ?).' }))
  }
  const fresh = effectiveRoute === 'resume' || effectiveRoute === 'plan' || effectiveRoute === 'seances' || effectiveRoute === 'bibliotheque' || effectiveRoute === 'wod' || effectiveRoute === 'sante' || effectiveRoute === 'jour' || effectiveRoute === 'mobilite' || effectiveRoute === 'stats' || effectiveRoute === 'reglages'
  return <Layout route={effectiveRoute} syncedAt={data?.status.syncedAt} onSync={onSync} sync={sync} who={<Avatar name={data?.profile?.athlete.firstName ?? 'Julien'} photo={data?.profile?.athlete.photo} alerts={alerts} onDismiss={dismiss} />}>{fresh ? content : <div className="hf-old">{content}</div>}</Layout>
}
