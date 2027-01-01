import type { Mode } from './types'

export interface Team { name: string; color: string; members: string[]; points: number }

export const shuffle = <T,>(a: T[], rnd = Math.random): T[] => {
  const b = [...a]
  for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [b[i], b[j]] = [b[j], b[i]] }
  return b
}

/** Mics per team: spare ones let more of a team sing at once, if it has the people. */
export const micsPerTeam = (mics: number, teams: number, members: number[]) =>
  Math.max(1, Math.min(Math.floor(mics / teams), ...members.map(m => Math.max(1, m))))

/** A team with two mics scores the average of its singers. */
export const teamScores = (scores: number[], per: number) =>
  Array.from({ length: scores.length / per }, (_, t) => Math.round(scores.slice(t * per, (t + 1) * per).reduce((a, b) => a + b, 0) / per))

/** Every chosen mode comes by once before any of them repeats. */
export function drawModes(modes: Mode[], rounds: number): Mode[] {
  const out: Mode[] = []
  while (out.length < rounds) out.push(...shuffle(modes))
  return out.slice(0, rounds)
}

/** One point per team you beat, half a point for a draw. */
export const roundPoints = (scores: number[]) =>
  scores.map((s, i) => scores.reduce((p, o, j) => i === j ? p : p + (s > o ? 1 : s === o ? 0.5 : 0), 0))
