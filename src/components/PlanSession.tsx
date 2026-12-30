import { Fragment, useState } from 'react'
import type { RepoConfig } from '../lib/github'
import { fitToDuration, MOVES, PROTOCOLS } from '../lib/mobility'
import { LibMoveInfo, MobMoveInfo } from './MoveInfo'
import { KIND_COLOR, type SessionT } from '../lib/plans'
import { estimate, fmtKg, formatLine, coolExclude, mainMoves, roundMoves, UNIT_FR, type Wod } from '../lib/wod'

const KIND_FR: Record<SessionT['kind'], string> = { run: 'Course', long: 'Sortie longue', strength: 'Muscu', pull: 'Tractions', mobility: 'Mobilité', wod: 'WOD', rehab: 'Rééducation' }
const mmss = (s: number) => (s >= 60 ? `${Math.floor(s / 60)}'${s % 60 ? String(s % 60).padStart(2, '0') : ''}` : `${s} s`)

function MobBlock({ title, color, protocol, minutes, exclude }: { title: string; color: string; protocol: string; minutes: number; exclude?: Set<string> }) {
  const [open, setOpen] = useState<number | null>(null)
  const p = PROTOCOLS.find((x) => x.id === protocol)
  if (!p) return null
  const steps = fitToDuration(p.steps, minutes, exclude)
  // regroupe gauche / droite sur une ligne
  const rows: { id: string; name: string; sides: boolean; sec: number }[] = []
  for (const s of steps) {
    const last = rows[rows.length - 1]
    if (last && last.name === s.move.name && s.side === 'D') last.sides = true
    else rows.push({ id: s.move.id, name: s.move.name, sides: false, sec: s.seconds })
  }
  return (
    <div className="ps-block">
      <div className="between"><span className="overline" style={{ color }}>{title} · {minutes}'</span><span className="muted small">{p.title}</span></div>
      <table className="ps-table">
        <tbody>{rows.map((r, i) => (
          <Fragment key={i}>
            <tr className="ps-row" onClick={() => setOpen(open === i ? null : i)}><td><span className="ps-link">{r.name}</span></td><td className="r">{r.sides ? `2 × ${r.sec} s` : `${r.sec} s`}</td></tr>
            {open === i && MOVES[r.id] && <tr><td colSpan={2}><MobMoveInfo m={MOVES[r.id]} /></td></tr>}
          </Fragment>
        ))}</tbody>
      </table>
    </div>
  )
}

export function PlanSessionDetail({ config, t, min, note, mobilityOverride }: { config: RepoConfig; t: SessionT; min?: number; note?: string; mobilityOverride?: boolean }) {
  const [open, setOpen] = useState<number | null>(null)
  const w = t.wod ? ({ id: 'x', name: t.title, format: 'fortime', moves: [], ...t.wod } as Wod) : null
  const est = w ? estimate(w, 'rx') : null
  const mob = mobilityOverride ? { protocol: 'cl-sciatique', minutes: 15 } : t.mob
  return (
    <div className="ps">
      <span className="muted small">Clique sur un mouvement pour voir sa fiche.</span>
      <span className="overline" style={{ color: KIND_COLOR[t.kind] }}>{KIND_FR[t.kind]}{t.key ? ' · séance clé' : ''} · {min ?? t.min}' au total</span>
      <h2 style={{ margin: 0 }}>{mobilityOverride ? 'Mobilité sciatique' : t.title}</h2>
      {mobilityOverride && <span className="small" style={{ color: 'var(--warn)' }}>Remplace « {t.title} » (ajustement accepté).</span>}
      {note && <span className="small" style={{ color: 'var(--warn)' }}>{note}</span>}

      {mob && <MobBlock title="Séance" color="var(--mobility)" protocol={mob.protocol} minutes={mob.minutes} />}

      {!mobilityOverride && w?.warmup && <MobBlock title="Échauffement" color="var(--run)" protocol={w.warmup.protocol} minutes={w.warmup.minutes} exclude={mainMoves(w)} />}

      {!mobilityOverride && w && (
        <div className="ps-block ps-main">
          <div className="between"><span className="overline" style={{ color: KIND_COLOR[t.kind] }}>Partie principale · {formatLine(w)}</span>{est && <span className="muted small">≈ {Math.round(est.wodS / 60)}'</span>}</div>
          <table className="ps-table">
            <thead><tr><th>{w.format === 'emom' && w.emom !== 'all' ? 'Min.' : '#'}</th><th>Mouvement</th><th className="r">{w.format === 'sets' ? 'Séries × reps' : 'Reps'}</th><th className="r">Charge</th>{w.format === 'sets' && <th className="r">Repos</th>}</tr></thead>
            <tbody>
              {roundMoves(w, 'rx').map((r, i) => {
                const m = w.moves[i]
                const amount = r.amount == null ? (w.scheme ? w.scheme.join('-') : 'max') : r.def.unit === 'reps' ? String(r.amount) : `${r.amount} ${UNIT_FR[r.def.unit]}`
                return (
                  <Fragment key={i}>
                  <tr className="ps-row" onClick={() => setOpen(open === i ? null : i)}>
                    <td className="muted">{w.format === 'emom' && w.emom !== 'all' ? `${i + 1}'` : i + 1}</td>
                    <td><span className="ps-link">{r.def.fr}</span></td>
                    <td className="r"><b>{w.format === 'sets' ? `${m.sets ?? 3} × ${amount}` : amount}</b></td>
                    <td className="r">{r.load ? fmtKg(r.load) : r.def.load ? '–' : 'PDC'}</td>
                    {w.format === 'sets' && <td className="r muted">{mmss(m.rest ?? w.rest ?? 90)}</td>}
                  </tr>
                  {open === i && <tr><td colSpan={5}><LibMoveInfo config={config} libId={r.def.lib} garmin={r.def.garmin} fallback={r.def.fr} mob={r.def.mob} how={r.def.how} /></td></tr>}
                  </Fragment>
                )
              })}
            </tbody>
          </table>
          {t.detail && w.format !== 'sets' && <span className="muted small">{t.detail}</span>}
        </div>
      )}

      {!mobilityOverride && t.run && (
        <div className="ps-block ps-main">
          <span className="overline" style={{ color: KIND_COLOR[t.kind] }}>Déroulé · FC cible {t.run.hr[0]}-{t.run.hr[1]}</span>
          <table className="ps-table">
            <tbody>
              <tr><td>Échauffement (marche puis trot)</td><td className="r">{mmss(t.run.warm)}</td></tr>
              {t.run.off
                ? <tr><td><b>{t.run.reps} ×</b> course {mmss(t.run.on)} / marche {mmss(t.run.off)}</td><td className="r">{mmss(t.run.reps * (t.run.on + t.run.off))}</td></tr>
                : <tr><td><b>Course continue</b> en endurance</td><td className="r">{mmss(t.run.on)}</td></tr>}
              <tr><td>Retour au calme (marche)</td><td className="r">{mmss(t.run.cool)}</td></tr>
            </tbody>
          </table>
        </div>
      )}

      {!mobilityOverride && w?.cooldown && <MobBlock title="Retour au calme" color="var(--mobility)" protocol={w.cooldown.protocol} minutes={w.cooldown.minutes} exclude={coolExclude(w)} />}
    </div>
  )
}
