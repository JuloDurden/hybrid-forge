import { useState } from 'react'
import type { RepoConfig } from '../lib/github'
import { answerTip, type QuickTip, type QuickWeek as QW, type RepsFile } from '../lib/reps'
import { cls } from './stage'

const L = ['L', 'M', 'M', 'J', 'V', 'S', 'D']
const pl = (n: number) => (n > 1 ? 's' : '')
/** La semaine de Quickies, mouvement par mouvement : barres face à l'objectif, et le solde. */
export function QuickWeekView({ list }: { list: QW[] }) {
  return (
    <div className="qw">
      {list.map((w) => { const b = w.done - w.due; return (
        <div key={w.k} className="qw-r">
          <div className="qw-t"><b>{w.label}</b><small>{w.target} par jour</small></div>
          <div className="qw-b">{w.days.map((x, i) => {
            const base = Math.min(1, x.n / x.t) * 46, more = x.state === 'off' ? 0 : Math.min(18, Math.max(0, x.n / x.t - 1) * 46)
            if (x.state === 'off' && !x.n) return null
            return <div key={x.d} title={`${L[i]} : ${x.n} sur ${x.t}`}><span>{more > 0 && <i className="up" style={{ height: Math.max(4, more) }} />}{x.n > 0 ? <i className={cls(x.state === 'short' ? 'lo' : x.state === 'live' ? 'nw' : 'ok')} style={{ height: Math.max(4, base) }} /> : <i className={cls('em', x.state === 'short' && 'ms')} />}</span><small>{L[i]}</small></div>
          })}</div>
          <div className="qw-s"><b className={cls(b > 0 && 'p', b < 0 && 'm')}>{b > 0 ? '+' : b < 0 ? '−' : ''}{Math.abs(b)}</b><small>{w.done} pour {w.due}</small></div>
        </div>) })}
      <div className="qw-l"><span><i className="ok" />Objectif tenu</span><span><i className="lo" />En dessous</span><span><i className="up" />En plus</span></div>
    </div>
  )
}
/** Suggestions de fin de semaine : à accepter ou refuser. */
export function QuickTips({ list, config, today, onDone }: { list: QuickTip[]; config: RepoConfig; today: string; onDone: (f: RepsFile) => void }) {
  const [busy, setBusy] = useState(''), [err, setErr] = useState('')
  const go = (t: QuickTip, yes: boolean) => { setBusy(t.k); setErr(''); answerTip(config, t, yes, today).then(onDone).catch((e: Error) => setErr(e.message)).finally(() => setBusy('')) }
  return <>{list.map((t) => (
    <div key={t.k} className="qw-g">
      <b>{t.label}<em>{t.to === t.from ? `on garde ${t.from}` : `${t.from} → ${t.to}`}</em></b>
      <p>{t.done} reps pour {t.due} demandées{t.short ? `, ${t.short} jour${pl(t.short)} en dessous` : ''}.{t.held ? ' Tu as noté une douleur de 3 ou plus : on ne monte pas cette semaine.' : t.to === t.from ? ' L’objectif est au bon niveau.' : ''}</p>
      {t.to !== t.from && <div><button className="hf-btn or" disabled={!!busy} onClick={() => go(t, true)}>{busy === t.k ? 'Un instant…' : `Passer à ${t.to}`}</button><button className="hf-btn" disabled={!!busy} onClick={() => go(t, false)}>Garder {t.from}</button></div>}
    </div>))}{err && <span className="small" style={{ color: '#F87171' }}>{err}</span>}</>
}
