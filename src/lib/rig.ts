import type { DiscSet, Loaded } from './loads'
import type { Model } from './play'
import type { SceneCfg } from './scene3d'

/** Charges d'une séance, dans l'ordre, et ce qu'il faut changer de l'une à l'autre. */
export interface Rig { id: string; p: number; i: number; name: string; take: Loaded }
export interface Move { k: 'in' | 'out' | 'take' | 'cuff'; disc?: DiscSet }

const fr = (x: number) => String(Math.round(x * 100) / 100).replace('.', ',')
export const isBar = (l: Loaded) => l.kind === 'bar' || l.kind === 'ez'
/** Même charge montée, à l'œil. */
export const sigOf = (l: Loaded) => `${l.kind}|${l.base}|${l.add.map((s) => s.id + s.b + s.t + s.d).join('+')}|${l.cuff ?? 0}|${l.two ? 2 : 1}|${l.color ?? ''}`

export function rigsOf(m: Model): Rig[] {
  const L: Rig[] = []
  m.parts.forEach((q, p) => q.items.forEach((y, i) => { const t = y.it.take, z = L[L.length - 1]; if (t && t.kind !== 'pulley' && !(z && z.name === y.it.name && sigOf(z.take) === sigOf(t))) L.push({ id: `${p}.${i}`, p, i, name: y.it.name, take: t }) }))
  return L
}
/** Ce qui est déjà sur la barre : la dernière charge du même type, même si des haltères sont passés entre-temps. */
export const before = (L: Rig[], at: number) => L.slice(0, at).reverse().find((r) => r.take.kind === L[at].take.kind)?.take ?? null
/** Les gestes à faire, de chaque côté : on enlève par l'extérieur, puis on ajoute. */
export function movesFor(to: Loaded, from: Loaded | null): Move[] {
  if (!isBar(to)) return [{ k: 'take' }, ...to.add.map((disc): Move => ({ k: 'in', disc })), ...(to.cuff ? [{ k: 'cuff' } as Move] : [])]
  const a = from?.add ?? [], b = to.add
  let n = 0
  while (n < a.length && n < b.length && a[n].id === b[n].id) n++
  return [...a.slice(n).reverse().map((disc): Move => ({ k: 'out', disc })), ...b.slice(n).map((disc): Move => ({ k: 'in', disc }))]
}
/** Faut-il toucher au matériel en arrivant à cette charge ? */
export const changes = (L: Rig[], at: number) => at >= 0 && sigOf(L[at].take) !== (at ? sigOf(L[at - 1].take) : '') && movesFor(L[at].take, before(L, at)).length > 0
/** La charge à préparer en arrivant à une étape : au début d'une partie, ou quand le mouvement change. */
export function rigAt(m: Model, L: Rig[], k: number): number {
  const s = m.steps[k]
  if (!s || s.t === 'loop') return -1
  return s.t === 'break' ? L.findIndex((r) => r.p === s.p) : L.findIndex((r) => r.p === s.p && r.i === s.i)
}

export function say(x: Move, l: Loaded): [string, string] {
  if (x.k === 'take') return l.kind === 'kb' ? [`${l.two ? '2 × ' : ''}${fr(l.base)} kg`, l.two ? 'un dans chaque main' : 'kettlebell'] : [`${l.two ? '2 × ' : ''}${fr(l.base)} kg`, l.two ? 'un dans chaque main' : 'un seul haltère']
  if (x.k === 'cuff') return [`${fr(l.cuff!)} kg`, l.two ? 'à chaque poignet' : 'au poignet']
  return [`${fr(x.disc!.kg)} kg`, !isBar(l) ? (l.two ? 'dans chaque main' : 'tenu avec') : x.k === 'out' ? 'à enlever' : 'à ajouter']
}
/** La scène 3D d'une charge, avec les disques déjà en place. */
export function sceneOf(l: Loaded, dark: boolean, o: { on?: DiscSet[]; more?: DiscSet[]; side?: boolean; sel?: string | null; cuff?: boolean; extra?: boolean; pad?: number } = {}): SceneCfg {
  const bar = isBar(l), on = o.on ?? l.add
  return {
    kind: l.kind as SceneCfg['kind'], load: true, two: l.two, dark, side: bar && !!o.side, sel: bar ? o.sel : null, pad: o.pad ?? 1,
    discs: Object.fromEntries([...l.add, ...on, ...(o.more ?? [])].map((s) => [s.id, s])),
    items: bar ? on.map((s) => ({ id: s.id, kg: s.kg, n: 1 })) : [{ id: String(l.base), kg: l.base, n: 1 }],
    add: bar || o.extra === false ? [] : l.add.map((s) => s.id), cuff: o.cuff === false ? undefined : l.cuff, col: l.color ? { [l.base]: l.color } : {},
  }
}
