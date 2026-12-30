import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { isoDay, type AppData } from './data'
import { triggerSync, type RepoConfig } from './github'
import { boboAdjust, feelOf } from './bobos'
import { addFeel, loadFeel, loadSets, planFeelKey, saveFeel, type Feel, type SetRow } from './sessions'
import { withPain, calendars, EMPTY, loadState, proposals, publishSchedule, saveState, scheduleOf, type Adjust, type Instance, type PlanState } from './plans'

/** État du plan partagé par l'accueil, l'écran Plan et la séance du jour : lecture, écriture, envoi à la montre. */
export function usePlan(config: RepoConfig, data: AppData) {
  const [st, setSt] = useState<PlanState>(EMPTY)
  const [loaded, setLoaded] = useState(false)
  const [msg, setMsg] = useState<{ t: string; err?: boolean } | null>(null)
  const sha = useRef<string | null>(null)
  const [feel, setFeel] = useState<Record<string, Feel>>({})
  const [setsOf, setSetsOf] = useState<Record<string, SetRow[]>>({})
  const today = isoDay(new Date())

  useEffect(() => { loadState(config).then((r) => { setSt({ ...EMPTY, ...r.data }); sha.current = r.sha; setLoaded(true) }).catch((e) => { setMsg({ t: (e as Error).message, err: true }); setLoaded(true) }) }, [config])
  useEffect(() => { loadFeel(config).then((r) => setFeel(r.data)).catch(() => {}) }, [config])

  const flash = useCallback((t: string, err = false) => { setMsg({ t, err }); window.setTimeout(() => setMsg(null), 5000) }, [])
  const persist = useCallback(async (next: PlanState, m: string, ok?: string) => {
    const prev = st
    setSt(next)
    try { sha.current = await saveState(config, next, sha.current, m); if (ok) flash(ok) } catch (e) { setSt(prev); flash((e as Error).message, true) }
  }, [config, st, flash])

  // douleur notée sur les séances : prise en compte au jour de la séance
  const view = useMemo(() => {
    return withPain(st, data, feel)
  }, [st, feel, data])
  const { plan, rplan, cal, rcal } = useMemo(() => calendars(view, data), [view, data])

  // séries réelles des séances faites
  useEffect(() => {
    const ids = (cal?.weeks ?? []).flatMap((w) => w.inst).filter((x) => x.activity && x.t.wod).map((x) => String(x.activity!.id)).filter((id) => !(id in setsOf))
    if (!ids.length) return
    Promise.all(ids.map((id) => loadSets(config, id).then((r) => [id, r] as const).catch(() => [id, [] as SetRow[]] as const))).then((r) => setSetsOf((o) => ({ ...o, ...Object.fromEntries(r) })))
  }, [cal, config]) // eslint-disable-line react-hooks/exhaustive-deps
  const props = useMemo(() => {
    if (!plan || !cal || st.active?.paused) return []
    const b = cal.finished ? null : boboAdjust(view, cal.weeks.flatMap((w) => w.inst), feel, cal.today, setsOf), rest = proposals(plan, view, cal, data, setsOf)
    // dos ou jambe à 4 et plus : la mobilité remplace déjà la séance
    return b && !rest.some((x) => x.id.startsWith('pain-')) ? [b, ...rest] : rest
  }, [plan, cal, st, view, data, setsOf, feel])

  // calendrier publié pour la montre : suit le plan et ses ajustements
  const sched = useMemo(() => (loaded ? scheduleOf(st, cal, rcal) : null), [loaded, st, cal, rcal])
  useEffect(() => {
    if (!sched || (!st.active && !st.rehab && !sched.jobs.length && !st.history.length)) return
    publishSchedule(config, sched).catch((e) => flash((e as Error).message, true))
  }, [sched, config]) // eslint-disable-line react-hooks/exhaustive-deps

  const decide = (a: Adjust, ok: boolean) => {
    const base = ok ? a.apply(st) : st
    return persist({ ...base, decisions: { ...base.decisions, [a.id]: ok ? 'accepted' : 'refused' } }, `plan: ajustement ${ok ? 'accepté' : 'refusé'} (${a.id})`, ok ? 'Ajustement appliqué, la montre suit.' : 'Ajustement ignoré.')
  }
  const moveSession = async (x: Instance, date: string) => {
    const next = x.rehab
      ? { ...st, rehabOverrides: { ...(st.rehabOverrides ?? {}), [x.id]: { ...(st.rehabOverrides ?? {})[x.id], date } } }
      : { ...st, overrides: { ...st.overrides, [x.id]: { ...st.overrides[x.id], date } } }
    await persist(next, `plan: ${x.t.title} déplacée au ${date}`, `« ${x.t.title} » déplacée. La 965 sera mise à jour d'ici quelques minutes.`)
    window.setTimeout(() => { triggerSync(config).catch(() => {}) }, 4000)
  }
  /** Bilan d'une séance du plan, rattaché à l'activité Garmin si elle est arrivée. */
  const rate = async (x: Instance, f: Feel) => { setFeel(await addFeel(config, x.activity ? String(x.activity.id) : planFeelKey(x), f)) }
  const setPain = (day: string, n: number) => persist({ ...st, pain: { ...st.pain, [day]: n } }, `douleur ${day}: ${n}`)

  const all = useMemo(() => [...(cal?.weeks ?? []), ...(rcal?.weeks ?? [])].flatMap((w) => w.inst).sort((a, b) => a.date.localeCompare(b.date)), [cal, rcal])
  // ressenti noté pendant la séance : rattaché à l'activité Garmin dès qu'elle est arrivée
  const adopted = useRef(false)
  useEffect(() => {
    const hits = (f: Record<string, Feel>) => all.filter((x) => x.activity && f[planFeelKey(x)])
    if (adopted.current || !hits(feel).length) return
    adopted.current = true
    loadFeel(config).then(async (r) => {
      const next = { ...r.data }
      for (const x of hits(r.data)) { const k = planFeelKey(x), a = String(x.activity!.id); next[a] = { ...next[k], ...next[a] }; delete next[k] }
      await saveFeel(config, next, r.sha, 'ressenti rattaché à la séance')
      setFeel(next)
    }).catch(() => { adopted.current = false })
  }, [all, feel, config])
  return { st, view, loaded, msg, flash, persist, plan, rplan, cal, rcal, props, decide, moveSession, setPain, rate, feel, feelOf: (x: Instance) => feelOf(x, feel), setsOf, all, today }
}
export type PlanCtx = ReturnType<typeof usePlan>
