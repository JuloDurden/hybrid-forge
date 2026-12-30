import type { CSSProperties } from 'react'
import { DISC, type DiscSet, type Loaded } from '../lib/loads'

/** La charge dessinée : barre et disques, haltère et petit disque tenu en main, kettlebell. Couleurs de Réglages > Matériel. */
const fr = (x: number) => String(Math.round(x * 100) / 100).replace('.', ',')
const lum = (h: string) => { const n = parseInt(h.slice(1), 16); return (0.3 * (n >> 16) + 0.59 * ((n >> 8) & 255) + 0.11 * (n & 255)) / 255 }
const GREY = '#6A6A74'
/** Un disque noir se perdrait dans le thème sombre : gris, avec la couleur de son marquage. */
const look = (s: DiscSet) => (lum(s.b) < 0.2 ? { c: GREY, t: lum(s.t) < 0.2 ? null : s.t } : { c: s.b, t: null })
const ink = (c: string) => (lum(c) > 0.6 ? '#141416' : '#fff')
const EDGE = { stroke: 'rgba(0,0,0,.22)', strokeWidth: 1 }
const Num = ({ x, y, s, c, children }: { x: number; y: number; s: number; c?: string; children: string }) => <text x={x} y={y} textAnchor="middle" fontSize={s} fontWeight={600} style={{ fill: c ?? 'var(--muted)' }}>{children}</text>

function Bar({ add, short }: { add: DiscSet[]; short: boolean }) {
  const th = (s: DiscSet) => 5 + DISC[s.kg][1] * 130, full = add.reduce((t, s) => t + th(s) + 1.5, 0)
  const room = short ? 40 : 56, z = Math.min(1, room / Math.max(1, full)), W = short ? 160 : 196, out = []
  for (const q of [1, -1]) {
    let x = W / 2 + q * 40
    out.push(<rect key={`c${q}`} x={W / 2 + q * 36 - 2.5} y={19.5} width={5} height={13} rx={1.5} style={{ fill: 'var(--load-2)' }} />)
    add.forEach((s, i) => {
      const w = th(s) * z, h = (Math.max(0.13, s.d) / 0.45) * 46, a = q > 0 ? x : x - w, l = look(s)
      out.push(<g key={`${q}${i}`}><rect x={a} y={26 - h / 2} width={w} height={h} rx={Math.min(3, w / 2)} fill={l.c} {...EDGE} />{l.t && <rect x={a + w / 2 - 1.5} y={30 - h / 2} width={3} height={Math.max(2, h - 8)} rx={1.5} fill={l.t} />}</g>)
      x += q * (w + 1.5 * z)
    })
  }
  return { W, H: 70, el: <><rect x={0} y={23.5} width={W} height={5} rx={2.5} style={{ fill: 'var(--load-1)' }} />{out}<Num x={W / 2} y={66} s={13}>{add.length ? add.map((s) => fr(s.kg)).join(' + ') : 'à vide'}</Num></> }
}
function Dumb({ kg, c, add, cuff }: { kg: number; c: string; add?: DiscSet; cuff?: number }) {
  const hh = 22 + kg * 0.55, hw = 25 + kg * 0.12, gr = 22, w0 = 2 * hw + gr, b = 5, r = add ? Math.max(12, (add.d / 0.45) * 32) : 0, l = add && look(add), x = w0 + 20 + r, w1 = add ? x + r + 1 : w0, cx = w1 + 20
  const hex = (o: number) => `M${o + b} ${26 - hh / 2}H${o + hw - b}L${o + hw} ${26 - hh / 2 + b}V${26 + hh / 2 - b}L${o + hw - b} ${26 + hh / 2}H${o + b}L${o} ${26 + hh / 2 - b}V${26 - hh / 2 + b}Z`
  return { W: cuff ? cx + 31 : w1, H: 52, el: <>
    <rect x={hw - 2} y={22.5} width={gr + 4} height={7} rx={2} style={{ fill: 'var(--load-1)' }} />
    {[0, hw + gr].map((o) => <g key={o}><path d={hex(o)} fill={c} {...EDGE} /><Num x={o + hw / 2} y={30.2} s={fr(kg).length > 3 ? 11.5 : 13} c={ink(c)}>{fr(kg)}</Num></g>)}
    {add && l && <><path d={`M${w0 + 10} 21v10M${w0 + 5} 26h10`} strokeWidth={2} strokeLinecap="round" style={{ stroke: 'var(--muted)' }} /><circle cx={x} cy={26} r={r} fill={l.c} {...EDGE} /><Num x={x} y={30} s={fr(add.kg).length > 3 ? 10.5 : 12.5} c={ink(l.c)}>{fr(add.kg)}</Num></>}
    {!!cuff && <><path d={`M${w1 + 10} 21v10M${w1 + 5} 26h10`} strokeWidth={2} strokeLinecap="round" style={{ stroke: 'var(--muted)' }} /><rect x={cx} y={13} width={30} height={26} rx={8} fill={GREY} {...EDGE} /><path d={`M${cx + 10} 13.5v25M${cx + 20} 13.5v25`} stroke="rgba(0,0,0,.28)" strokeWidth={1.4} /><rect x={cx + 7} y={18} width={16} height={16} rx={5} fill="#E2541B" /><Num x={cx + 15} y={30.4} s={12.5} c="#fff">{fr(cuff)}</Num></>}
  </> }
}
function Kettle({ kg, c, n }: { kg: number; c: string; n: number }) {
  const w = 26 + kg * 0.5, r = w / 2, g = w + 8
  return { W: n * g - 8, H: 52, el: Array.from({ length: n }, (_, i) => { const x = i * g, t = 52 - 2 * r; return <g key={i}><path d={`M${x + r * 0.45} ${t + 4}C${x + r * 0.1} ${t - 11} ${x + r * 1.9} ${t - 11} ${x + r * 1.55} ${t + 4}`} fill="none" stroke={c} strokeWidth={5} /><circle cx={x + r} cy={51 - r} r={r - 0.5} fill={c} {...EDGE} /><Num x={x + r} y={55.4 - r} s={12.5} c={ink(c)}>{fr(kg)}</Num></g> }) }
}
export function LoadPic({ l, s = 1, label }: { l: Loaded; s?: number; label: string }) {
  const grey = (c?: string) => (!c || lum(c) < 0.2 ? GREY : c)
  if (l.kind === 'pulley') return <span className="ld-tx">{l.text}</span>
  const d = l.kind === 'db' ? Dumb({ kg: l.base, c: grey(l.color), add: l.add[0], cuff: l.cuff }) : l.kind === 'kb' ? Kettle({ kg: l.base, c: grey(l.color), n: l.two ? 2 : 1 }) : Bar({ add: l.add, short: l.kind === 'ez' })
  return <svg className="ld" viewBox={`0 0 ${d.W} ${d.H}`} style={{ '--w': `${d.W * s}px` } as CSSProperties} role="img" aria-label={label}>{d.el}</svg>
}
