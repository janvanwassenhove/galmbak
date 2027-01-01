import { audioContext } from './mics'

interface Bit { x: number; y: number; vx: number; vy: number; life: number; max: number; size: number; color: string; spin: number; paper: boolean }
const MAX = 260

/** Sparks and confetti. Time based, so a slow cast and a fast screen look alike. */
export class Particles {
  private bits: Bit[] = []
  spark(x: number, y: number, color: string, n: number, force = 90) {
    for (let i = 0; i < n && this.bits.length < MAX; i++) {
      const a = Math.random() * Math.PI * 2, v = force * (0.3 + Math.random())
      this.bits.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - force * 0.5, life: 0, max: 0.35 + Math.random() * 0.5, size: 1.5 + Math.random() * 2.5, color, spin: 0, paper: false })
    }
  }
  confetti(w: number, colors: string[], n: number) {
    for (let i = 0; i < n && this.bits.length < MAX; i++)
      this.bits.push({ x: Math.random() * w, y: -20, vx: (Math.random() - 0.5) * 90, vy: 90 + Math.random() * 150, life: 0, max: 6, size: 6 + Math.random() * 7, color: colors[i % colors.length], spin: Math.random() * 6, paper: true })
  }
  draw(c: CanvasRenderingContext2D, dt: number) {
    this.bits = this.bits.filter(b => (b.life += dt) < b.max)
    for (const b of this.bits) {
      b.x += b.vx * dt; b.y += b.vy * dt
      c.fillStyle = b.color
      if (b.paper) {
        b.x += Math.sin(b.life * 3 + b.spin) * 40 * dt
        c.save(); c.translate(b.x, b.y); c.rotate(b.spin + b.life * 2); c.scale(1, Math.cos(b.life * 5 + b.spin))
        c.fillRect(-b.size / 2, -b.size / 3, b.size, b.size * 0.66); c.restore()
      } else {
        b.vy += 160 * dt
        c.globalAlpha = 1 - b.life / b.max
        c.beginPath(); c.arc(b.x, b.y, b.size, 0, 7); c.fill()
        c.globalAlpha = 1
      }
    }
  }
}

const out = (level: number) => { const ac = audioContext(), g = ac.createGain(); void ac.resume(); g.gain.value = level; g.connect(ac.destination); return { ac, g } }

export function tick(high = false) {
  const { ac, g } = out(0.08), o = ac.createOscillator()
  o.type = 'triangle'; o.frequency.value = high ? 1320 : 660
  g.gain.setValueAtTime(0.08, ac.currentTime); g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + (high ? 0.5 : 0.07))
  o.connect(g); o.start(); o.stop(ac.currentTime + 0.5)
}

/** A hall clapping: many short bursts of noise, thinning out. */
export function applause(amount: number) {
  const { ac, g } = out(0.25), secs = 1.5 + amount * 2.5, rate = ac.sampleRate
  const buf = ac.createBuffer(2, rate * secs, rate)
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch)
    for (let i = 0; i < 60 + amount * 700; i++) {
      const at = Math.floor(Math.random() ** 1.5 * (secs - 0.05) * rate), v = (0.1 + Math.random() * 0.25) * (1 - at / d.length)
      for (let k = 0; k < rate * 0.02; k++) d[at + k] += (Math.random() * 2 - 1) * v * Math.exp(-k / (rate * 0.003))
    }
  }
  const s = ac.createBufferSource(), f = ac.createBiquadFilter()
  f.type = 'bandpass'; f.frequency.value = 1500; f.Q.value = 0.6
  s.buffer = buf; s.connect(f).connect(g); s.start()
}
