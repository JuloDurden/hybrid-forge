import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { wodDoable } from '../lib/prefs'
import { BodyHeat } from '../components/BodyHeat'
import { LibMoveInfo } from '../components/MoveInfo'
import { Ic, Modal, type IconName } from '../components/ui'
import { addDays, isoDay, parseDay, type AppData } from '../lib/data'
import type { RepoConfig } from '../lib/github'
import { DURATIONS, PROTOCOLS, ytThumb } from '../lib/mobility'
import {
  countSteps, estimate, fmtAmount, fmtKg, FORMATS, formatLine, GARMIN_MAX, garminWorkouts, loadMine, mergeMoves, moveDef, muscleLoad, parseWod,
  roundMoves, sameGesture, saveMine, sendWod, stimulus, UNIT_FR, WMOVES, type Format, type Level, type MineFile, type Wod, type WodMove,
} from '../lib/wod'

export const DRAFT_KEY = 'hf.wod.draft'
export const LEVEL_KEY = 'hf.wod.level'
const lsGet = <T,>(k: string, d: T): T => { try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : d } catch { return d } }
const lsSet = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* stockage indisponible */ } }
const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
const mins = (s: number) => `${Math.round(s / 60)} min`

const PARTS = { warmup: { protocol: 'act-wod', minutes: 8 }, cooldown: { protocol: 'rec-wod', minutes: 8 } }
export const blankWod = (format: Format = 'amrap'): Wod => ({ id: 'w-' + Date.now(), name: 'Nouveau WOD', format, minutes: format === 'amrap' || format === 'emom' ? 12 : undefined, moves: [], ...PARTS })

/** Ouvre un WOD dans le créateur. */
export function openInCreator(w: Wod, level?: Level) {
  lsSet(DRAFT_KEY, { ...PARTS, ...w })
  if (level) lsSet(LEVEL_KEY, level)
  window.location.hash = 'wod'
}

const FMT: Record<Format, { c: string; d: string }> = {
  amrap: { c: '#F472B6', d: 'Autant de tours que possible' }, emom: { c: '#60A5FA', d: 'Un départ à chaque minute' },
  fortime: { c: '#FF6B2B', d: 'Tout finir au plus vite' }, chipper: { c: '#FB923C', d: 'Une longue liste, une seule fois' },
  intervals: { c: '#A78BFA', d: 'Travail et repos alternés' }, tabata: { c: '#FBBF24', d: '20 s de travail, 10 s de repos' },
  strength: { c: '#5EEAD4', d: 'Peu de reps, charge lourde' }, sets: { c: '#C8F26A', d: 'Muscu, mouvement par mouvement' },
}
const LVL: { id: Level; l: string }[] = [{ id: 'rx', l: 'RX' }, { id: 'my', l: 'Le mien' }, { id: 'sc', l: 'Scaled' }]
const LEG_KEYS = new Set(['thruster', 'clean', 'power-clean', 'hang-power-clean', 'clean-and-jerk', 'snatch', 'power-snatch', 'deadlift', 'back-squat', 'front-squat', 'overhead-squat', 'barbell-lunge', 'db-lunge', 'goblet-squat', 'wall-ball', 'lunge', 'box-jump', 'pistol', 'db-thruster', 'db-box-step-up', 'sumo-deadlift-high-pull'])
const PULL_KEYS = new Set(['pull-up', 'chest-to-bar', 'banded-pull-up', 'jumping-pull-up', 'muscle-up', 'rope-climb'])
const SUGGEST = ['kb-swing', 'burpee', 'single-under', 'db-lunge', 'banded-pull-up', 'push-up', 'sit-up', 'db-row', 'air-squat', 'box-jump', 'db-press', 'mountain-climber']
const STEP: Record<string, number> = { reps: 1, m: 50, cal: 1, s: 5 }
const MOVE_OPTS = Object.values(WMOVES).filter((m) => m.key !== 'rest').sort((a, b) => a.fr.localeCompare(b.fr))

// ---------- Petits contrôles ----------

function Stepper({ value, unit, onChange, step = 1, min = 0, empty = '–', label, start }: { value: number | null | undefined; unit?: string; onChange: (n: number | null) => void; step?: number; min?: number; empty?: string; label: string; start?: number }) {
  const [txt, setTxt] = useState<string | null>(null) // saisie en cours
  const commit = () => { if (txt == null) return; const n = parseFloat(txt.replace(',', '.')); onChange(Number.isFinite(n) && n > 0 ? Math.max(min, n) : null); setTxt(null) }
  const bump = (d: number) => {
    if (value == null) { if (d > 0) onChange(start ?? step); return }
    const n = Math.round((value + d * step) * 100) / 100
    onChange(n < Math.max(min, step > 1 ? 1 : min) ? (min > 0 ? min : null) : n)
  }
  const shown = txt ?? (value == null ? '' : String(value).replace('.', ','))
  return (
    <span className="wc-stp">
      <button aria-label={`${label} : moins`} onClick={() => bump(-1)}>−</button>
      <label><input aria-label={label} inputMode="decimal" value={shown} placeholder={empty} style={{ width: `${Math.max(1, (shown || empty).length) + 0.6}ch` }}
        onFocus={(e) => e.target.select()} onChange={(e) => setTxt(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />{unit && value != null && <small>{unit}</small>}</label>
      <button aria-label={`${label} : plus`} onClick={() => bump(1)}>+</button>
    </span>
  )
}

function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: { id: T; l: string }[]; onChange: (v: T) => void; label: string }) {
  const i = Math.max(0, options.findIndex((o) => o.id === value))
  return (
    <div className="wc-seg" role="group" aria-label={label} style={{ gridTemplateColumns: `repeat(${options.length}, 1fr)` }}>
      <span className="pil" style={{ width: `calc((100% - 8px) / ${options.length})`, transform: `translateX(${i * 100}%)` }} />
      {options.map((o) => <button key={o.id} className={o.id === value ? 'on' : ''} aria-pressed={o.id === value} onClick={() => onChange(o.id)}>{o.l}</button>)}
    </div>
  )
}

