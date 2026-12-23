/** Moteur de la page Statistiques : la place de chaque point, les chiffres et les cartes, recalculés pour la période choisie. */

type Num = Record<string, number>
type Fn = (i: number) => number
type Tick = [number, string]
type Pt = [number, number]
type Block = [number, number, string, string, string, number]
/** x, y, rayon, couleur, texte, jour */
/** x, y, rayon, couleur, texte, jour, étage : les activités d'un même jour s'empilent, la plus longue dessous */
export type Dot = [number, number, number, string, string, number, number?]
export type Per = 'sc' | 'sp' | '4s' | '3m' | '6m' | '1a' | '2a' | 'all'
export type Tab = 'r' | 'f' | 'q' | 'c'
/** jour, heure, reps, mouvement */
export type Pass = [number, number, number, string]
/** jour, minutes, km, bpm, dehors (1) ou tapis (0) */
export type Run = [number, number, number, number, number]
/** jour, séries [reps, kg] */
export type Lift = [number, [number, number][]]
export interface Move { n: string; s: Lift[]; vis: string; db?: boolean; one?: boolean; pull?: boolean; next: [number, number | null] | null }
export interface StatsDB {
  d0: string; n: number // premier jour (index 0) et nombre de jours jusqu'à aujourd'hui
  cat: Num[]; wkm: number[] // par jour : minutes par catégorie, km de marche
  q: Pass[]; man: [number, number, string][]; sq: [number, number, string][] // passages de la montre, saisies à la main, reps faites en séance
  qs: number; moves: [string, string][]; goals: Record<string, [number, number][]>; off: number[] // début de la vague en cours, mouvements, objectifs datés, jours de repos (0 = lundi)
  runs: Run[]; mv: Record<string, Move>; dbMax: number; planEnd: number | null; nextRun: number | null
}
export interface Geo { dev: 'desk' | 'tab' | 'ph'; W: number; H: number; PX0: number; PX1: number; PY0: number; PY1: number; pad: number; k: number; mt: number; qy: number; qh: number; by: number; bh: number; cal: [number, number, number, number]; wide: boolean }
export interface Sel { v: Tab; per: Per; r: string; f: string; q: string; c: string }
export interface Scene { pts: Dot[]; xt: Tick[]; yt: Tick[]; line: string; bl: Block[]; hd: [number, number, string][]; bars: Record<string, string>; empty?: boolean; pz?: [number, number, string]; goalY?: number; goalT?: number; wkm?: boolean }
export interface Card { score: number; i: string; c: string; t: string; x: string }
interface SameHeart { o: number; c: number; p0: number; p1: number; s0: string; s1: string; h0: string; h1: string; n: number }

/** Dimensions du graphique selon l'écran : tout se déduit de la largeur et de la hauteur. */
export function geoOf(dev: Geo['dev'], W: number, H: number): Geo {
  if (dev === 'desk') { const by = H - 54, bh = H * 0.222; return { dev, W, H, PX0: 70, PX1: W - 34, PY0: 150, PY1: H - 65, pad: 18, k: 1, mt: 60, qy: 146, by, bh, qh: by - bh - 204, cal: [28, 108, W - 52, H - 154], wide: W >= 1000 && H >= 560 } }
  if (dev === 'tab') { const by = H - 42, bh = H * 0.208; return { dev, W, H, PX0: 58, PX1: W - 22, PY0: 112, PY1: H - 58, pad: 14, k: 0.88, mt: 50, qy: 114, by, bh, qh: by - bh - 158, cal: [24, 98, W - 42, H - 114], wide: false } }
  const by = H - 34, bh = H * 0.22
  return { dev, W, H, PX0: 42, PX1: W - 12, PY0: 140, PY1: H - 42, pad: 8, k: 0.62, mt: 46, qy: 138, by, bh, qh: by - bh - 164, cal: [14, 124, W - 26, H - 132], wide: false }
}

