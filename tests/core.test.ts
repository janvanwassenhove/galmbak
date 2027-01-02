import { expect, test } from 'vitest'
import { MAX_SCORE, Singer, turnOf } from '../src/lib/engine'
import { isoSeconds } from '../src/lib/youtubeSearch'
import { forgetLearnt, offsetFrom, retimeLines } from '../src/lib/sync'
import { alike, bestFirst, parseTitleLine, pickLyrics } from '../src/lib/auto'
import { findShift, roomFor, type Grid } from '../src/lib/align'
import { albumLength } from '../src/lib/learn'
import { cutTo, mixFrom, pieceOf } from '../src/lib/mix'
import { demoSongs } from '../src/lib/demo'
import { fitOf, parseLrc, rankLyrics, splitVideoTitle, syllables } from '../src/lib/lyrics'
import { SmoothClock } from '../src/lib/media'
import { suggestMics } from '../src/lib/mics'
import { drawModes, micsPerTeam, roundPoints, teamScores } from '../src/lib/party'
import { detectPitch } from '../src/lib/pitch'
import { asKaraoke, withOffset } from '../src/lib/version'
import { parseUltrastar, playlistId, toUltrastar, youtubeId } from '../src/lib/ultrastar'

const TXT = `#TITLE:Test
#ARTIST:Iemand
#BPM:300
#GAP:1000
#VIDEO:v=abcdefghijk,co=x.jpg
#VIDEOGAP:2
: 0 4 0 Hal
* 4 4 2 lo
- 10
R 12 4 0 ja
E`

test('reads UltraStar timing, pitch and the USDB video tag', () => {
  const { song } = parseUltrastar(TXT)
  expect(song.source).toEqual({ kind: 'youtube', videoId: 'abcdefghijk' })
  // The video starts two seconds ahead of the song, so the notes come two seconds later in it.
  expect(song.offset).toBe(2)
  expect(song.tracks[0].map(l => l.length)).toEqual([2, 1])
  expect(song.tracks[0][0][1]).toMatchObject({ t: 1.2, d: 0.2, pitch: 62, type: 'golden' })
  expect(song.tracks[0][1][0].pitch).toBeNull()
})

test('relative files, duets and export survive a round trip', () => {
  const rel = parseUltrastar('#BPM:300\n#GAP:0\n#RELATIVE:yes\n: 0 2 0 a\n- 4 4\n: 0 2 0 b\nE').song
  expect(rel.tracks[0][1][0].t).toBeCloseTo(0.2)
  const duet = parseUltrastar('#BPM:300\nP1\n: 0 2 0 a\nP2\n: 8 2 5 b\nE').song
  expect(duet.tracks).toHaveLength(2)
  const back = parseUltrastar(toUltrastar(parseUltrastar(TXT).song)).song
  expect(back.offset).toBe(0)
  expect(back.tracks[0][0][1].t).toBeCloseTo(3.2, 1)
  expect(back.tracks[0][0][1].pitch).toBe(62)
})

test('recognises YouTube links', () => {
  for (const s of ['https://www.youtube.com/watch?v=abcdefghijk&t=3', 'https://youtu.be/abcdefghijk?si=x', 'https://youtube.com/shorts/abcdefghijk', 'https://music.youtube.com/watch?list=a&v=abcdefghijk'])
    expect(youtubeId(s)).toBe('abcdefghijk')
  expect(youtubeId('https://example.com')).toBeNull()
})

test('timed lyrics become lines with syllables', () => {
  const t = parseLrc('[ar:x]\n[00:10.50]Hallo daar\n[00:14.00]\n[01:02.00]Nog een regel')
  expect(t).toHaveLength(2)
  expect(t[0][0].t).toBe(10.5)
  expect(t[0].map(n => n.text).join('')).toBe('Hallo daar')
  expect(t[0].at(-1)!.t + t[0].at(-1)!.d).toBeLessThan(14)
  expect(syllables('klokken')).toEqual(['klok', 'ken'])
  expect(syllables('love')).toEqual(['love'])
  expect(splitVideoTitle('ABBA - Waterloo (Official Music Video)')).toEqual({ artist: 'ABBA', title: 'Waterloo' })
})

