import type { Note, Song, Track } from './types'

/** "tone:beats:text" per note, one string per line. Both songs are in the public domain. */
function build(lines: string[], bpm: number, start: number): Track {
  const beat = 60 / bpm
  let t = start
  return lines.map(l => l.split('|').map((s): Note => {
    const [pitch, beats, text] = s.split(':')
    const d = Number(beats) * beat
    const note: Note = { t, d: d * 0.92, pitch: Number(pitch), text, type: 'normal' }
    t += d
    return note
  }))
}

const song = (id: string, artist: string, title: string, tracks: Track[]): Song =>
  ({ id, artist, title, tracks, offset: 0, source: { kind: 'synth' }, addedAt: 0 })

const jacob = (start: number) => build([
  '60:1:Va|62:1:der|64:1: Ja|60:1:cob,|60:1: va|62:1:der|64:1: Ja|60:1:cob,',
  '64:1:slaapt|65:1: gij|67:2: nog,|64:1: slaapt|65:1: gij|67:2: nog?',
  '67:.5:Al|69:.5:le|67:.5: klok|65:.5:ken|64:1: lui|60:1:den,|67:.5: al|69:.5:le|67:.5: klok|65:.5:ken|64:1: lui|60:1:den.',
  '60:1:Bim|55:1: bam|60:2: bom,|60:1: bim|55:1: bam|60:2: bom.',
], 100, start)

export const demoSongs: Song[] = [
  song('demo-jacob', 'Volksliedje', 'Vader Jacob', [[...jacob(3), ...jacob(3 + 32 * 0.6)]]),
  song('demo-freude', 'Beethoven & Schiller', 'Ode an die Freude', [build([
    '64:1:Freu|64:1:de,|65:1: schö|67:1:ner|67:1: Göt|65:1:ter|64:1:fun|62:1:ken,',
    '60:1:Toch|60:1:ter|62:1: aus|64:1: E|64:1.5:ly|62:.5:si|62:2:um,',
    '64:1:wir|64:1: be|65:1:tre|67:1:ten|67:1: feu|65:1:er|64:1:trun|62:1:ken,',
    '60:1:Himm|60:1:li|62:1:sche,|64:1: dein|62:1.5: Hei|60:.5:lig|60:2:tum.',
  ], 112, 3)]),
]
