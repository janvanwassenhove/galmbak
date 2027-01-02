/** Sends one singer to the speakers: open only while they sing, with some hall, and never howling. */
export class Voice {
  private readonly gate: GainNode
  private readonly level: GainNode
  private readonly wet: GainNode
  private readonly nodes: AudioNode[]
  private want = 0
  private openUntil = 0
  private steady: { midi: number; since: number } | null = null
  private mutedUntil = 0

  constructor(private ac: AudioContext, source: AudioNode, channel: number) {
    const low = ac.createBiquadFilter(), limit = ac.createDynamicsCompressor(), hall = ac.createConvolver()
    this.gate = ac.createGain(); this.level = ac.createGain(); this.wet = ac.createGain()
    this.gate.gain.value = 0; this.level.gain.value = 0
    // Thumps and handling noise go; one voice, in the middle.
    low.type = 'highpass'; low.frequency.value = 110
    this.gate.channelCount = 1; this.gate.channelCountMode = 'explicit'
    limit.threshold.value = -14; limit.ratio.value = 20; limit.attack.value = 0.002; limit.release.value = 0.15
    hall.buffer = Voice.hall(ac)
    source.connect(this.gate, channel)
    this.gate.connect(low).connect(this.level)
    this.level.connect(limit)
    this.level.connect(hall).connect(this.wet).connect(limit)
    limit.connect(ac.destination)
    this.nodes = [this.gate, low, this.level, hall, this.wet, limit]
  }

  private static halls = new WeakMap<AudioContext, AudioBuffer>()
  private static hall(ac: AudioContext): AudioBuffer {
    let b = Voice.halls.get(ac)
    if (!b) {
      const n = Math.floor(ac.sampleRate * 1.6)
      b = ac.createBuffer(2, n, ac.sampleRate)
      for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = Math.floor(ac.sampleRate * 0.012); i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 3 }
      Voice.halls.set(ac, b)
    }
    return b
  }

  set(volume: number, reverb: number) {
    this.want = volume
    this.level.gain.setTargetAtTime(volume * volume * 1.6, this.ac.currentTime, 0.03)
    this.wet.gain.setTargetAtTime(reverb * 0.9, this.ac.currentTime, 0.03)
  }

  get howling() { return this.ac.currentTime < this.mutedUntil }

  /** Called with everything the mic hears. */
  follow(loud: boolean, level: number, midi: number | null) {
    const now = this.ac.currentTime
    if (loud) this.openUntil = now + 0.35
    // A loud tone that does not waver for over a second is the speakers feeding the mic, not a singer.
    if (this.want > 0 && level > 0.2 && midi !== null) {
      if (!this.steady || Math.abs(midi - this.steady.midi) > 0.12) this.steady = { midi, since: now }
      else if (now - this.steady.since > 1.2) { this.mutedUntil = now + 3; this.steady = null }
    } else this.steady = null
    const open = now < this.openUntil && !this.howling
    this.gate.gain.setTargetAtTime(open ? 1 : 0, now, open ? 0.005 : 0.04)
  }

  close() { this.nodes.forEach(n => n.disconnect()) }
}