test('hears the right tone across the vocal range, with overtones', () => {
  for (const midi of [40, 48, 57, 60, 69, 76, 81]) {
    const f = 440 * 2 ** ((midi - 69) / 12)
    const b = Float32Array.from({ length: 2048 }, (_, i) => {
      const x = (2 * Math.PI * f * i) / 48000
      return 0.3 * Math.sin(x) + 0.25 * Math.sin(2 * x) + 0.15 * Math.sin(3 * x)
    })
    expect(Math.abs(detectPitch(b, 48000)!.midi - midi)).toBeLessThan(0.3)
  }
  let seed = 1
  const noise = Float32Array.from({ length: 2048 }, () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5))
  expect(detectPitch(noise, 48000)).toBeNull()
})

test('scores perfect singing at the maximum, another octave included, and silence at zero', () => {
  const sing = (shift: number, voiced = true) => {
    const s = new Singer(demoSongs[0].tracks[0], 'normal')
    for (let t = 0; t < 45; t += 0.016) {
      const n = s.notes[s.noteAt(t)]
      s.update(t, t + 0.016, { voiced: voiced && !!n, midi: n?.pitch != null ? n.pitch + shift : null })
    }
    return s.score
  }
  expect(sing(0)).toBe(MAX_SCORE)
  expect(sing(-12)).toBe(MAX_SCORE)
  expect(sing(3)).toBe(0)
  expect(sing(0, false)).toBe(0)
})

test('the clock fills gaps, stalls with the video and follows jumps', () => {
  const c = new SmoothClock()
  expect(c.read(10, true, 0)).toBe(10)
  expect(c.read(10, true, 200)).toBeCloseTo(10.2)
  expect(c.read(10.15, true, 201)).toBeCloseTo(10.2)
  expect(c.read(10.15, true, 9000)).toBeCloseTo(10.65)
  expect(c.read(3, true, 9001)).toBe(3)
})

test('party rules', () => {
  expect(roundPoints([5000, 3000])).toEqual([1, 0])
  expect(roundPoints([10, 10, 5])).toEqual([1.5, 1.5, 0])
  expect(new Set(drawModes(['classic', 'blind', 'race'], 3)).size).toBe(3)
  expect([0, 3, 4, 8].map(l => turnOf(l, 2))).toEqual([0, 0, 1, 0])
})

test('suggests the mics worth singing into', () => {
  const d = (deviceId: string, label: string) => ({ deviceId, label })
  const found = suggestMics([d('a', 'Microphone Array (Realtek)'), d('b', 'USBMIC Serial# 1'), d('c', 'USB Karaoke')])
  expect(found.map(m => [m.deviceId, m.channel])).toEqual([['b', 0], ['b', 1], ['c', 'mono']])
  expect(suggestMics([d('a', 'Microphone Array (Realtek)')])).toHaveLength(1)
})

test('spare mics let more of a team sing', () => {
  expect(micsPerTeam(4, 2, [3, 2])).toBe(2)
  expect(micsPerTeam(4, 2, [3, 1])).toBe(1)
  expect(micsPerTeam(2, 2, [0, 0])).toBe(1)
  expect(micsPerTeam(3, 2, [2, 2])).toBe(1)
  expect(teamScores([100, 300, 50, 50], 2)).toEqual([200, 50])
})

test('prefers timed lyrics of the same length as the recording', () => {
  const hit = (id: number, duration: number, syncedLyrics: string | null) => ({ id, duration, syncedLyrics, trackName: '', artistName: '' })
  const live = hit(1, 300, 'x'), album = hit(2, 213, 'x'), plain = hit(3, 212, null)
  expect(rankLyrics([plain, live, album], 212).map(h => h.id)).toEqual([2, 1, 3])
  expect(fitOf(album, 212)).toBe('past bij je nummer')
  expect(fitOf(live, 212)).toBe('jouw versie is 88 s korter')
})

