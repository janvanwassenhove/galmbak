import { audioContext } from './mics'
import { trackEnd } from './engine'
import { mediaUrl } from './store'
import type { Song } from './types'

/** One clock and one set of controls for YouTube, local files and the built-in synth. */
export interface Media {
  play(): void
  pause(): void
  seek(t: number): void
  /** Seconds into the media. Smooth, and standing still while it buffers or shows an ad. */
  time(): number
  playing(): boolean
  ended(): boolean
  /** Seconds, or 0 while unknown. */
  duration(): number
  mute(): void
  title(): string
  destroy(): void
}

/** YouTube reports its position in steps. This fills the gaps without running ahead. */
export class SmoothClock {
  private raw = -1
  private at = 0
  private out = 0
  read(raw: number, playing: boolean, now: number): number {
    if (raw !== this.raw) { this.raw = raw; this.at = now }
    const guess = playing ? raw + Math.min(0.5, (now - this.at) / 1000) : raw
    // A small step back is jitter: hold still. A large one is a real jump.
    this.out = guess < this.out && this.out - guess < 0.3 ? this.out : guess
    return this.out
  }
}

let api: Promise<any> | null = null
function youtubeApi(): Promise<any> {
  return api ??= new Promise((ok, no) => {
    const w = window as any
    if (w.YT?.Player) return ok(w.YT)
    w.onYouTubeIframeAPIReady = () => ok(w.YT)
    const s = document.createElement('script')
    s.src = 'https://www.youtube.com/iframe_api'
    s.onerror = () => { api = null; s.remove(); no(new Error('YouTube is niet bereikbaar. Is er internet?')) }
    document.head.append(s)
  })
}

const YT_ERRORS: Record<number, string> = {
  2: 'Deze YouTube-link klopt niet.',
  5: 'YouTube kan deze video hier niet afspelen.',
  100: 'Deze video bestaat niet meer of is privé.',
  101: 'De eigenaar laat deze video niet buiten YouTube afspelen. Kies een andere upload, bijvoorbeeld een karaoke- of lyricversie.',
  153: 'YouTube weigert de speler. Open mITySing via http://localhost:5179, niet als los bestand.',
}
YT_ERRORS[150] = YT_ERRORS[101]

async function youtube(host: HTMLElement, videoId: string, onError: (m: string) => void): Promise<Media> {
  const YT = await youtubeApi()
  const el = document.createElement('div')
  host.replaceChildren(el)
  const player: any = await new Promise((ok, no) => {
    const p = new YT.Player(el, {
      videoId, width: '100%', height: '100%',
      playerVars: { controls: 0, disablekb: 1, playsinline: 1, rel: 0, iv_load_policy: 3, origin: location.origin },
      events: {
        onReady: () => ok(p),
        onError: (e: any) => { const m = YT_ERRORS[e.data] ?? `YouTube gaf fout ${e.data}.`; onError(m); no(new Error(m)) },
      },
    })
  })
  const clock = new SmoothClock()
  const state = () => player.getPlayerState?.()
  return {
    play: () => player.playVideo(),
    pause: () => player.pauseVideo(),
    seek: t => player.seekTo(Math.max(0, t), true),
    time: () => clock.read(player.getCurrentTime?.() ?? 0, state() === 1, performance.now()),
    playing: () => state() === 1,
    ended: () => state() === 0,
    duration: () => player.getDuration?.() ?? 0,
    mute: () => player.mute(),
    title: () => player.getVideoData?.()?.title ?? '',
    destroy: () => player.destroy(),
  }
}

/** The videos in a public or unlisted list, as the player itself reports them (200 at most). */
export async function playlistVideos(host: HTMLElement, list: string): Promise<string[]> {
  const YT = await youtubeApi()
  const el = document.createElement('div')
  host.replaceChildren(el)
  const failed = 'Deze afspeellijst is leeg, privé of bestaat niet. Zet haar op openbaar of verborgen.'
  let player: any
  try {
    return await new Promise((ok, no) => {
      const read = (left: number) => {
        const ids: string[] = player.getPlaylist?.() ?? []
        if (ids.length) ok(ids)
        else if (left) setTimeout(read, 300, left - 1)
        else no(new Error(failed))
      }
      player = new YT.Player(el, {
        width: '100%', height: '100%', playerVars: { listType: 'playlist', list, origin: location.origin },
        events: { onReady: () => read(30), onError: () => {} },
      })
      setTimeout(() => no(new Error(failed)), 20000)
    })
  } finally { player?.destroy?.() }
}

