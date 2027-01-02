export type NoteType = 'normal' | 'golden' | 'freestyle' | 'rap'

/** Times are seconds in the media itself, before the song's own `offset`. */
export interface Note {
  t: number
  d: number
  /** MIDI number. Null when nobody has recorded the melody yet: only timing is scored. */
  pitch: number | null
  text: string
  type: NoteType
}
export type Line = Note[]
export type Track = Line[]

export type Source =
  | { kind: 'youtube'; videoId: string }
  | { kind: 'file'; /** Only until it is saved. */ blob?: Blob; isVideo: boolean; /** Turn the singer down while playing. */ soft?: boolean }
  | { kind: 'synth' }

export interface Song {
  id: string
  title: string
  artist: string
  source: Source | null
  /** Seconds added to note times: positive when the lyrics come too early. */
  offset: number
  /** One track, or two for a duet. */
  tracks: Track[]
  /** Show the animated scene even though there is a clip. Without a clip it always shows. */
  animated?: boolean
  /** Index in SCENES; the song's name picks one until somebody does. */
  scene?: number
  /** Why the automatic match needs a human eye. Gone once somebody approved it. */
  check?: string
  /** The tones were worked out from the music, not written or sung in. */
  autoMelody?: boolean
  /** Who put the text in place. `true` is from version 0.11, which was too sure of itself: that is done again. */
  synced?: 'hand' | 'app' | true
  /** Seconds, of the recording the text was timed on. */
  textLength?: number
  /** The same song without the singer. `transpose`: semitones it is higher than the original. */
  karaoke?: { source: Source; offset: number; transpose?: number; animated?: boolean }
  addedAt: number
}

export interface Player { name: string; color: string; mic: number }

export type Mode = 'classic' | 'blind' | 'memory' | 'pass' | 'race' | 'coop' | 'mix'

export const COLORS = ['#ff5d3b', '#3fd0ff', '#ffc940', '#ff7ac6']
/** Beside the colour, in the same order. */
export const SHAPES = ['circle', 'triangle', 'square', 'diamond'] as const
