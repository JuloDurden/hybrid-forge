import { useState, type ReactNode } from 'react'
import type { RepoConfig } from '../lib/github'
import { fitToDuration, MOVES, PROTOCOLS, type MobMove } from '../lib/mobility'
import { KIND_COLOR, type SessionT } from '../lib/plans'
import { estimate, fmtKg, formatLine, coolExclude, mainMoves, roundMoves, UNIT_FR, type Wod } from '../lib/wod'
import { DemoVideo } from './Media'
import { useLibMove } from './MoveInfo'

const Break = () => <div className="sb-break">⏸ Pause matériel · 2 à 5 min · appuie sur Lap pour repartir</div>
const mmss = (s: number) => (s >= 60 ? `${Math.floor(s / 60)}'${s % 60 ? String(s % 60).padStart(2, '0') : ''}` : `${s} s`)

/** Partie repliable (seul niveau repliable de la vue). */
function Part({ title, color, right, children }: { title: string; color: string; right?: string; children: ReactNode }) {
  const [open, setOpen] = useState(true)
  return (
    <section className="sb-part">
      <button className="sb-head" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="sb-chev" style={{ transform: open ? 'rotate(90deg)' : 'none' }}>›</span>
        <span className="overline" style={{ color }}>{title}</span>
        {right && <span className="muted small" style={{ marginLeft: 'auto' }}>{right}</span>}
      </button>
      {open && <div className="sb-grid">{children}</div>}
    </section>
  )
}

/** Vidéo si elle existe, sinon les 2 images du mouvement côte à côte. */
function Media({ video, img, alt }: { video?: string | null; img?: string[]; alt: string }) {
  if (video) return <DemoVideo url={video} />
  if (img?.length) return <div className="sb-imgs">{img.slice(0, 2).map((s, k) => <img key={s} src={s} alt={k ? '' : alt} loading="lazy" />)}</div>
  return null
}

function Card({ n, name, dose, extra, children }: { n?: string; name: string; dose: ReactNode; extra?: ReactNode; children?: ReactNode }) {
  return (
    <div className="sb-card">
      <div className="sb-card-top">
        {n && <span className="sb-n">{n}</span>}
        <strong>{name}</strong>
        <span className="sb-dose">{dose}</span>
      </div>
      {extra && <div className="muted small">{extra}</div>}
      {children}
    </div>
  )
}

function LibCard({ config, libId, garmin, n, name, dose, extra, how, mob }: { config: RepoConfig; libId?: string | null; garmin?: string | null; n?: string; name: string; dose: ReactNode; extra?: ReactNode; how?: string[]; mob?: string }) {
  const r = useLibMove(config, libId, garmin)
  const m = r?.mv
  const video = r?.video ?? m?.video ?? (m?.yt ? `https://youtu.be/${m.yt}` : undefined)
  const mm = mob ? MOVES[mob] : undefined
  if (r && !(m && (video || m.img?.length)) && mm && (mm.yt || mm.img?.length)) {
    return <Card n={n} name={name} dose={dose} extra={extra}>{mm.yt ? <DemoVideo url={`https://youtu.be/${mm.yt}`} /> : <Media img={mm.img} alt={mm.name} />}</Card>
  }
  return (
    <Card n={n} name={name} dose={dose} extra={extra}>
      {!r ? <span className="muted small">Chargement…</span>
        : m && (video || m.img?.length) ? <Media video={video} img={m.img} alt={m.name} />
        : (m?.how?.length || how?.length) ? <ol className="small sb-how">{(m?.how?.length ? m.how : how!).slice(0, 3).map((h) => <li key={h}>{h}</li>)}</ol>
        : <span className="muted small">Pas encore de visuel.</span>}
    </Card>
  )
}

// mobilité sans vidéo : fiche de la bibliothèque qui porte les 2 images
const MOB_IMG: Record<string, string> = { 'knee-to-chest': 'One_Knee_To_Chest', 'supine-figure-4': 'Lying_Glute', 'childs-pose': 'Childs_Pose', 'glute-bridge': 'Butt_Lift_Bridge' }

function MobCard({ config, m, dose }: { config: RepoConfig; m: MobMove; dose: string }) {
  // pas de vidéo : on reprend les images de la bibliothèque
  const own = m.img?.length ? m.img : null
  const r = useLibMove(config, m.yt || own ? null : MOB_IMG[m.id], m.yt || own ? null : m.garmin)
  return (
    <Card name={m.name} dose={dose} extra={m.sides ? 'Des deux côtés' : undefined}>
      {m.yt ? <DemoVideo url={`https://youtu.be/${m.yt}`} /> : own ? <Media img={own} alt={m.name} /> : r?.mv?.img?.length ? <Media img={r.mv.img} alt={m.name} /> : <ol className="small sb-how">{m.how.slice(0, 3).map((h) => <li key={h}>{h}</li>)}</ol>}
    </Card>
  )
}

