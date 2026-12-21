import { useEffect, useMemo, useRef, useState } from 'react'
import { Ic, NotchCard, Title } from '../components/ui'
import { isoDay } from '../lib/data'
import { readJson, type RepoConfig } from '../lib/github'
import { BENCH, FORMATS, formatLine, loadMine, parseWod, roundMoves, sendWod, type CfWod, type Format, type Level, type MineFile, type Wod } from '../lib/wod'

const FMT: Record<string, [string, string]> = {
  amrap: ['AMRAP', '#F472B6'], emom: ['EMOM', '#60A5FA'], fortime: ['For time', '#FB923C'], chipper: ['Chipper', '#FB923C'],
  tabata: ['Tabata', '#A78BFA'], intervals: ['Intervalles', '#5EEAD4'], strength: ['Force', '#ED4F01'], sets: ['Séries', '#C8F26A'],
}
const MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.']
const DRAFT_KEY = 'hf.wod.draft'
const LEVEL_KEY = 'hf.wod.level'

/** Ouvre un WOD dans le créateur (même brouillon que la page Créer un WOD). */
function toCreator(w: Wod, level?: Level) {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ warmup: { protocol: 'act-wod', minutes: 8 }, cooldown: { protocol: 'rec-wod', minutes: 8 }, ...w }))
    if (level) localStorage.setItem(LEVEL_KEY, JSON.stringify(level))
  } catch { /* stockage indisponible */ }
  window.location.hash = 'wod'
}
const blank = (format: Format = 'amrap'): Wod => ({ id: 'w-' + Date.now(), name: 'Nouveau WOD', format, minutes: format === 'amrap' || format === 'emom' ? 12 : undefined, moves: [] } as Wod)

function Fb({ f, sm }: { f: string; sm?: boolean }) {
  const [l, c] = FMT[f] ?? [f, '#888']
  return <span className={`bib-fb${sm ? ' sm' : ''}`} style={{ background: c }}>{l}</span>
}

