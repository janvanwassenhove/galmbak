import { demoSongs } from './demo'
import type { Difficulty } from './engine'
import type { Song } from './types'

const open = () => new Promise<IDBDatabase>((ok, no) => {
  const r = indexedDB.open('galmbak', 1)
  r.onupgradeneeded = () => r.result.createObjectStore('songs', { keyPath: 'id' })
  r.onsuccess = () => ok(r.result)
  r.onerror = () => no(r.error)
})

async function run<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open()
  return new Promise((ok, no) => {
    const tx = db.transaction('songs', mode)
    const r = f(tx.objectStore('songs'))
    tx.oncomplete = () => { db.close(); ok(r.result) }
    tx.onerror = tx.onabort = () => { db.close(); no(tx.error ?? r.error) }
  })
}

export const saveSong = (s: Song) => run('readwrite', o => o.put(s))
export const deleteSong = (id: string) => run('readwrite', o => o.delete(id))
export async function loadSongs(): Promise<Song[]> {
  const own = await run<Song[]>('readonly', o => o.getAll())
  const ids = new Set(own.map(s => s.id))
  return [...own, ...demoSongs.filter(s => !ids.has(s.id))]
    .sort((a, b) => a.artist.localeCompare(b.artist) || a.title.localeCompare(b.title))
}

export interface MicSetup { deviceId: string; label: string; channel: 'mono' | 0 | 1; gate?: number }
export interface Settings { mics: MicSetup[]; gate: number; latency: number; difficulty: Difficulty; names: string[] }
export const MAX_MICS = 4
/** Mics differ in loudness, so each can have its own threshold. */
export const gateOf = (s: Settings, mic: number) => s.mics[mic]?.gate ?? s.gate

const DEFAULTS: Settings = {
  mics: [{ deviceId: 'default', label: 'Standaardmicro', channel: 'mono' }],
  gate: 0.015, latency: 0.08, difficulty: 'easy', names: ['Speler 1', 'Speler 2', 'Speler 3', 'Speler 4'],
}
function read<T>(key: string, fallback: T): T {
  try { return JSON.parse(localStorage.getItem(key) ?? 'null') ?? fallback } catch { return fallback }
}
export const loadSettings = (): Settings => ({ ...DEFAULTS, ...read<Partial<Settings>>('galmbak.settings', {}) })
export const saveSettings = (s: Settings) => localStorage.setItem('galmbak.settings', JSON.stringify(s))

export interface HighScore { name: string; score: number }
export const highScores = (id: string) => read<HighScore[]>(`galmbak.scores.${id}`, [])
export function addHighScore(id: string, h: HighScore) {
  if (h.score > 0) localStorage.setItem(`galmbak.scores.${id}`, JSON.stringify([...highScores(id), h].sort((a, b) => b.score - a.score).slice(0, 5)))
}
