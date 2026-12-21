import { useEffect, useMemo, useState } from 'react'
import { BodyMap, MuscleThumb, ZONES } from '../components/BodyMap'
import { BodyPick, ZoneChips } from '../components/BodyPick'
import { Ic, Modal, NotchCard, Title } from '../components/ui'
import { AnimatedFrames, DemoVideo } from '../components/Media'
import { MobMoveInfo, mobOfLib } from '../components/MoveInfo'
import type { RepoConfig } from '../lib/github'
import { displayName, otherName, useMovementLang } from '../lib/lang'
import {
  buildReverse, CAT_META, effectiveGarmin, EQUIP_FR, fold, garminKey, loadLibraryData, matchBand, saveCustom, saveOverrides, slugify,
  type ExerciseHistory, type GarminExercise, type Movement, type Overrides,
} from '../lib/library'

type LibData = Awaited<ReturnType<typeof loadLibraryData>>
type Selection = { kind: 'movement'; id: string } | { kind: 'history'; key: string } | { kind: 'new' } | null

const CATS: (Movement['cat'] | 'all')[] = ['all', 'muscu', 'halto', 'gainage', 'wod', 'plyo', 'cardio', 'mobilite']
const EQUIPS = ['barbell', 'dumbbell', 'kettlebell', 'suspension', 'cable', 'band', 'body', 'medball', 'ezbar']
const PAGE = 48

