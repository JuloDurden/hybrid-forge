import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'

/** Petits graphiques SVG maison : un axe, marques fines, grille discrète, info-bulle au survol. */



/** Largeur réelle du conteneur : le texte des axes garde la même taille quelle que soit la largeur. */
function useWidth() {
  const ref = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(640)
  useEffect(() => {
    if (!ref.current) return
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, Math.round(e.contentRect.width))))
    ro.observe(ref.current)
    return () => ro.disconnect()
  }, [])
  return [ref, w] as const
}
const PAD = { l: 40, r: 12, t: 12, b: 26 }

function niceTicks(min: number, max: number, n = 4) {
  if (min === max) { min -= 1; max += 1 }
  const raw = (max - min) / n
  const p = Math.pow(10, Math.floor(Math.log10(raw)))
  const step = [1, 2, 2.5, 5, 10].map((k) => k * p).find((s) => s >= raw) ?? raw
  const lo = Math.floor(min / step) * step
  const hi = Math.ceil(max / step) * step
  const out: number[] = []
  for (let v = lo; v <= hi + step / 2; v += step) out.push(Math.round(v * 1000) / 1000)
  return out
}
const fmtTick = (v: number) => (Math.abs(v) >= 1000 ? `${Math.round(v / 100) / 10}k` : String(v).replace('.', ','))

function Tooltip({ x, y, w, children }: { x: number; y: number; w: number; children: ReactNode }) {
  return <div className="chart-tip" style={{ left: Math.min(Math.max(x, 90), w - 90), top: y }}>{children}</div>
}

export interface Pt { x: string; y: number | null }
export interface Series { name: string; color: string; pts: Pt[]; dots?: boolean; dashed?: boolean }

