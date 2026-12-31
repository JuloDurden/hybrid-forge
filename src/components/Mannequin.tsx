import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { demoFor } from '../lib/ladder'
import { cls } from './stage'
import { useSize } from './ui'

const MK = 'https://previews.movekit.com/exercises/'
/** Démo 3D MoveKit cadrée sur le corps, fondue dans la carte : posée en bas au centre de son bloc.
 *  play : tourne en boucle. Sinon elle joue jusqu'à la position qui montre le mieux le mouvement, et s'y arrête. */
export function Mannequin({ k, play, hot, className, style, children }: { k: string; play?: boolean; hot?: boolean; className?: string; style?: CSSProperties; children?: (b: { w: number; h: number }) => React.ReactNode }) {
  const d = demoFor(k), [ref, { w, h }] = useSize<HTMLDivElement>(), vid = useRef<HTMLVideoElement>(null), on = useRef(!!play), [seen, setSeen] = useState(false)
  on.current = !!play
  useEffect(() => { const el = ref.current; if (!el) return; const io = new IntersectionObserver(([e]) => setSeen(e.isIntersecting), { rootMargin: '80px' }); io.observe(el); return () => io.disconnect() }, [ref])
  useEffect(() => {
    const v = vid.current
    if (!v || !d) return
    const go = () => { v.play().catch(() => {}) }
    if (!seen) { v.pause(); return }
    if (play || v.currentTime < d.t - 0.1) go()
    const stop = () => { if (!on.current && v.currentTime >= d.t) v.pause() }
    if (!play && d.t < 0.1) { v.pause(); v.currentTime = 0 }
    v.addEventListener('timeupdate', stop)
    return () => v.removeEventListener('timeupdate', stop)
  }, [play, seen, k]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!d) return <div ref={ref} className={cls('mq', className)} style={style} />
  const [x0, y0, x1, y1] = d.b, s = w && h ? Math.min(w / ((x1 - x0) * d.r), h / (y1 - y0)) : 0, W = d.r * s
  const box = { w: (x1 - x0) * W, h: (y1 - y0) * s }
  return (
    <div ref={ref} className={cls('mq', hot && 'hot', className)} style={style}>
      {s > 0 && children?.(box)}
      {s > 0 && <video ref={vid} key={d.s} src={`${MK}${d.s}/video.mp4`} poster={`${MK}${d.s}/poster.webp`} muted loop playsInline preload="metadata" aria-hidden="true" style={{ width: W, height: s, left: w / 2 - ((x0 + x1) / 2) * W, top: h - y1 * s }} />}
    </div>
  )
}