export function makeStats(DB: StatsDB, G: Geo) {
const nameQ = (k: string) => DB.moves.find((m) => m[0] === k)?.[1] ?? k
const DAYMS = 864e5, T0 = Date.parse(DB.d0 + 'T12:00:00Z'), NOW = DB.n - 1;
const MO = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'], ML = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const JL = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'], JC = ['lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.', 'dim.'];
const dt = (i: number) => new Date(T0 + i * DAYMS), wd = (i: number) => (dt(i).getUTCDay() + 6) % 7, YN = dt(NOW).getUTCFullYear();
const dd = (i: number, y?: boolean) => { const d = dt(i); return d.getUTCDate() + (d.getUTCDate() === 1 ? 'er' : '') + ' ' + MO[d.getUTCMonth()] + (y || d.getUTCFullYear() !== YN ? ' ' + d.getUTCFullYear() : ''); };
const ix = (y: number, m: number, d: number) => Math.round((Date.UTC(y, m, d, 12) - T0) / DAYMS), mon0 = (i: number) => i - wd(i);
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0), avg = (a: number[]) => a.length ? sum(a) / a.length : 0, med = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };
const nf = (x: number) => Math.round(x).toLocaleString('fr-FR').replace(/\s/g, '\u202f'), f1 = (x: number) => String(Math.round(x * 10) / 10).replace('.', ','), hmn = (m: number) => Math.floor(Math.round(m) / 60) + ' h ' + String(Math.round(m) % 60).padStart(2, '0'), hr = (m: number) => m >= 120 ? nf(m / 60) + ' h' : nf(m) + ' min', pc = (s: number) => Math.floor(Math.round(s) / 60) + ':' + String(Math.round(s) % 60).padStart(2, '0');
const pl = (n: number, s: string, p?: string) => n + ' ' + (n > 1 ? p || s + 's' : s);
const TRK: string[] = ['strength', 'wod', 'run', 'mobility', 'other'], CATN: Record<string, string> = { strength: 'Muscu', wod: 'WOD', run: 'Course', mobility: 'Mobilité', other: 'Rameur', quick: 'Quickies', walk: 'Marche' };
const CC: Record<string, string> = { strength: 'str', wod: 'wod', run: 'run', mobility: 'mob', other: 'oth', quick: 'qck', walk: 'wlk' };
const day = (i: number): Num =>  DB.cat[i] || {}, trained = (i: number) => TRK.some((k) => day(i)[k]);
// une période en mois démarre le 1er du mois, pour que les calendriers soient entiers
const range = (p: Per): [number, number] => { const d = dt(NOW), y = d.getUTCFullYear(), m = d.getUTCMonth(); if (p === 'sc') return [mon0(NOW), NOW]; if (p === 'sp') return [Math.max(0, mon0(NOW) - 7), Math.max(0, mon0(NOW) - 1)]; if (p === '4s') return [mon0(NOW) - 21, NOW]; const n = ({ '3m': 3, '6m': 6, '1a': 12, '2a': 24 } as Record<string, number>)[p]; return [n ? Math.max(0, ix(y, m - n + 1, 1)) : 0, NOW]; };
const wkP = (p: Per) => p === 'sc' || p === 'sp';
const days = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const { PX0, PX1, PY0, PY1 } = G;
const xs = (a: number, b: number) => (i: number) => PX0 + G.pad + (i - a) / Math.max(1, b - a) * (PX1 - PX0 - 2 * G.pad);
function ticks(lo: number, hi: number, n = 4) { const r = (hi - lo) / n, st = [.05, .1, .2, .25, .5, 1, 2, 2.5, 5, 10, 20, 25, 50, 100].find((s) => s >= r) || 100, o: number[] = []; for (let g = Math.ceil(lo / st) * st; g <= hi + 1e-9; g += st) o.push(Math.round(g * 100) / 100); return o.slice(0, 6); }
function thin(o: Tick[]) { if (o.length < 2 || !G.mt) return o; const k = Math.ceil(G.mt / Math.abs(o[1][0] - o[0][0])); return k > 1 ? o.filter((_, i) => i % k === 0) : o; }
const xticks = (a: number, b: number, X: Fn) => thin(xticks0(a, b, X));
function xticks0(a: number, b: number, X: Fn) {
  const n = b - a, o: Tick[] = [];
  if (n < 7) { days(a, b).forEach((i) => o.push([X(i), JC[wd(i)] + ' ' + dt(i).getUTCDate()])); return o; }
  if (n < 45) { for (let i = mon0(a) < a ? mon0(a) + 7 : a; i <= b; i += 7) o.push([X(i), dd(i)]); return o; }
  const d = dt(a), k = n < 400 ? 1 : n < 760 ? 3 : 4; let y = d.getUTCFullYear(), m = d.getUTCMonth() + (d.getUTCDate() > 1 ? 1 : 0); if (k > 1) while (m % k) m++;
  for (let i; (i = ix(y, m, 1)) <= b; m += k) { const q = dt(i); o.push([X(i), MO[q.getUTCMonth()] + (k > 1 && (!q.getUTCMonth() || !o.length) ? ' ' + q.getUTCFullYear() : '')]); } return o.slice(0, 12);
}
const de = (m: string) => (/^[aeiouéâ]/.test(m) ? 'd’' : 'de ') + m, dl = (i: number) => { const d = dt(i); return d.getUTCDate() + (d.getUTCDate() === 1 ? 'er' : '') + ' ' + ML[d.getUTCMonth()] + (d.getUTCFullYear() !== YN ? ' ' + d.getUTCFullYear() : ''); };
const span = (i: number, j: number, S?: boolean) => { const p = dt(i), q = dt(j), y = p.getUTCFullYear(), z = q.getUTCFullYear(), N = S ? MO : ML, A = N[p.getUTCMonth()], B = N[q.getUTCMonth()], Y = (v: number) => v === YN ? '' : ' ' + v; return A === B && y === z ? 'en ' + ML[p.getUTCMonth()] + Y(y) : de(A) + (y === z ? '' : ' ' + y) + ' à ' + B + (y === z ? Y(z) : ' ' + z); };
const e1 = (r: number, w: number) => r > 1 ? w * (1 + r / 30) : w;
// ---------- Quickies ----------
const quick = (s: Sel) => { const [a, b] = range(s.per), all = DB.q.filter((q) => q[0] >= a && q[0] <= b), L = s.q === 'all' ? all : all.filter((q) => q[3] === s.q); return { a, b, L, all }; };
const isOff = (i: number) => DB.off.includes(wd(i)), goalOn = (i: number, k = ''): number => { const at = (m: string) => (DB.goals[m] ?? []).filter((g) => g[0] <= i).pop()?.[1]; return (k ? at(k) : undefined) ?? at('') ?? 100; }, WG = 7 - DB.off.length;
function qstats(s: Sel) {
  const { a, b, L, all } = quick(s), T: Num = {}, S: Num = {}, SM: Record<string, Num> = {}, M: Record<string, Num> = {}, mine = (k: string) => s.q === 'all' || s.q === k; L.forEach((q) => { T[q[0]] = (T[q[0]] || 0) + q[2]; (M[q[0]] = M[q[0]] || {})[q[3]] = ((M[q[0]] || {})[q[3]] || 0) + q[2]; });
  DB.man.forEach(([i, r, k]) => { if (i >= a && i <= b && mine(k)) { T[i] = (T[i] || 0) + r; (M[i] = M[i] || {})[k] = (M[i][k] || 0) + r; } });
  DB.sq.forEach(([i, r, k]) => { if (i >= a && i <= b && mine(k)) { S[i] = (S[i] || 0) + r; T[i] = (T[i] || 0) + r; (SM[i] = SM[i] || {})[k] = (SM[i][k] || 0) + r; } });
  const won = (i: number, sess = true) => DB.moves.some(([k]) => { const n = (M[i]?.[k] || 0) + (sess ? SM[i]?.[k] || 0 : 0); return n > 0 && n >= goalOn(i, k); }), ks = new Set([M, SM].flatMap((o) => Object.values(o).flatMap((x) => Object.keys(x)))), gk = s.q !== 'all' ? s.q : ks.size === 1 ? [...ks][0] : ks.size ? null : '';
  const W: Num = {}; Object.keys(T).forEach((i) => { const w = mon0(+i); W[w] = (W[w] || 0) + T[+i]; }); const wk = Object.keys(W).map(Number).sort((x, y) => x - y), full = wk.filter((w) => w + 6 < NOW), bw = wk.reduce((x, w) => W[w] > (W[x] || 0) ? w : x, wk[0]);
  // jours visés : depuis le premier passage de chaque période active
  const goal = days(a, b).filter((i) => i >= DB.qs && i < NOW && !isOff(i)), ok = goal.filter((i) => won(i)); let c = 0, st = 0; days(Math.max(a, DB.qs), b).forEach((i) => { c = won(i) ? c + 1 : isOff(i) || i === NOW ? c : 0; st = Math.max(st, c); });
  const di = Object.keys(T).map(Number), bd = di.reduce((x, i) => T[i] > (T[x] || 0) ? i : x, di[0]);
  return { a, b, L, all, T, S, M, won, ks, gk, W, wk, full, bw, avgW: avg((full.length ? full : wk).map((w) => W[w])), goal, ok, st, bd, tot: sum(Object.values(T)), slot: [L.filter((q) => q[1] < 12).length, L.filter((q) => q[1] >= 12 && q[1] < 18).length, L.filter((q) => q[1] >= 18).length] };
}
// ---------- Force ----------
function force(k: string, per: Per) {
  const [a, b] = range(per), m = DB.mv[k], S = m.s.filter((s) => s[0] >= a && s[0] <= b), v = (s: Lift) => m.pull ? avg(s[1].map((x) => x[0])) : Math.max(...s[1].filter((x) => x[0] <= 16).map((x) => e1(x[0], x[1])), 0), ln = S.map((s): Pt => [s[0], v(s)]).filter((x) => x[1] > 0), all = m.s.map((s): Pt => [s[0], v(s)]).filter((x) => x[1] > 0);
  let top = null as null | [number, number, number, number]; S.forEach((s) => s[1].forEach((x) => { const q = m.pull ? x[0] : x[0] <= 16 ? e1(x[0], x[1]) : 0; if (!top || q >= top[0]) top = [q, x[0], x[1], s[0]]; }));
  // au-delà de 16 reps, un 1RM estimé ne veut plus rien dire : la série garde son point, pas la courbe
  return { a, b, m, S, ln, all, top, rec: all.length ? Math.max(...all.slice(-3).map((x) => x[1])) : 0, max: all.length ? Math.max(...all.map((x) => x[1])) : 0, last: m.s[m.s.length - 1], next: m.next };
}
// ---------- Course ----------
const RM: Record<string, { n: string; rev?: number; f: (v: number) => string; g: (r: Run) => number }> = { pc: { n: 'Allure', rev: 1, f: pc, g: (r) => r[1] * 60 / r[2] }, ec: { n: 'Économie', f: (v) => v.toFixed(2).replace('.', ','), g: (r) => r[2] * 1000 / (r[3] * r[1]) }, hr: { n: 'Cœur', f: (v) => String(Math.round(v)), g: (r) => r[3] }, mn: { n: 'Durée', f: (v) => String(Math.round(v)), g: (r) => r[1] } };
const runs = (per: Per) => { const [a, b] = range(per); return DB.runs.filter((r) => r[0] >= a && r[0] <= b); };
// allure à cœur égal : compare le début et la fin de la période, sur le même terrain, dans une fenêtre de 14 bpm
function sameHeart(R: Run[]) { let best = null as null | SameHeart; [0, 1].forEach((o) => { const L = R.filter((r) => r[4] === o); if (L.length < 8) return; const c = med(L.map((r) => r[3])), Z = L.filter((r) => Math.abs(r[3] - c) <= 7), n = Math.max(3, Math.floor(Z.length / 3)); if (Z.length < 6) return; const p = RM.pc.g, A = Z.slice(0, n), B = Z.slice(-n), x: SameHeart = { o, c: Math.round(avg(Z.map((r) => r[3]))), p0: avg(A.map(p)), p1: avg(B.map(p)), s0: span(A[0][0], A[n - 1][0]), s1: span(B[0][0], B[B.length - 1][0]), h0: span(A[0][0], A[n - 1][0], true), h1: span(B[0][0], B[B.length - 1][0], true), n: Z.length }; if (!best || x.n > best.n) best = x; }); return best; }