const fmtDate = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`
const kg = (v: number | null | undefined) => (v ? `${String(v).replace('.', ',')} kg` : 'PDC')

const bw = (b: [number | null, number, number | null]) => (b[0] ? `${kg(b[1])} × ${b[0]}` : `${kg(b[1])} · ${Math.round(b[2] ?? 0)} s`)
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** Libellé Garmin d'un exercice (traduit si possible). */
function prettyGarmin(key: string, d: { garmin: GarminExercise[]; garminFr: Record<string, string> }, fr = true) {
  if (fr && d.garminFr[key]) return d.garminFr[key]
  const [c, e] = key.split('/')
  const g = d.garmin.find((x) => x.category === c && x.exercise === e)
  return g?.name ?? cap(e ? e.toLowerCase().replace(/_/g, ' ') : `${c.toLowerCase().replace(/_/g, ' ')} (catégorie seule)`)
}

export function Library({ config }: { config: RepoConfig }) {
  const [d, setD] = useState<LibData | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const [zones, setZones] = useState<string[]>([])
  const [sort, setSort] = useState<'rel' | 'az' | '3d'>('rel')
  const [allMine, setAllMine] = useState(false)
  const [mineF, setMineF] = useState<'all' | 'check'>('all')
  const [cat, setCat] = useState<Movement['cat'] | 'all'>('all')
  const [eq, setEq] = useState<string>('all')
  const [onlyMine, setOnlyMine] = useState(true)
  const [withSecondary, setWithSecondary] = useState(false)
  const [limit, setLimit] = useState(PAGE)
  const [sel, setSel] = useState<Selection>(null)
  const [saving, setSaving] = useState<string | null>(null)
  const [lang, setLang] = useMovementLang()

  useEffect(() => {
    loadLibraryData(config).then(setD).catch((e) => setErr((e as Error).message))
  }, [config])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setSel(null) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const reverse = useMemo(() => (d ? buildReverse(d.lib, d.overrides) : new Map<string, Movement>()), [d])
  const byId = useMemo(() => new Map((d?.lib ?? []).map((m) => [m.id, m])), [d])

  // historique rattaché à chaque mouvement (via l'exercice Garmin enregistré)
  const histByMove = useMemo(() => {
    const out = new Map<string, ExerciseHistory>()
    if (!d) return out
    for (const [k, h] of Object.entries(d.history)) {
      const m = reverse.get(k)
      if (m && (!out.has(m.id) || out.get(m.id)!.sessions.length < h.sessions.length)) out.set(m.id, h)
    }
    return out
  }, [d, reverse])

  // mouvements filtrés hors zone (pour compter par zone), puis par zone
  const base = useMemo(() => {
    if (!d) return []
    const fq = fold(q.trim())
    return d.lib.filter((m) => {
      if (cat !== 'all' && m.cat !== cat) return false
      const mob = mobOfLib(m)
      if (onlyMine && !m.mine && !mob) return false
      if (eq !== 'all' && m.eq !== eq) return false
      if (fq && !fold(`${m.name} ${m.en} ${(m.alias ?? []).join(' ')} ${mob?.name ?? ''}`).includes(fq)) return false
      return true
    })
  }, [d, q, cat, eq, onlyMine])
  const worked = (m: Movement) => (withSecondary ? [...m.pm, ...m.sm] : m.pm)
  const zoneCounts = useMemo(() => {
    const out: Record<string, number> = {}
    for (const z of ZONES) out[z.label] = base.filter((m) => worked(m).some((x) => z.muscles.includes(x))).length
    return out
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, withSecondary])
  const filtered = useMemo(() => {
    const zm = ZONES.filter((z) => zones.includes(z.label)).flatMap((z) => z.muscles)
    const list = zm.length ? base.filter((m) => (withSecondary ? [...m.pm, ...m.sm] : m.pm).some((x) => zm.includes(x))) : [...base]
    // d'abord ce que tu fais déjà, puis ce qui a une image
    const rank = (m: Movement) => (histByMove.has(m.id) ? 0 : m.yt || m.mkVid ? 1 : m.img.length ? 2 : 3)
    return list.sort((a, b) => rank(a) - rank(b) || (histByMove.get(b.id)?.sessions.length ?? 0) - (histByMove.get(a.id)?.sessions.length ?? 0) || displayName(a, lang).localeCompare(displayName(b, lang)))
  }, [base, zones, withSecondary, histByMove, lang])

  const historyKeys = useMemo(() => {
    if (!d) return []
    return Object.entries(d.history).sort((a, b) => b[1].lastDate.localeCompare(a[1].lastDate) || b[1].totalSets - a[1].totalSets)
  }, [d])
  const toReview = historyKeys.filter(([k]) => d && !d.overrides.confirmed[k] && !d.overrides.alias[k])

  async function update(mutator: (o: Overrides) => Overrides, msg: string) {
    if (!d) return
    setSaving('Enregistrement…')
    const next = mutator(structuredClone(d.overrides))
    try {
      const sha = await saveOverrides(config, next, d.sha, msg)
      setD({ ...d, overrides: next, sha })
      setSaving('Enregistré.')
      setTimeout(() => setSaving(null), 1500)
    } catch (e) {
      setSaving((e as Error).message)
    }
  }

  async function addCustom(m: Movement) {
    if (!d) return
    setSaving('Enregistrement…')
    const list = [m, ...d.custom.filter((x) => x.id !== m.id)]
    try {
      const customSha = await saveCustom(config, list, d.customSha, `bibliothèque: nouveau mouvement ${m.en}`)
      setD({ ...d, custom: list, customSha, lib: [m, ...d.lib.filter((x) => x.id !== m.id)] })
      setSel({ kind: 'movement', id: m.id })
      setSaving('Mouvement ajouté.')
      setTimeout(() => setSaving(null), 1500)
    } catch (e) {
      setSaving((e as Error).message)
    }
  }

  if (err) return <div className="notice err">{err}</div>
  if (!d) return <div className="muted">Chargement de la bibliothèque…</div>

  const title = q.trim() ? `« ${q.trim()} »` : zones.length ? zones.join(' + ') : cat !== 'all' ? CAT_META[cat].label : 'Tous les mouvements'
  const mineTop = historyKeys
    .map(([k, h]) => ({ k, h, m: reverse.get(k), ok: !!(d.overrides.confirmed[k] || d.overrides.alias[k]) }))
    .sort((a, b) => b.h.sessions.length - a.h.sessions.length)
  const toggleZone = (z: string) => { setZones(zones.includes(z) ? zones.filter((x) => x !== z) : [...zones, z]); setLimit(PAGE) }
  const shown = sort === 'az' ? [...filtered].sort((a, b) => displayName(a, lang).localeCompare(displayName(b, lang))) : sort === '3d' ? filtered.filter((m) => m.mkVid) : filtered

  return (
    <>
      {saving && <div className="notice bib-toast">{saving}</div>}
      <div className="bib-body">
        <NotchCard notch="br" className="static" knob={{ label: 'Nouveau mouvement', color: 'var(--lime)', icon: 'plus', onClick: () => setSel({ kind: 'new' }) }} inner={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 16, overflowY: 'auto' }}>
          <label className="bib-search">
            <Ic n="search" s={18} c="var(--muted)" />
            <span className="sr">Rechercher</span>
            <input type="search" placeholder="Rechercher, en français ou en anglais" value={q} onChange={(e) => { setQ(e.target.value); setLimit(PAGE) }} />
          </label>
          <div className="bib-tg">
            <button className={onlyMine ? 'on' : ''} aria-pressed={onlyMine} onClick={() => setOnlyMine(!onlyMine)}>{onlyMine && <Ic n="check" s={14} c="#14110F" w={3} />}Mon matériel</button>
            <button className={lang === 'fr' ? 'cur' : 'ghost'} aria-pressed={lang === 'fr'} onClick={() => setLang('fr')}>FR</button>
            <button className={lang === 'en' ? 'cur' : 'ghost'} aria-pressed={lang === 'en'} onClick={() => setLang('en')}>EN</button>
          </div>
          <div className="bib-grp">
            <span className="hf-lab">Zone travaillée · touche un muscle</span>
            <BodyPick selected={zones} onToggle={toggleZone} counts={zoneCounts} />
            <ZoneChips selected={zones} counts={zoneCounts} onRemove={toggleZone} hint="Touche-en d'autres pour combiner" />
            {zones.length > 0 && <button className={`fc${withSecondary ? ' on' : ''}`} style={{ alignSelf: 'flex-start' }} aria-pressed={withSecondary} onClick={() => setWithSecondary(!withSecondary)}>Inclure les muscles secondaires</button>}
          </div>
          <div className="bib-grp">
            <span className="hf-lab">Type</span>
            <div className="chips">{CATS.filter((c) => c !== 'all').map((c) => { const k = c as Movement['cat']; return <button key={c} className={`fc${cat === c ? ' on' : ''}`} aria-pressed={cat === c} onClick={() => { setCat(cat === c ? 'all' : c); setLimit(PAGE) }}><i style={{ background: CAT_META[k].color }} />{CAT_META[k].label}</button> })}</div>
          </div>
          <div className="bib-grp">
            <span className="hf-lab">Matériel</span>
            <div className="chips">{EQUIPS.map((x) => <button key={x} className={`fc${eq === x ? ' on' : ''}`} aria-pressed={eq === x} onClick={() => { setEq(eq === x ? 'all' : x); setLimit(PAGE) }}>{EQUIP_FR[x]}</button>)}</div>
          </div>
          <div className="bib-note"><b>{filtered.length} mouvement{filtered.length > 1 ? 's' : ''}</b>{zones.length ? ` pour ${zones.join(', ').toLowerCase()}` : ''}{onlyMine ? ' avec ton matériel' : ''}. Touche un mouvement pour sa fiche, sa vidéo et ton historique.</div>
        </NotchCard>

        <div className="bib-right">
          <NotchCard notch="tr" className="static bib-minecard" knob={{ label: `Tous tes mouvements${toReview.length ? ` (${toReview.length} à vérifier)` : ''}`, color: '#FBBF24', onClick: () => setAllMine(true) }} inner={{ padding: '20px 22px', display: 'flex', flexDirection: 'column', gap: 12 }}>
            <Title icon="star" color="#FBBF24" extra={<span className="small muted" style={{ marginRight: 50 }}>enregistrés par la 965 · {historyKeys.length} au total · les plus faits</span>}>Tes mouvements</Title>
            <div className="bib-mine">
              {mineTop.slice(0, 6).map(({ k, h, m, ok }, i) => (
                <button key={k} className="bib-mn" style={{ animationDelay: `${150 + i * 40}ms` }} onClick={() => setSel(m ? { kind: 'movement', id: m.id } : { kind: 'history', key: k })}>
                  <span className="im"><Thumb m={m} /></span>
                  <span className="tx"><b>{m ? displayName(m, lang) : prettyGarmin(k, d, lang === 'fr')}</b><span>{h.sessions.length} séance{h.sessions.length > 1 ? 's' : ''}</span>
                    {(h.bestWeight || h.bestReps) && <span className="best"><Ic n="star" s={12} c="#FBBF24" />{h.bestWeight ? bw(h.bestWeight) : `${h.bestReps} reps`}</span>}</span>
                  {!ok && <span className="warn">À vérifier</span>}
                </button>
              ))}
              {!mineTop.length && <span className="small muted">Pas encore d'exercice enregistré par la montre.</span>}
            </div>
          </NotchCard>

          <NotchCard className="static" inner={{ padding: '20px 22px', display: 'flex', flexDirection: 'column', gap: 12, minHeight: 0 }}>
            <div className="bib-gh">
              <Title icon="dumb" color="var(--or)">{title}</Title>
              <span className="small muted">{shown.length} mouvement{shown.length > 1 ? 's' : ''}{onlyMine ? ' · avec ton matériel' : ''} · les plus faits d'abord</span>
              <span style={{ flex: 1 }} />
              <div className="chips">
                {([['rel', 'Pertinence'], ['az', 'A à Z'], ['3d', 'Avec vidéo 3D']] as const).map(([k, l]) => <button key={k} className={`fc${sort === k ? ' on' : ''}`} aria-pressed={sort === k} onClick={() => setSort(k)}>{l}</button>)}
              </div>
            </div>
            <div className="bib-scroll">
              {shown.length === 0 && <div className="empty">Aucun mouvement avec ces filtres.</div>}
              <div className="bib-grid">
                {shown.slice(0, limit).map((m, i) => {
                  const g = effectiveGarmin(m, d.overrides)
                  const band = matchBand(g.s, g.locked)
                  const h = histByMove.get(m.id)
                  return (
                    <button key={m.id} className="bib-tl" style={{ animationDelay: `${Math.min(i, 18) * 25}ms` }} onClick={() => setSel({ kind: 'movement', id: m.id })}>
                      <span className="im">
                        <Thumb m={m} />
                        <span className="ct" style={{ background: CAT_META[m.cat].color }}>{CAT_META[m.cat].label}</span>
                        {(m.mkVid || m.yt) && <span className="pv"><Ic n="play" s={12} c="#fff" />{m.mkVid ? '3D' : 'Vidéo'}</span>}
                        {h && <span className="hs">{h.sessions.length} séance{h.sessions.length > 1 ? 's' : ''}</span>}
                      </span>
                      <span className="tx"><b>{displayName(m, lang)}</b><span>{mobOfLib(m) ? 'Mobilité · ' : ''}{EQUIP_FR[m.eq] ?? m.eq} · <span style={{ color: band.color }}>Garmin {band.label.toLowerCase()}</span></span></span>
                    </button>
                  )
                })}
              </div>
              {shown.length > limit && <button className="hf-btn" style={{ alignSelf: 'center' }} onClick={() => setLimit(limit + PAGE)}>Afficher plus ({shown.length - limit})</button>}
            </div>
          </NotchCard>
        </div>
      </div>

      <Modal open={allMine} wide className="bib-allm" onClose={() => setAllMine(false)} title="Tous tes mouvements">
        <div className="bib-allm-in">
          <div className="bib-md-h">
            <div>
              <span className="hf-lab">Enregistrés par la 965 · {historyKeys.length} mouvements{toReview.length ? ` · ${toReview.length} à vérifier` : ''}</span>
              <h2>Tous tes mouvements</h2>
              <span className="muted">Valide chaque libellé Garmin ou indique le mouvement réellement fait.</span>
            </div>
            <button className="hf-close" aria-label="Fermer" onClick={() => setAllMine(false)}><Ic n="close" s={16} /></button>
          </div>
          <div className="chips">
            {([['all', `Tous ${historyKeys.length}`], ['check', `À vérifier ${toReview.length}`]] as const).map(([k, l]) => <button key={k} className={`fc${mineF === k ? ' on' : ''}`} aria-pressed={mineF === k} onClick={() => setMineF(k)}>{l}</button>)}
          </div>
          <div className="bib-scroll">
            <div className="bib-grid">
              {mineTop.filter((x) => mineF === 'all' || !x.ok).map(({ k, h, m, ok }, i) => (
                <button key={k} className="bib-mn" style={{ animationDelay: `${Math.min(i, 24) * 22}ms` }} onClick={() => setSel({ kind: 'history', key: k })}>
                  <span className="im"><Thumb m={m} /></span>
                  <span className="tx"><b>{m ? displayName(m, lang) : prettyGarmin(k, d, lang === 'fr')}</b><span>{h.sessions.length} séance{h.sessions.length > 1 ? 's' : ''} · {fmtDate(h.lastDate)}</span>
                    {(h.bestWeight || h.bestReps) && <span className="best"><Ic n="star" s={12} c="#FBBF24" />{h.bestWeight ? bw(h.bestWeight) : `${h.bestReps} reps`}</span>}</span>
                  {!ok && <span className="warn">À vérifier</span>}
                </button>
              ))}
            </div>
          </div>
        </div>
      </Modal>

      {sel?.kind === 'movement' && byId.get(sel.id) && (
        <Modal open wide className="bib-mm" onClose={() => setSel(null)} title={displayName(byId.get(sel.id)!, lang)}>
          <MovementDetail m={byId.get(sel.id)!} d={d} reverse={reverse} update={update} onClose={() => setSel(null)} />
        </Modal>
      )}
      {sel?.kind === 'history' && d.history[sel.key] && (
        <Modal open onClose={() => setSel(null)} title="Mouvement enregistré" icon="watch" color="#FBBF24">
          <HistoryDetail k={sel.key} h={d.history[sel.key]} d={d} reverse={reverse} update={update} openMovement={(id) => setSel({ kind: 'movement', id })} />
        </Modal>
      )}
      {sel?.kind === 'new' && (
        <Modal open onClose={() => setSel(null)} title="Nouveau mouvement" icon="plus" color="var(--lime)">
          <NewMovement d={d} onSave={addCustom} onCancel={() => setSel(null)} />
        </Modal>
      )}
    </>
  )
}

function Thumb({ m }: { m?: Movement }) {
  if (m?.img.length) return <img src={m.img[0]} alt="" loading="lazy" />
  if (m?.mkImg) return <img className="mk" src={m.mkImg} alt="" loading="lazy" />
  if (m?.yt) return <img src={`https://i.ytimg.com/vi/${m.yt}/mqdefault.jpg`} alt="" loading="lazy" />
  return <MuscleThumb primary={m?.pm ?? []} secondary={m?.sm ?? []} />
}