export function WodTab({ config }: { config: RepoConfig }) {
  const [mine, setMine] = useState<MineFile>({ wods: [] })
  const [cf, setCf] = useState<CfWod[] | null>(null)
  const [fam, setFam] = useState<string>('all')
  const [msg, setMsg] = useState<{ t: string; err?: boolean } | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const sha = useRef<string | null>(null)

  useEffect(() => { loadMine(config).then((r) => { setMine(r.data); sha.current = r.sha }).catch(() => {}) }, [config])
  useEffect(() => { readJson<CfWod[]>(config, 'data/wod/crossfit.json', []).then(setCf).catch(() => setCf([])) }, [config])
  const flash = (t: string, err = false) => { setMsg({ t, err }); setTimeout(() => setMsg(null), 5000) }

  const fams = useMemo(() => [...new Set(BENCH.map((b) => b.family).filter(Boolean))] as string[], [])
  const bench = fam === 'all' ? BENCH : BENCH.filter((b) => b.family === fam)
  const cfList = [...(cf ?? [])].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 9)
  const lastWod = cfList.find((c) => !c.rest) // le plus récent publié, aujourd'hui compris
  const adapt = (c: CfWod) => {
    const first = c.workout.split('\n')[0]
    const named = !/\d|^for |^complete|^every/i.test(first) && first.length < 30 ? first : null
    toCreator(parseWod(c.workout, named ?? `CrossFit ${c.id}`).wod)
  }
  async function send(w: Wod) {
    setBusy(w.id)
    try { await sendWod(config, w, (w.level as Level) ?? 'my', isoDay(new Date())); flash(`Envoyé : « ${w.name} » arrive sur la 965 d'ici 1 à 2 min, planifié aujourd'hui.`) }
    catch (e) { flash((e as Error).message, true) }
    setBusy(null)
  }

  return (
    <>
      {msg && <div className={`notice bib-toast ${msg.err ? 'err' : ''}`}>{msg.t}</div>}
      <div className="bib-wod">
        <div className="bib-wcol">
          <NotchCard notch="br" className="static bib-hero" bg="linear-gradient(135deg, #FF8A2A 0%, #ED4F01 45%, #B33A00 100%)"
            knob={{ label: 'Créer un WOD', color: '#FFFFFF', fg: '#ED4F01', icon: 'plus', onClick: () => toCreator(blank()) }}
            inner={{ padding: '24px 26px', display: 'flex', flexDirection: 'column', gap: 14, color: '#F9F9F9' }}>
            <span className="small" style={{ display: 'flex', alignItems: 'center', gap: 8, opacity: 0.9 }}><Ic n="bolt" s={15} c="#fff" />Créateur de WOD</span>
            <span className="bib-hero-t">Compose ta séance,<br />la 965 l'enchaîne</span>
            <div className="chips">{FORMATS.map((f) => <button key={f.id} className="bib-hf" onClick={() => toCreator(blank(f.id))}>{f.label}</button>)}</div>
            <span className="small" style={{ opacity: 0.9, marginTop: 'auto', marginRight: 60 }}>Échauffement et retour au calme ajoutés tout seuls, charges adaptées à ton niveau.</span>
          </NotchCard>
          <NotchCard className="static" inner={{ padding: '20px 22px', display: 'flex', flexDirection: 'column', gap: 12, minHeight: 0 }}>
            <Title icon="dumb" color="var(--or)" extra={<span className="small muted">tes modèles enregistrés</span>}>Mes WOD</Title>
            <div className="bib-scroll" style={{ gap: 8 }}>
              {!mine.wods.length && <span className="small muted">Aucun WOD enregistré. Pars du créateur, d'un benchmark ou du WOD du jour.</span>}
              {mine.wods.map((w, i) => (
                <div key={w.id} className="bib-wr" style={{ animationDelay: `${150 + i * 40}ms` }}>
                  <Fb f={w.format} />
                  <button className="tx" onClick={() => toCreator(w, w.level as Level)}><b>{w.name}</b><span>{roundMoves(w, 'rx').map((r) => r.def.fr).join(' · ')}</span><span>{formatLine(w)}</span></button>
                  <button className="bib-ib" aria-label={`Refaire ${w.name}`} title="Ouvrir dans le créateur" onClick={() => toCreator(w, w.level as Level)}><Ic n="swap" s={16} /></button>
                  <button className="bib-ib" aria-label={`Envoyer ${w.name} à la 965`} title="Envoyer à la 965 pour aujourd'hui" disabled={busy === w.id} onClick={() => send(w)}><Ic n="watch" s={16} /></button>
                </div>
              ))}
            </div>
          </NotchCard>
        </div>

        <NotchCard className="static" inner={{ padding: '20px 22px', display: 'flex', flexDirection: 'column', gap: 12, minHeight: 0 }}>
          <div className="bib-gh">
            <Title icon="star" color="#FBBF24">Benchmarks</Title>
            <div className="chips">
              <button className={`fc${fam === 'all' ? ' on' : ''}`} onClick={() => setFam('all')}>Tous<small>{BENCH.length}</small></button>
              {fams.map((f) => <button key={f} className={`fc${fam === f ? ' on' : ''}`} onClick={() => setFam(f)}>{f === 'Girl' ? 'Girls' : f === 'Hero' ? 'Heroes' : f}<small>{BENCH.filter((b) => b.family === f).length}</small></button>)}
            </div>
          </div>
          <div className="bib-scroll">
            <div className="bib-bench">
              {bench.map((b, i) => {
                const swaps = roundMoves(b, 'my').filter((r) => r.swapped).length
                return (
                  <button key={b.id} className="bib-bk" style={{ animationDelay: `${Math.min(i, 18) * 25}ms` }} onClick={() => toCreator({ ...b, id: 'w-' + Date.now() })}>
                    <span className="h"><b>{b.name}</b><Fb f={b.format} sm /></span>
                    <span className="bmv">{roundMoves(b, 'rx').slice(0, 4).map((r) => r.def.fr).join(' · ')}</span>
                    <span className="bft">{formatLine(b)}{swaps ? ' · adapté à ton matériel' : ''}</span>
                  </button>
                )
              })}
            </div>
          </div>
        </NotchCard>

        <NotchCard notch="br" className="static" knob={lastWod ? { label: `Adapter le WOD du ${Number(lastWod.date.slice(8, 10))} ${MOIS[Number(lastWod.date.slice(5, 7)) - 1]}`, color: '#60A5FA', onClick: () => adapt(lastWod) } : undefined}
          inner={{ padding: '20px 22px', display: 'flex', flexDirection: 'column', gap: 10, minHeight: 0 }}>
          <Title icon="cal" color="#60A5FA" extra={<span className="small muted">WOD du jour</span>}>CrossFit.com</Title>
          <div className="bib-scroll" style={{ gap: 6, marginBottom: 40 }}>
            {cf == null && <span className="small muted">Chargement…</span>}
            {cf?.length === 0 && <span className="small muted">Pas encore de WOD récupéré : la synchro les télécharge chaque jour.</span>}
            {cfList.map((c, i) => {
              const lines = c.workout.split('\n').map((x) => x.trim()).filter(Boolean)
              return (
                <button key={c.id} className={`bib-cf${c.rest ? ' rest' : ''}`} style={{ animationDelay: `${200 + i * 35}ms` }} disabled={c.rest} onClick={() => adapt(c)} title={c.rest ? undefined : c.workout}>
                  <span className="d"><b>{Number(c.date.slice(8, 10))}</b><span>{MOIS[Number(c.date.slice(5, 7)) - 1]}</span></span>
                  <span className="tx"><b>{c.rest ? 'Jour de repos' : lines[0]}</b>{!c.rest && <span>{lines.slice(1, 4).join(' · ')}</span>}</span>
                  {!c.rest && <Ic n="right" s={16} c="var(--muted)" />}
                </button>
              )
            })}
          </div>
        </NotchCard>
      </div>
    </>
  )
}