function MobPart({ config, title, color, protocol, minutes, exclude }: { config: RepoConfig; title: string; color: string; protocol: string; minutes: number; exclude?: Set<string> }) {
  const p = PROTOCOLS.find((x) => x.id === protocol)
  if (!p) return null
  const rows: { id: string; sides: boolean; sec: number }[] = []
  for (const s of fitToDuration(p.steps, minutes, exclude)) {
    const last = rows[rows.length - 1]
    if (last && last.id === s.move.id && s.side === 'D') last.sides = true
    else rows.push({ id: s.move.id, sides: false, sec: s.seconds })
  }
  return (
    <Part title={`${title} · ${minutes}'`} color={color} right={p.title}>
      {rows.map((r, i) => MOVES[r.id] && <MobCard key={i} config={config} m={MOVES[r.id]} dose={r.sides ? `2 × ${r.sec} s` : `${r.sec} s`} />)}
    </Part>
  )
}

/** Vue d'ensemble d'une séance du plan, tout déplié, pour l'avoir sous les yeux pendant l'entraînement. */
export function SessionBoard({ config, t, mobilityOverride }: { config: RepoConfig; t: SessionT; mobilityOverride?: boolean }) {
  const w = t.wod ? ({ id: 'x', name: t.title, format: 'fortime', moves: [], ...t.wod } as Wod) : null
  const est = w ? estimate(w, 'rx') : null
  const mob = mobilityOverride ? { protocol: 'cl-sciatique', minutes: 15 } : t.mob
  const color = KIND_COLOR[t.kind]
  return (
    <div className="sb">
      {mob && <MobPart config={config} title="Séance" color="var(--mobility)" protocol={mob.protocol} minutes={mob.minutes} />}
      {!mobilityOverride && w?.warmup && <><MobPart config={config} title="Échauffement" color="var(--run)" protocol={w.warmup.protocol} minutes={w.warmup.minutes} exclude={mainMoves(w)} /><Break /></>}
      {!mobilityOverride && w && (
        <Part title={`Partie principale · ${formatLine(w)}`} color={color} right={est ? `≈ ${Math.round(est.wodS / 60)}'` : undefined}>
          {roundMoves(w, 'rx').map((r, i) => {
            const m = w.moves[i]
            const amount = r.amount == null ? (w.scheme ? w.scheme.join('-') : 'max') : r.def.unit === 'reps' ? String(r.amount) : `${r.amount} ${UNIT_FR[r.def.unit]}`
            const dose = w.format === 'sets' ? `${m.sets ?? 3} × ${amount}` : amount
            const load = r.load ? fmtKg(r.load) : r.def.load ? null : 'PDC'
            const extra = [load, w.format === 'sets' ? `repos ${mmss(m.rest ?? w.rest ?? 90)}` : null, m.note].filter(Boolean).join(' · ')
            const n = w.format === 'emom' && w.emom !== 'all' ? `${i + 1}'` : String(i + 1)
            return <LibCard key={i} config={config} libId={r.def.lib} garmin={r.def.garmin} n={n} name={r.def.fr} dose={dose} extra={extra || undefined} how={r.def.how ?? MOVES[r.def.mob ?? m.key]?.how} mob={r.def.mob} />
          })}
        </Part>
      )}
      {!mobilityOverride && t.run && (
        <Part title={`Déroulé · FC cible ${t.run.hr[0]}-${t.run.hr[1]}`} color={color}>
          <Card name="Échauffement" dose={mmss(t.run.warm)} extra="Marche puis trot" />
          {t.run.off
            ? <Card name={`${t.run.reps} × course / marche`} dose={mmss(t.run.reps * (t.run.on + t.run.off))} extra={`Course ${mmss(t.run.on)} · marche ${mmss(t.run.off)}`} />
            : <Card name="Course continue" dose={mmss(t.run.on)} extra="En endurance" />}
          <Card name="Retour au calme" dose={mmss(t.run.cool)} extra="Marche" />
        </Part>
      )}
      {!mobilityOverride && w?.cooldown && <><Break /><MobPart config={config} title="Retour au calme" color="var(--mobility)" protocol={w.cooldown.protocol} minutes={w.cooldown.minutes} exclude={coolExclude(w)} /></>}
      {t.detail && w?.format !== 'sets' && <p className="muted small">{t.detail}</p>}
    </div>
  )
}