export function LineChart({ series, height = 200, unit = '', band, fmt = (v: number) => fmtTick(v), xLabel = (x: string) => x, yMin }: {
  series: Series[]; height?: number; unit?: string; band?: { x: string; lo: number | null; hi: number | null }[]
  fmt?: (v: number) => string; xLabel?: (x: string) => string; yMin?: number
}) {
  const ref = useRef<SVGSVGElement>(null)
  const [box, width] = useWidth()
  const W = width
  const [hover, setHover] = useState<number | null>(null)
  const xs = useMemo(() => [...new Set(series.flatMap((s) => s.pts.map((p) => p.x)))].sort(), [series])
  const vals = series.flatMap((s) => s.pts.map((p) => p.y)).concat(band?.flatMap((b) => [b.lo, b.hi]) ?? []).filter((v): v is number => v != null)
  if (!xs.length || !vals.length) return <div ref={box} className="chart-empty muted small">Pas encore de données.</div>
  const ticks = niceTicks(yMin ?? Math.min(...vals), Math.max(...vals))
  const y0 = ticks[0], y1 = ticks[ticks.length - 1]
  const H = height
  const X = (i: number) => PAD.l + (xs.length === 1 ? (W - PAD.l - PAD.r) / 2 : (i / (xs.length - 1)) * (W - PAD.l - PAD.r))
  const Y = (v: number) => PAD.t + (1 - (v - y0) / (y1 - y0 || 1)) * (H - PAD.t - PAD.b)
  const xi = new Map(xs.map((x, i) => [x, i]))
  const path = (pts: Pt[]) => {
    let d = '', pen = false
    for (const p of pts) {
      if (p.y == null) { pen = false; continue }
      d += `${pen ? 'L' : 'M'}${X(xi.get(p.x)!).toFixed(1)},${Y(p.y).toFixed(1)}`
      pen = true
    }
    return d
  }
  const bandPath = band && (() => {
    const b = band.filter((p) => p.lo != null && p.hi != null)
    if (b.length < 2) return ''
    return 'M' + b.map((p) => `${X(xi.get(p.x)!)},${Y(p.hi!)}`).join('L') + 'L' + [...b].reverse().map((p) => `${X(xi.get(p.x)!)},${Y(p.lo!)}`).join('L') + 'Z'
  })()
  const labelEvery = Math.max(1, Math.ceil(xs.length / 7))
  const onMove = (e: React.MouseEvent) => {
    const r = ref.current!.getBoundingClientRect()
    const px = ((e.clientX - r.left) / r.width) * W
    let best = 0, bd = Infinity
    xs.forEach((_, i) => { const d = Math.abs(X(i) - px); if (d < bd) { bd = d; best = i } })
    setHover(best)
  }
  return (
    <div className="chart" ref={box}>
      {series.length > 1 && <div className="chart-legend">{series.map((s) => <span key={s.name}><i style={{ background: s.color }} />{s.name}</span>)}</div>}
      <div style={{ position: 'relative' }}>
        <svg ref={ref} viewBox={`0 0 ${W} ${H}`} width="100%" onMouseMove={onMove} onMouseLeave={() => setHover(null)} role="img">
          {ticks.map((t) => <g key={t}><line x1={PAD.l} x2={W - PAD.r} y1={Y(t)} y2={Y(t)} className="chart-grid" /><text x={PAD.l - 6} y={Y(t) + 4} className="chart-axis" textAnchor="end">{fmtTick(t)}</text></g>)}
          {xs.map((x, i) => (i % labelEvery === 0 ? <text key={x} x={X(i)} y={H - 6} className="chart-axis" textAnchor="middle">{xLabel(x)}</text> : null))}
          {bandPath && <path d={bandPath} fill="currentColor" className="chart-band" />}
          {series.map((s) => <path key={s.name} d={path(s.pts)} fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" strokeDasharray={s.dashed ? '5 4' : undefined} />)}
          {series.filter((s) => s.dots).map((s) => s.pts.filter((p) => p.y != null).map((p) => <circle key={s.name + p.x} cx={X(xi.get(p.x)!)} cy={Y(p.y!)} r={3.5} fill={s.color} stroke="var(--surface)" strokeWidth={2} />))}
          {hover != null && <line x1={X(hover)} x2={X(hover)} y1={PAD.t} y2={H - PAD.b} className="chart-cross" />}
          {hover != null && series.map((s) => { const p = s.pts.find((q) => q.x === xs[hover]); return p?.y != null ? <circle key={s.name} cx={X(hover)} cy={Y(p.y)} r={4.5} fill={s.color} stroke="var(--surface)" strokeWidth={2} /> : null })}
        </svg>
        {hover != null && (
          <Tooltip x={X(hover)} y={8} w={W}>
            <b>{xLabel(xs[hover])}</b>
            {series.map((s) => { const p = s.pts.find((q) => q.x === xs[hover]); return p?.y != null ? <span key={s.name}><i style={{ background: s.color }} />{s.name} : {fmt(p.y)}{unit}</span> : null })}
            {band && (() => { const b = band.find((q) => q.x === xs[hover]); return b?.lo != null ? <span className="muted">normale {fmt(b.lo)} à {fmt(b.hi!)}{unit}</span> : null })()}
          </Tooltip>
        )}
      </div>
    </div>
  )
}

export interface Stack { name: string; color: string }
export function StackedBars({ rows, stacks, height = 220, unit = '', fmt = (v: number) => fmtTick(v), xLabel = (x: string) => x }: {
  rows: { x: string; v: Record<string, number> }[]; stacks: Stack[]; height?: number; unit?: string; fmt?: (v: number) => string; xLabel?: (x: string) => string
}) {
  const [box, width] = useWidth()
  const W = width
  const [hover, setHover] = useState<number | null>(null)
  if (!rows.length) return <div ref={box} className="chart-empty muted small">Pas encore de données.</div>
  const totals = rows.map((r) => stacks.reduce((t, s) => t + (r.v[s.name] ?? 0), 0))
  const ticks = niceTicks(0, Math.max(1, ...totals))
  const y1 = ticks[ticks.length - 1]
  const H = height
  const bw = (W - PAD.l - PAD.r) / rows.length
  const Y = (v: number) => PAD.t + (1 - v / y1) * (H - PAD.t - PAD.b)
  const labelEvery = Math.max(1, Math.ceil(rows.length / 8))
  return (
    <div className="chart" ref={box}>
      {stacks.length > 1 && <div className="chart-legend">{stacks.map((s) => <span key={s.name}><i style={{ background: s.color }} />{s.name}</span>)}</div>}
      <div style={{ position: 'relative' }}>
        <svg viewBox={`0 0 ${W} ${H}`} width="100%" onMouseLeave={() => setHover(null)} role="img">
          {ticks.map((t) => <g key={t}><line x1={PAD.l} x2={W - PAD.r} y1={Y(t)} y2={Y(t)} className="chart-grid" /><text x={PAD.l - 6} y={Y(t) + 4} className="chart-axis" textAnchor="end">{fmtTick(t)}</text></g>)}
          {rows.map((r, i) => {
            let acc = 0
            const x = PAD.l + i * bw + bw * 0.18
            const w = bw * 0.64
            const segs = stacks.map((s) => ({ s, v: r.v[s.name] ?? 0 })).filter((q) => q.v > 0)
            return (
              <g key={r.x} onMouseEnter={() => setHover(i)}>
                <rect x={PAD.l + i * bw} y={PAD.t} width={bw} height={H - PAD.t - PAD.b} fill="transparent" />
                {segs.map((q, k) => {
                  const yTop = Y(acc + q.v), yBot = Y(acc)
                  acc += q.v
                  const top = k === segs.length - 1
                  const h = Math.max(0, yBot - yTop - (k > 0 ? 2 : 0))
                  return <rect key={q.s.name} x={x} y={yTop} width={w} height={h} rx={top ? Math.min(4, w / 2) : 0} fill={q.s.color} opacity={hover == null || hover === i ? 1 : 0.55} />
                })}
                {i % labelEvery === 0 && <text x={x + w / 2} y={H - 6} className="chart-axis" textAnchor="middle">{xLabel(r.x)}</text>}
              </g>
            )
          })}
        </svg>
        {hover != null && (
          <Tooltip x={PAD.l + (hover + 0.5) * bw} y={8} w={W}>
            <b>{xLabel(rows[hover].x)} · {fmt(totals[hover])}{unit}</b>
            {stacks.filter((s) => rows[hover].v[s.name]).map((s) => <span key={s.name}><i style={{ background: s.color }} />{s.name} : {fmt(rows[hover].v[s.name])}{unit}</span>)}
          </Tooltip>
        )}
      </div>
    </div>
  )
}