/** Singers are mixed in the middle: keep the bass, the sides, and a trace of the rest. */
function softenSinger(el: HTMLMediaElement): () => void {
  const ac = audioContext()
  void ac.resume()
  const gain = (v: number) => { const g = ac.createGain(); g.gain.value = v; return g }
  const src = ac.createMediaElementSource(el), stereo = gain(1), split = ac.createChannelSplitter(2)
  stereo.channelCount = 2; stereo.channelCountMode = 'explicit'
  src.connect(stereo).connect(split)
  const left = gain(0.5), right = gain(0.5), minus = gain(-0.5), mid = gain(1), side = gain(1.5), out = ac.createGain()
  split.connect(left, 0); split.connect(right, 1); split.connect(minus, 1)
  left.connect(mid); right.connect(mid); left.connect(side); minus.connect(side)
  // Two gentle filters in a row, so the bass stays and the voice above it goes.
  const pass = (type: BiquadFilterType, from: AudioNode) => [0, 1].reduce<AudioNode>(n => { const f = ac.createBiquadFilter(); f.type = type; f.frequency.value = 170; return n.connect(f) }, from)
  pass('lowpass', mid).connect(out); pass('highpass', side).connect(out); mid.connect(gain(0.1)).connect(out)
  out.connect(ac.destination)
  return () => { src.disconnect(); out.disconnect() }
}

function file(host: HTMLElement, id: string, blob: Blob | undefined, isVideo: boolean, soft: boolean, onError: (m: string) => void): Media {
  const el = document.createElement(isVideo ? 'video' : 'audio')
  const url = blob ? URL.createObjectURL(blob) : mediaUrl(id)
  el.src = url
  el.onerror = () => onError('Dit bestand kan de browser niet afspelen. MP3, M4A, MP4 en WebM werken.')
  host.replaceChildren(el)
  const clock = new SmoothClock(), undo = soft ? softenSinger(el) : () => {}
  return {
    play: () => void el.play().catch(() => {}),
    pause: () => el.pause(),
    seek: t => { el.currentTime = Math.max(0, t) },
    time: () => clock.read(el.currentTime, !el.paused && el.readyState > 2, performance.now()),
    playing: () => !el.paused && el.readyState > 2,
    ended: () => el.ended,
    duration: () => Number.isFinite(el.duration) ? el.duration : 0,
    mute: () => { el.muted = true },
    title: () => '',
    destroy: () => { undo(); el.pause(); el.removeAttribute('src'); if (blob) URL.revokeObjectURL(url); el.remove() },
  }
}

function synth(song: Song): Media {
  const ctx = audioContext()
  const end = Math.max(...song.tracks.map(trackEnd)) + 1.5
  let out: GainNode | null = null
  let from = 0, started = 0, on = false
  const time = () => on ? Math.min(end, from + Math.max(0, ctx.currentTime - started)) : from
  const stop = () => { from = time(); on = false; out?.disconnect(); out = null }
  const tone = (midi: number, t: number, d: number, type: OscillatorType, level: number) => {
    const o = ctx.createOscillator(), g = ctx.createGain()
    o.type = type
    o.frequency.value = 440 * 2 ** ((midi - 69) / 12)
    g.gain.setValueAtTime(0, t)
    g.gain.linearRampToValueAtTime(level, t + 0.02)
    g.gain.setValueAtTime(level, t + Math.max(0.03, d - 0.05))
    g.gain.linearRampToValueAtTime(0, t + d)
    o.connect(g).connect(out!)
    o.start(t); o.stop(t + d)
  }
  const play = () => {
    if (on) return
    void ctx.resume()
    out = ctx.createGain()
    out.gain.value = 0.5
    out.connect(ctx.destination)
    started = ctx.currentTime + 0.05
    on = true
    const first = song.tracks[0][0][0].t
    for (let i = 4; i > 0; i--) {
      const t = first - i * 0.55
      if (t >= from) tone(84, started + t - from, 0.06, 'square', 0.12)
    }
    for (const n of song.tracks.flat(2)) {
      if (n.t < from || n.pitch === null) continue
      tone(n.pitch, started + n.t - from, n.d, 'triangle', 0.5)
      tone(n.pitch - 12, started + n.t - from, n.d, 'sine', 0.25)
    }
  }
  return {
    play, pause: stop, time,
    seek: t => { const was = on; stop(); from = Math.max(0, t); if (was) play() },
    playing: () => on, ended: () => time() >= end, duration: () => end, mute: () => {}, title: () => '', destroy: stop,
  }
}

export async function openMedia(song: Song, host: HTMLElement, onError: (m: string) => void): Promise<Media> {
  if (!song.source) throw new Error('Aan dit nummer hangt nog geen video. Koppel er eerst een.')
  if (song.source.kind === 'youtube') return youtube(host, song.source.videoId, onError)
  if (song.source.kind === 'file') return file(host, song.id, song.source.blob, song.source.isVideo, !!song.source.soft, onError)
  return synth(song)
}
