import { useEffect, useMemo, useRef, useState } from 'react'
import { BodyPick, ZoneChips } from '../components/BodyPick'
import { Ic, Modal, NotchCard, Title } from '../components/ui'
import { isoDay } from '../lib/data'
import type { RepoConfig } from '../lib/github'
import {
  dailyFlow, DURATIONS, fitToDuration, fmtMin, KIND_FR, loadPerso, MOB_ZONES, MOVES, PROTOCOLS, savePerso, sendToGarmin, totalSeconds,
  type MobMove, type PersoFile, type PlayStep, type Protocol,
} from '../lib/mobility'
import { Editor, MoveDetail, Player, thumbOf, TYPE_FR } from './Mobility'

const FAMS: { k: Protocol['type'] | 'perso'; l: string; c: string }[] = [
  { k: 'activation', l: 'Activation', c: '#C8F26A' },
  { k: 'recuperation', l: 'Récupération', c: '#60A5FA' },
  { k: 'classique', l: 'Classiques', c: '#A78BFA' },
  { k: 'bobo', l: 'Bobos', c: '#FDBA74' },
  { k: 'perso', l: 'Mes protocoles', c: '#F472B6' },
]
const EQS = ['Sans équipement', 'Bande', 'Rouleau de massage']
const EQ_FR: Record<string, string> = { Bande: 'Élastique', 'Rouleau de massage': 'Rouleau' }
// zones du schéma -> zones de mobilité (null : pas de fiche pour ce muscle)
const ZMAP: Record<string, string | null> = {
  Dos: 'Thoracique', Trapèzes: 'Thoracique', Lombaires: 'Bas du dos', Abdos: null, Biceps: null, Triceps: null, 'Avant-bras': null, Abducteurs: null,
}
const zoneOf = (z: string) => (z in ZMAP ? ZMAP[z] : MOB_ZONES.includes(z) ? z : null)
const JOINTS = ['Hanches', 'Chevilles', 'Poignets']
const MIN_KEY = 'hf.mob.min'
const FOCUS_KEY = 'hf.mob.focus'
const lsGet = <T,>(k: string, d: T): T => { try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : d } catch { return d } }
const lsSet = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* ignore */ } }
const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

type Open = { kind: 'proto'; p: Protocol } | { kind: 'move'; id: string } | { kind: 'edit'; p: Protocol } | null

