import { readJson, readJsonWithSha, writeJson, type RepoConfig } from './github'

type W = Record<string, { kg: number }>
/** Pesées : celles de Garmin et celles saisies dans l'app. */
export async function loadWeights(c: RepoConfig) {
  const [g, m] = await Promise.all([readJson<W>(c, 'data/health/weight.json', {}), readJsonWithSha<W>(c, 'data/health/weight_manual.json', {})])
  return { all: Object.entries({ ...g, ...m.data }).map(([d, x]) => ({ d, kg: x.kg })).sort((a, b) => a.d.localeCompare(b.d)), manual: m.data, sha: m.sha }
}
export async function saveWeight(c: RepoConfig, day: string, kg: number) {
  const w = await loadWeights(c)
  await writeJson(c, 'data/health/weight_manual.json', { ...w.manual, [day]: { kg: Math.round(kg * 10) / 10 } }, w.sha, `santé: pesée du ${day}`)
}
