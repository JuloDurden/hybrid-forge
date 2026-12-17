import { useState } from 'react'
import qrcode from 'qrcode-generator'
import { checkAccess, clearConfig, connectLink, DEFAULT_REPO, loadConfig, saveConfig } from '../lib/github'

export function Settings({ onSaved }: { onSaved: () => void }) {
  const current = loadConfig()
  const [token, setToken] = useState(current?.token ?? '')
  const [owner, setOwner] = useState(current?.owner ?? DEFAULT_REPO.owner)
  const [repo, setRepo] = useState(current?.repo ?? DEFAULT_REPO.repo)
  const [busy, setBusy] = useState(false)
  const [show, setShow] = useState(false)
  const [qr, setQr] = useState<string | null>(null)
  const makeQr = () => { const q = qrcode(0, 'M'); q.addData(connectLink(current!)); q.make(); setQr(q.createSvgTag({ cellSize: 6, margin: 4, scalable: true })) }
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    const cfg = { token: token.trim(), owner: owner.trim(), repo: repo.trim() }
    const res = await checkAccess(cfg)
    setBusy(false)
    setMsg({ ok: res.ok, text: res.message })
    if (res.ok) {
      saveConfig(cfg)
      onSaved()
    }
  }

  return (
    <>
      <header className="page-head">
        <div>
          <div className="overline">Réglages</div>
          <h1>Connexion aux données</h1>
        </div>
      </header>
      <div className="grid" style={{ alignItems: 'start' }}>
        <form className="card" onSubmit={submit}>
          <span className="overline">Repo de données privé</span>
          <label className="field">Propriétaire<input value={owner} onChange={(e) => setOwner(e.target.value)} autoComplete="off" /></label>
          <label className="field">Repo<input value={repo} onChange={(e) => setRepo(e.target.value)} autoComplete="off" /></label>
          <label className="field">Jeton GitHub (fine-grained)
            <input type={show ? 'text' : 'password'} value={token} onChange={(e) => setToken(e.target.value)} placeholder="github_pat_…" autoComplete="off" />
          </label>
          {token && <button type="button" className="link small" style={{ alignSelf: 'flex-start' }} onClick={() => setShow(!show)}>{show ? 'Masquer le jeton' : 'Afficher le jeton'}</button>}
          {msg && <div className={`notice ${msg.ok ? 'ok' : 'err'}`}>{msg.text}</div>}
          <div className="row">
            <button className="btn" type="submit" disabled={busy || !token}>{busy ? 'Vérification…' : 'Enregistrer'}</button>
            {current && (
              <button className="btn ghost" type="button" onClick={() => { clearConfig(); setToken(''); setMsg({ ok: true, text: 'Jeton effacé de cet appareil.' }) }}>
                Effacer le jeton
              </button>
            )}
          </div>
        </form>
        {current && (
          <section className="card">
            <span className="overline">Connecter un autre appareil (iPad, iPhone)</span>
            <p className="small" style={{ margin: 0 }}>Scanne ce QR code avec l'appareil photo de l'iPad : Hybrid Forge s'ouvre déjà connecté, sur la séance du jour.</p>
            {!qr ? <button className="btn" type="button" onClick={makeQr}>Afficher le QR code</button> : (
              <>
                <div style={{ background: '#fff', borderRadius: 12, padding: 8, width: 260 }} dangerouslySetInnerHTML={{ __html: qr }} />
                <button className="btn ghost" type="button" onClick={() => setQr(null)}>Masquer le QR code</button>
              </>
            )}
            <p className="small" style={{ margin: 0, color: 'var(--warn)' }}>Le QR code contient ton jeton : ne le prends pas en photo et ne le partage pas.</p>
          </section>
        )}
        <section className="card">
          <span className="overline">Créer le jeton (une fois)</span>
          <ol style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 8, fontSize: 14, lineHeight: 1.45 }}>
            <li>GitHub › Settings › Developer settings › <b>Fine-grained tokens</b> › Generate new token.</li>
            <li>Expiration : 1 an. Repository access : <b>Only select repositories</b> › <code>hybrid-forge-data</code>.</li>
            <li>Permissions › Repository › <b>Contents : Read and write</b> et <b>Actions : Read and write</b> (pour déclencher une synchro depuis l'app).</li>
            <li>Colle le jeton ici, sur chaque appareil (PC, iPhone).</li>
          </ol>
          <p className="small muted" style={{ margin: 0 }}>Le jeton reste uniquement dans ce navigateur. L'app est publique mais ne contient aucune donnée : sans jeton, elle ne voit rien.</p>
        </section>
        <section className="card">
          <span className="overline">Sources de la bibliothèque</span>
          <ul style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 6, fontSize: 14, lineHeight: 1.45 }}>
            <li>Exercise data by <a href="https://movekit.com" target="_blank" rel="noopener">MoveKit</a>, licensed under <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener nofollow">CC BY 4.0</a>. Vidéos et images 3D : aperçus MoveKit.</li>
            <li>Images et consignes : <a href="https://github.com/yuhonas/free-exercise-db" target="_blank" rel="noopener">free-exercise-db</a> (domaine public).</li>
            <li>Vidéos de mobilité : chaîne YouTube <a href="https://www.youtube.com/@gowod_mobilityfirst" target="_blank" rel="noopener">GoWOD</a>. Vidéos de mouvements : <a href="https://www.crossfit.com/movements" target="_blank" rel="noopener">CrossFit.com</a>.</li>
            <li>Catalogue d'exercices Garmin Connect.</li>
          </ul>
        </section>
      </div>
    </>
  )
}
