import type { RepoConfig } from '../lib/github'
import { MOVES } from '../lib/mobility'
import type { SItem } from '../lib/sessionModel'
import { DemoVideo } from './Media'
import { useLibMove } from './MoveInfo'
import { Ic, type IconName } from './ui'

// mobilité sans visuel propre : fiche de la bibliothèque qui porte les 2 images
const MOB_IMG: Record<string, string> = { 'knee-to-chest': 'One_Knee_To_Chest', 'supine-figure-4': 'Lying_Glute', 'childs-pose': 'Childs_Pose', 'glute-bridge': 'Butt_Lift_Bridge' }

/** Visuel d'un mouvement : vidéo si elle existe, sinon les 2 images, sinon les consignes. */
export function useItemVisual(config: RepoConfig, it: SItem) {
  const mob = it.mob ?? (it.mobId ? MOVES[it.mobId] : undefined)
  const own = mob?.img?.length ? mob.img : null
  const libId = it.mob ? (mob?.yt || own ? null : MOB_IMG[mob!.id]) : it.libId
  const garmin = it.mob ? (mob?.yt || own ? null : mob?.garmin) : it.garmin
  const r = useLibMove(config, libId, garmin)
  const m = r?.mv
  const video = (it.mob && mob?.yt ? `https://youtu.be/${mob.yt}` : null) ?? r?.video ?? m?.video ?? (m?.yt ? `https://youtu.be/${m.yt}` : null) ?? m?.mkVid ?? (it.yt ? `https://youtu.be/${it.yt}` : null) ?? (mob?.yt ? `https://youtu.be/${mob.yt}` : null)
  const img = own ?? (m?.img?.length ? m.img : m?.mkImg ? [m.mkImg] : null)
  const how = it.how?.length ? it.how : mob?.how?.length ? mob.how : m?.how ?? []
  return { loading: !r && !own && !(it.mob && mob?.yt), video, img, how }
}

export function ItemMedia({ config, it, h, big, icon = 'dumb', color = 'var(--muted)', videoFirst = true }: { config: RepoConfig; it: SItem; h: number; big?: boolean; icon?: IconName; color?: string; videoFirst?: boolean }) {
  const v = useItemVisual(config, it)
  if (v.video && videoFirst) return <div style={{ borderRadius: big ? 16 : 12, overflow: 'hidden' }}><DemoVideo url={v.video} /></div>
  if (v.img?.length) return (
    <div className={`sj-media${big ? ' big' : ''}`} style={{ gridTemplateColumns: `repeat(${Math.min(2, v.img.length)}, minmax(0, 1fr))`, height: h }}>
      {v.img.slice(0, 2).map((s, k) => <img key={s} src={s} alt={k ? '' : `${it.name}, position de départ`} loading="lazy" style={s.includes('movekit.com') ? { objectFit: 'contain', background: '#E8E8E8' } : undefined} />)}
    </div>
  )
  const yt = v.video?.match(/(?:youtu\.be\/|v=|embed\/)([\w-]{11})/)?.[1]
  if (yt) return (
    <div style={{ position: 'relative', height: h, borderRadius: big ? 16 : 12, overflow: 'hidden', background: '#000' }}>
      <img src={`https://i.ytimg.com/vi/${yt}/hqdefault.jpg`} alt={`${it.name}, vidéo`} loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover', opacity: 0.9 }} />
      <span style={{ position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%, -50%)', width: 48, height: 48, borderRadius: 24, background: 'rgba(0,0,0,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Ic n="play" s={20} c="#fff" /></span>
    </div>
  )
  return (
    <div style={{ height: big ? h : Math.min(h, 110), borderRadius: big ? 16 : 12, background: 'linear-gradient(160deg, var(--surface-2), var(--surface))', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 8, color: 'var(--muted)' }}>
      <Ic n={icon} s={big ? 40 : 30} c={color} w={1.6} />
      <span style={{ fontSize: 12 }}>{v.loading ? 'Chargement…' : 'Consignes ci-dessous'}</span>
    </div>
  )
}