function GarminCard({ m, d, update }: { m: Movement; d: LibData; update: (f: (o: Overrides) => Overrides, msg: string) => void }) {
  const [picking, setPicking] = useState(false)
  const g = effectiveGarmin(m, d.overrides)
  const band = matchBand(g.s, g.locked)
  return (
    <div className="bib-garmin">
      <div className="between">
        <span className="hf-lab">Sur la Garmin</span>
        <span className="small" style={{ fontWeight: 700, color: band.color }}>{band.label}{g.locked ? '' : ` · ${g.s} %`}</span>
      </div>
      <div className="stats2">
        <div className="stat"><span className="k">Catégorie</span><span style={{ fontWeight: 600 }}>{g.c.replace(/_/g, ' ').toLowerCase()}</span></div>
        <div className="stat"><span className="k">Exercice Garmin</span><span style={{ fontWeight: 600 }}>{g.n}</span></div>
      </div>
      {!g.locked && m.g.length > 1 && (
        <span className="small muted">Autres candidats : {m.g.slice(1).map((x) => `${x.n} (${x.s} %)`).join(', ')}</span>
      )}
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <button className="hf-btn" onClick={() => setPicking(!picking)}>{picking ? 'Annuler' : 'Changer'}</button>
        {!g.locked && <button className="hf-btn" onClick={() => update((o) => ({ ...o, map: { ...o.map, [m.id]: { c: g.c, e: g.e, n: g.n } } }), `bibliothèque: verrouille ${m.en}`)}>Verrouiller</button>}
        {g.locked && <button className="hf-btn" onClick={() => update((o) => { const map = { ...o.map }; delete map[m.id]; return { ...o, map } }, `bibliothèque: déverrouille ${m.en}`)}>Déverrouiller</button>}
      </div>
      {picking && (
        <Picker
          items={d.garmin.map((x) => ({ id: garminKey(x.category, x.exercise), label: x.name, sub: x.category.replace(/_/g, ' ').toLowerCase() }))}
          initial={m.en.split(' ').slice(-1)[0]}
          onPick={(id) => {
            const x = d.garmin.find((y) => garminKey(y.category, y.exercise) === id)!
            setPicking(false)
            update((o) => ({ ...o, map: { ...o.map, [m.id]: { c: x.category, e: x.exercise, n: x.name } } }), `bibliothèque: ${m.en} -> ${x.name}`)
          }}
        />
      )}
    </div>
  )
}

