import { createRequire } from 'node:module'
import { existsSync, mkdtempSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, expect, test } from 'vitest'

const { startServer } = createRequire(import.meta.url)('../desktop/server.cjs')
const dir = mkdtempSync(join(tmpdir(), 'galmbak-'))
const base = 'http://localhost:5188'
let server: { close(): void }
beforeAll(async () => {
  mkdirSync(join(dir, 'ui')); writeFileSync(join(dir, 'ui/index.html'), 'hallo'); writeFileSync(join(dir, 'geheim'), 'x')
  server = await startServer({ uiDir: join(dir, 'ui'), dataDir: join(dir, 'data'), port: 5188 })
})
afterAll(() => server.close())

/** Raw request: fetch will not let a test choose its Host header or an unclean path. */
const status = (path: string, headers = {}) => new Promise<number>((ok, no) =>
  request({ host: '127.0.0.1', port: 5188, path, headers }, r => { r.resume(); ok(r.statusCode!) }).on('error', no).end())

test('keeps songs and their media on disk, and can seek in them', async () => {
  await fetch(`${base}/api/songs/a-1/media`, { method: 'PUT', body: '0123456789' })
  await fetch(`${base}/api/songs/a-1`, { method: 'PUT', body: JSON.stringify({ id: 'a-1', title: 'Één' }) })
  expect(await (await fetch(`${base}/api/songs`)).json()).toEqual([{ id: 'a-1', title: 'Één' }])
  const part = await fetch(`${base}/api/songs/a-1/media`, { headers: { range: 'bytes=2-4' } })
  expect([part.status, await part.text()]).toEqual([206, '234'])
  await fetch(`${base}/api/songs/a-1`, { method: 'DELETE' })
  expect(existsSync(join(dir, 'data/songs/a-1.media'))).toBe(false)
})

test('is closed to other sites and to the rest of the disk', async () => {
  expect(await status('/api/songs', { host: 'evil.example:5188' })).toBe(403)
  expect(await status('/api/songs', { host: 'localhost:5188', origin: 'https://evil.example' })).toBe(403)
  expect(await status('/../geheim')).toBe(404)
  expect(await status('/..%2fgeheim')).toBe(404)
  expect(await status('/')).toBe(200)
})

test('the installer name has no spaces and updates keep the library', () => {
  // GitHub and electron-builder rewrite spaces differently, which breaks every update silently.
  const { build } = JSON.parse(readFileSync('package.json', 'utf8'))
  for (const n of [build.artifactName, build.nsis.artifactName]) expect(n).toBe('mITySing-Setup-${version}.${ext}')
  expect(build.publish.provider).toBe('github')
  expect(build.nsis.deleteAppDataOnUninstall).toBe(false)
})