export function MobTab({ config }: { config: RepoConfig }) {
  const [zones, setZones] = useState<string[]>(['Hanches'])
  const [q, setQ] = useState('')
  const [kind, setKind] = useState<MobMove['kind'] | null>(null)
  const [eq, setEq] = useState<string | null>(null)
  const [fam, setFam] = useState<(typeof FAMS)[number]['k']>('classique')
  const [minutes, setMinutesS] = useState<number>(() => lsGet(MIN_KEY, 8))
  const [open, setOpen] = useState<Open>(null)
  const [playing, setPlaying] = useState<{ title: string; steps: PlayStep[] } | null>(null)
  const [perso, setPerso] = useState<PersoFile>({ protocols: [] })
  const [msg, setMsg] = useState<string | null>(null)
  const sha = useRef<string | null>(null)
  const today = isoDay(new Date())

  useEffect(() => { loadPerso(config).then((r) => { setPerso(r.data); sha.current = r.sha }).catch(() => {}) }, [config])
  const setMinutes = (m: number) => { setMinutesS(m); lsSet(MIN_KEY, m) }
  const flash = (m: string) => { setMsg(m); setTimeout(() => setMsg(null), 5000) }
  async function persist(next: PersoFile, label: string) {
    try { sha.current = await savePerso(config, next, sha.current, label); setPerso(next); flash('Enregistré dans ton repo privé.') }
    catch (e) { flash((e as Error).message) }
  }

  const all = useMemo(() => Object.values(MOVES), [])
  const base = useMemo(() => {
    const fq = fold(q.trim())
    return all.filter((m) => (!kind || m.kind === kind) && (!eq || (m.eq ?? ['Sans équipement']).includes(eq)) && (!fq || fold(`${m.name} ${m.en ?? ''}`).includes(fq)))
  }, [all, q, kind, eq])
  const counts = useMemo(() => Object.fromEntries([...MOB_ZONES].map((z) => [z, base.filter((m) => m.zones.includes(z)).length])), [base])
  const list = useMemo(() => {
    const l = zones.length ? base.filter((m) => zones.some((z) => m.zones.includes(z))) : base
    return [...l].sort((a, b) => Number(!a.yt) - Number(!b.yt) || a.name.localeCompare(b.name))
  }, [base, zones])
  const toggle = (z: string) => setZones(zones.includes(z) ? zones.filter((x) => x !== z) : [...zones, z])
  const protos = fam === 'perso' ? perso.protocols : PROTOCOLS.filter((p) => p.type === fam)
  const famN = (k: (typeof FAMS)[number]['k']) => (k === 'perso' ? perso.protocols.length : PROTOCOLS.filter((p) => p.type === k).length)
  const flowZones = zones.length ? zones : lsGet<string[]>(FOCUS_KEY, ['Hanches', 'Thoracique', 'Chevilles'])

  return (
    <>
      {msg && <div className="notice bib-toast">{msg}</div>}
      <div className="bib-body">
        <NotchCard notch="br" className="static" knob={{ label: `Flow du jour : ${flowZones.join(', ').toLowerCase()}`, color: 'var(--lime)', icon: 'play', onClick: () => setOpen({ kind: 'proto', p: dailyFlow(today, flowZones) }) }} inner={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 16, overflowY: 'auto' }}>
          <label className="bib-search">
            <Ic n="search" s={18} c="var(--muted)" />
            <span className="sr">Rechercher</span>
            <input type="search" placeholder="Rechercher une fiche" value={q} onChange={(e) => setQ(e.target.value)} />
          </label>
          <div className="bib-grp">
            <span className="hf-lab">Zone · muscle ou articulation</span>
            <BodyPick selected={zones} onToggle={toggle} zoneOf={zoneOf} joints={JOINTS} counts={counts} />
            <ZoneChips selected={zones} counts={counts} onRemove={toggle} hint="Points = articulations" />
          </div>
          <div className="bib-grp">
            <span className="hf-lab">Type</span>
            <div className="chips">{(Object.keys(KIND_FR) as MobMove['kind'][]).map((k) => <button key={k} className={`fc${kind === k ? ' on' : ''}`} aria-pressed={kind === k} onClick={() => setKind(kind === k ? null : k)}>{KIND_FR[k]}</button>)}</div>
          </div>
          <div className="bib-grp">
            <span className="hf-lab">Matériel</span>
            <div className="chips">{EQS.map((k) => <button key={k} className={`fc${eq === k ? ' on' : ''}`} aria-pressed={eq === k} onClick={() => setEq(eq === k ? null : k)}>{EQ_FR[k] ?? k}</button>)}</div>
          </div>
          <div className="bib-note"><b>{all.length} fiches</b>, dont {all.filter((m) => m.yt).length} avec la vidéo GoWOD. Les noms restent aussi en anglais pour la recherche.</div>
        </NotchCard>

        <div className="bib-right">
          <NotchCard notch="tr" className="static bib-protocard" knob={{ label: 'Nouveau protocole', color: '#A78BFA', icon: 'plus', onClick: () => setOpen({ kind: 'edit', p: { id: 'p-' + Date.now(), type: 'perso', title: 'Nouveau protocole', steps: [] } }) }} inner={{ padding: '20px 22px', display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="bib-gh" style={{ marginRight: 50 }}>
              <Title icon="yoga" color="#A78BFA">Protocoles</Title>
              <div className="chips">{FAMS.map((f) => <button key={f.k} className={`fc${fam === f.k ? ' on' : ''}`} aria-pressed={fam === f.k} onClick={() => setFam(f.k)}><i style={{ background: f.c }} />{f.l}<small>{famN(f.k)}</small></button>)}</div>
            </div>
            <div className="bib-protos">
              {protos.map((p, i) => <ProtoCard key={p.id} p={p} i={i} onOpen={() => setOpen({ kind: 'proto', p })} />)}
              {!protos.length && <span className="small muted">Aucun protocole perso pour l'instant : crée-en un avec le +, ou copie un protocole existant.</span>}
            </div>
          </NotchCard>

          <NotchCard className="static" inner={{ padding: '20px 22px', display: 'flex', flexDirection: 'column', gap: 12, minHeight: 0 }}>
            <div className="bib-gh">
              <Title icon="yoga" color="#A78BFA">Fiches{zones.length ? ` · ${zones.join(' + ')}` : ''}</Title>
              <span className="small muted">{list.length} fiche{list.length > 1 ? 's' : ''} · vidéos GoWOD</span>
            </div>
            <div className="bib-scroll">
              {!list.length && <div className="empty">Aucune fiche avec ces filtres.</div>}
              <div className="bib-grid">
                {list.map((m, i) => (
                  <button key={m.id} className="bib-tl" style={{ animationDelay: `${Math.min(i, 18) * 25}ms` }} onClick={() => setOpen({ kind: 'move', id: m.id })}>
                    <span className="im">
                      {thumbOf(m) ? <img src={thumbOf(m)!} alt="" loading="lazy" /> : <span className="bib-noimg"><Ic n="yoga" s={26} c="#A78BFA" /></span>}
                      {m.yt && <span className="play"><Ic n="play" s={14} c="#fff" /></span>}
                      {m.sides && <span className="hs">par côté</span>}
                    </span>
                    <span className="tx"><b>{m.name}</b><span>{m.en ? `${m.en} · ` : ''}{m.zones.slice(0, 2).join(', ')}</span></span>
                  </button>
                ))}
              </div>
            </div>
          </NotchCard>
        </div>
      </div>

      {open?.kind === 'proto' && (
        <Modal open wide className="bib-pm" onClose={() => setOpen(null)} title={open.p.title}>
          <ProtoDetail p={open.p} minutes={minutes} setMinutes={setMinutes} onClose={() => setOpen(null)}
            onMove={(id) => setOpen({ kind: 'move', id })}
            onStart={(steps) => { setOpen(null); setPlaying({ title: open.p.title, steps }) }}
            onSend={async (steps) => {
              try { await sendToGarmin(config, open.p.title, today, steps); flash('Envoyé : la séance arrive sur la 965 d\'ici 1 à 2 minutes (planifiée aujourd\'hui).') }
              catch (e) { flash((e as Error).message) }
            }}
            onCopy={() => setOpen({ kind: 'edit', p: { id: 'p-' + Date.now(), type: 'perso', title: open.p.title + ' (copie)', steps: open.p.steps.map((s) => ({ id: s.id, prio: s.prio })) } })}
            onEdit={open.p.type === 'perso' && perso.protocols.some((x) => x.id === open.p.id) ? () => setOpen({ kind: 'edit', p: open.p }) : undefined}
          />
        </Modal>
      )}
      {open?.kind === 'move' && MOVES[open.id] && (
        <Modal open onClose={() => setOpen(null)} title={MOVES[open.id].name} icon="yoga" color="#A78BFA">
          <MoveDetail m={MOVES[open.id]} perso={perso.protocols}
            onAdd={(pid) => persist({ protocols: perso.protocols.map((p) => (p.id === pid ? { ...p, steps: [...p.steps, { id: open.id }] } : p)) }, 'mobilité: ajout mouvement')} />
        </Modal>
      )}
      {open?.kind === 'edit' && (
        <Modal open onClose={() => setOpen(null)} title="Mon protocole" icon="edit" color="#F472B6">
          <Editor p={open.p}
            onSave={(p) => {
              const exists = perso.protocols.some((x) => x.id === p.id)
              persist({ protocols: exists ? perso.protocols.map((x) => (x.id === p.id ? p : x)) : [...perso.protocols, p] }, `mobilité: protocole ${p.title}`).then(() => { setFam('perso'); setOpen({ kind: 'proto', p }) })
            }}
            onDelete={perso.protocols.some((x) => x.id === open.p.id) ? () => persist({ protocols: perso.protocols.filter((x) => x.id !== open.p.id) }, 'mobilité: suppression protocole').then(() => setOpen(null)) : undefined}
          />
        </Modal>
      )}
      {playing && <Player title={playing.title} steps={playing.steps} onClose={() => setPlaying(null)} />}
    </>
  )
}

function ProtoCard({ p, i, onOpen }: { p: Protocol; i: number; onOpen: () => void }) {
  const ths = [...new Set(p.steps.map((s) => thumbOf(MOVES[s.id])).filter(Boolean) as string[])].slice(0, 3)
  const n = new Set(p.steps.map((s) => s.id)).size
  return (
    <button className="bib-pc" style={{ animationDelay: `${150 + i * 40}ms` }} onClick={onOpen}>
      <span className="mos">{[0, 1, 2].map((k) => (ths[k] ? <img key={k} src={ths[k]} alt="" loading="lazy" /> : <span key={k}><Ic n="yoga" s={22} c="#A78BFA" /></span>))}</span>
      <span className="tx"><b>{p.title}</b>{p.sub && <span>{p.sub}</span>}<span className="meta"><Ic n="clock" s={13} />{DURATIONS[0]} à {DURATIONS[DURATIONS.length - 1]} min · {n} mouvement{n > 1 ? 's' : ''}</span></span>
    </button>
  )
}

function ProtoDetail({ p, minutes, setMinutes, onClose, onMove, onStart, onSend, onCopy, onEdit }: {
  p: Protocol; minutes: number; setMinutes: (m: number) => void; onClose: () => void; onMove: (id: string) => void
  onStart: (s: PlayStep[]) => void; onSend: (s: PlayStep[]) => Promise<void>; onCopy: () => void; onEdit?: () => void
}) {
  const steps = useMemo(() => fitToDuration(p.steps, minutes), [p, minutes])
  const kept = new Set(steps.map((s) => s.move.id))
  const ids = [...new Set(p.steps.map((s) => s.id))].filter((id) => MOVES[id])
  const secs = new Map(steps.map((s) => [s.move.id, s]))
  const [sending, setSending] = useState(false)
  return (
    <div className="bib-pd">
      <div className="bib-md-h">
        <div>
          <span className="hf-lab">{TYPE_FR[p.type]}</span>
          <h2>{p.title}</h2>
          {p.sub && <span className="muted">{p.sub}</span>}
        </div>
        <button className="hf-close" aria-label="Fermer" onClick={onClose}><Ic n="close" s={16} /></button>
      </div>
      {p.note && <div className="bib-warn"><Ic n="warn" s={16} c="#FBBF24" />{p.note}</div>}
      <div className="chips">{DURATIONS.map((d) => <button key={d} className={`fc${minutes === d ? ' on' : ''}`} aria-pressed={minutes === d} onClick={() => setMinutes(d)}>{d} min</button>)}
        <span className="small muted" style={{ alignSelf: 'center', marginLeft: 6 }}>{kept.size} mouvements · {fmtMin(totalSeconds(steps))} transitions comprises</span></div>
      <div className="bib-steps">
        {ids.map((id, i) => {
          const m = MOVES[id]
          const s = secs.get(id)
          return (
            <button key={id} className={`bib-step${s ? '' : ' off'}`} style={{ animationDelay: `${120 + i * 30}ms` }} onClick={() => onMove(id)}>
              <span className="th">{thumbOf(m) ? <img src={thumbOf(m)!} alt="" loading="lazy" /> : <Ic n="yoga" s={18} c="#A78BFA" />}</span>
              <span className="tx"><b>{m.name}</b><span>{KIND_FR[m.kind]} · {m.zones.slice(0, 3).join(', ')}</span></span>
              <span className={s ? 'sec' : 'muted small'}>{s ? (m.sides ? `2 × ${s.seconds} s` : `${s.seconds} s`) : 'version longue'}</span>
            </button>
          )
        })}
      </div>
      <div className="bib-act">
        <button className="hf-btn or" disabled={!steps.length} onClick={() => onStart(steps)}><Ic n="play" s={15} c="#fff" />Lancer ici</button>
        <button className="hf-btn" disabled={sending || !steps.length} onClick={async () => { setSending(true); await onSend(steps); setSending(false) }}><Ic n="watch" s={15} />{sending ? 'Envoi…' : 'Envoyer à la 965'}</button>
        {onEdit ? <button className="hf-btn" onClick={onEdit}><Ic n="edit" s={15} />Modifier</button> : <button className="hf-btn" onClick={onCopy}>Copier dans mes protocoles</button>}
      </div>
    </div>
  )
}