interface Opt { id: string; l: string; d?: string; c?: string }
/** Liste déroulante animée à l'ouverture et à la fermeture. */
function Drop({ value, options, onChange, label, search, icon, iconColor, className = '' }: { value: string; options: Opt[]; onChange: (id: string) => void; label: string; search?: boolean; icon?: IconName; iconColor?: string; className?: string }) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const out = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', out); window.addEventListener('keydown', esc)
    return () => { document.removeEventListener('pointerdown', out); window.removeEventListener('keydown', esc) }
  }, [open])
  const cur = options.find((o) => o.id === value)
  const list = q ? options.filter((o) => fold(`${o.l} ${o.d ?? ''}`).includes(fold(q))) : options
  return (
    <div className={`wc-drop${open ? ' open' : ''} ${className}`} ref={box}>
      <button className="trg" aria-haspopup="listbox" aria-expanded={open} aria-label={`${label} : ${cur?.l ?? ''}`} onClick={() => { setQ(''); setOpen(!open) }}>
        {cur?.c && <i style={{ background: cur.c }} />}{icon && <Ic n={icon} s={15} c={iconColor} />}<b>{cur?.l ?? 'Choisir'}</b><span className="chv"><Ic n="chev" s={15} w={2.4} /></span>
      </button>
      <div className="menu" role="listbox" aria-label={label} aria-hidden={!open}>
        {search && open && <input autoFocus placeholder="Rechercher" value={q} onChange={(e) => setQ(e.target.value)} />}
        {list.map((o) => (
          <button key={o.id} role="option" aria-selected={o.id === value} className={o.id === value ? 'on' : ''} tabIndex={open ? 0 : -1} onClick={() => { onChange(o.id); setOpen(false) }}>
            {o.c && <i style={{ background: o.c }} />}<span><b>{o.l}</b>{o.d && <small>{o.d}</small>}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

/** Ouverture et fermeture en douceur d'un bloc de hauteur variable. */
function Fold({ open, children }: { open: boolean; children: ReactNode }) {
  return <div className={`wc-fold${open ? ' on' : ''}`} aria-hidden={!open}><div>{children}</div></div>
}

const Grp = ({ l, children }: { l: string; children: ReactNode }) => <div className="wc-grp"><span>{l}</span>{children}</div>

function Scheme({ w, onChange }: { w: Wod; onChange: (s: number[] | undefined) => void }) {
  const [t, setT] = useState<string | null>(null)
  const commit = () => { if (t == null) return; const v = t.split(/[-\s,]+/).map(Number).filter((n) => n > 0); onChange(v.length > 1 ? v : undefined); setT(null) }
  return <input className="wc-in" aria-label="Schéma de reps" placeholder="21-15-9" value={t ?? w.scheme?.join('-') ?? ''} onChange={(e) => setT(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
}

// ---------- Page ----------

export function WodCreator({ config, data }: { config: RepoConfig; data: AppData }) {
  const [w, setWRaw] = useState<Wod>(() => lsGet(DRAFT_KEY, blankWod()))
  const [level, setLevelRaw] = useState<Level>(() => lsGet(LEVEL_KEY, 'my'))
  const [mine, setMine] = useState<MineFile>({ wods: [] })
  const sha = useRef<string | null>(null)
  const [msg, setMsg] = useState<{ t: string; err?: boolean; undo?: Wod } | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const [paste, setPaste] = useState<string | null>(null)
  const [date, setDate] = useState(isoDay(new Date()))
  const [sendSt, setSendSt] = useState<'' | 'run' | 'ok'>('')
  const [saveSt, setSaveSt] = useState<'' | 'run' | 'ok'>('')
  const [opts, setOpts] = useState<number | null>(null)
  const dateRef = useRef<HTMLInputElement>(null)

  const setW = (next: Wod) => { setWRaw(next); lsSet(DRAFT_KEY, next) }
  const patch = (p: Partial<Wod>) => setW({ ...w, ...p })
  const setLevel = (l: Level) => { setLevelRaw(l); lsSet(LEVEL_KEY, l) }
  const flash = (t: string, err = false, undo?: Wod) => { window.clearTimeout(timer.current); setMsg({ t, err, undo }); timer.current = window.setTimeout(() => setMsg(null), undo ? 8000 : 5000) }
  useEffect(() => { loadMine(config).then((r) => { setMine(r.data); sha.current = r.sha }).catch(() => {}) }, [config])
  useEffect(() => () => window.clearTimeout(timer.current), [])

  const est = useMemo(() => estimate(w, level), [w, level])
  const workouts = useMemo(() => garminWorkouts(w, level), [w, level])
  const steps = workouts.reduce((n, x) => n + countSteps(x.steps), 0)
  const rm = useMemo(() => roundMoves(w, level), [w, level])
  const heat = useMemo(() => muscleLoad(w, level), [w, level])
  const top = Object.entries(heat).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([z]) => z.toLowerCase())
  const linked = rm.filter((r) => r.def.garmin && !r.def.garmin.startsWith('CARDIO/CARDIO')).length
  const unknown = useMemo(() => (w.source ? parseWod(w.source).unknown : []), [w.source])
  const fmt = w.format
  const col = FMT[fmt].c
  const perRound = rm.reduce((t, r) => t + (r.def.unit === 'reps' ? r.amount ?? 0 : 0), 0)

  const checks = useMemo(() => {
    const out: { ok: boolean; t: string }[] = []
    const legs = rm.filter((r) => LEG_KEYS.has(r.key))
    const d = parseDay(date)
    const soon = data.calendar.filter((c) => (c.date === isoDay(addDays(d, 1)) || c.date === isoDay(d)) && (c.sport ?? '').toLowerCase().includes('run'))
    if (legs.length && soon.length) out.push({ ok: false, t: `Jambes chargées moins de 36 h avant « ${soon[0].name ?? 'course'} »` })
    else if (legs.length) out.push({ ok: true, t: 'Pas de course dans les 36 h qui suivent' })
    if (rm.some((r) => PULL_KEYS.has(r.key))) out.push({ ok: true, t: 'Compte pour ton tirage vertical (2 par semaine)' })
    const swaps = rm.filter((r) => r.swapped)
    if (swaps.length) out.push({ ok: true, t: `Adapté à ton niveau : ${swaps.map((r) => r.def.fr.toLowerCase()).join(', ')}` })
    if (est.totalS > 3600) out.push({ ok: false, t: `Total de ${mins(est.totalS)}, au-delà de ta limite d'une heure` })
    else if (w.moves.length) out.push({ ok: true, t: 'Total sous ta limite d\'une heure' })
    return out
  }, [rm, date, data.calendar, est.totalS, w.moves.length])

  const isSaved = mine.wods.some((x) => x.id === w.id)
  async function save() {
    const cur = { ...w, id: isSaved ? w.id : 'w-' + Date.now(), level }
    const next = { wods: isSaved ? mine.wods.map((x) => (x.id === w.id ? cur : x)) : [cur, ...mine.wods] }
    setSaveSt('run')
    try { sha.current = await saveMine(config, next, sha.current, `wod: ${w.name}`); setMine(next); setW(cur); setSaveSt('ok'); setTimeout(() => setSaveSt(''), 2500) }
    catch (e) { setSaveSt(''); flash((e as Error).message, true) }
  }
  async function send() {
    setSendSt('run')
    try { await sendWod(config, w, level, date); setSendSt('ok'); flash(`« ${w.name} » arrive sur la 965 d'ici 1 à 2 min, planifié le ${parseDay(date).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}.`); setTimeout(() => setSendSt(''), 3500) }
    catch (e) { setSendSt(''); flash((e as Error).message, true) }
  }

  const changeFormat = (f: Format) => {
    const keep = f === 'fortime' || f === 'strength' // seuls formats avec un schéma 21-15-9
    const max = f === 'tabata' || f === 'intervals'
    patch({
      format: f, scheme: keep ? w.scheme : undefined,
      moves: keep && w.scheme ? w.moves : w.moves.map((m) => (m.reps == null && !max ? { ...m, reps: w.scheme?.[0] ?? 10 } : m)),
      ...(f === 'emom' && !w.emom ? { emom: 'alternate' as const, every: 60, minutes: w.minutes ?? 12 } : {}),
    })
  }
  const addMove = (key: string) => { const u = WMOVES[key].unit; patch({ moves: [...w.moves, { key, reps: u === 'm' ? 400 : u === 'cal' ? 15 : u === 's' ? 30 : w.scheme || fmt === 'tabata' ? null : 10 }] }) }
  const setMove = (i: number, p: Partial<WodMove>) => patch({ moves: w.moves.map((m, k) => (k === i ? { ...m, ...p } : m)) })
  const suggest = SUGGEST.filter((k) => WMOVES[k] && wodDoable(WMOVES[k]) && !w.moves.some((m) => m.key === k) && !rm.some((r) => r.key === k))
    .map((k, i) => { const z = Object.entries(WMOVES[k].mus ?? {}); return { k, s: z.reduce((t, [n, v]) => t + v * (heat[n] ?? 0), 0) / Math.max(1, z.reduce((t, [, v]) => t + v, 0)) + i * 0.001 } })
    .sort((a, b) => a.s - b.s).slice(0, 3).map((x) => x.k)

  const today = new Date()
  const days = [0, 1, 2].map((n) => { const d = addDays(today, n); return { iso: isoDay(d), l: n === 0 ? 'Aujourd\'hui' : n === 1 ? 'Demain' : cap(d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric' })) } })
  const other = !days.some((d) => d.iso === date)

  const params: [string, ReactNode][] = []
  const P = (l: string, k: 'minutes' | 'every' | 'rounds' | 'rest' | 'work' | 'cap', def: number | undefined, unit: string, step = 1, min = 1, empty = 'aucun') =>
    params.push([l, <Stepper key={k + fmt} label={l} value={w[k] ?? def} unit={unit} step={step} min={min} empty={empty} start={k === 'cap' ? 15 : step} onChange={(n) => patch({ [k]: n ?? undefined })} />])
  if (fmt === 'amrap' || fmt === 'emom') P('Durée', 'minutes', 12, 'min')
  if (fmt === 'emom') P('Toutes les', 'every', 60, 's', 15, 15)
  if ((fmt === 'fortime' || fmt === 'intervals' || fmt === 'strength') && !w.scheme) P(fmt === 'strength' ? 'Séries' : 'Tours', 'rounds', fmt === 'intervals' ? 3 : fmt === 'strength' ? 5 : 1, '')
  if (fmt === 'fortime' || fmt === 'strength') params.push(['Schéma de reps', <Scheme key="sch" w={w} onChange={(scheme) => patch({ scheme })} />])
  if (fmt === 'intervals') P('Travail', 'work', w.intervals === 'amrap' ? 180 : 60, 's', 15, 15)
  if (fmt === 'fortime') P('Repos entre tours', 'rest', undefined, 's', 15, 0)
  if (fmt === 'intervals' || fmt === 'strength' || fmt === 'sets') P('Repos', 'rest', fmt === 'intervals' ? 60 : fmt === 'sets' ? 90 : 150, 's', 15, 15)
  if (fmt === 'fortime' || fmt === 'chipper') P('Temps limite', 'cap', undefined, 'min', 1, 0)

  const first = rm[0]
  return (
    <div className="wc" style={{ '--fc': col } as CSSProperties}>
      <div className="wc-head">
        <a className="ss-back" href="#bibliotheque/wod" aria-label="Retour à la bibliothèque" title="Retour à la bibliothèque"><Ic n="left" s={22} w={2.4} /></a>
        <div className="ttl">
          <span className="ov">Créateur de WOD</span>
          <div><Title value={w.name} onChange={(name) => patch({ name })} />{w.moves.length > 0 && <span className="muted">≈ {mins(est.totalS)} au total</span>}</div>
        </div>
        <button className="hf-btn" onClick={() => setPaste('')}><Ic n="list" s={15} />Coller un WOD</button>
        <button className="hf-btn" onClick={() => { const prev = w; setW(blankWod()); flash('Nouveau WOD commencé.', false, prev.moves.length ? prev : undefined) }}><Ic n="plus" s={15} w={2.4} />Nouveau WOD</button>
      </div>

      <div className="wc-grid">
        {/* -------- Réglages */}
        <aside className="wc-side l">
          <h2><Ic n="gauge" s={16} />Réglages</h2>
          <Grp l="Format"><Drop className="full" label="Format" value={fmt} options={FORMATS.map((f) => ({ id: f.id, l: f.label, d: FMT[f.id].d, c: FMT[f.id].c }))}
            onChange={(id) => changeFormat(id as Format)} /></Grp>
          {params.length > 0 && <div key={fmt} className={`wc-params${params.length === 1 ? ' one' : ''}`}>{params.map(([l, n]) => <Grp key={l} l={l}>{n}</Grp>)}</div>}
          {fmt === 'emom' && <Grp l="Chaque minute"><Seg label="Chaque minute" value={w.emom ?? 'alternate'} options={[{ id: 'alternate', l: 'Un seul' }, { id: 'all', l: 'Tous' }]} onChange={(emom) => patch({ emom })} /></Grp>}
          {fmt === 'intervals' && <Grp l="Type"><Seg label="Type d'intervalles" value={w.intervals ?? 'stations'} options={[{ id: 'stations', l: 'Ateliers' }, { id: 'amrap', l: 'AMRAP' }]} onChange={(intervals) => patch({ intervals })} /></Grp>}
          <Grp l="Niveau"><Seg label="Niveau" value={level} options={LVL} onChange={setLevel} /></Grp>
          <h2 className="sep"><Ic n="band" s={16} />Muscles travaillés</h2>
          <BodyHeat zones={heat} />
          <span className="small muted">{top.length ? `Surtout ${top.join(', ')}.` : 'Ajoute un mouvement pour voir les muscles s\'allumer.'}</span>
        </aside>

        {/* -------- La séance */}
        <div className="wc-main">
          <Part c="var(--lime)" name="Échauffement" part={w.warmup} types={['activation', 'classique']} onChange={(warmup) => patch({ warmup })} def={PARTS.warmup} />
          <Skill w={w} patch={patch} def={rm[0]?.def.unit === 'reps' ? rm[0].key : 'power-clean'} />

          <section className="wc-wod">
            <div className="hd"><span className="bdg">{formatLine(w)}</span><span className="t">Le WOD</span>
              {w.moves.length > 0 && <span className="muted">≈ {fmt === 'amrap' ? `${est.rounds} tour${est.rounds > 1 ? 's' : ''}` : mins(est.wodS)}{perRound && !w.scheme && fmt !== 'sets' && fmt !== 'tabata' ? ` · ${perRound} reps par tour` : ''}</span>}</div>
            {sameGesture(w).map(([keep, drop, fam]) => (
              <div key={`${keep}-${drop}`} className="wc-warn"><Ic n="warn" s={16} c="var(--wc-am)" /><span>{moveDef(w.moves[keep]).fr} et {moveDef(w.moves[drop]).fr.toLowerCase()} : même geste ({fam}).</span>
                <button className="hf-btn" onClick={() => patch({ moves: mergeMoves(w, keep, drop).moves })}>Fusionner</button></div>
            ))}
            {unknown.length > 0 && <div className="wc-warn"><Ic n="warn" s={16} c="var(--wc-am)" /><span>Lignes non reconnues, à ajouter à la main : {unknown.join(' · ')}</span><button className="hf-btn" onClick={() => patch({ source: undefined })}>C'est fait</button></div>}
            <Moves w={w} level={level} setMoves={(moves) => patch({ moves })} setMove={setMove} onOpts={setOpts} />
            {!w.moves.length && <div className="wc-empty">Aucun mouvement pour l'instant. Cherche-en un ci-dessous, ou colle un WOD tout fait.</div>}
            <AddMove onPick={addMove} suggest={suggest} />
          </section>

          <Part c="#60A5FA" name="Retour au calme" part={w.cooldown} types={['recuperation', 'classique']} onChange={(cooldown) => patch({ cooldown })} def={PARTS.cooldown} />

          <div className="wc-dock">
            <span className="pl"><Ic n="cal" s={16} c="var(--muted)" />Planifier</span>
            <div className="chips">
              {days.map((d) => <button key={d.iso} className={`fc${date === d.iso ? ' on' : ''}`} aria-pressed={date === d.iso} onClick={() => setDate(d.iso)}>{d.l}</button>)}
              <button className={`fc other${other ? ' on' : ''}`} onClick={() => { try { dateRef.current?.showPicker() } catch { dateRef.current?.focus() } }}>
                {other ? cap(parseDay(date).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })) : 'Autre date'}
                <input ref={dateRef} type="date" aria-label="Autre date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
              </button>
            </div>
            <span style={{ flex: 1 }} />
            <button className={`wc-big${saveSt === 'ok' ? ' ok' : ''}`} disabled={!w.moves.length || saveSt === 'run'} onClick={save}><Ic n={saveSt === 'ok' ? 'check' : 'book'} s={18} />{saveSt === 'run' ? 'Enregistrement…' : saveSt === 'ok' ? 'Enregistré' : isSaved ? 'Mettre à jour' : 'Enregistrer'}</button>
            <button className={`wc-big or${sendSt === 'ok' ? ' ok' : ''}`} disabled={!w.moves.length || sendSt === 'run'} onClick={send}><Ic n={sendSt === 'ok' ? 'check' : 'watch'} s={19} />{sendSt === 'run' ? 'Envoi…' : sendSt === 'ok' ? 'Envoyé' : 'Envoyer à la 965'}</button>
          </div>
        </div>

        {/* -------- Sur la 965 */}
        <aside className="wc-side r">
          <h2><Ic n="watch" s={16} />Sur la 965</h2>
          <div className="wc-watch">
            <svg viewBox="0 0 210 210" aria-hidden="true"><circle cx="105" cy="105" r="98" fill="#0B0B0C" stroke="#2A2A2E" strokeWidth="6" /><circle className="ring" cx="105" cy="105" r="90" fill="none" strokeWidth="6" strokeLinecap="round" strokeDasharray="565" strokeDashoffset={565 * (1 - (first ? Math.max(0.06, 1 / rm.length) : 0))} transform="rotate(-90 105 105)" /></svg>
            <div key={first ? `${first.key}-${first.amount}-${first.load}-${fmt}` : 'x'}>
              {first ? <><small>1 / {rm.length}</small><b>{first.def.fr}</b><strong>{fmt === 'emom' ? `${w.every ?? 60} s` : fmt === 'tabata' ? '20 s' : fmt === 'intervals' ? `${w.work ?? 60} s` : fmtAmount(first) || 'max'}</strong><small>{[fmt === 'emom' && first.amount ? `${fmtAmount(first)}${first.def.unit === 'reps' ? ' reps' : ''}` : first.def.unit === 'reps' && fmt !== 'tabata' && fmt !== 'intervals' ? 'reps' : '', first.load ? fmtKg(first.load) : ''].filter(Boolean).join(' · ')}</small></> : <small>En attente</small>}
            </div>
          </div>
          <div>
            <KV l="Étapes" v={`${steps} / ${GARMIN_MAX * workouts.length}`} />
            <KV l="Mouvements reliés" v={`${linked} / ${rm.length}`} />
            <KV l="Volume" v={est.volumeKg ? `${(est.volumeKg / 1000).toFixed(1).replace('.', ',')} t` : '–'} />
            <KV l="Stimulus" v={w.moves.length ? stimulus(w, level) : '–'} />
          </div>
          {workouts.length > 1 && <span className="small muted">Plus de 100 étapes : envoyé en deux entraînements à enchaîner.</span>}
          {checks.length > 0 && <Grp l="Contrôles du plan"><div className="wc-checks">{checks.map((c) => <div key={c.t}><Ic n={c.ok ? 'check' : 'warn'} s={15} w={2.4} c={c.ok ? 'var(--wc-gn)' : 'var(--wc-am)'} /><span>{c.t}</span></div>)}</div></Grp>}
        </aside>
      </div>

      {msg && <div className={`notice bib-toast ${msg.err ? 'err' : ''}`} key={msg.t}>{msg.t}{msg.undo && <button className="link" style={{ marginLeft: 12 }} onClick={() => { setW(msg.undo!); setMsg(null) }}>Annuler</button>}</div>}

      <Modal open={paste != null} wide head className="wc-pm" onClose={() => setPaste(null)} title="Coller un WOD" icon="list" color="#F472B6">
        <PasteBox text={paste ?? ''} setText={setPaste} level={level} onOpen={(x) => { setW({ ...x, warmup: w.warmup, cooldown: w.cooldown }); setPaste(null) }} onCancel={() => setPaste(null)} />
      </Modal>
      <Modal open={opts != null && !!w.moves[opts]} onClose={() => setOpts(null)} title={opts != null && w.moves[opts] ? rm[opts]?.def.fr ?? '' : ''} icon="dumb" color={col}>
        {opts != null && w.moves[opts] && rm[opts] && <MoveOpts config={config} m={w.moves[opts]} r={rm[opts]} level={level} set={(p) => setMove(opts, p)} onSwap={(key) => setMove(opts, { key, load: null })} />}
      </Modal>
    </div>
  )
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const KV = ({ l, v }: { l: string; v: string }) => <div className="wc-kv"><span>{l}</span><b>{v}</b></div>

function Title({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return <label className="wc-title"><span aria-hidden="true">{value || 'Nom du WOD'}</span><input aria-label="Nom du WOD" size={1} value={value} placeholder="Nom du WOD" onChange={(e) => onChange(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} /><Ic n="edit" s={19} c="var(--muted)" /></label>
}

/** Échauffement ou retour au calme. */
function Part({ c, name, part, types, onChange, def }: { c: string; name: string; part: Wod['warmup']; types: string[]; onChange: (p: Wod['warmup']) => void; def: NonNullable<Wod['warmup']> }) {
  const last = useRef(part ?? def) // contenu gardé pendant la fermeture
  useEffect(() => { if (part) last.current = part }, [part])
  // eslint-disable-next-line react-hooks/refs
  const p = part ?? last.current
  const TY: Record<string, string> = { activation: 'Activation', recuperation: 'Récupération', classique: 'Flow' }
  return (
    <div className="wc-slot">
      <Fold open={!!part}>
        <div className="wc-strip" style={{ '--c': c } as CSSProperties}>
          <b className="nm">{name}</b>
          <Drop label={name} icon="yoga" iconColor={c} value={p.protocol} options={PROTOCOLS.filter((x) => types.includes(x.type)).map((x) => ({ id: x.id, l: `${TY[x.type]} · ${x.title}` }))} onChange={(protocol) => onChange({ ...p, protocol })} />
          <div className="chips">{DURATIONS.slice(0, 3).map((d) => <button key={d} className={`fc${p.minutes === d ? ' on' : ''}`} aria-pressed={p.minutes === d} onClick={() => onChange({ ...p, minutes: d })}>{d} min</button>)}</div>
          <button className="wc-x" aria-label={`Retirer : ${name.toLowerCase()}`} onClick={() => onChange(null)}><Ic n="close" s={15} /></button>
        </div>
      </Fold>
      <Fold open={!part}><button className="wc-dash" onClick={() => onChange(def)}><Ic n="plus" s={15} w={2.4} c="var(--muted)" /><b>Ajouter : {name.toLowerCase()}</b></button></Fold>
    </div>
  )
}

function Skill({ w, patch, def }: { w: Wod; patch: (p: Partial<Wod>) => void; def: string }) {
  const last = useRef(w.skill ?? { key: def, sets: 5, reps: 3, load: 20 as number | null })
  useEffect(() => { if (w.skill) last.current = { load: null, ...w.skill } }, [w.skill])
  // eslint-disable-next-line react-hooks/refs
  const s = w.skill ?? last.current
  const set = (p: Partial<NonNullable<Wod['skill']>>) => patch({ skill: { ...s, ...p } })
  return (
    <div className="wc-slot">
      <Fold open={!!w.skill}>
        <div className="wc-strip" style={{ '--c': '#FBBF24' } as CSSProperties}>
          <b className="nm">Skill</b>
          <Drop label="Mouvement du skill" search value={s.key} options={MOVE_OPTS.filter((m) => m.unit === 'reps').map((m) => ({ id: m.key, l: m.fr, d: m.en }))} onChange={(key) => set({ key })} />
          <Stepper label="Séries" value={s.sets} unit="séries" min={1} onChange={(n) => set({ sets: n ?? 1 })} />
          <Stepper label="Reps" value={s.reps} unit="reps" min={1} onChange={(n) => set({ reps: n ?? 1 })} />
          <Stepper label="Charge" value={s.load} unit="kg" step={2.5} empty="sans" start={20} onChange={(n) => set({ load: n })} />
          <button className="wc-x" aria-label="Retirer le skill" onClick={() => patch({ skill: null })}><Ic n="close" s={15} /></button>
        </div>
      </Fold>
      <Fold open={!w.skill}><button className="wc-dash" onClick={() => patch({ skill: { key: def, sets: 5, reps: 3, load: 20 } })}><Ic n="plus" s={15} w={2.4} c="var(--muted)" /><b>Ajouter un skill</b><span>technique ou force avant le WOD, par exemple 5 × 3 power clean</span></button></Fold>
    </div>
  )
}

/** Mouvements du WOD : on les déplace en glissant la poignée (souris ou doigt). */
function Moves({ w, level, setMoves, setMove, onOpts }: { w: Wod; level: Level; setMoves: (m: WodMove[]) => void; setMove: (i: number, p: Partial<WodMove>) => void; onOpts: (i: number) => void }) {
  const rm = roundMoves(w, level)
  const box = useRef<HTMLDivElement>(null)
  const [drag, setDrag] = useState<{ i: number; y: number; dy: number; to: number; drop?: boolean; tops: number[]; hs: number[] } | null>(null)
  const [out, setOut] = useState<number | null>(null)
  const GAP = 8
  const n = w.moves.length
  const start = (i: number, e: React.PointerEvent) => {
    const rows = [...(box.current?.children ?? [])] as HTMLElement[]
    e.currentTarget.setPointerCapture(e.pointerId)
    setDrag({ i, y: e.clientY, dy: 0, to: i, tops: rows.map((r) => r.offsetTop), hs: rows.map((r) => r.offsetHeight) })
  }
  const move = (e: React.PointerEvent) => {
    if (!drag || drag.drop) return
    const dy = e.clientY - drag.y
    const mid = drag.tops[drag.i] + drag.hs[drag.i] / 2 + dy
    let to = drag.i
    for (let k = 0; k < n; k++) { const c = drag.tops[k] + drag.hs[k] / 2; if (k < drag.i && mid < c) { to = Math.min(to, k) } if (k > drag.i && mid > c) to = k }
    setDrag({ ...drag, dy, to })
  }
  const end = () => {
    if (!drag || drag.drop) return
    const { i, to, tops, hs } = drag
    const dy = to > i ? tops[to] + hs[to] - tops[i] - hs[i] : tops[to] - tops[i]
    setDrag({ ...drag, dy, drop: true }) // se pose à sa place, puis on range la liste
    setTimeout(() => { setDrag(null); if (to !== i) { const m = [...w.moves]; const [x] = m.splice(i, 1); m.splice(to, 0, x); setMoves(m) } }, 230)
  }
  const nudge = (i: number, d: number) => { const j = i + d; if (j < 0 || j >= n) return; const m = [...w.moves]; [m[i], m[j]] = [m[j], m[i]]; setMoves(m) }
  const remove = (i: number) => { setOut(i); setTimeout(() => { setOut(null); setMoves(w.moves.filter((_, k) => k !== i)) }, 260) }
  const empty = w.scheme ? w.scheme.join('-') : 'max'
  return (
    <div ref={box} className={`wc-moves${drag ? ' dragging' : ''}`}>
      {w.moves.map((m, i) => {
        const r = rm[i], def = moveDef(m)
        const st: CSSProperties = {}
        if (drag) {
          if (drag.i === i) { st.transform = `translateY(${drag.dy}px)`; if (!drag.drop) st.transition = 'none' }
          else if (i > drag.i && i <= drag.to) st.transform = `translateY(${-(drag.hs[drag.i] + GAP)}px)`
          else if (i < drag.i && i >= drag.to) st.transform = `translateY(${drag.hs[drag.i] + GAP}px)`
        }
        const changed = r.swapped && r.amount != null && m.reps != null && (r.amount !== m.reps || r.def.unit !== def.unit)
        const sub = r.swapped ? `à la place de ${r.swapped}${changed ? ` · ${fmtAmount(r)}${r.def.unit === 'reps' ? ' reps' : ''}` : ''}` : fold(r.def.en) !== fold(r.def.fr) ? r.def.en : ''
        const img = r.def.img ?? (r.def.yt ? ytThumb(r.def.yt) : null) ?? def.img
        return (
          <div key={i} className={`wc-mv${drag?.i === i ? ' held' : ''}${out === i ? ' out' : ''}`} style={st}>
            <button className="grip" aria-label={`Déplacer ${r.def.fr} (flèches haut et bas)`} onPointerDown={(e) => start(i, e)} onPointerMove={move} onPointerUp={end} onPointerCancel={end}
              onKeyDown={(e) => { if (e.key === 'ArrowUp') { e.preventDefault(); nudge(i, -1) } if (e.key === 'ArrowDown') { e.preventDefault(); nudge(i, 1) } }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">{[6, 12, 18].map((y) => [9, 15].map((x) => <circle key={x + '-' + y} cx={x} cy={y} r="1.7" />))}</svg>
            </button>
            <span className="nb">{i + 1}</span>
            <button className="im" aria-label={`Fiche : ${r.def.fr}`} onClick={() => onOpts(i)}>{img ? <img src={img} alt="" loading="lazy" draggable={false} /> : <Ic n="dumb" s={24} c="var(--muted)" />}</button>
            <button className="nm" onClick={() => onOpts(i)}><b>{r.def.fr}</b>{sub && <span>{sub}</span>}{r.def.garmin && <span className="gm"><Ic n="watch" s={12} />{cap(r.def.garmin.split('/')[1].toLowerCase().replace(/_/g, ' '))}</span>}</button>
            <button className="ld" onClick={() => onOpts(i)} title={def.load ? 'Modifier la charge' : undefined} disabled={!def.load}>
              {r.load != null ? <><b>{fmtKg(r.load)}</b>{level !== 'rx' && (m.load ?? def.rx) != null && <small>RX {fmtKg(m.load ?? def.rx)}</small>}</> : <small>{def.load ? 'charge à définir' : r.def.unit === 'reps' ? 'poids du corps' : ''}</small>}
            </button>
            <span className="rp">
              {w.format === 'sets' && <Stepper label={`Séries de ${def.fr}`} value={m.sets ?? 3} unit="séries" min={1} onChange={(v) => setMove(i, { sets: v ?? 1 })} />}
              <Stepper label={`Quantité : ${def.fr}`} value={m.reps} unit={UNIT_FR[def.unit] || 'reps'} step={STEP[def.unit]} empty={empty} start={10} onChange={(v) => setMove(i, { reps: v })} />
            </span>
            <button className="wc-x bg" aria-label={`Options : ${r.def.fr}`} onClick={() => onOpts(i)}><svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.9" /><circle cx="12" cy="12" r="1.9" /><circle cx="19" cy="12" r="1.9" /></svg></button>
            <button className="wc-x rm" aria-label={`Retirer ${r.def.fr}`} onClick={() => remove(i)}><Ic n="close" s={14} /></button>
          </div>
        )
      })}
    </div>
  )
}

function AddMove({ onPick, suggest }: { onPick: (k: string) => void; suggest: string[] }) {
  const [q, setQ] = useState('')
  const [foc, setFoc] = useState(false)
  const hits = q.trim().length < 2 ? [] : MOVE_OPTS.concat(Object.values(WMOVES).filter((m) => m.key !== 'rest' && !MOVE_OPTS.includes(m))).filter((m) => fold(`${m.fr} ${m.en} ${m.key}`).includes(fold(q.trim()))).sort((a, b) => Number(wodDoable(b)) - Number(wodDoable(a))).slice(0, 6)
  const pick = (k: string) => { onPick(k); setQ('') }
  return (
    <div className={`wc-add${foc ? ' foc' : ''}`}>
      <Ic n="plus" s={18} w={2.4} c="var(--wod)" />
      <input placeholder="Ajouter un mouvement" aria-label="Ajouter un mouvement" value={q} onChange={(e) => setQ(e.target.value)} onFocus={() => setFoc(true)} onBlur={() => setFoc(false)}
        onKeyDown={(e) => { if (e.key === 'Enter' && hits[0]) pick(hits[0].key); if (e.key === 'Escape') setQ('') }} />
      <div className="chips">{!q && suggest.map((k) => <button key={k} className="fc" onClick={() => pick(k)}>{WMOVES[k].fr}</button>)}</div>
      <div className={`res${q.trim().length >= 2 ? ' on' : ''}`}>
        {hits.map((m) => <button key={m.key} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(m.key)}>{m.img ? <img src={m.img} alt="" /> : <span className="ph"><Ic n="dumb" s={16} c="var(--muted)" /></span>}<span><b>{m.fr}</b><small>{wodDoable(m) ? '' : 'Pas dans ton matériel · '}{m.en}{m.rx ? ` · RX ${fmtKg(m.rx)}` : ''}</small></span></button>)}
        {q.trim().length >= 2 && !hits.length && <span className="muted small" style={{ padding: 12 }}>Aucun mouvement trouvé.</span>}
      </div>
    </div>
  )
}

function MoveOpts({ config, m, r, level, set, onSwap }: { config: RepoConfig; m: WodMove; r: ReturnType<typeof roundMoves>[number]; level: Level; set: (p: Partial<WodMove>) => void; onSwap: (k: string) => void }) {
  const def = moveDef(m)
  return (
    <>
      {def.load && (
        <div className="wc-optl">
          <span><b>Charge RX</b><small>{level === 'rx' ? 'envoyée telle quelle à la montre' : `à ton niveau : ${fmtKg(r.load) || 'à définir'}`}</small></span>
          <Stepper label="Charge RX" value={m.load ?? def.rx} unit="kg" step={2.5} empty="aucune" start={10} onChange={(v) => set({ load: v })} />
        </div>
      )}
      <div className="wc-optl"><span><b>Remplacer par</b></span><Drop label="Remplacer par" search value={m.key} options={MOVE_OPTS.map((x) => ({ id: x.key, l: x.fr, d: x.en }))} onChange={onSwap} /></div>
      <LibMoveInfo config={config} libId={r.def.lib} garmin={r.def.garmin} fallback={r.def.fr} mob={r.def.mob} how={r.def.how} />
    </>
  )
}

function PasteBox({ text, setText, level, onOpen, onCancel }: { text: string; setText: (t: string) => void; level: Level; onOpen: (w: Wod) => void; onCancel: () => void }) {
  const p = useMemo(() => (text.trim() ? parseWod(text, 'WOD collé') : null), [text])
  const rm = p ? roundMoves(p.wod, level) : []
  const ta = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => { ta.current?.focus() }, [])
  return (
    <>
      <span className="muted">En anglais, tel que publié. Les mouvements sont reconnus et adaptés à ton niveau.</span>
      <div className="wc-paste">
        <textarea ref={ta} aria-label="Texte du WOD" placeholder={'21-15-9 reps for time of:\nThrusters\nPull-ups\n\n♂ 95-lb barbell'} value={text} onChange={(e) => setText(e.target.value)} />
        <div className="wc-checks bx">
          <span className="hf-lab">Lu comme</span>
          {!p && <span className="muted small">Colle ton texte à gauche : la lecture s'affiche ici.</span>}
          {p && <div><i className="bdg sm" style={{ background: FMT[p.wod.format].c }}>{FORMATS.find((f) => f.id === p.wod.format)?.label}</i><span>{formatLine(p.wod)}</span></div>}
          {rm.map((r, i) => <div key={i}><Ic n="check" s={15} w={2.4} c="var(--wc-gn)" /><span>{r.swapped ? <>{r.swapped} → <b>{r.def.fr.toLowerCase()}</b></> : r.def.fr}{fmtAmount(r) && !p?.wod.scheme ? ` · ${fmtAmount(r)}` : ''}{r.load ? <> · <b>{fmtKg(r.load)}</b></> : ''}</span></div>)}
          {p?.unknown.map((u) => <div key={u}><Ic n="warn" s={15} c="var(--wc-am)" /><span>Non reconnu : {u}</span></div>)}
        </div>
      </div>
      <div className="bib-act"><button className="hf-btn or" disabled={!rm.length} onClick={() => p && onOpen(p.wod)}>Ouvrir dans le créateur</button><button className="hf-btn" onClick={onCancel}>Annuler</button></div>
    </>
  )
}
