import { demoSongs } from './demo'
import type { Difficulty } from './engine'
import type { Song } from './types'
import { karaokeFileId } from './version'

async function api(path: string, init?: RequestInit): Promise<Response> {
  const r = await fetch(`/api/${path}`, init)
  if (!r.ok) throw new Error(`Bewaren of laden mislukte (${r.status}).`)
  return r
}
const put = (path: string, body: unknown) => api(path, { method: 'PUT', body: JSON.stringify(body) })

export const mediaUrl = (id: string) => `/api/songs/${id}/media`

/** Writes go one after the other, and the list waits for them: it never shows an older song. */
let writing: Promise<unknown> = Promise.resolve()
export function saveSong(song: Song): Promise<void> {
  const done = writing.catch(() => {}).then(() => write(song))
  writing = done
  return done
}

async function write(song: Song): Promise<void> {
  let s = song
  if (s.source?.kind === 'file' && s.source.blob) {
    await api(`songs/${s.id}/media`, { method: 'PUT', body: s.source.blob })
    s = { ...s, source: { kind: 'file', isVideo: s.source.isVideo } }
  }
  const k = s.karaoke
  if (k?.source.kind === 'file' && k.source.blob) {
    await api(`songs/${karaokeFileId(s.id)}/media`, { method: 'PUT', body: k.source.blob })
    s = { ...s, karaoke: { ...k, source: { kind: 'file', isVideo: k.source.isVideo } } }
  }
  await put(`songs/${s.id}`, s)
}
export const deleteSong = async (id: string) => { for (const i of [karaokeFileId(id), id]) await api(`songs/${i}`, { method: 'DELETE' }) }

/** The first versions kept songs inside the browser. Moves them to disk, once. */
async function adoptOldSongs() {
  if (!(await indexedDB.databases?.())?.some(d => d.name === 'galmbak')) return
  const db = await new Promise<IDBDatabase>((ok, no) => { const r = indexedDB.open('galmbak'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error) })
  const old = db.objectStoreNames.contains('songs') ? await new Promise<Song[]>((ok, no) => {
    const r = db.transaction('songs').objectStore('songs').getAll(); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error)
  }) : []
  db.close()
  const there = new Set(((await (await api('songs')).json()) as Song[]).map(s => s.id))
  for (const s of old) if (!there.has(s.id)) await saveSong(s)
  indexedDB.deleteDatabase('galmbak')
}
let ready: Promise<void> | null = null
const prepare = () => ready ??= (async () => {
  await adoptOldSongs().catch(e => console.warn('Oude nummers niet overgenomen', e))
})()

export async function loadSongs(): Promise<Song[]> {
  await prepare()
  await writing.catch(() => {})
  const own = (await (await api('songs')).json()) as Song[]
  scores = await (await api('scores')).json()
  const ids = new Set(own.map(s => s.id))
  return [...own, ...demoSongs.filter(s => !ids.has(s.id))]
    .sort((a, b) => a.artist.localeCompare(b.artist) || a.title.localeCompare(b.title))
}

export interface MicSetup { deviceId: string; label: string; channel: 'mono' | 0 | 1; gate?: number; /** How loud this voice comes out of the speakers, 0 to 1. */ voice?: number }
export interface Settings { mics: MicSetup[]; reverb: number; gate: number; latency: number; difficulty: Difficulty; names: string[]
  /** Built-in songs that were thrown out. */
  hidden: string[]
  textSize: 'normal' | 'large' | 'huge'; contrast: boolean; calm: boolean; /** The getting-started card was put away. */ started: boolean }
export const MAX_MICS = 4
/** Mics differ in loudness, so each can have its own threshold. */
export const gateOf = (s: Settings, mic: number) => s.mics[mic]?.gate ?? s.gate

const DEFAULTS: Settings = {
  mics: [{ deviceId: 'default', label: 'Standaardmicro', channel: 'mono' }],
  reverb: 0.3, gate: 0.015, latency: 0.08, difficulty: 'easy', hidden: [], textSize: 'normal', contrast: false, calm: false, started: false, names: ['Speler 1', 'Speler 2', 'Speler 3', 'Speler 4'],
}
function read<T>(key: string, fallback: T): T {
  try { return JSON.parse(localStorage.getItem(key) ?? 'null') ?? fallback } catch { return fallback }
}
export const loadSettings = (): Settings => ({ ...DEFAULTS, ...read<Partial<Settings>>('galmbak.settings', {}) })
export const saveSettings = (s: Settings) => localStorage.setItem('galmbak.settings', JSON.stringify(s))

export interface HighScore { name: string; score: number }
let scores: Record<string, HighScore[]> = {}
export const highScores = (id: string) => scores[id] ?? []
export const hasSung = () => Object.keys(scores).length > 0
export async function addHighScores(id: string, list: HighScore[]) {
  // Read first: a tab opened for casting may have added scores in the meantime.
  scores = await (await api('scores')).json()
  scores[id] = [...highScores(id), ...list.filter(h => h.score > 0)].sort((a, b) => b.score - a.score).slice(0, 5)
  await put('scores', scores)
}
