import type { Heard } from './engine'
import { detectPitch, rms } from './pitch'
import { Voice } from './voice'
import { MAX_MICS, type MicSetup } from './store'

let ctx: AudioContext | null = null
export const audioContext = () => ctx ??= new AudioContext({ latencyHint: 'interactive' })

/** Everything a browser does to make a call sound better ruins singing. */
const raw = (deviceId: string): MediaStreamConstraints => ({
  audio: {
    ...(deviceId && deviceId !== 'default' ? { deviceId: { exact: deviceId } } : {}),
    channelCount: { ideal: 2 },
    echoCancellation: false, noiseSuppression: false, autoGainControl: false,
  },
})

export class Mic {
  level = 0
  private buf: Float32Array<ArrayBuffer>
  private recent: number[] = []
  constructor(private node: AnalyserNode, readonly voice?: Voice) { this.buf = new Float32Array(node.fftSize) }

  hear(gate: number): Heard {
    const h = this.listen(gate)
    this.voice?.follow(h.voiced, this.level, h.midi)
    return h
  }

  private listen(gate: number): Heard {
    this.node.getFloatTimeDomainData(this.buf)
    this.level = rms(this.buf)
    if (this.level < gate) { this.recent = []; return { voiced: false, midi: null } }
    const p = detectPitch(this.buf, this.node.context.sampleRate)
    if (!p) { this.recent = []; return { voiced: true, midi: null } }
    // The median of three frames drops single octave slips.
    this.recent = [...this.recent, p.midi].slice(-3)
    return { voiced: true, midi: [...this.recent].sort((a, b) => a - b)[this.recent.length >> 1] }
  }
}

export interface MicSet { mics: Mic[]; close(): void }

/**
 * Opens each device once, even when a SingStar-style receiver carries two singers on it.
 * With `aloud`, each mic can also be sent to the speakers.
 */
export async function openMics(setups: MicSetup[], aloud = false): Promise<MicSet> {
  if (!navigator.mediaDevices) throw new Error('Micro’s werken alleen via http://localhost of https.')
  const ac = audioContext()
  await ac.resume()
  const streams = new Map<string, { stream: MediaStream; split: ChannelSplitterNode; src: MediaStreamAudioSourceNode }>()
  const nodes: AudioNode[] = [], voices: Voice[] = []
  let current = ''
  const close = () => {
    nodes.forEach(n => n.disconnect())
    voices.forEach(v => v.close())
    for (const s of streams.values()) { s.src.disconnect(); s.stream.getTracks().forEach(t => t.stop()) }
  }
  try {
    const mics: Mic[] = []
    for (const m of setups) {
      current = m.label
      let s = streams.get(m.deviceId)
      if (!s) {
        const stream = await navigator.mediaDevices.getUserMedia(raw(m.deviceId))
        const src = ac.createMediaStreamSource(stream), split = ac.createChannelSplitter(2)
        src.connect(split)
        s = { stream, src, split }
        streams.set(m.deviceId, s)
      }
      const a = ac.createAnalyser()
      a.fftSize = 2048
      a.smoothingTimeConstant = 0
      if (m.channel === 'mono') s.src.connect(a)
      else s.split.connect(a, m.channel)
      nodes.push(a)
      const voice = aloud ? new Voice(ac, m.channel === 'mono' ? s.src : s.split, m.channel === 'mono' ? 0 : m.channel) : undefined
      if (voice) voices.push(voice)
      mics.push(new Mic(a, voice))
    }
    return { mics, close }
  } catch (e) {
    close()
    const name = (e as Error).name
    throw new Error(
      name === 'NotAllowedError' ? 'De browser mag de micro niet gebruiken. Klik op het slotje in de adresbalk en sta de micro toe.'
      : name === 'NotFoundError' || name === 'OverconstrainedError' ? `“${current}” is niet meer aangesloten. Kijk bij Micro’s.`
      : `De micro “${current}” opent niet: ${(e as Error).message}`)
  }
}

export async function listMics(): Promise<MediaDeviceInfo[]> {
  // Names stay hidden until access has been granted once.
  const s = await navigator.mediaDevices.getUserMedia(raw('default'))
  s.getTracks().forEach(t => t.stop())
  const all = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'audioinput')
  const real = all.filter(d => d.deviceId !== 'default' && d.deviceId !== 'communications')
  return real.length ? real : all
}

export const asMics = (d: { deviceId: string; label: string }, n: number): MicSetup[] => {
  const label = d.label || 'Micro', deviceId = d.deviceId
  return n === 1 ? [{ deviceId, label, channel: 'mono' }]
    : n === 2 ? [{ deviceId, label: `${label} (links)`, channel: 0 }, { deviceId, label: `${label} (rechts)`, channel: 1 }] : []
}

/** Everything plugged in, leaving out the laptop's own mic and webcams when there is a real one. */
export function suggestMics(devices: { deviceId: string; label: string }[]): MicSetup[] {
  const real = devices.filter(d => !/built-?in|internal|intern|array|matrix|webcam|camera|stereo ?mix|virtual|monitor of/i.test(d.label))
  return (real.length ? real : devices.slice(0, 1))
    .flatMap(d => asMics(d, /singstar|usbmic/i.test(d.label) ? 2 : 1)).slice(0, MAX_MICS)
}

export const median = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1]

/**
 * Plays beeps and listens for them in a mic held near the TV. What it finds is the whole
 * trip: casting, TV processing, air, the mic and our own analysis.
 */
export async function measureLatency(mic: Mic, gate: number, onBeep: (i: number) => void): Promise<number> {
  const ac = audioContext()
  const found: number[] = []
  for (let i = 0; i < 5; i++) {
    onBeep(i)
    const at = ac.currentTime + 0.15
    const o = ac.createOscillator(), g = ac.createGain()
    o.frequency.value = 880
    g.gain.value = 0.6
    o.connect(g).connect(ac.destination)
    o.start(at); o.stop(at + 0.25)
    let heard = 0
    while (ac.currentTime < at + 3) {
      await new Promise(requestAnimationFrame)
      const h = mic.hear(gate)
      if (!heard && ac.currentTime > at && h.midi !== null && Math.abs(h.midi - 81) < 1) { heard = ac.currentTime - at; found.push(heard) }
      if (heard && ac.currentTime > at + heard + 0.6) break
    }
  }
  if (found.length < 3) throw new Error('Te weinig piepjes gehoord. Houd de micro dichter bij de tv of zet het geluid luider.')
  const m = median(found)
  if (found.filter(f => Math.abs(f - m) < 0.12).length < 3) throw new Error('De metingen liggen te ver uit elkaar. Probeer het opnieuw in een stillere kamer.')
  return m
}
