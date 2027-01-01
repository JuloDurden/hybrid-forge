/** Poids possédés, et charges qu'on peut vraiment monter avec : barre, barre EZ, haltères (avec petits disques tenus en main), kettlebells. */

/** Un jeu de disques identiques : deux jeux de 5 kg peuvent avoir une couleur et un diamètre différents. */
export interface DiscSet { id: string; kg: number; n: number; b: string; t: string; d: number }
export interface Piece { n: number; c?: string }
export interface Inv { discs: DiscSet[]; db: Record<string, Piece>; kb: Record<string, Piece>; bar: number; ez: number; med: number; cuff?: number } // cuff : bracelet lesté, kg par poignet
export type LoadKind = 'bar' | 'ez' | 'db' | 'kb'

/** Taille d'origine d'un disque : diamètre et épaisseur en mètres. */
export const DISC: Record<string, [number, number]> = { 25: [0.45, 0.074], 20: [0.45, 0.062], 15: [0.45, 0.05], 10: [0.45, 0.036], 7.5: [0.32, 0.034], 5: [0.27, 0.03], 3: [0.225, 0.026], 2.5: [0.205, 0.024], 2: [0.19, 0.022], 1.5: [0.175, 0.021], 1.25: [0.165, 0.02], 1: [0.155, 0.019], 0.75: [0.14, 0.018], 0.5: [0.125, 0.016], 0.25: [0.105, 0.014] }
export const DISCS = Object.keys(DISC).map(Number).sort((a, b) => b - a)
export const DBS = [0.5, 1, 1.5, 2, 2.5, 3, 4, 5, 6, 7, 7.5, 8, 9, 10, 12, 12.5, 14, 15, 16, 17.5, 18, 20, 22, 22.5, 24, 25, 27.5, 28, 30, 32.5, 35, 40]
export const KBS = [2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 28, 32, 36, 40]
/** Couleurs officielles des disques olympiques. */
export const OLY: Record<string, string> = { 25: '#D7322F', 20: '#2F6BDB', 15: '#F2C230', 10: '#34A853', 5: '#F4F4F2', 2.5: '#D7322F', 2: '#2F6BDB', 1.5: '#F2C230', 1: '#34A853', 0.5: '#F4F4F2' }
export const BLACK = '#1b1b1e'
export type Look = 'noir' | 'olympique' | 'fonte'
export const lookOf = (l: Look, kg: number): { b: string; t: string } => {
  const o = OLY[kg]
  if (l === 'fonte') return { b: '#4b4e53', t: '#F4F4F2' }
  if (l === 'noir') return { b: BLACK, t: o ?? '#F4F4F2' }
  return { b: o ?? '#7d8187', t: o === '#F2C230' || o === '#F4F4F2' ? BLACK : '#F4F4F2' }
}
export const newSet = (kg: number, id = `${kg}`): DiscSet => ({ id, kg, n: 2, d: DISC[kg][0], ...lookOf('noir', kg) })

/** Inventaire de départ, modifiable dans Réglages > Matériel. */
export const INV0: Inv = {
  discs: [newSet(20), newSet(15), newSet(10), newSet(5), { ...newSet(5, '5-2'), ...lookOf('fonte', 5), d: 0.23 }, newSet(2.5), newSet(1), newSet(0.75), newSet(0.5), newSet(0.25)],
  db: Object.fromEntries([1, 2, 4, 10, 12.5, 17.5, 22.5].map((k) => [k, { n: 2 }])), kb: { 6: { n: 2 }, 16: { n: 1 } }, bar: 20, ez: 8.6, med: 9, cuff: 2,
}

export interface Mount { kg: number; base: number; add: DiscSet[]; cuff?: number }
/** Longueur utile d'un manchon, en mètres. */
export const SLEEVE = { bar: 0.39, ez: 0.15 }
/** Tenu en main avec l'haltère : un seul disque, 1 kg au plus. */
const SMALL = 1
const U = 8 // unité : 125 g