test('matches by itself only when it is sure', () => {
  const hit = (id: number, artistName: string, trackName: string, duration: number, syncedLyrics: string | null = 'x') => ({ id, artistName, trackName, duration, syncedLyrics })
  const want = { artist: 'Stromae', title: 'Papaoutai', length: 232 }
  expect(pickLyrics([hit(1, 'Pentatonix', 'Papaoutai', 232), hit(2, 'Stromae', 'Papaoutai', 231)], want)).toMatchObject({ hit: { id: 2 }, sure: true })
  expect(pickLyrics([hit(1, 'Stromae', 'Papaoutai', 200)], want)).toMatchObject({ sure: false })
  expect(pickLyrics([hit(1, 'Pentatonix', 'Papaoutai', 232)], want)).toBeNull()
  expect(pickLyrics([hit(1, 'Stromae', 'Papaoutai', 232, null)], want)).toBeNull()
  // Without an artist a title alone is never proof.
  expect(pickLyrics([hit(1, 'X', 'Hello', 100)], { artist: '', title: 'Hello', length: 100 })).toMatchObject({ sure: false })
  expect(alike('Beyoncé feat. Jay-Z', 'BEYONCE')).toBe(1)
  expect(alike("Don’t Stop", "Don't stop")).toBe(1)
})

test('tells a playlist from a video inside one', () => {
  expect(playlistId('https://www.youtube.com/playlist?list=PL1234567890ab')).toBe('PL1234567890ab')
  expect(playlistId('https://www.youtube.com/watch?v=abcdefghijk&list=PL1234567890ab')).toBeNull()
})

test('reads a typed list of titles', () => {
  for (const l of ['ABBA - Waterloo', '3. ABBA - Waterloo', '• ABBA – Waterloo']) expect(parseTitleLine(l)).toEqual({ artist: 'ABBA', title: 'Waterloo' })
  expect(parseTitleLine('99 Luftballons')).toEqual({ artist: '', title: '99 Luftballons' })
  expect(parseTitleLine('  ')).toBeNull()
  expect([isoSeconds('PT3M32S'), isoSeconds('PT1H2S'), isoSeconds('PT45S')]).toEqual([212, 3602, 45])
})

test('a karaoke version has its own music, shift and key, and leaves the original alone', () => {
  const song = { ...demoSongs[0], offset: 1, karaoke: { source: { kind: 'youtube' as const, videoId: 'abcdefghijk' }, offset: 3, transpose: -2 } }
  const k = asKaraoke(song)
  expect([k.source, k.offset, k.tracks[0][0][0].pitch]).toEqual([song.karaoke.source, 3, song.tracks[0][0][0].pitch! - 2])
  expect(asKaraoke(demoSongs[0])).toBe(demoSongs[0])
  expect(withOffset(song, true, 4)).toMatchObject({ offset: 1, karaoke: { offset: 4, transpose: -2 } })
  expect(withOffset(song, false, 4)).toMatchObject({ offset: 4, karaoke: { offset: 3 } })
  const own = { ...song, karaoke: { source: { kind: 'file' as const, isVideo: false }, offset: 0 } }
  expect(asKaraoke(own).id).toBe('demo-jacob-k')
  expect(asKaraoke({ ...own, karaoke: { source: { kind: 'file' as const, isVideo: false, soft: true }, offset: 0 } }).id).toBe('demo-jacob')
})

test('one press puts the whole text in place', () => {
  // The line should start at 10; somebody hears it at 13 and presses a moment later.
  expect(offsetFrom(10, 13.12)).toBe(3)
})

test('lines can be timed one by one', () => {
  const track = parseLrc('[00:10.00]een twee drie\n[00:20.00]vier vijf\n[00:30.00]zes')
  const out = retimeLines(track, [11.12, 24.12])
  expect(out.map(l => l[0].t)).toEqual([11, 24, 34].map(x => expect.closeTo(x, 5)))
  expect(out[0].map(n => n.text)).toEqual(track[0].map(n => n.text))
  const tight = retimeLines(track, [10.12, 10.62])
  expect(tight[0].at(-1)!.t + tight[0].at(-1)!.d).toBeLessThan(10.5)
})

