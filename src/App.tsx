import { useCallback, useEffect, useState } from 'react'
import { Layout, type SyncState } from './components/Layout'
import { loadAll, type Activity, type AppData } from './lib/data'
import { consumeConnectLink, GitHubError, loadConfig, readJson, runSync, type RepoConfig } from './lib/github'
import { registerCustomMoves } from './lib/wod'

consumeConnectLink()
import { Bibliotheque } from './pages/Biblio'
import { kindOf } from './components/stage'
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
    const on = () => setRoute(get())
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

  const refresh = useCallback(async (c: RepoConfig) => {
    setError(null)
    try {
      await readJson<Parameters<typeof registerCustomMoves>[0]>(c, 'data/library/custom.json', []).then(registerCustomMoves).catch(() => {})
      setData(await loadAll(c))
    } catch (e) {
      setError(e instanceof GitHubError && e.status === 401 ? 'Jeton refusé : mets-le à jour dans Réglages.' : (e as Error).message)
    }
  }, [])

  useEffect(() => {
    if (config) refresh(config)
  }, [config, refresh])

  // séance de mobilité terminée dans l'app : visible tout de suite, sans attendre une synchro
  const addLog = useCallback((a: Activity) => setData((d) => (d ? { ...d, activities: [...d.activities.filter((x) => x.id !== a.id), a] } : d)), [])
  const [narrow, setNarrow] = useState(() => kindOf(window.innerWidth) !== 'desk')
  useEffect(() => { const f = () => setNarrow(kindOf(window.innerWidth) !== 'desk'); window.addEventListener('resize', f); return () => window.removeEventListener('resize', f) }, [])

  const [base, param] = route.split('/')
  const effectiveRoute = !config ? 'reglages' : base

  let content
  if (effectiveRoute === 'reglages') {
    content = <Settings onSaved={() => { setConfig(loadConfig()); window.location.hash = 'resume' }} />
  } else if (error) {
    content = <div className="notice err">{error}</div>
  } else if (!data) {
    content = <div className="muted">Chargement des données…</div>
  } else if (effectiveRoute === 'bibliotheque') {
    content = <Bibliotheque config={config!} sub={param} />
  } else if (effectiveRoute === 'stats') {
    content = <Stats config={config!} data={data} />
  } else if (effectiveRoute === 'seances') {
    content = <Journal key={param ?? ''} config={config!} data={data} initial={param} />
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
  if (effectiveRoute === 'jour' && narrow && data && !error) return <Today config={config!} data={data} />
  if (effectiveRoute === 'stats' && narrow && data && !error) return <Stats config={config!} data={data} />
  if (effectiveRoute === 'mobilite' && narrow && data && !error) return <MobilityPage config={config!} data={data} onLog={addLog} />

  const onSync = () => {
    if (!config || sync.state === 'run') return
    setSync({ state: 'run' })
    runSync(config).then((res) => {
      if (res === 'ok') { refresh(config); setSync({ state: 'ok' }); window.setTimeout(() => setSync({ state: 'idle' }), 6000) }
      else setSync({ state: 'err', msg: res })
    }).catch(() => setSync({ state: 'err', msg: 'Pas de réponse de GitHub (connexion ?).' }))
  }
  const fresh = effectiveRoute === 'resume' || effectiveRoute === 'plan' || effectiveRoute === 'seances' || effectiveRoute === 'bibliotheque' || effectiveRoute === 'wod' || effectiveRoute === 'sante' || effectiveRoute === 'jour' || effectiveRoute === 'mobilite' || effectiveRoute === 'stats'
  return <Layout route={effectiveRoute} syncedAt={data?.status.syncedAt} onSync={onSync} sync={sync}>{fresh ? content : <div className="hf-old">{content}</div>}</Layout>
}
