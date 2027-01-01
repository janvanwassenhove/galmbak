import type { Mode } from './types'

export interface Team { name: string; color: string; members: string[]; points: number }

export const shuffle = <T,>(a: T[], rnd = Math.random): T[] => {
  const b = [...a]
  for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [b[i], b[j]] = [b[j], b[i]] }
  return b
}

/** Every chosen mode comes by once before any of them repeats. */
export function drawModes(modes: Mode[], rounds: number): Mode[] {
  const out: Mode[] = []
  while (out.length < rounds) out.push(...shuffle(modes))
  return out.slice(0, rounds)
}

/** One point per team you beat, half a point for a draw. */
export const roundPoints = (scores: number[]) =>
  scores.map((s, i) => scores.reduce((p, o, j) => i === j ? p : p + (s > o ? 1 : s === o ? 0.5 : 0), 0))
