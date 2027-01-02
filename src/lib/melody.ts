import type { Note, Song, Track } from './types'
import { mediaUrl } from './store'

/**
 * Finds the sung melody inside a finished mix. Voices sit in the middle of the stereo picture
 * and carry many harmonics, so per frame every semitone gets the sum of its harmonics, counting
 * what left and right share. The lyrics say when somebody sings; only those moments count.
 * An octave too high or low does no harm: scoring ignores octaves.
 */
const LOW = 43, COUNT = 40, SUB = 3, HARMONICS = 10

function fft(re: Float32Array, im: Float32Array) {
  const n = re.length
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1
    for (; j & bit; bit >>= 1) j ^= bit
    j ^= bit
    if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const a = (-2 * Math.PI) / len, wr = Math.cos(a), wi = Math.sin(a), half = len >> 1
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0
      for (let k = i; k < i + half; k++) {
        const xr = re[k + half] * cr - im[k + half] * ci, xi = re[k + half] * ci + im[k + half] * cr
        re[k + half] = re[k] - xr; im[k + half] = im[k] - xi; re[k] += xr; im[k] += xi
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t
      }
    }
  }
}

export class MelodyEar {
  private win: Float32Array
  private re: Float32Array
  private im: Float32Array
  private mag: Float32Array
  constructor(private rate: number, readonly size: number) {
    this.win = Float32Array.from({ length: size }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size))
    this.re = new Float32Array(size); this.im = new Float32Array(size); this.mag = new Float32Array(size / 2)
  }

  /** How strongly each semitone from LOW up is sung, or null in silence. */
  hear(left: Float32Array, right: Float32Array): Float32Array | null {
    const { size: n, re, im, mag } = this
    let loud = 0
    for (let i = 0; i < n; i++) { re[i] = left[i] * this.win[i]; im[i] = right[i] * this.win[i]; loud += left[i] * left[i] + right[i] * right[i] }
    if (loud / n < 1e-6) return null
    // Left and right go through one transform, as real and imaginary part, and are split after.
    fft(re, im)
    for (let k = 1; k < n / 2; k++) {
      const a = re[k], b = im[k], c = re[n - k], d = im[n - k]
      const lr = (a + c) / 2, li = (b - d) / 2, rr = (b + d) / 2, ri = (c - a) / 2
      const both = lr * lr + li * li + rr * rr + ri * ri, side = (lr - rr) ** 2 + (li - ri) ** 2
      const middle = both > 0 ? Math.max(0, 1 - (2.5 * side) / both) : 0
      const f = (k * this.rate) / n
      // Kick and bass live below the voice.
      mag[k] = Math.sqrt(Math.sqrt(both) * middle) * (f < 170 ? (f / 170) ** 2 : 1)
    }
    const out = new Float32Array(COUNT)
    let sum = 0
    for (let m = 0; m < COUNT; m++) {
      let best = 0
      for (let s = 0; s < SUB; s++) {
        const f0 = 440 * 2 ** ((LOW + m + (s - 1) / SUB - 69) / 12)
        let v = 0, w = 1
        for (let h = 1; h <= HARMONICS; h++, w *= 0.82) {
          const x = (f0 * h * n) / this.rate, i = Math.round(x)
          if (f0 * h > 5000 || i + 1 >= n / 2) break
          // A peak counts for what rises above its surroundings; noise does not.
          const gap = Math.max(2, Math.round((f0 * n) / this.rate / 2))
          const top = Math.max(mag[i - 1], mag[i], mag[i + 1]), around = (mag[Math.max(0, i - gap)] + mag[Math.min(n / 2 - 1, i + gap)]) / 2
          v += w * Math.max(0, top - around)
        }
        best = Math.max(best, v)
      }
      out[m] = best; sum += best
    }
    if (!sum) return null
    for (let m = 0; m < COUNT; m++) out[m] *= COUNT / sum
    return out
  }
}

/** Gathers what was heard during each syllable, and turns it into one tone per syllable. */
export class MelodyBook {
  private heard: Float32Array[]
  private frames: Uint16Array
  constructor(private notes: Note[]) {
    this.heard = notes.map(() => new Float32Array(COUNT)); this.frames = new Uint16Array(notes.length)
  }
  at(t: number) { return this.notes.findIndex(n => t >= n.t && t < n.t + n.d) }
  add(i: number, tones: Float32Array) { for (let m = 0; m < COUNT; m++) this.heard[i][m] += tones[m]; this.frames[i]++ }
  get filled() { return this.frames.reduce((s, f) => s + Number(f >= 3), 0) }

