import { useEffect, useMemo, useState } from 'react'
import { addDays, isoDay, parseDay, type AppData } from '../lib/data'
import type { RepoConfig } from '../lib/github'
import { combine, EMPTY_REPS, loadReps, loadWatchReps, targetOn, type RepsFile } from '../lib/reps'
import { sessionParts, type SItem, type SPart } from '../lib/sessionModel'
import { usePlan } from '../lib/usePlan'
import { ItemMedia, useItemVisual } from '../components/ItemMedia'
import { Ic, KS, Modal, NotchCard, useTheme } from '../components/ui'
import { useLastTime } from './Home'

const fmt = (d: string) => parseDay(d).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })
const DARK = '#14110F'

/** Séance du jour, plein écran (iPad) : déroulé à droite, partie ou mouvement à gauche. Lien fixe : #jour */
/** iPhone et petits écrans : une colonne, fiche mouvement en plein écran. */
function useIsPhone() {
  const q = '(max-width: 720px)'
  const [m, setM] = useState(() => typeof window !== 'undefined' && window.matchMedia(q).matches)
  useEffect(() => { const mq = window.matchMedia(q); const f = () => setM(mq.matches); mq.addEventListener('change', f); return () => mq.removeEventListener('change', f) }, [])
  return m
}

export function Today({ config, data }: { config: RepoConfig; data: AppData }) {
  const ctx = usePlan(config, data)
  const today = ctx.today
  const [day, setDay] = useState(today)
  const [mode, toggle] = useTheme()
  const [k, setK] = useState(0)
  // l'écran reste allumé pendant la séance quand le navigateur le permet
  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null
    const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } }
    nav.wakeLock?.request('screen').then((l) => { lock = l }).catch(() => {})
    return () => { lock?.release().catch(() => {}) }
  }, [])
  // quickies du jour (compteur en haut)
  const [reps, setReps] = useState<RepsFile>(EMPTY_REPS)
  const [watch, setWatch] = useState<Record<string, Record<string, number>>>({})
  useEffect(() => { loadReps(config).then((r) => { const f = { ...EMPTY_REPS, ...r.data }; setReps(f); return loadWatchReps(config, data, isoDay(addDays(new Date(), -2)), f).then(setWatch) }).catch(() => {}) }, [config, data])
  const both = combine(reps, watch)
  const qTop = Object.entries(both.log[today] ?? {}).filter(([m]) => m !== 'autres').sort((a, b) => b[1] - a[1])[0]

  const insts = ctx.all.filter((x) => x.date === day)
  const x = insts[Math.min(k, insts.length - 1)]
  const prevDay = [...ctx.all].reverse().find((i) => i.date < day)?.date
  const nextDay = ctx.all.find((i) => i.date > day)?.date
  const go = (d?: string) => { if (d) { setDay(d); setK(0) } }
  const phone = useIsPhone()

  if (phone) return (
    <div className="sj sjp">
      <header className="sjp-top">
        <button className="sj-nav" onClick={() => go(prevDay)} disabled={!prevDay} aria-label="Séance précédente"><Ic n="left" s={18} /></button>
        <div className="sjp-day"><b>{day === today ? "Aujourd'hui" : fmt(day)}</b><span>{insts.length ? `Séance du jour${insts.length > 1 ? ` · ${k + 1} / ${insts.length}` : ''}` : 'Pas de séance'}</span></div>
        <button className="sj-nav" onClick={() => go(nextDay)} disabled={!nextDay} aria-label="Séance suivante"><Ic n="right" s={18} /></button>
        <button className="sj-nav" onClick={toggle} aria-label={mode === 'dark' ? 'Passer en mode clair' : 'Passer en mode sombre'}><Ic n={mode === 'dark' ? 'sun' : 'moon'} s={17} /></button>
        <a className="sj-nav" href="#resume" aria-label="Quitter la vue séance"><Ic n="close" s={16} /></a>
      </header>
      {day !== today && <button className="hf-btn" style={{ alignSelf: 'center', margin: '0 0 10px' }} onClick={() => go(today)}>Revenir à aujourd'hui</button>}
      {!ctx.loaded ? <div className="muted" style={{ padding: 24 }}>Chargement…</div>
        : !x ? <div className="empty" style={{ margin: 16 }}>Pas de séance du plan ce jour-là.{nextDay && <> Prochaine : <button className="hf-btn" onClick={() => go(nextDay)}>{fmt(nextDay)}</button></>}</div>
        : <Session key={x.id + day} x={x} insts={insts} k={k} setK={setK} config={config} ctx={ctx} day={day} phone />}
    </div>
  )

  return (
    <div className="sj">
      <header className="sj-top">
        <button className="sj-nav" onClick={() => go(prevDay)} disabled={!prevDay} aria-label="Séance précédente"><Ic n="left" s={20} /></button>
        <div style={{ display: 'flex', flexDirection: 'column' }}><span style={{ fontSize: 18, fontWeight: 600 }}>{day === today ? "Aujourd'hui · " : ''}{fmt(day)}</span><span className="small muted">{insts.length ? `Séance du jour${insts.length > 1 ? ` · ${k + 1} / ${insts.length}` : ''}` : 'Pas de séance du plan'}</span></div>
        <button className="sj-nav" onClick={() => go(nextDay)} disabled={!nextDay} aria-label="Séance suivante"><Ic n="right" s={20} /></button>
        {day !== today && <button className="hf-btn" onClick={() => go(today)}>Aujourd'hui</button>}
        <div style={{ flex: 1 }} />
        {qTop && <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--muted)', padding: '8px 14px', borderRadius: 999, background: 'var(--surface)' }}><Ic n="bolt" s={14} c="var(--or2)" />{qTop[0][0].toUpperCase() + qTop[0].slice(1)} {qTop[1]} / {targetOn(reps, today)}</span>}
        <button className="hf-toggle" onClick={toggle} aria-label={mode === 'dark' ? 'Passer en mode clair' : 'Passer en mode sombre'}><span className="k"><Ic n={mode === 'dark' ? 'moon' : 'sun'} s={14} c="#fff" /></span></button>
        <a className="sj-nav" href="#resume" aria-label="Quitter la vue séance"><Ic n="close" s={18} /></a>
      </header>
      {!ctx.loaded ? <div className="muted" style={{ padding: 24 }}>Chargement…</div>
        : !x ? <div className="empty" style={{ margin: 24 }}>Pas de séance du plan ce jour-là.{nextDay && <> Prochaine : <button className="hf-btn" onClick={() => go(nextDay)}>{fmt(nextDay)}</button></>}</div>
        : <Session key={x.id + day} x={x} insts={insts} k={k} setK={setK} config={config} ctx={ctx} day={day} />}
    </div>
  )
}

type View = { t: 'part'; p: string } | { t: 'move'; id: string }

function Session({ x, insts, k, setK, config, ctx, day, phone }: { x: ReturnType<typeof usePlan>['all'][number]; insts: ReturnType<typeof usePlan>['all']; k: number; setK: (n: number) => void; config: RepoConfig; ctx: ReturnType<typeof usePlan>; day: string; phone?: boolean }) {
  const parts = useMemo(() => sessionParts(x.t, x.ov?.mobility), [x])
  const items = parts.flatMap((p) => p.items)
  const mainKey = parts.find((p) => p.key === 'main')?.key ?? parts[0]?.key
  const [view, setView] = useState<View>({ t: 'part', p: mainKey ?? '' })
  const [open, setOpen] = useState<Record<string, boolean>>(() => Object.fromEntries(parts.map((p) => [p.key, p.key === mainKey])))
  const [rules, setRules] = useState(false)
  const lastOf = useLastTime(ctx, day)
  // séries cochées : gardées sur l'appareil pour la journée
  const store = `hf.sets.${day}.${x.id}`
  const [done, setDone] = useState<Record<string, boolean>>(() => { try { return JSON.parse(localStorage.getItem(store) ?? '{}') } catch { return {} } })
  useEffect(() => { try { localStorage.setItem(store, JSON.stringify(done)) } catch { /* */ } }, [done, store])
  const pick = (p: SPart) => { setView({ t: 'part', p: p.key }); setOpen({ ...open, [p.key]: true }) }
  const sel = (it: SItem) => { setView({ t: 'move', id: it.id }); setOpen({ ...open, [it.part]: true }) }
  const partOf = (key: string) => parts.find((p) => p.key === key)!
  const cur = view.t === 'move' ? items.find((i) => i.id === view.id) : undefined
  const rulesModal = (
    <Modal open={rules} onClose={() => setRules(false)} title="Consignes" icon="info" color="#FF8B2B">
      {[
        ['clock', '#C8F26A', "Échauffement libre en plus si tu veux : 10 à 15' de tapis, marche rapide, FC sous 130."],
        ['watch', '#93C5FD', 'La 965 enchaîne tout : 10 s de mise en place entre les mouvements de mobilité, Lap pour repartir après chaque pause.'],
        ['heart', '#FDBA74', 'Douleur au-dessus de 2 sur 10 dans le dos ou la jambe : on arrête la partie en cours et on passe au retour au calme.'],
        ...(x.note ? [['spark', '#FF8B2B', x.note]] : []),
      ].map(([i, c, t]) => <div key={t} className="hf-mcard" style={{ flexDirection: 'row', alignItems: 'flex-start' }}><span style={{ width: 32, height: 32, flexShrink: 0, borderRadius: 16, background: c, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Ic n={i as 'clock'} s={16} c={DARK} /></span><span style={{ fontSize: 15, lineHeight: 1.45 }}>{t}</span></div>)}
    </Modal>
  )

  if (phone) {
    const withSets = items.filter((it) => it.sets)
    const nt = withSets.reduce((t, it) => t + (it.sets ?? 0), 0)
    const cnt = (it: SItem) => Array.from({ length: it.sets ?? 0 }).filter((_, s) => done[`${it.id}.${s}`]).length
    const nd = withSets.reduce((t, it) => t + cnt(it), 0)
    const first = withSets.find((it) => cnt(it) < (it.sets ?? 0))
    return (
      <div className="sjp-body">
        <div className="sjp-hero ondark">
          <span className="sjp-meta"><Ic n="bolt" s={13} c="#fff" />{x.rehab ? 'Rééducation' : `S${x.seq + 1}`}<span style={{ marginLeft: 'auto', display: 'flex', gap: 5 }}><i><Ic n="clock" s={12} c="#fff" />{x.min} min</i><i><Ic n="watch" s={12} c="#fff" />965</i></span></span>
          <h1>{x.ov?.mobility ? 'Mobilité sciatique' : x.t.title}</h1>
          {(x.note || !!x.adapted?.length) && <span className="sjp-note"><Ic n="spark" s={14} c="#fff" /><span>{x.note ?? 'Adaptée à la rééducation en cours'}</span></span>}
          <button className="sjp-info" onClick={() => setRules(true)} aria-label="Consignes de la séance"><Ic n="info" s={18} c="#ED4F01" w={2.2} /></button>
        </div>
        {insts.length > 1 && <div className="hf-tabs" style={{ alignSelf: 'flex-start' }}>{insts.map((i, n) => <a key={i.id + n} href="#jour" className={n === k ? 'on' : ''} onClick={(e) => { e.preventDefault(); setK(n) }}>{i.rehab ? 'Rééducation' : 'Plan'}</a>)}</div>}
        {nt > 0 && <div className="sjp-prog"><div><span>Séries cochées</span><b>{nd} / {nt}</b></div><span className="bar"><i style={{ width: `${(100 * nd) / nt}%` }} /></span></div>}
        {parts.map((p, n) => (
          <section key={p.key} className="sjp-part">
            {n > 0 && (p.key === 'main' || p.key === 'cool') && <div className="sjp-pause"><span /><Ic n="clock" s={13} c="var(--or2)" />Pause 2 à 5 min · Lap pour repartir<span /></div>}
            <button className="sjp-ph" onClick={() => setOpen({ ...open, [p.key]: !open[p.key] })} aria-expanded={!!open[p.key]}>
              <span className="ico" style={{ background: p.color }}><Ic n={p.icon} s={17} c={DARK} /></span>
              <span className="t"><b>{p.title}</b><small>{p.items.length} mouvements · {p.sub.split(' · ')[0]}</small></span>
              <span className={`hf-close hf-chev${open[p.key] ? ' on' : ''}`}><Ic n="chev" s={16} /></span>
            </button>
            {open[p.key] && <div className="sjp-rows hf-fade">{p.items.map((it, i) => {
              const c = cnt(it), all = !!it.sets && c === it.sets
              return (
                <button key={it.id} className="sjp-row" style={{ animationDelay: `${i * 30}ms` }} onClick={() => sel(it)}>
                  <Thumb config={config} it={it} icon={p.icon} color={p.color} />
                  <span className="t"><b>{it.name}</b><small style={{ color: p.color }}>{it.dose}{it.load ? ` · ${it.load}` : ''}{it.sets ? <span className="muted"> · {c}/{it.sets} séries</span> : null}</small></span>
                  <span className={`sjp-ck${all ? ' on' : c ? ' half' : ''}`}><Ic n="check" s={14} c="#14110F" w={3} /></span>
                </button>
              )
            })}</div>}
          </section>
        ))}
        <div className="sjp-resume"><button onClick={() => first && sel(first)} disabled={!first}><Ic n="play" s={16} c="#fff" />{first ? `Reprendre : ${first.name}` : 'Toutes les séries sont cochées'}</button></div>
        {cur && (() => {
          const p = partOf(cur.part)
          const i = items.indexOf(cur), prv = items[i - 1], nxt = items[i + 1]
          const l = cur.key ? lastOf(cur.key) : null
          return (
            <div className="sjp-sheet" role="dialog" aria-modal="true" aria-label={cur.name} key={cur.id}>
              <div className="sjp-sheet-top">
                <button className="sj-nav" onClick={() => setView({ t: 'part', p: p.key })} aria-label="Retour au déroulé"><Ic n="left" s={18} /></button>
                <span className="pos" style={{ color: p.color }}>{p.title} · {p.items.indexOf(cur) + 1} / {p.items.length}</span>
                <span className="small muted">{i + 1} / {items.length}</span>
              </div>
              <div className="sjp-sheet-body">
                <ItemMedia config={config} it={cur} h={220} big icon={p.icon} color={p.color} />
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}><span style={{ fontSize: 26, fontWeight: 600, lineHeight: 1.1 }}>{cur.name}</span><Chips it={cur} color={p.color} big /></div>
                {cur.sets ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <span className="hf-lab">Séries · touche pour cocher</span>
                    <div style={{ display: 'flex', gap: 8 }}>{Array.from({ length: cur.sets }, (_, s) => { const key = `${cur.id}.${s}`; return <button key={s} className={`sj-set${done[key] ? ' on' : ''}`} onClick={() => setDone({ ...done, [key]: !done[key] })}><span className="small muted">Série {s + 1}</span><span style={{ fontSize: 20, fontWeight: 600 }}>{cur.amount}</span></button> })}</div>
                  </div>
                ) : <div className="sjp-timed"><Ic n="clock" s={20} c={p.color} /><span style={{ fontSize: 22, fontWeight: 600 }}>{cur.dose}</span><span className="small muted">la montre décompte</span></div>}
                {x.note && cur.key && x.note.toLowerCase().includes(cur.name.toLowerCase()) && <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '12px 14px', borderRadius: 14, background: 'rgba(237,79,1,0.16)', fontSize: 14 }}><Ic n="spark" s={16} c="var(--or2)" /><span>{x.note}</span></div>}
                {cur.extra && <span className="small muted">{cur.extra}</span>}
                <Cues it={cur} config={config} />
                {l && <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 14, paddingTop: 12, borderTop: '1px solid var(--surface-2)' }}><span className="muted">Dernière fois · {l.date}</span><b style={{ textAlign: 'right' }}>{l.txt}</b></div>}
              </div>
              <div className="sjp-sheet-bar">
                {prv && <button className="sj-nav prev" onClick={() => sel(prv)} aria-label={`Mouvement précédent : ${prv.name}`}><Ic n="left" s={18} /></button>}
                {nxt ? <button className="next" onClick={() => sel(nxt)}><span><small>Suivant</small>{nxt.name}</span><Ic n="right" s={18} c="#fff" /></button>
                  : <button className="next" style={{ justifyContent: 'center' }} onClick={() => setView({ t: 'part', p: p.key })}>Terminer la séance</button>}
              </div>
            </div>
          )
        })()}
        {rulesModal}
      </div>
    )
  }

  return (
    <div className="sj-main">
      <main className="sj-left">
        {view.t === 'part' ? (() => {
          const p = partOf(view.p)
          return p && (
            <div className="sj-view" key={p.key}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}><span className="sj-ph-icon" style={{ width: 44, height: 44, borderRadius: 22, background: p.color }}><Ic n={p.icon} s={22} c={DARK} /></span><div style={{ display: 'flex', flexDirection: 'column' }}><span style={{ fontSize: 26, fontWeight: 600 }}>{p.title}</span><span className="small muted">{p.items.length} mouvements · {p.sub}</span></div></div>
              <div className="sj-grid">
                {p.items.map((it, i) => {
                  const l = it.key ? lastOf(it.key) : null
                  return (
                    <button key={it.id} className="sj-card" onClick={() => sel(it)} style={{ animationDelay: `${i * 45}ms` }}>
                      <ItemMedia config={config} it={it} h={160} icon={p.icon} color={p.color} videoFirst={false} />
                      <span style={{ padding: '0 6px 6px', display: 'flex', flexDirection: 'column', gap: 7 }}>
                        <span style={{ fontSize: 17, fontWeight: 600, lineHeight: 1.2 }}>{it.name}</span>
                        <Chips it={it} color={p.color} />
                        <Cue it={it} config={config} />
                        {l && <span className="small muted">Dernière fois : <b style={{ color: 'var(--text)' }}>{l.txt}</b> le {l.date}</span>}
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>
          )
        })() : cur && (() => {
          const p = partOf(cur.part)
          const i = items.indexOf(cur), prv = items[i - 1], nxt = items[i + 1]
          const pos = p.items.indexOf(cur) + 1
          const l = cur.key ? lastOf(cur.key) : null
          return (
            <div className="sj-view" key={cur.id}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><button className="hf-btn" onClick={() => pick(p)}><Ic n="left" s={16} />{p.title}</button><span className="small muted">{pos} / {p.items.length}</span></div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}><span style={{ fontSize: 30, fontWeight: 600, lineHeight: 1.1 }}>{cur.name}</span><Chips it={cur} color={p.color} big /></div>
              <ItemMedia config={config} it={cur} h={320} big icon={p.icon} color={p.color} />
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 18, alignItems: 'start' }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {cur.sets ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <span className="hf-lab">Séries · touche pour cocher</span>
                      <div style={{ display: 'flex', gap: 8 }}>{Array.from({ length: cur.sets }, (_, s) => { const key = `${cur.id}.${s}`; return <button key={s} className={`sj-set${done[key] ? ' on' : ''}`} onClick={() => setDone({ ...done, [key]: !done[key] })}><span className="small muted">Série {s + 1}</span><span style={{ fontSize: 20, fontWeight: 600 }}>{cur.amount}</span></button> })}</div>
                    </div>
                  ) : <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 16px', borderRadius: 18, background: 'var(--surface-2)' }}><Ic n="clock" s={20} c={p.color} /><span style={{ fontSize: 22, fontWeight: 600 }}>{cur.dose}</span><span className="small muted">la montre décompte</span></div>}
                  {x.note && cur.key && x.note.toLowerCase().includes(cur.name.toLowerCase()) && <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '12px 14px', borderRadius: 14, background: 'rgba(237,79,1,0.16)', fontSize: 14 }}><Ic n="spark" s={16} c="var(--or2)" /><span>{x.note}</span></div>}
                  {cur.extra && <span className="small muted">{cur.extra}</span>}
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <Cues it={cur} config={config} />
                  {l && <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14, paddingTop: 12, borderTop: '1px solid var(--surface-2)' }}><span className="muted">Dernière fois · {l.date}</span><b>{l.txt}</b></div>}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>{prv && <button className="hf-btn" onClick={() => sel(prv)}><Ic n="left" s={16} />{prv.name}</button>}<div style={{ flex: 1 }} />{nxt && <button className="hf-btn" onClick={() => sel(nxt)}>{nxt.name}<Ic n="right" s={16} /></button>}</div>
            </div>
          )
        })()}
      </main>
      <aside className="sj-side">
        <div style={{ height: 150, flexShrink: 0 }}>
          <NotchCard notch="br" bg="var(--grad)" className="ondark" knob={{ label: 'Consignes de la séance', color: '#FFFFFF', fg: '#ED4F01', icon: 'info', onClick: () => setRules(true) }} inner={{ padding: '18px 20px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', color: '#F9F9F9' }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, opacity: 0.92 }}><Ic n="bolt" s={15} c="#fff" />{x.rehab ? 'Rééducation' : `S${x.seq + 1}`} · {x.min} min · sur la 965</span>
            <span style={{ fontSize: 26, fontWeight: 600, letterSpacing: -0.5, lineHeight: 1.05 }}>{x.ov?.mobility ? 'Mobilité sciatique' : x.t.title}</span>
            <span style={{ fontSize: 12, opacity: 0.9, marginRight: KS + 8, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{x.note ?? (x.adapted?.length ? 'Adaptée à la rééducation en cours' : `${items.length} mouvements`)}</span>
          </NotchCard>
        </div>
        {insts.length > 1 && <div className="hf-tabs" style={{ alignSelf: 'flex-start' }}>{insts.map((i, n) => <a key={i.id + n} href="#jour" className={n === k ? 'on' : ''} onClick={(e) => { e.preventDefault(); setK(n) }}>{i.rehab ? 'Rééducation' : 'Plan'}</a>)}</div>}
        <nav className="sj-list" aria-label="Déroulé de la séance">
          <span className="hf-lab" style={{ padding: '0 8px' }}>Déroulé</span>
          {parts.map((p, n) => (
            <div key={p.key} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              {n > 0 && (p.key === 'main' || p.key === 'cool') && <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '2px 10px 6px', fontSize: 12, color: 'var(--muted)' }}><Ic n="clock" s={13} c="var(--or2)" />Pause 2 à 5 min · Lap pour repartir</div>}
              <div className={`sj-ph${view.t === 'part' && view.p === p.key ? ' on' : ''}`}>
                <button onClick={() => pick(p)}><span className="sj-ph-icon" style={{ background: p.color }}><Ic n={p.icon} s={16} c={DARK} /></span><span style={{ display: 'flex', flexDirection: 'column' }}><span style={{ fontSize: 16, fontWeight: 600 }}>{p.title}</span><span className="small muted">{p.items.length} mouvements · {p.sub.split(' · ')[0]}</span></span></button>
                <button className={`hf-close hf-chev${open[p.key] ? ' on' : ''}`} onClick={() => setOpen({ ...open, [p.key]: !open[p.key] })} aria-label={`Déplier ${p.title}`} aria-expanded={!!open[p.key]}><Ic n="chev" s={18} /></button>
              </div>
              {open[p.key] && (
                <div className="hf-fade" style={{ display: 'flex', flexDirection: 'column', paddingLeft: 8 }}>
                  {p.items.map((it) => (
                    <button key={it.id} className={`sj-row${view.t === 'move' && view.id === it.id ? ' on' : ''}`} onClick={() => sel(it)}>
                      <span style={{ width: 8, height: 8, borderRadius: 4, background: p.color, flexShrink: 0 }} />
                      <span style={{ flex: 1, fontSize: 14, lineHeight: 1.25 }}>{it.name}</span>
                      {it.sets && Array.from({ length: it.sets }).every((_, s) => done[`${it.id}.${s}`]) ? <Ic n="check" s={14} c="var(--lime)" w={3} /> : <span className="small muted" style={{ whiteSpace: 'nowrap' }}>{it.dose}</span>}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}
        </nav>
      </aside>
      {rulesModal}
    </div>
  )
}

function Thumb({ config, it, icon, color }: { config: RepoConfig; it: SItem; icon: SPart['icon']; color: string }) {
  const v = useItemVisual(config, it)
  const yt = it.mob?.yt ?? it.yt ?? (v.video?.includes('youtu') ? v.video.split('/').pop() : null)
  if (v.img?.[0]) return <img className="sjp-th" src={v.img[0]} alt="" loading="lazy" style={v.img[0].includes('movekit.com') ? { objectFit: 'contain', background: '#E8E8E8' } : undefined} />
  if (yt) return <span className="sjp-th yt"><img src={`https://i.ytimg.com/vi/${yt}/mqdefault.jpg`} alt="" loading="lazy" /><Ic n="play" s={14} c="#fff" /></span>
  return <span className="sjp-th ic"><Ic n={icon} s={22} c={color} /></span>
}

function Chips({ it, color, big }: { it: SItem; color: string; big?: boolean }) {
  const cs = [it.dose, ...(it.load ? [it.load] : []), ...(big && it.rest ? [`repos ${it.rest} s`] : [])]
  return <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>{cs.map((c, k) => <span key={c} className={k ? 'chip2' : ''} style={{ fontSize: big ? 14 : 12, fontWeight: 600, padding: big ? '5px 12px' : '4px 10px', borderRadius: 999, background: k === 0 ? color : 'var(--surface-2)', color: k === 0 ? DARK : 'var(--text)' }}>{c}</span>)}</span>
}
function Cue({ it, config }: { it: SItem; config: RepoConfig }) {
  const v = useItemVisual(config, it)
  return v.how[0] ? <span className="small muted" style={{ lineHeight: 1.35 }}>{v.how[0]}</span> : null
}
function Cues({ it, config }: { it: SItem; config: RepoConfig }) {
  const v = useItemVisual(config, it)
  return (
    <ol style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 10 }}>
      {v.how.slice(0, 5).map((h, k) => <li key={h} style={{ display: 'flex', gap: 10, fontSize: 15, lineHeight: 1.4 }}><span style={{ flexShrink: 0, width: 22, height: 22, borderRadius: 11, background: 'var(--surface-2)', fontSize: 12, fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{k + 1}</span>{h}</li>)}
      {!v.how.length && <li className="small muted">{v.loading ? 'Chargement…' : 'Pas encore de consignes pour ce mouvement.'}</li>}
    </ol>
  )
}