/** Toutes les sommes possibles avec le moins de disques, dans une longueur donnée. */
function sums(P: [DiscSet, number][], max: number): Map<number, DiscSet[]> {
  let R = new Map<number, DiscSet[]>([[0, []]])
  const len = (L: DiscSet[]) => L.reduce((t, x) => t + DISC[x.kg][1] + 0.001, 0)
  for (const [s, n] of P) {
    const u = Math.round(s.kg * U), Q = new Map(R)
    R.forEach((L, t) => { for (let c = 1; c <= n; c++) { const k = t + u * c, M = [...L, ...Array<DiscSet>(c).fill(s)]; if (len(M) <= max && (!Q.has(k) || Q.get(k)!.length > M.length)) Q.set(k, M) } })
    R = Q
  }
  return R
}
const cache = new Map<string, Mount[]>()
let cacheOf: Inv | null = null
/** Charges possibles, de la plus légère à la plus lourde. `two` : la même dans chaque main. `bare` : sans petit disque tenu en main. */
export function loadsFor(inv: Inv, kind: LoadKind | 'pulley', two = false, bare = false): Mount[] {
  if (cacheOf !== inv) { cache.clear(); cacheOf = inv }
  const key = `${kind}${two}${bare}`, hit = cache.get(key)
  if (hit) return hit
  const O = new Map<number, Mount>(), D = [...inv.discs].sort((a, b) => b.kg - a.kg)
  if (kind === 'bar' || kind === 'ez' || kind === 'pulley') {
    const base = kind === 'pulley' ? 0 : inv[kind]
    sums(D.map((s): [DiscSet, number] => [s, Math.floor(s.n / 2)]).filter((x) => x[1]), kind === 'ez' ? SLEEVE.ez : SLEEVE.bar).forEach((add, t) => { const kg = Math.round((base + (2 * t) / U) * 100) / 100; O.set(kg, { kg, base, add }) })
  } else {
    const need = two ? 2 : 1, S = new Map<number, DiscSet[]>([[0, []]]), C = kind === 'db' && !bare && inv.cuff ? [0, inv.cuff] : [0]
    if (kind === 'db' && !bare) D.forEach((s) => { if (s.kg <= SMALL && s.n >= need) S.set(Math.round(s.kg * U), [s]) })
    for (const [k, p] of Object.entries(inv[kind])) if (p.n >= need) S.forEach((add, t) => C.forEach((c) => { const kg = Math.round((Number(k) + t / U + c) * 100) / 100, o = O.get(kg); if (!o || o.add.length + (o.cuff ? 1.5 : 0) > add.length + (c ? 1.5 : 0)) O.set(kg, { kg, base: Number(k), add, ...(c ? { cuff: c } : {}) }) }))
  }
  const L = [...O.values()].sort((a, b) => a.kg - b.kg)
  cache.set(key, L)
  return L
}
/** La charge possible la plus proche ; à égalité, la plus légère, puis celle qui demande le moins de disques. */
export const nearest = (L: Mount[], kg: number): Mount | null => L.reduce<Mount | null>((a, b) => (!a || Math.abs(b.kg - kg) < Math.abs(a.kg - kg) - 1e-6 ? b : a), null)

// ---------- Mouvements ----------

/** Un seul haltère ou kettlebell à la fois. */
/** Un haltère ou un kettlebell dans chaque main ? */
export const twoHanded = (key: string, load: string | null) => (load === 'db' || load === 'kb') && !ONE.test(key)
const ONE = /^(goblet-squat|db-snatch|db-row|db-pullover|kb-|turkish|sl-calf|side-lying|sl-rdl)/
/** Gestes lancés : pas de petit disque tenu en main. */
const FAST = /^(db-snatch|db-thruster|db-clean)$/
/** Bracelet inutile : le poignet bouge seul, ou l'haltère se tient à deux mains. */
const NOCUFF = /wrist|goblet|calf|pullover/
export function mountFor(inv: Inv, key: string, load: string | null, kg: number): (Mount & { kind: LoadKind | 'pulley'; two: boolean }) | null {
  const one = ONE.test(key)
  if (load === 'bar') { const kind = key === 'lat-pulldown' ? 'pulley' : 'bar', m = nearest(loadsFor(inv, kind), kg); return m && { ...m, kind, two: false } }
  if (key === 'goblet-squat') { const k = nearest(loadsFor(inv, 'kb'), kg), d = nearest(loadsFor(inv, 'db').filter((x) => !x.cuff), kg); if (k && (!d || Math.abs(k.kg - kg) <= Math.abs(d.kg - kg))) return { ...k, kind: 'kb', two: false }; return d && { ...d, kind: 'db', two: false } }
  if (load === 'db') { const m = nearest(loadsFor(inv, 'db', !one, FAST.test(key)).filter((x) => !x.cuff || !NOCUFF.test(key)), kg); return m && { ...m, kind: 'db', two: !one } }
  if (load === 'kb') { const m = nearest(loadsFor(inv, 'kb', !one), kg) ?? nearest(loadsFor(inv, 'kb'), kg); return m && { ...m, kind: 'kb', two: !one } }
  return null
}
const fr = (x: number) => String(Math.round(x * 100) / 100).replace('.', ',')
/** « 20 + 2,5 de chaque côté », « haltères de 12,5 et 1 kg tenu avec ». Rien à dire quand il suffit de prendre l'objet. */
export function mountText(m: (Mount & { kind: LoadKind | 'pulley'; two: boolean }) | null): string | null {
  if (!m) return null
  const a = m.add.map((s) => fr(s.kg)).join(' + ')
  if (m.kind === 'bar' || m.kind === 'ez') return a ? `${a} de chaque côté` : 'barre à vide'
  if (m.kind === 'pulley') return a ? `${a} de chaque côté du chariot` : null
  const plus = [m.cuff && `un bracelet de ${fr(m.cuff)} kg ${m.two ? 'à chaque' : 'au'} poignet`, a && `${a} kg en plus dans ${m.two ? 'chaque' : 'la'} main`].filter(Boolean).join(' et ')
  return plus ? `${m.two ? 'haltères' : 'haltère'} de ${fr(m.base)} kg, avec ${plus}` : null
}

/** Ce qu'il faut prendre pour un mouvement, prêt à dessiner. */
export interface Loaded extends Mount { kind: LoadKind | 'pulley'; two: boolean; color?: string; text: string | null }
export function loadedFor(inv: Inv, key: string, load: string | null, kg: number | null): Loaded | null {
  const m = kg == null || !load ? null : mountFor(inv, key, load, kg)
  return m && { ...m, color: m.kind === 'db' || m.kind === 'kb' ? inv[m.kind][m.base]?.c : undefined, text: mountText(m) }
}