// ---------- Scènes : où va chaque point ----------
const NX = Math.max(460, DB.cat.reduce((t, m) => t + Math.max(0, Object.keys(m).length - 1), 20), DB.q.length + 20, ...Object.values(DB.mv).map((m) => m.s.reduce((t, x) => t + x[1].length, 20))), ND = DB.n, NP = ND + NX;
function calendar(a: number, b: number, per: Per): { o: [number, number, number, number][]; bl: Block[]; hd: [number, number, string][] } {
  const o: [number, number, number, number][] = [], bl: Block[] = [];
  if (wkP(per)) { // une semaine : sept grands jours sur une ligne, ceux à venir restent vides
    const [cx, cy, cw, ch] = G.cal, ph = G.dev === 'ph', x0 = G.wide ? 28 : cx, w = G.wide ? cw - 28 : cw, P = Math.min(w / 7, ch * .62), y = cy + ch * (G.wide ? .56 : .5), sx = x0 + (w - 7 * P) / 2 + P / 2; days(a, b).forEach((i) => o.push([i, sx + (i - a) * P, y, P * .4]));
    return { o, bl, hd: JC.map((l, c) => [sx + c * P, y - P * .4 - 40, ph ? l[0].toUpperCase() : `${l} ${dt(a + c).getUTCDate()}`]) };
  }
  if (!G.wide) {
    const [cx, cy, cw, ch] = G.cal, ph = G.dev === 'ph';
    if (per === '4s') { const lw = ph ? 62 : 150, P = Math.min((cw - lw) / 7, (ch - 18) / 4), x0 = cx + lw + P / 2, y0 = cy + 18 + P / 2 + (ch - 18 - 4 * P) * .4; days(a, a + 27).forEach((i) => { const c = (i - a) % 7, r = Math.floor((i - a) / 7); if (i <= b) o.push([i, x0 + c * P, y0 + r * P, P * .37]); }); for (let r = 0; r < 4; r++) { const w = days(a + r * 7, Math.min(b, a + r * 7 + 6)); bl.push([cx, y0 - 16 + r * P, ph ? dd(a + r * 7) : 'du ' + dd(a + r * 7), pl(w.filter(trained).length, 'jour'), '', lw]); } return { o, bl, hd: JC.map((l, c) => [x0 + c * P, y0 - P / 2 - 22, ph ? l[0].toUpperCase() : l]) }; }
    const ms = []; for (let d = dt(a), y = d.getUTCFullYear(), m = d.getUTCMonth(); ix(y, m, 1) <= b; m++) ms.push(ix(y, m, 1));
    const n = ms.length, th = n > 12 ? (ph ? 15 : 33) : 38; let B = { cols: 1, W: 0, H: 0, P: -1, side: 0, tw: 0 };
    for (let cols = 1; cols <= Math.min(n, 12); cols++) { const rows = Math.ceil(n / cols), W = cw / cols, H = ch / rows; if (ph && n < 13 && W < 80) continue; [[1, ph ? 60 : 92], [0, 0]].forEach(([side, tw]) => { const P = side ? Math.min((W - tw - 14) / 7, (H - 6) / 6) : Math.min((W - (ph ? 8 : 16)) / 7, (H - th - 6) / 6); if (P > B.P + .4) B = { cols, W, H, P, side, tw }; }); }
    const oy = B.side ? 0 : Math.max(0, (B.H - th - 6 - 6 * B.P) * .4 * (Math.ceil(n / B.cols) < 2 ? 1 : .5));
    ms.forEach((m0, j) => { const q = dt(m0), m1 = ix(q.getUTCFullYear(), q.getUTCMonth() + 1, 1) - 1, bx = cx + (j % B.cols) * B.W, by = cy + oy + Math.floor(j / B.cols) * B.H, f = wd(m0), L = days(Math.max(0, m0), Math.min(b, m1)), nm = ML[q.getUTCMonth()];
      bl.push([bx, by, n > 12 || (ph && B.side) ? MO[q.getUTCMonth()] + (!q.getUTCMonth() || !j ? (n > 12 ? ' ' + String(q.getUTCFullYear()).slice(ph ? 2 : 0) : '') : '') : nm[0].toUpperCase() + nm.slice(1), ph && n > 12 ? '' : pl(L.filter(trained).length, 'jour'), '', B.side ? B.tw : B.W - 6]);
      L.forEach((i) => { const c = i - m0 + f; o.push([i, bx + (B.side ? B.tw : 0) + B.P / 2 + (c % 7) * B.P, by + (B.side ? 4 : th + 2) + B.P / 2 + Math.floor(c / 7) * B.P, B.P * .46]); }); });
    return { o, bl, hd: [] };
  }
  const [, , cw, ch] = G.cal;
  if (per === '4s') { const P = Math.min((cw - 202) / 7, (ch - 68) / 4), x0 = 190, y0 = 122; days(a, a + 27).forEach((i) => { const c = (i - a) % 7, r = Math.floor((i - a) / 7); if (i <= b) o.push([i, x0 + 40 + c * P, y0 + 48 + r * P, P * .327]); }); for (let r = 0; r < 4; r++) { const w = days(a + r * 7, Math.min(b, a + r * 7 + 6)); bl.push([28, y0 + 26 + r * P, 'du ' + dd(a + r * 7), pl(w.filter(trained).length, 'jour'), hmn(sum(w.flatMap((i) => TRK.map((k) => day(i)[k] || 0)))), 150]); } return { o, bl, hd: JC.map((l, c) => [x0 + 40 + c * P, y0 - 14, l]) }; }
  const ms = []; for (let d = dt(a), y = d.getUTCFullYear(), m = d.getUTCMonth(); ix(y, m, 1) <= b; m++) ms.push(ix(y, m, 1));
  const n = ms.length, cols = n <= 6 ? 3 : n <= 12 ? 4 : n <= 24 ? 8 : 10, rows = Math.ceil(n / cols), W = cw / cols, H = ch / rows, side = n > 3 && n <= 12, P = side ? Math.min((W - 126) / 7, (H - 8) / 6) : Math.min((W - 22) / 7, (H - (n <= 3 ? 74 : 46)) / 6), rm = P * .46;
  ms.forEach((m0, j) => { const q = dt(m0), m1 = ix(q.getUTCFullYear(), q.getUTCMonth() + 1, 1) - 1, bx = 28 + (j % cols) * W, by = 108 + Math.floor(j / cols) * H, f = wd(m0), L = days(Math.max(0, m0), Math.min(b, m1)), k = L.filter(trained).length, h = sum(L.flatMap((i) => TRK.map((c) => day(i)[c] || 0)));
    bl.push([bx, by, (n > 12 ? MO[q.getUTCMonth()] + (n > 12 && (!q.getUTCMonth() || !j) ? ' ' + q.getUTCFullYear() : '') : ML[q.getUTCMonth()][0].toUpperCase() + ML[q.getUTCMonth()].slice(1)), n > 12 ? pl(k, 'jour') : pl(k, 'jour'), n > 12 ? '' : h ? hmn(h) : 'aucune séance', W - 8]);
    L.forEach((i) => { const c = i - m0 + f; o.push([i, bx + (side ? 104 : 0) + P / 2 + (c % 7) * P, by + (side ? 10 : n <= 3 ? 84 : 52) + Math.floor(c / 7) * P, rm]); }); });
  return { o, bl, hd: [] };
}
function scene(s: Sel): Scene {
  const pts: Dot[] = new Array(NP).fill(null), [a, b] = range(s.per), used = new Set<number>(), xe = s.per === 'sc' ? a + 6 : b, X = xs(a, xe); let ex = ND;
  const put = (i: number, x: number, y: number, r: number, k: string, t: string, z = 0) => { let id = i; if (used.has(i)) { if (ex >= NP) return; id = ex++; } used.add(i); pts[id] = [x, y, r, k, t, i, z]; };
  const R: Scene = { pts, xt: [], yt: [], line: '', bl: [], hd: [], bars: {} };
  if (s.v === 'r') {
    const C = calendar(a, b, s.per); R.bl = C.bl; R.hd = C.hd;
    const say = (m: Num) => Object.keys(m).sort((p, q) => m[q] - m[p]).map((q) => CATN[q].toLowerCase().replace('wod', 'WOD') + (q === 'quick' ? '' : ' ' + Math.round(m[q]) + ' min')).join(', ');
    C.o.forEach(([i, x, y, rm]) => { const m = day(i), L = Object.keys(m).filter((k) => m[k] && CC[k]).sort((p, q) => m[q] - m[p]);
      // plusieurs activités : des cercles empilés, chacun assez large pour laisser voir celui du dessous
      if (s.r === 'all' && L.length > 1) { const n = L.length, top = Math.max(.62 + Math.min(1, m[L[0]] / 75) * .38, .58 + n * .11), R0 = Math.min(1, top), gap = Math.min(.24, .72 / n); let r = R0; L.forEach((k, j) => { if (j) r = Math.min(r - gap * R0, Math.max(R0 * Math.sqrt(m[k] / m[L[0]]), R0 * (.26 + (n - 1 - j) * gap))); put(i, x, y, rm * r, k === 'walk' ? 'wld' : CC[k], say(m), j); }); return; }
      const tr = TRK.filter((k) => m[k]).sort((p, q) => m[q] - m[p]); let k, r; if (s.r === 'all') { k = tr[0] || (m.quick ? 'quick' : m.walk ? 'walk' : ''); r = tr.length ? .62 + Math.min(1, m[tr[0]] / 75) * .38 : k === 'quick' ? .6 : k ? .44 : .34; } else { k = m[s.r] ? s.r : ''; r = k ? .62 + Math.min(1, m[k] / 75) * .38 : .3; }
      put(i, x, y, rm * r, !k ? 'bg' : k === 'walk' && s.r === 'all' ? 'wld' : CC[k], say(m) || 'rien'); });
  }
  if (s.v === 'f') {
    const F = force(s.f, s.per), P = F.m.pull; if (F.S.length) {
      const vs = F.S.flatMap((x) => x[1].map((y) => P ? y[0] : y[1])).concat(F.ln.map((x) => x[1])); let lo = Math.min(...vs), hi = Math.max(...vs); const p = (hi - lo) * .12 || 2; lo -= p; hi += p; const Y = (v: number) => PY1 - (v - lo) / (hi - lo) * (PY1 - PY0), gp = Math.min(9, Math.max(3, (PX1 - PX0) / Math.max(1, b - a) * .8));
      F.S.forEach(([i, L]) => { const mx = Math.max(...L.map((x) => P ? x[0] : x[1])); L.forEach((x, j) => put(i, X(i) + (j - (L.length - 1) / 2) * gp, Y(P ? x[0] : x[1]), G.k * (4.5 + Math.min(16, x[0]) / 16 * 5), (P ? x[0] : x[1]) === mx ? 'str' : 'std', x[0] + ' reps' + (P ? '' : ' à ' + f1(x[1]) + ' kg'))); });
      R.yt = ticks(lo, hi).map((t): Tick => [Y(t), f1(t)]); R.xt = xticks(a, xe, X); R.line = F.ln.map(([i, v], j) => (j && i - F.ln[j - 1][0] <= 45 ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(v).toFixed(1)).join('');
    } else R.empty = true;
  }
  if (s.v === 'c') {
    const L = runs(s.per), x2 = s.c === 'x', M = RM[x2 ? 'pc' : s.c]; if (L.length) {
      const vs = L.map(M.g), so = [...vs].sort((p, q) => p - q), lo0 = so[Math.floor(so.length * .01)], hi0 = so[Math.ceil(so.length * .985) - 1] ?? so[so.length - 1]; const p = (hi0 - lo0) * .08 || 5, lo = lo0 - p, hi = hi0 + p, cl = (v: number) => Math.max(lo, Math.min(hi, v)), Y = (v: number) => M.rev ? PY0 + (cl(v) - lo) / (hi - lo) * (PY1 - PY0) : PY1 - (cl(v) - lo) / (hi - lo) * (PY1 - PY0);
      const hs = L.map((r) => r[3]), h0 = Math.min(...hs) - 3, h1 = Math.max(...hs) + 3, XH = (h: number) => PX0 + 10 + (h - h0) / (h1 - h0) * (PX1 - PX0 - 20);
      L.forEach((r, j) => put(r[0], x2 ? XH(r[3]) : X(r[0]), Y(M.g(r)), G.k * ((L.length > 120 ? 4 : 5) + Math.min(90, r[1]) / 90 * (L.length > 120 ? 5 : 6)), x2 ? ['rud', 'run', 'rul'][Math.min(2, Math.floor(j / L.length * 3))] : r[4] ? 'qck' : 'run', pc(RM.pc.g(r)) + ' /km, ' + Math.round(r[3]) + ' bpm, ' + Math.round(r[1]) + ' min' + (r[4] ? ', dehors' : ', tapis')));
      R.yt = (M.rev ? [270, 300, 330, 360, 390, 420, 450, 480, 540].filter((t) => t >= lo && t <= hi).slice(-6) : ticks(lo, hi)).map((t): Tick => [Y(t), M.f(t)]); R.xt = x2 ? thin(ticks(h0, h1, 5).map((h): Tick => [XH(h), h + ' bpm'])) : xticks(a, xe, X);
      if (!x2) { const w = L.length > 60 ? 4 : 2; R.line = L.map((r, j) => [r[0], med(L.slice(Math.max(0, j - w), j + w + 1).map(M.g))]).map(([i, v], j) => (j && i - L[j - 1][0] <= 35 ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(v).toFixed(1)).join(''); }
      const last = L[L.length - 1][0]; if (!x2 && NOW - last > 28) R.pz = [X(last) + 14, PX1, dd(last)];
    } else R.empty = true;
  }
  if (s.v === 'q') {
    const Q = qstats(s), Y = (h: number) => G.qy + (h - 6) / 18 * G.qh, wkm = b - a > 45, by = G.by, bh = G.bh; if (Object.keys(Q.T).length) {
      Q.L.forEach((q) => put(q[0], X(q[0]), Y(Math.max(6, q[1])), G.k * ((wkm ? 3 : 4.5) + Math.min(60, q[2]) / 60 * (wkm ? 6 : 8)), 'q_' + q[3], q[2] + ' ' + nameQ(q[3]).toLowerCase() + ' à ' + Math.floor(q[1]) + ':' + String(Math.round(q[1] % 1 * 60) % 60).padStart(2, '0')));
      const U = wkm ? Q.wk : days(a, b).filter((i) => Q.T[i]), val = (i: number) => wkm ? Q.W[i] : Q.T[i], goal = Q.gk == null ? 0 : goalOn(b, Q.gk) * (wkm ? WG : 1), mx = Math.max(goal * 1.15, 1, ...U.map(val)), bw = Math.min(28, (PX1 - PX0 - 2 * G.pad) / Math.max(1, xe - a) * (wkm ? 7 : 1) * .66), K: Record<string, string[]> = {};
      const rect = (k: string, x: number, y: number, h: number) => { const r = Math.min(5, h / 2, bw / 2); (K[k] = K[k] || []).push(`M${(x - bw / 2 + r).toFixed(1)} ${y.toFixed(1)}h${(bw - 2 * r).toFixed(1)}a${r} ${r} 0 0 1 ${r} ${r}v${(h - 2 * r).toFixed(1)}a${r} ${r} 0 0 1 -${r} ${r}h-${(bw - 2 * r).toFixed(1)}a${r} ${r} 0 0 1 -${r} -${r}v-${(h - 2 * r).toFixed(1)}a${r} ${r} 0 0 1 ${r} -${r}Z`); };
      U.forEach((u) => { const D = wkm ? days(u, Math.min(b, u + 6)) : [u], x = wkm ? Math.min(PX1 - 12, Math.max(PX0 + 12, X(u + 3))) : X(u); let y = by; [...DB.moves.map((m) => m[0]), 'sess'].forEach((k) => { const v = sum(D.map((i) => k === 'sess' ? Q.S[i] || 0 : (Q.M[i] || {})[k] || 0)); if (!v) return; const h = Math.max(3, v / mx * bh - 2); y -= h + 2; rect(k, x, y, h); }); });
      Object.keys(K).forEach((k) => { R.bars[k] = K[k].join(''); }); if (goal) { R.goalY = by - goal / mx * bh; R.goalT = goal; } R.xt = xticks(a, xe, X); R.yt = [6, 12, 18, 24].map((h): Tick => [Y(h), h + ' h']); R.wkm = wkm;
    } else R.empty = true;
  }
  const y0 = s.v === 'r' ? G.H * .55 : G.H * .62; for (let i = 0; i < NP; i++) if (!pts[i]) { const d = i < ND ? i : (i * 7919) % ND; pts[i] = [Math.max(PX0, Math.min(PX1, X(d))), y0, 0, 'bg', '', d]; }
  return R;
}

// ---------- Cartes : des règles, chacune parle seulement si les données le justifient ----------
function cards(s: Sel): Card[] {
  const [a, b] = range(s.per), D = days(a, b), n = D.length, o: Card[] = [], add = (score: number, i: string, c: string, t: string, x: string) => o.push({ score, i, c, t, x }), per = { sc: 'cette semaine', sp: 'la semaine dernière', '4s': 'en quatre semaines', '3m': 'depuis ' + dd(a), '6m': 'depuis ' + dd(a), '1a': 'cette année', '2a': 'en deux ans', all: 'depuis ' + dd(a) }[s.per].replace('depuis 1er', 'depuis le 1er').replace(/depuis (\d+ )/, 'depuis le $1');
  if (s.v === 'r') {
    const tr = D.filter(trained), cur = days(NOW - 27, NOW).filter(trained).length, prev = days(NOW - 55, NOW - 28).filter(trained).length, w7 = [0, 0, 0, 0, 0, 0, 0], c7 = [0, 0, 0, 0, 0, 0, 0]; D.forEach((i) => { c7[wd(i)]++; if (trained(i)) w7[wd(i)]++; });
    if (cur >= 6 && cur >= prev * 1.4) add(n > 400 ? 57 : 90, 'cal', 'str', 'La reprise tient', `${cur} jours d’entraînement sur les 28 derniers, contre ${prev} sur les 28 d’avant. Garde ce rythme avant d’en ajouter.`);
    else if (cur <= prev * .6 && prev >= 6) add(90, 'cal', 'str', 'Tu as levé le pied', `${cur} jours d’entraînement sur les 28 derniers, contre ${prev} juste avant. Si c’est voulu, tout va bien. Sinon, commence par une séance courte.`);
    else if (cur) add(50, 'cal', 'str', 'Un rythme régulier', `${cur} jours sur les 28 derniers, ${prev} sur les 28 d’avant. C’est la constance qui fait progresser.`);
    if (wkP(s.per)) { const q = a - 7, mn = (A: number[]) => sum(A.flatMap((i) => TRK.map((k) => day(i)[k] || 0))), pv = q >= 0 ? days(q, q + n - 1) : [], m1 = mn(D), m0 = mn(pv), w = s.per === 'sc'; if (pv.length) add(99, m1 >= m0 ? 'up' : 'chart', m1 >= m0 ? 'qck' : 'run', `${tr.length ? pl(tr.length, 'jour') : 'Aucun jour'} d’entraînement`, `${hmn(m1)} ${w ? 'depuis lundi' : 'sur la semaine'}, contre ${hmn(m0)} et ${pl(pv.filter(trained).length, 'jour')} ${w ? (n < 7 ? 'la semaine dernière au même stade' : 'la semaine dernière') : 'celle d’avant'}.`); }
    const hi = w7.indexOf(Math.max(...w7)), lo = w7.indexOf(Math.min(...w7)); if (tr.length >= 12 && w7[hi] >= w7[lo] * 1.6) add(60, 'clk', 'mob', `Le ${JL[hi]}, tu y vas`, `${w7[hi]} ${JL[hi]}s sur ${c7[hi]} avec une séance, contre ${w7[lo]} ${JL[lo]}s. Si une séance saute souvent, place-la plutôt un ${JL[hi]}.`);
    const wa = D.filter((i) => day(i).walk).length; if (wa / n > .6) add(55, 'paw', 'wlk', 'Willow, ton socle', `${wa} jours de marche sur ${n}. Même quand l’entraînement s’arrête, vous sortez.`);
    if (a >= 365 || s.per === '1a') { const ya = Math.max(0, a - 365), yb = b - 365, y = days(ya, yb).filter(trained).length; if (yb - ya > n * .8 && y >= 8) add(75, 'chart', 'run', y > tr.length ? 'Moins que l’an dernier' : 'Plus que l’an dernier', `${tr.length} jours d’entraînement sur la période, contre ${y} à la même époque un an plus tôt.`); }
    const mc: Record<string, [number, number]> = {}; D.forEach((i) => { const d = dt(i), k = d.getUTCFullYear() * 12 + d.getUTCMonth(); (mc[k] = mc[k] || [0, 0])[1]++; if (trained(i)) mc[k][0]++; }); const bm = Object.keys(mc).filter((k) => mc[k][1] > 27).sort((x, y) => mc[y][0] / mc[y][1] - mc[x][0] / mc[x][1])[0], bk = Number(bm);
    if (bm && mc[bm][0] / mc[bm][1] > .8) add(88, 'star', 'wod', mc[bm][0] === mc[bm][1] ? 'Un mois sans un jour de repos' : 'Ton mois le plus plein', `${ML[bk % 12][0].toUpperCase() + ML[bk % 12].slice(1)} ${Math.floor(bk / 12)} : ${mc[bm][0]} jours d’entraînement sur ${mc[bm][1]}. Impressionnant, mais tes muscles progressent aussi les jours sans rien.`);
    let g = 0, ge = 0, c = 0; D.forEach((i) => { c = trained(i) ? 0 : c + 1; if (c > g) { g = c; ge = i; } }); if (g >= 14) add(g > 30 ? 65 : 45, 'pause', 'oth', `Ta plus longue coupure : ${g} jours`, `Du ${dd(ge - g + 1)} au ${dd(ge).replace(/\.$/, '')}. ${ge < NOW - 7 ? 'Tu es revenu, c’est ce qui compte.' : 'Reprends en douceur, à moitié charge.'}`);
    const T = TRK.map((k): [string, number] => [k, sum(D.map((i) => day(i)[k] || 0))]).sort((x, y) => y[1] - x[1]), tt = sum(T.map((x) => x[1])); if (tt && T[0][1] / tt > .42) add(58, 'chart', CC[T[0][0]], `${CATN[T[0][0]]} en tête`, `${Math.round(T[0][1] / tt * 100)} % de ton temps d’entraînement ${per}${T[1][1] / tt >= .01 ? `, devant ${CATN[T[1][0]].toLowerCase().replace('wod', 'les WOD')} (${Math.round(T[1][1] / tt * 100)} %)` : ''}.`);
  }
  if (s.v === 'f') {
    const F = force(s.f, s.per), L = F.last, wk = F.ln.length > 1 ? Math.round((F.ln[F.ln.length - 1][0] - F.ln[0][0]) / 7) : 0, P = F.m.pull;
    const la = F.all[F.all.length - 1], old = F.all.slice(0, -1), mb = old.length ? Math.max(...old.map((x) => x[1])) : 0;
    if (F.S.length && old.length > 1 && la[1] >= mb * .995) add(95, 'star', 'str', la[1] > mb * 1.01 ? 'Nouveau meilleur niveau' : 'Ton meilleur niveau est revenu', P ? `${f1(la[1])} reps en moyenne le ${dd(la[0])}.` : `Un 1RM estimé de ${Math.round(la[1])} kg le ${dd(la[0])}, au-dessus ou au niveau de tout ce que tu as fait avant.`);
    else if (la && F.rec < F.max * .95 && !P) add(70, 'yoga', 'mob', 'Pas de course au record', `Tu es à ${Math.round(F.rec / F.max * 100)} % de ton meilleur niveau (${Math.round(F.max)} kg estimés). Après une pause, c’est normal : la qualité d’abord.`);
    if (L && NOW - L[0] > 40) add(85, 'cal', 'run', `Pas fait depuis le ${dl(L[0])}`, F.next ? `Ton plan le ramène le ${dd(F.next[0])}${F.next[1] ? `, à ${f1(F.next[1])} kg` : ''}. Rien à rattraper d’ici là.` : 'Il n’est pas dans ton plan en ce moment. Ses points t’attendent ici.');
    else if (F.next && F.next[0] > NOW) add(40, 'cal', 'run', `Prochaine fois : ${dl(F.next[0])}`, `Prévu à ${F.next[1] ? f1(F.next[1]) + ' kg' : 'la même difficulté'} dans ton plan.`);
    if (F.ln.length >= 3) { const d = F.ln[F.ln.length - 1][1] - F.ln[0][1], q = d / F.ln[0][1]; if (q > .05) add(80, 'up', 'qck', `${P ? '+' + f1(d) + ' rep' : '+' + Math.round(d) + ' kg'} sur la période`, `De ${f1(F.ln[0][1])} à ${f1(F.ln[F.ln.length - 1][1])} ${P ? 'reps par série' : 'kg de 1RM estimé'} en ${pl(wk || 1, 'semaine')} et ${F.ln.length} séances.`); else if (q > -.05) add(35, 'up', 'qck', 'Niveau stable', `Ton niveau bouge peu ${per} : ${F.S.length} séances autour de ${f1(avg(F.ln.map((x) => x[1])))} ${P ? 'reps' : 'kg estimés'}.`); }
    if (F.m.db && L && Math.max(...L[1].map((x) => x[1])) >= DB.dbMax - .5) add(65, 'flag', 'qck', 'Tes haltères arrivent au bout', `Dernière séance à ${f1(Math.max(...L[1].map((x) => x[1])))} kg. Pour continuer à progresser : plus de reps, une descente en 3 secondes, ou la barre.`);
    if (F.S.length) { const v = sum(F.S.flatMap((x) => x[1].map((y) => y[0] * (P ? 1 : y[1])))) * (F.m.db && !F.m.one ? 2 : 1); add(30, 'dumb', 'str', P ? `${nf(v)} tractions assistées` : `${f1(v / 1000)} ${v < 2000 ? 'tonne soulevée' : 'tonnes soulevées'}`, `${F.S.length} séances et ${sum(F.S.map((x) => x[1].length))} séries ${per}.`); }
    let bt = null as null | [number, number, number, number]; F.m.s.forEach((x) => x[1].forEach((y) => { const v = P ? y[0] : y[0] <= 16 ? e1(y[0], y[1]) : 0; if (!bt || v >= bt[0]) bt = [v, y[0], y[1], x[0]]; })); if (bt) add(25, 'star', 'str', P ? `Ta meilleure série : ${bt[1]} reps` : `Ta meilleure série : ${bt[1]} × ${f1(bt[2])} kg`, `Le ${dd(bt[3])}, toutes périodes confondues.`);
    if (P) add(75, 'flag', 'mob', 'Vers la première traction stricte', 'Quand tu tiens 3 séries de 8 à l’élastique, passe à un élastique plus fin. Les négatives lentes font le reste.');
  }
  if (s.v === 'q') {
    const Q = qstats(s), L = Q.L, ks = Q.ks, one = ks.size < 2, gl = goalOn(b, Q.gk ?? '');
    if (wkP(s.per) && a >= 7) { const w = s.per === 'sc', inW = (i: number) => i >= a - 7 && i <= b - 7, mine = (k: string) => s.q === 'all' || s.q === k
      const pv = sum(DB.q.filter((q) => inW(q[0]) && mine(q[3])).map((q) => q[2])) + sum([...DB.man, ...DB.sq].filter((q) => inW(q[0]) && mine(q[2])).map((q) => q[1])), np = DB.q.filter((q) => inW(q[0]) && mine(q[3])).length
      if (Q.tot || pv) add(99, Q.tot >= pv ? 'up' : 'chart', Q.tot >= pv ? 'qck' : 'run', `${nf(Q.tot)} reps ${w ? 'depuis lundi' : 'la semaine dernière'}`, `En ${pl(L.length, 'passage')}, contre ${nf(pv)} reps en ${pl(np, 'passage')} ${w ? (b - a < 6 ? 'la semaine dernière au même stade' : 'la semaine dernière') : 'la semaine d’avant'}.`)
      if (Q.goal.length) add(70, 'flag', 'str', `${pl(Q.ok.length, 'jour réussi', 'jours réussis')} sur ${Q.goal.length}`, 'La journée est réussie dès qu’un mouvement atteint son objectif. Aujourd’hui compte une fois la journée finie.') }
    if (L.length > 9) {
      const k = Math.max(4, Math.floor(L.length / 5)), z0 = avg(L.slice(0, k).map((q) => q[2])), z1 = avg(L.slice(-k).map((q) => q[2])); if (one && z1 > z0 * 1.25) add(80, 'up', 'qck', z1 > z0 * 1.8 ? 'Tes passages ont doublé' : 'Des passages plus longs', `De ${Math.round(z0)} à ${Math.round(z1)} reps d’un coup ${per}. Il te faut ${pl(Math.ceil(gl / z1), 'passage')} pour atteindre ${gl}, au lieu de ${Math.ceil(gl / z0)}.`);
      const gd = Q.goal, mo = gd.filter((i) => L.some((q) => q[0] === i && q[1] < 12)), no = gd.filter((i) => !mo.includes(i)), r = (A: number[]) => A.filter((i) => Q.ok.includes(i)).length; if (mo.length > 5 && no.length > 2 && r(mo) / mo.length > r(no) / no.length + .1) add(60, 'clk', 'run', 'Commencer le matin semble aider', `Avec un passage avant midi, tu atteins ton objectif ${r(mo)} jours sur ${mo.length}. Sans lui, ${r(no)} sur ${no.length}.${no.length < 10 ? ' Encore peu de jours, à suivre.' : ''}`);
      const st = sum(Object.values(Q.S)), sv = Object.keys(Q.S).filter((i) => Q.won(+i) && !Q.won(+i, false)).length; if (st > 50) add(45, 'dumb', 'str', 'Les séances comptent aussi', `${nf(st)} ${one ? (nameQ(L[0][3])).toLowerCase() : 'reps'} viennent de tes WOD et séances du plan. ${sv ? `Sans elles, ${pl(sv, 'journée serait restée', 'journées seraient restées')} sous l’objectif.` : ''}`);
      if (Q.full.length > 1) add(50, 'star', 'mob', `Ta meilleure semaine : ${nf(Q.W[Q.bw])}`, `Celle du ${dd(Q.bw)}. En moyenne, tu en fais ${nf(Q.avgW)} par semaine active.`);
      const w = L.filter((q) => q[0] < DB.qs - 45), nw = L.filter((q) => q[0] >= DB.qs); if (one && w.length > 20 && nw.length) { const f = (A: Pass[]) => sum(A.map((q) => q[2])) / Math.max(1, (A[A.length - 1][0] - A[0][0] + 1) / 7); add(90, 'chart', 'qck', f(nw) > f(w) ? 'Mieux que ta première vague' : 'Sur les traces de ta première vague', `Entre le ${dd(w[0][0])} et le ${dd(w[w.length - 1][0])}, tu faisais ${nf(f(w))} ${nameQ(L[0][3]).toLowerCase()} par semaine. Aujourd’hui, ${nf(f(nw))}.`); }
      if (ks.size > 1) add(85, 'yoga', 'mob', `${ks.size} mouvements différents`, `La journée est réussie dès qu’un mouvement atteint son objectif. Varier ménage tes épaules.`);
    }
  }
  if (s.v === 'c') {
    const R = runs(s.per), H = sameHeart(R), la = DB.runs[DB.runs.length - 1]; if (la && NOW - la[0] > 28) add(78, 'pause', 'mob', `En pause depuis le ${dl(la[0])}`, DB.nextRun ? `Ton plan la ramène le ${dd(DB.nextRun)}. Ce jour-là,` + ' repars au cœur et en minutes, pas à l’allure.' : DB.planEnd ? `Ton plan actuel court jusqu’au ${dd(DB.planEnd)}, sans course. À la reprise, repars au cœur et en minutes, pas à l’allure.` : 'À la reprise, repars au cœur et en minutes, pas à l’allure.');
    if (H && Math.abs(H.p0 - H.p1) > 6) add(95, 'heart', 'run', H.p1 < H.p0 ? 'Plus vite, au même cœur' : 'Plus lent, au même cœur', `Autour de ${H.c} bpm ${H.o ? 'dehors' : 'sur tapis'}, ton kilomètre prenait ${pc(H.p0)} ${H.s0}, puis ${pc(H.p1)} ${H.s1}. ${H.p1 < H.p0 ? 'Ton endurance a progressé.' : 'Coupures, chaleur, volume : l’écart se reprend avec des sorties régulières.'}`);
    if (R.length > 3) { const l = R.reduce((x, r) => r[1] > x[1] ? r : x); add(48, 'star', 'str', `Ta plus longue : ${hmn(l[1])}`, `Le ${dd(l[0])}, à ${pc(RM.pc.g(l))} au kilomètre et ${Math.round(l[3])} bpm.`); const W: Num = {}; R.forEach((r) => { W[mon0(r[0])] = (W[mon0(r[0])] || 0) + r[1]; }); const wv = Object.values(W); add(42, 'clk', 'oth', `${Math.round(avg(wv))} min par semaine courue`, `${R.length} sorties réparties sur ${pl(wv.length, 'semaine')} ${per}.`); }
    const y0 = DB.runs.filter((r) => r[4] && r[0] < NOW - 365), y1 = DB.runs.filter((r) => r[0] > NOW - 330); if (y0.length > 10 && y1.length > 10 && (s.per === '2a' || s.per === 'all')) { const h0 = avg(y0.map((r) => r[3])), h1 = avg(y1.map((r) => r[3])); if (h0 - h1 > 6) add(70, 'heart', 'mob', 'Tu cours plus en endurance', `${Math.round(h0)} bpm de moyenne avant, ${Math.round(h1)} cette année. C’est la bonne base pour courir longtemps.`); }
    const oN = R.filter((r) => r[4]).length; if (oN > 2 && R.length - oN > 2) add(40, 'chart', 'run', 'Compare le même terrain', `${oN} sorties dehors, ${R.length - oN} sur tapis. Le tapis flatte l’allure, regarde plutôt ton cœur.`);
  }
  return o.sort((x, y) => y.score - x.score).slice(0, 3).map((q) => ({ ...q, t: q.t.replace(/\.$/, ''), x: q.x.replace(/\.\.(?!\.)/g, '.') }));
}
return { NOW, YN, NP, JC, ML, TRK, CATN, RM, dt, wd, dd, mon0, sum, avg, nf, f1, hmn, hr, pc, pl, days, day, trained, wkP, range, qstats, quick, force, runs, sameHeart, scene, cards, nameQ, goalOn }
}
export type Stats = ReturnType<typeof makeStats>
