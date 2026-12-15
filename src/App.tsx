import { useCallback, useEffect, useState } from 'react'
import { Layout } from './components/Layout'
import { loadAll, type AppData } from './lib/data'
import { consumeConnectLink, GitHubError, loadConfig, readJson, triggerSync, type RepoConfig } from './lib/github'
import { registerCustomMoves } from './lib/wod'

consumeConnectLink()
import { Library } from './pages/Library'
import { Mobility } from './pages/Mobility'
import { WodPage } from './pages/Wod'
import { PlanPage } from './pages/PlanPage'
import { Sessions } from './pages/Sessions'
import { Stats } from './pages/Stats'
import { Settings } from './pages/Settings'
import { Home } from './pages/Home'
import { Today } from './pages/Today'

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

  const effectiveRoute = !config ? 'reglages' : route

  let content
  if (effectiveRoute === 'reglages') {
    content = <Settings onSaved={() => { setConfig(loadConfig()); window.location.hash = 'resume' }} />
  } else if (error) {
    content = <div className="notice err">{error}</div>
  } else if (!data) {
    content = <div className="muted">Chargement des données…</div>
  } else if (effectiveRoute === 'bibliotheque') {
    content = <Library config={config!} />
  } else if (effectiveRoute === 'stats') {
    content = <Stats config={config!} data={data} />
  } else if (effectiveRoute === 'seances') {
    content = <Sessions config={config!} data={data} />
  } else if (effectiveRoute === 'plan') {
    content = <PlanPage config={config!} data={data} />
  } else if (effectiveRoute === 'wod') {
    content = <WodPage config={config!} data={data} />
  } else if (effectiveRoute === 'mobilite') {
    content = <Mobility config={config!} data={data} />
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

  // vue plein écran pour l'iPad, sans menu
  if (effectiveRoute === 'jour' && data && !error) return <Today config={config!} data={data} />

  const onSync = () => { if (!config) return; triggerSync(config).then(() => window.setTimeout(() => refresh(config), 120000)).catch(() => {}) }
  const fresh = effectiveRoute === 'resume' || effectiveRoute === 'plan'
  return <Layout route={effectiveRoute} syncedAt={data?.status.syncedAt} onSync={onSync}>{fresh ? content : <div className="hf-old">{content}</div>}</Layout>
}