function Picker({ items, onPick, initial = '' }: { items: { id: string; label: string; sub?: string }[]; onPick: (id: string) => void; initial?: string }) {
  const [q, setQ] = useState(initial)
  const res = useMemo(() => {
    const words = fold(q).split(/\s+/).filter(Boolean)
    return items.filter((i) => words.every((w) => fold(`${i.label} ${i.sub ?? ''}`).includes(w))).slice(0, 40)
  }, [q, items])
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <input className="search" style={{ flex: 'none' }} autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher…" aria-label="Rechercher" />
      <div className="picker">
        {res.map((r) => (
          <button key={r.id} onClick={() => onPick(r.id)}>
            <span>{r.label}</span>{r.sub && <span className="small muted">{r.sub}</span>}
          </button>
        ))}
        {!res.length && <span className="small muted" style={{ padding: 8 }}>Aucun résultat</span>}
      </div>
    </div>
  )
}

function MovementDetail({ m, d, reverse, update, onClose }: { m: Movement; d: LibData; reverse: Map<string, Movement>; update: (f: (o: Overrides) => Overrides, msg: string) => void; onClose: () => void }) {
  const [lang] = useMovementLang()
  const [videoInput, setVideoInput] = useState('')
  const [addVid, setAddVid] = useState(false)
  const video = d.overrides.video[m.id] ?? m.video ?? (m.yt ? `https://www.youtube.com/watch?v=${m.yt}` : undefined) ?? m.mkVid
  const keys = [...reverse.entries()].filter(([, v]) => v.id === m.id).map(([k]) => k).filter((k) => d.history[k])
  const mob = mobOfLib(m)
  return (
    <div className="bib-md">
      <div className="bib-md-l">
        {video ? <DemoVideo url={video} /> : m.img.length > 0 ? <AnimatedFrames frames={m.img} alt={`${m.en}, démonstration`} /> : null}
        {video && m.img.length > 0 && <div className="bib-imgs">{m.img.slice(0, 2).map((x) => <img key={x} src={x} alt="" loading="lazy" />)}</div>}
        {video && m.yt && !d.overrides.video[m.id] && !m.video && m.ytSrc && <a className="small" href={m.ytSrc} target="_blank" rel="noreferrer">Vidéo CrossFit.com · fiche d'origine</a>}
        {!video && !m.img.length && <div className="empty">Pas d'image pour ce mouvement. Ajoute un lien vidéo avec « Ma vidéo ».</div>}
        {(m.pm.length > 0 || m.sm.length > 0) && (
          <div className="bib-grp">
            <span className="hf-lab">Muscles</span>
            <div className="chips">
              {m.pm.map((x) => <span key={x} className="bib-mt on">{x}</span>)}
              {m.sm.map((x) => <span key={x} className="bib-mt">{x}</span>)}
            </div>
            <BodyMap primary={m.pm} secondary={m.sm} />
          </div>
        )}
        <GarminCard m={m} d={d} update={update} />
      </div>
      <div className="bib-md-r">
        <div className="bib-md-h">
          <div>
            <span className="hf-lab" style={{ color: CAT_META[m.cat].color }}>{CAT_META[m.cat].label} · {EQUIP_FR[m.eq] ?? m.eq}</span>
            <h2>{displayName(m, lang)}</h2>
            {m.name !== m.en && <span className="muted">{otherName(m, lang)}</span>}
          </div>
          <button className="hf-close" aria-label="Fermer" onClick={onClose}><Ic n="close" s={16} /></button>
        </div>
        {m.how.length > 0 && <ol className="bib-how">{m.how.slice(0, 6).map((x, i) => <li key={i}><span>{i + 1}</span>{x}</li>)}</ol>}
        {keys.map((k) => <HistoryTable key={k} h={d.history[k]} title={keys.length > 1 ? `Ton historique · ${prettyGarmin(k, d)}` : 'Ton historique'} />)}
        {!keys.length && <span className="small muted">Pas encore fait d'après la montre.</span>}
        {mob && (
          <details className="bib-mob">
            <summary>Aussi en mobilité : {mob.name}</summary>
            <MobMoveInfo m={mob} />
          </details>
        )}
        <div style={{ flex: 1 }} />
        {addVid && (
          <form className="bib-vid" onSubmit={(e) => {
            e.preventDefault()
            const url = videoInput.trim()
            if (!/^https?:\/\//.test(url)) return
            setVideoInput(''); setAddVid(false)
            update((o) => ({ ...o, video: { ...o.video, [m.id]: url } }), `bibliothèque: vidéo pour ${m.en}`)
          }}>
            <input type="url" placeholder="Lien YouTube, Instagram, fichier vidéo…" aria-label="Lien vidéo" value={videoInput} onChange={(e) => setVideoInput(e.target.value)} autoFocus />
            <button className="hf-btn or" type="submit" disabled={!videoInput.trim()}>Ajouter</button>
          </form>
        )}
        <div className="bib-act">
          <button className="hf-btn" onClick={() => setAddVid(!addVid)}><Ic n="play" s={15} />{d.overrides.video[m.id] ? 'Changer ma vidéo' : 'Ma vidéo'}</button>
          {d.overrides.video[m.id] && <button className="hf-btn" onClick={() => update((o) => { const v = { ...o.video }; delete v[m.id]; return { ...o, video: v } }, `bibliothèque: retire la vidéo de ${m.en}`)}>Retirer ma vidéo</button>}
        </div>
      </div>
    </div>
  )
}

function HistoryTable({ h, title }: { h: ExerciseHistory; title: string }) {
  const fmtSet = (r: ExerciseHistory['sessions'][number]['sets'][number]) => (r[0] ? `${r[0]}` : `${Math.round(r[2] ?? 0)} s`)
  return (
    <div className="bib-hist">
      <span className="hf-lab">{title} · {h.sessions.length} séance{h.sessions.length > 1 ? 's' : ''}</span>
      <div className="bib-hst">
        <span><small>Meilleure série</small><b>{h.bestWeight ? bw(h.bestWeight) : h.bestReps ? `${h.bestReps} reps` : '–'}</b></span>
        <span><small>Dernière fois</small><b>{fmtDate(h.lastDate)}</b></span>
      </div>
      {h.sessions.slice(0, 6).map((s) => {
        const ws = [...new Set(s.sets.map((r) => r[1]).filter(Boolean))] as number[]
        return (
          <div key={s.activityId} className="bib-hrow">
            <span className="muted">{fmtDate(s.date)}</span>
            <b>{s.sets.map(fmtSet).join(' · ')}</b>
            <span className="muted">{ws.length ? (ws.length > 1 ? `${kg(Math.min(...ws)).replace(' kg', '')} à ${kg(Math.max(...ws))}` : kg(ws[0])) : ''}</span>
          </div>
        )
      })}
    </div>
  )
}

function HistoryDetail({ k, h, d, reverse, update, openMovement }: {
  k: string; h: ExerciseHistory; d: LibData; reverse: Map<string, Movement>
  update: (f: (o: Overrides) => Overrides, msg: string) => void; openMovement: (id: string) => void
}) {
  const [picking, setPicking] = useState(false)
  const [lang] = useMovementLang()
  const m = reverse.get(k)
  const aliased = d.overrides.alias[k]
  const confirmed = d.overrides.confirmed[k]
  const libItems = useMemo(() => d.lib.filter((x) => x.mine).map((x) => ({ id: x.id, label: displayName(x, lang), sub: otherName(x, lang) })), [d.lib, lang])
  return (
    <>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <span className="small muted" style={{ fontWeight: 600 }}>ENREGISTRÉ PAR LA GARMIN</span>
        <h2 className="h2">{prettyGarmin(k, d, false)}</h2>
        <span className="small muted">{k.replace('/', ' › ')}</span>
      </div>
      <div className="gcard" style={{ background: '#141416', borderColor: 'var(--border)' }}>
        <span className="small muted" style={{ fontWeight: 600 }}>MOUVEMENT RÉELLEMENT FAIT</span>
        {m ? (
          <button className="linklike" onClick={() => openMovement(m.id)}>{displayName(m, lang)}{m.name !== m.en ? <span className="small muted"> · {otherName(m, lang)}</span> : null}</button>
        ) : <span className="muted small">Pas encore de fiche associée : utilise « En réalité c'est… » pour la relier.</span>}
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          {!confirmed && !aliased && <button className="btn sm" onClick={() => update((o) => ({ ...o, confirmed: { ...o.confirmed, [k]: true } }), `bibliothèque: valide ${k}`)}>C'est bien ça</button>}
          <button className="btn ghost sm" onClick={() => setPicking(!picking)}>{picking ? 'Annuler' : 'En réalité c\'est…'}</button>
          {(confirmed || aliased) && (
            <button className="btn ghost sm" onClick={() => update((o) => { const a = { ...o.alias }; const c = { ...o.confirmed }; delete a[k]; delete c[k]; return { ...o, alias: a, confirmed: c } }, `bibliothèque: réinitialise ${k}`)}>Réinitialiser</button>
          )}
        </div>
        {picking && (
          <Picker items={libItems} onPick={(id) => { setPicking(false); update((o) => ({ ...o, alias: { ...o.alias, [k]: id } }), `bibliothèque: ${k} = ${id}`) }} />
        )}
      </div>
      <HistoryTable h={h} title="Historique" />
    </>
  )
}

const MUSCLES = ['Pectoraux', 'Épaules', 'Deltoïdes avant', 'Deltoïdes arrière', 'Trapèzes', 'Grand dorsal', 'Milieu du dos', 'Lombaires', 'Biceps', 'Triceps', 'Avant-bras', 'Abdominaux', 'Obliques', 'Fessiers', 'Quadriceps', 'Ischios', 'Adducteurs', 'Abducteurs', 'Mollets', 'Cou']

function NewMovement({ d, onSave, onCancel }: { d: LibData; onSave: (m: Movement) => void; onCancel: () => void }) {
  const [name, setName] = useState('')
  const [en, setEn] = useState('')
  const [cat, setCat] = useState<Movement['cat']>('muscu')
  const [eq, setEq] = useState('dumbbell')
  const [pm, setPm] = useState<string[]>([])
  const [sm, setSm] = useState<string[]>([])
  const [video, setVideo] = useState('')
  const [notes, setNotes] = useState('')
  const [garmin, setGarmin] = useState<GarminExercise | null>(null)
  const garminItems = useMemo(() => d.garmin.map((x) => ({ id: garminKey(x.category, x.exercise), label: x.name, sub: x.category.replace(/_/g, ' ').toLowerCase() })), [d.garmin])
  const cycle = (m: string) => {
    if (pm.includes(m)) { setPm(pm.filter((x) => x !== m)); setSm([...sm, m]) }
    else if (sm.includes(m)) setSm(sm.filter((x) => x !== m))
    else setPm([...pm, m])
  }
  const [hint, setHint] = useState<string | null>(null)
  // zones proposées : même exercice Garmin, sinon le mouvement le plus proche par le nom
  const suggest = () => {
    const words = fold(`${name} ${en}`).split(/[^a-z0-9]+/).filter((w) => w.length > 3)
    const withZones = d.lib.filter((x) => x.pm.length && x.src !== 'custom')
    let best = garmin ? withZones.find((x) => x.g?.[0]?.c === garmin.category && x.g[0].e === garmin.exercise) : undefined
    if (!best && words.length) {
      let top = 0
      for (const x of withZones) {
        const t = fold(`${x.name} ${x.en}`)
        const sc = words.filter((w) => t.includes(w)).length
        if (sc > top) { top = sc; best = x }
      }
    }
    if (!best) { setHint('Pas de mouvement proche trouvé : choisis les zones à la main.'); return }
    setPm(best.pm); setSm(best.sm.filter((x) => !best!.pm.includes(x)))
    setHint(`Zones reprises de « ${best.name} ». Ajuste si besoin.`)
  }
  const valid = (name.trim() || en.trim()) && garmin
  return (
    <form style={{ display: 'flex', flexDirection: 'column', gap: 12 }} onSubmit={(e) => {
      e.preventDefault()
      if (!valid || !garmin) return
      const fr = name.trim() || en.trim()
      const eng = en.trim() || fr
      onSave({
        id: `custom:${slugify(eng)}`, name: fr, en: eng, cat, eq, mine: true, pm, sm, lvl: null,
        how: notes.trim() ? notes.trim().split('\n').filter(Boolean) : [], img: [],
        g: [{ c: garmin.category, e: garmin.exercise, n: garmin.name, s: 100 }], src: 'custom',
        ...(video.trim() ? { video: video.trim() } : {}),
      })
    }}>
      <span className="overline">Nouveau mouvement</span>
      <label className="field">Nom en français<input value={name} onChange={(e) => setName(e.target.value)} placeholder="Serrage dorsal haltères" /></label>
      <label className="field">Nom en anglais<input value={en} onChange={(e) => setEn(e.target.value)} placeholder="Dumbbell Back Squeeze" /></label>
      <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
        <label className="field" style={{ flex: 1 }}>Catégorie
          <select className="select" value={cat} onChange={(e) => setCat(e.target.value as Movement['cat'])}>
            {Object.entries(CAT_META).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
        </label>
        <label className="field" style={{ flex: 1 }}>Matériel
          <select className="select" value={eq} onChange={(e) => setEq(e.target.value)}>
            {EQUIPS.map((k) => <option key={k} value={k}>{EQUIP_FR[k]}</option>)}
          </select>
        </label>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div className="row" style={{ gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <span className="small muted" style={{ flex: 1 }}>Zones travaillées : 1 clic = principal, 2 clics = secondaire, 3 clics = retirer</span>
          <button type="button" className="btn ghost sm" disabled={!name.trim() && !en.trim() && !garmin} onClick={suggest}>✨ Suggérer les zones</button>
        </div>
        {hint && <span className="small" style={{ color: 'var(--warn)' }}>{hint}</span>}
        <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>
          {MUSCLES.map((m) => (
            <button type="button" key={m} className={`mtag ${pm.includes(m) ? 'strong' : ''}`} style={{ border: sm.includes(m) ? '1px solid #7dd3fc' : '1px solid transparent', cursor: 'pointer' }} onClick={() => cycle(m)}>{m}</button>
          ))}
        </div>
        <BodyMap primary={pm} secondary={sm} />
      </div>
      <label className="field">Lien vidéo (facultatif)<input type="url" value={video} onChange={(e) => setVideo(e.target.value)} placeholder="https://…" /></label>
      <label className="field">Consignes (une par ligne, facultatif)<textarea className="textarea" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <span className="small muted">Équivalent Garmin (obligatoire pour l'envoi sur la montre){garmin ? ` : ${garmin.name}` : ''}</span>
        <Picker items={garminItems} initial={en.split(' ').slice(-1)[0] ?? ''} onPick={(id) => setGarmin(d.garmin.find((x) => garminKey(x.category, x.exercise) === id) ?? null)} />
      </div>
      <div className="row" style={{ gap: 8 }}>
        <button className="btn" type="submit" disabled={!valid}>Enregistrer</button>
        <button className="btn ghost" type="button" onClick={onCancel}>Annuler</button>
      </div>
    </form>
  )
}
