import { useEffect, useRef, useState } from 'react'
import { SCENES, startScene } from './lib/backdrop'
import { COLORS, type Mode, type Song } from './lib/types'

const hash = (s: Song) => [...s.title + s.artist].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7)
const colorsOf = (n: number) => [COLORS[n % 4], COLORS[(n + 1 + (n >>> 3) % 3) % 4]]
export const sceneOf = (s: Song) => s.scene ?? (hash(s) >>> 7) % SCENES.length
/** A clip when there is one, unless the song asks for the animation. */
export const hasClip = (s: Song) => !s.animated && (s.source?.kind === 'youtube' || (s.source?.kind === 'file' && s.source.isVideo))

/** The animated background, in the song's own two colours. */
export function Scene({ song }: { song: Song }) {
  const ref = useRef<HTMLCanvasElement>(null), scene = sceneOf(song), [a, b] = colorsOf(hash(song))
  useEffect(() => startScene(ref.current!, scene, a, b), [scene, a, b])
  return <canvas className="scene" key={`${scene}${a}${b}`} ref={ref} aria-hidden />
}

/** Drawn cover for songs without a video: four poster patterns, picked by the song's name. */
function Poster({ song }: { song: Song }) {
  const n = hash(song), [a, b] = colorsOf(n), id = `g${song.id}`
  const shape = (n >>> 5) % 4
  return <svg viewBox="0 0 320 180" preserveAspectRatio="xMidYMid slice" aria-hidden>
    <defs><linearGradient id={id} x1="0" y1="0" x2="1" y2="1"><stop stopColor={a} /><stop offset="1" stopColor={b} /></linearGradient></defs>
    <rect width="320" height="180" fill={`url(#${id})`} />
    <g fill="#070a18" stroke="#070a18" opacity=".82">
      {shape === 0 && Array.from({ length: 18 }, (_, i) => <path key={i} stroke="none" opacity=".4" d={`M160 200L${-140 + i * 36} -60h16z`} />)}
      {shape === 1 && Array.from({ length: 7 }, (_, i) => <circle key={i} cx="235" cy="120" r={16 + i * 26} fill="none" strokeWidth={9 - i} opacity=".55" />)}
      {shape === 2 && Array.from({ length: 21 }, (_, i) => { const h = 20 + Math.abs(Math.sin(i * 1.7 + n)) * 110; return <rect key={i} stroke="none" opacity=".5" x={8 + i * 15} y={180 - h} width="9" height={h} rx="4" /> })}
      {shape === 3 && Array.from({ length: 8 }, (_, i) => <path key={i} fill="none" strokeWidth="7" opacity=".45" d={`M-10 ${40 + i * 24}q42 -46 85 0t85 0 85 0 85 0`} />)}
    </g>
  </svg>
}

export function Cover({ song, big = false }: { song: Song; big?: boolean }) {
  const [size, setSize] = useState(big ? 'maxresdefault' : 'mqdefault'), [gone, setGone] = useState(false)
  const id = song.source?.kind === 'youtube' ? song.source.videoId : null
  const smaller = () => size === 'mqdefault' ? setGone(true) : setSize('mqdefault')
  return <div className="cover">
    <Poster song={song} />
    {/* YouTube answers a missing size with a tiny grey picture rather than an error. */}
    {id && !gone && <img src={`https://i.ytimg.com/vi/${id}/${size}.jpg`} alt="" loading="lazy" onError={smaller}
      onLoad={e => { if (e.currentTarget.naturalWidth <= 120) smaller() }} />}
  </div>
}

const PATHS: Record<Mode, string> = {
  classic: 'M12 3a4 4 0 0 1 4 4v5a4 4 0 0 1-8 0V7a4 4 0 0 1 4-4zM5 11a7 7 0 0 0 14 0M12 18v3M8 21h8',
  blind: 'M3 3l18 18M10 6c6-2 10 3 11 6-1 2-2 3-3 4M6 8c-2 1-3 3-3 4 2 4 6 6 10 5',
  memory: 'M5 7h14M5 12h5M15 12h4M5 17h9',
  pass: 'M4 8h13l-4-4M20 16H7l4 4',
  mix: 'M3 6h4l10 12h4M3 18h4l3-4M14 9l3-3h4M19 3l3 3-3 3M19 15l3 3-3 3',
  race: 'M5 21V4h13l-3 4 3 4H5',
  coop: 'M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM16 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM2 20c0-4 3-6 6-6s4 1 4 1 1-1 4-1 6 2 6 6',
}
export const ModeIcon = ({ mode }: { mode: Mode }) =>
  <svg className="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={PATHS[mode]} /></svg>
