import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import type { Engine, SceneCfg } from '../lib/scene3d'

/** Une scène 3D attachée à un canvas : chargée à la demande, puis tenue au courant. */
export function useScene(box: RefObject<HTMLDivElement | null>, cv: RefObject<HTMLCanvasElement | null>, cfg: SceneCfg, on: { hover: (k: string | null) => void; pick: (k: string | null) => void; turn: () => void }) {
  const eng = useRef<Engine | null>(null), cur = useRef(cfg), cbs = useRef(on), [state, setState] = useState<'load' | 'ok' | 'ko'>('load')
  useLayoutEffect(() => { cur.current = cfg; cbs.current = on })
  useEffect(() => {
    let dead = false, ro: ResizeObserver | null = null
    const font = document.fonts?.load ? Promise.all([document.fonts.load('700 40px Outfit'), document.fonts.load('600 40px Outfit')]).catch(() => {}) : Promise.resolve()
    Promise.all([import('../lib/scene3d'), font]).then(([m]) => {
      if (dead || !cv.current || !box.current) return
      const e = m.make3D(cv.current, { hover: (k) => cbs.current.hover(k), pick: (k) => cbs.current.pick(k), turn: () => cbs.current.turn() })
      eng.current = e
      const fit = () => { const r = box.current; if (r?.clientWidth && r.clientHeight) e.size(r.clientWidth, r.clientHeight) }
      fit(); e.set(cur.current); ro = new ResizeObserver(fit); ro.observe(box.current)
      if (cur.current.kind === 'room') e.ready.then((ok) => { if (!dead) setState(ok ? 'ok' : 'ko') }); else setState('ok')
    }).catch(() => { if (!dead) setState('ko') })
    return () => { dead = true; ro?.disconnect(); eng.current?.dispose(); eng.current = null }
  }, [box, cv])
  const key = JSON.stringify(cfg)
  useEffect(() => { eng.current?.set(cur.current) }, [key])
  return [eng, state] as const
}