  /** The likeliest line through all syllables: strong tones, small steps, one register. */
  tones(): (number | null)[] {
    const use = this.notes.map((_, i) => i).filter(i => this.frames[i] >= 3)
    if (!use.length) return this.notes.map(() => null)
    const score = use.map(i => { const top = Math.max(...this.heard[i]); return Float32Array.from(this.heard[i], v => v / (top || 1)) })
    const total = new Float32Array(COUNT)
    score.forEach(s => s.forEach((v, m) => { total[m] += v ** 4 }))
    const centre = total.reduce((s, v, m) => s + v * m, 0) / (total.reduce((s, v) => s + v, 0) || 1)
    let cost = Float32Array.from(score[0], (v, m) => v - 0.008 * Math.abs(m - centre))
    const from: Uint8Array[] = []
    for (let k = 1; k < use.length; k++) {
      // After a breath the melody may start anywhere.
      const rest = this.notes[use[k]].t - (this.notes[use[k - 1]].t + this.notes[use[k - 1]].d) > 0.6
      const next = new Float32Array(COUNT), back = new Uint8Array(COUNT)
      for (let m = 0; m < COUNT; m++) {
        let best = -1e9
        for (let p = 0; p < COUNT; p++) {
          const v = cost[p] - Math.min(12, Math.abs(m - p)) * (rest ? 0.004 : 0.018)
          if (v > best) { best = v; back[m] = p }
        }
        next[m] = best + score[k][m] - 0.008 * Math.abs(m - centre)
      }
      from.push(back); cost = next
    }
    let m = cost.indexOf(Math.max(...cost))
    const out: (number | null)[] = this.notes.map(() => null)
    for (let k = use.length - 1; k >= 0; k--) {
      const i = use[k], clear = this.heard[i][m] / this.frames[i]
      // No tone stands out: better no tone than a wrong one.
      out[i] = clear > 1.45 ? LOW + m : null
      if (k) m = from[k - 1][m]
    }
    return out
  }

  write(track: Track): { track: Track; found: number } {
    const tones = this.tones()
    let i = 0
    return {
      found: tones.filter(t => t !== null).length,
      track: track.map(l => l.map(n => { const t = tones[i++]; return { ...n, pitch: t, type: n.type === 'rap' && t !== null ? 'normal' as const : n.type } })),
    }
  }
}

const breathe = () => new Promise(r => setTimeout(r))

/** Reads a file of your own from start to end, much faster than it plays. */
export async function learnFromFile(song: Song, progress: (part: number) => void, alive: () => boolean): Promise<{ tracks: Track[]; found: number } | null> {
  if (song.source?.kind !== 'file') return null
  const data = song.source.blob ? await song.source.blob.arrayBuffer() : await (await fetch(mediaUrl(song.id))).arrayBuffer()
  const rate = 22050, size = 2048, hop = 441
  const audio = await new OfflineAudioContext(2, 1, rate).decodeAudioData(data)
  const left = audio.getChannelData(0), right = audio.numberOfChannels > 1 ? audio.getChannelData(1) : left
  const ear = new MelodyEar(rate, size), books = song.tracks.map(t => new MelodyBook(t.flat()))
  for (let i = 0, n = 0; i + size < left.length; i += hop) {
    const t = (i + size / 2) / rate - song.offset, where = books.map(b => b.at(t))
    if (where.every(w => w < 0)) continue
    const tones = ear.hear(left.subarray(i, i + size), right.subarray(i, i + size))
    if (tones) where.forEach((w, b) => { if (w >= 0) books[b].add(w, tones) })
    if (++n % 100 === 0) { progress(i / left.length); await breathe(); if (!alive()) return null }
  }
  const done = books.map((b, i) => b.write(song.tracks[i]))
  return { tracks: done.map(d => d.track), found: done.reduce((s, d) => s + d.found, 0) }
}

export interface Tap { hear(): Float32Array | null; delay: number; close(): void }

/** Listens to what this very window plays. Nothing is recorded. */
export async function tapOwnSound(ac: AudioContext): Promise<Tap> {
  let stream: MediaStream
  try {
    stream = await navigator.mediaDevices.getDisplayMedia({
      video: true, audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      // Chrome asks which tab; these point it at this one, and keep the sound on the speakers.
      ...{ preferCurrentTab: true, selfBrowserSurface: 'include', suppressLocalAudioPlayback: false },
    } as DisplayMediaStreamOptions)
  } catch { throw new Error('Meeluisteren is niet toegestaan. Kies dit tabblad en zet “Tabbladaudio delen” aan.') }
  stream.getVideoTracks().forEach(t => t.stop())
  if (!stream.getAudioTracks().length) throw new Error('Er kwam geen geluid mee. Zet bij het delen “Tabbladaudio delen” aan.')
  await ac.resume()
  const src = ac.createMediaStreamSource(new MediaStream(stream.getAudioTracks())), split = ac.createChannelSplitter(2), size = 4096
  // Without this, a mono source would land on the left only and look like it is off centre.
  const stereo = ac.createGain()
  stereo.channelCount = 2; stereo.channelCountMode = 'explicit'
  src.connect(stereo).connect(split)
  const ears = [0, 1].map(ch => { const a = ac.createAnalyser(); a.fftSize = size; split.connect(a, ch); return a })
  const buf = ears.map(() => new Float32Array(size)), ear = new MelodyEar(ac.sampleRate, size)
  return {
    hear: () => { ears.forEach((a, i) => a.getFloatTimeDomainData(buf[i])); return ear.hear(buf[0], buf[1]) },
    delay: size / 2 / ac.sampleRate + 0.03,
    close: () => { src.disconnect(); stream.getTracks().forEach(t => t.stop()) },
  }
}