test('tones that were worked out go when the timing changes, sung ones stay', () => {
  expect(forgetLearnt({ ...demoSongs[0], autoMelody: true }).tracks.flat(2).every(n => n.pitch === null)).toBe(true)
  expect(forgetLearnt(demoSongs[0])).toBe(demoSongs[0])
})

test('picks the video that fits the lyrics best', () => {
  const r = (videoId: string, length: number, album: boolean, sure = true) => ({ v: { videoId, title: '', length, album }, m: { hit: { id: 1, trackName: '', artistName: '', duration: 200 }, sure, why: '' } })
  const all = [r('clip3', 203, false), r('unsure', 200, true, false), r('album', 201, true), r('clip0', 200, false)]
  expect(bestFirst(all, false).map(x => x.v.videoId)).toEqual(['clip0', 'album', 'clip3', 'unsure'])
  expect(bestFirst(all, true)[0].v.videoId).toBe('album')
})

test('knows the album behind lyrics that were uploaded for a clip', () => {
  const hit = (duration: number, albumName = 'Album') => ({ id: 1, trackName: 'x', artistName: 'y', albumName, duration, syncedLyrics: '[00:07.69] eerste' })
  expect(albumLength([hit(199), hit(198.64, 'Videos'), hit(180.06), hit(180), hit(170), hit(199), hit(180), hit(180)], 7.69)).toBe(180)
  expect(albumLength([hit(180)], 20)).toBeUndefined()
  expect(roomFor(166, 162)).toEqual([-1.5, 5.5])
  expect(roomFor(166)).toEqual([-15, 15])
})

/** What a perfect ear would report for lines at these times. */
function ears(lines: [number, number][], secs: number): Grid {
  const n = secs * 20, voice = new Float32Array(n).fill(-2), start = new Float32Array(n).fill(-3)
  for (const [a, b] of lines) { for (let i = Math.round(a * 20); i < b * 20; i++) voice[i] = 2; for (let i = Math.round(a * 20) - 2; i < a * 20 + 3; i++) start[i] = 2 }
  return { from: 0, voice, start, heard: new Uint8Array(n).fill(1) }
}
const uneven = Array.from({ length: 16 }, (_, i) => 12 + i * 6 + (i * 37 % 11) / 5)

test('lays the text on the singing, also when the clip has an extra scene', () => {
  const track = parseLrc(uneven.map(t => `[${String(Math.floor(t / 60)).padStart(2, '0')}:${(t % 60).toFixed(2).padStart(5, '0')}]zo gaat deze regel nu`).join('\n'))
  const same = findShift(track, ears(uneven.map(t => [t + 3, t + 5.4]), 140), roomFor(184, 180))!
  expect([same.parts, same.sure]).toEqual([1, true])
  expect(Math.abs(same.shifts[0] - 3)).toBeLessThan(0.15)
  const scene = findShift(track, ears(uneven.map((t, i) => [t + (i < 8 ? 2 : 11), t + (i < 8 ? 4.4 : 13.4)]), 150), roomFor(199, 180))!
  expect(scene.parts).toBe(2)
  expect(Math.abs(scene.shifts[3] - 2)).toBeLessThan(0.15)
  expect(Math.abs(scene.shifts[12] - 11)).toBeLessThan(0.15)
})

test('a mix takes whole lines of about half a minute, and songs in sync first', () => {
  const track = parseLrc(uneven.map(t => `[${String(Math.floor(t / 60)).padStart(2, '0')}:${(t % 60).toFixed(2).padStart(5, '0')}]zo gaat deze regel nu`).join('\n')), song = { ...demoSongs[0], id: 'a', tracks: [track] }
  for (let r = 0; r < 1; r += 0.1) {
    const p = pieceOf(song, 28, () => r), cut = cutTo(track, p), secs = cut.at(-1)![0].t - cut[0][0].t
    expect(cut.length).toBeGreaterThan(2)
    expect(secs).toBeGreaterThan(14); expect(secs).toBeLessThan(28)
  }
  expect(mixFrom([{ ...song, id: 'b', check: 'x' }, song, { ...song, id: 'c' }], 2, s => s).map(p => p.song.id)).toEqual(['a', 'c'])
})
