// Serves the UI and keeps the song library on disk. The app window and a Chrome tab
// opened for casting both talk to this, so they share one library.
const http = require('node:http')
const fs = require('node:fs')
const path = require('node:path')
const { pipeline } = require('node:stream/promises')

const PORT = 5179
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.woff': 'font/woff', '.svg': 'image/svg+xml', '.png': 'image/png' }

const json = (res, code, body) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(body)) }

async function readBody(req, limit = 20e6) {
  const parts = []
  let size = 0
  for await (const p of req) { size += p.length; if (size > limit) throw new Error('too large'); parts.push(p) }
  return JSON.parse(Buffer.concat(parts).toString('utf8'))
}

/** Written beside the target and renamed, so a crash never leaves half a file. */
function writeJson(file, value) {
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(value))
  fs.renameSync(`${file}.tmp`, file)
}

function sendFile(req, res, file, type) {
  const size = fs.statSync(file).size
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '')
  let from = 0, to = size - 1
  if (m && (m[1] || m[2])) {
    from = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]))
    if (m[1] && m[2]) to = Math.min(to, Number(m[2]))
    if (from > to) { res.writeHead(416, { 'content-range': `bytes */${size}` }); return res.end() }
    res.writeHead(206, { 'content-type': type, 'content-length': to - from + 1, 'content-range': `bytes ${from}-${to}/${size}`, 'accept-ranges': 'bytes' })
  } else res.writeHead(200, { 'content-type': type, 'content-length': size, 'accept-ranges': 'bytes' })
  if (!size) return res.end()
  pipeline(fs.createReadStream(file, { start: from, end: to }), res).catch(() => {})
}

/** Returns a handler that answers /api/* and says whether it did. */
function createApi(dataDir, port = PORT) {
  const hosts = new Set([`localhost:${port}`, `127.0.0.1:${port}`])
  const songs = path.join(dataDir, 'songs'), scores = path.join(dataDir, 'scores.json')
  fs.mkdirSync(songs, { recursive: true })
  return async (req, res) => {
    const url = new URL(req.url, 'http://localhost')
    if (!url.pathname.startsWith('/api/')) return false
    // Other websites open in the same browser must not reach the library, not even by
    // pointing their own domain name at this computer.
    const origin = req.headers.origin
    if (!hosts.has(req.headers.host) || (origin && !hosts.has(origin.replace(/^http:\/\//, '')))) { json(res, 403, {}); return true }
    try {
      const m = url.pathname.match(/^\/api\/songs\/([\w-]{1,64})(\/media)?$/)
      const file = m && path.join(songs, m[1] + (m[2] ? '.media' : '.json'))
      if (url.pathname === '/api/songs' && req.method === 'GET') {
        const list = fs.readdirSync(songs).filter(f => f.endsWith('.json')).flatMap(f => {
          try { return [JSON.parse(fs.readFileSync(path.join(songs, f), 'utf8'))] } catch { return [] }
        })
        json(res, 200, list)
      } else if (url.pathname === '/api/scores' && req.method === 'GET') json(res, 200, fs.existsSync(scores) ? JSON.parse(fs.readFileSync(scores, 'utf8')) : {})
      else if (url.pathname === '/api/scores' && req.method === 'PUT') { writeJson(scores, await readBody(req)); json(res, 200, {}) }
      else if (m && m[2] && req.method === 'GET' && fs.existsSync(file)) sendFile(req, res, file, 'application/octet-stream')
      else if (m && m[2] && req.method === 'PUT') {
        await pipeline(req, fs.createWriteStream(`${file}.tmp`))
        fs.renameSync(`${file}.tmp`, file)
        json(res, 200, {})
      } else if (m && !m[2] && req.method === 'PUT') { writeJson(file, await readBody(req)); json(res, 200, {}) }
      else if (m && !m[2] && req.method === 'DELETE') {
        fs.rmSync(file, { force: true }); fs.rmSync(path.join(songs, `${m[1]}.media`), { force: true })
        json(res, 200, {})
      } else json(res, 404, {})
    } catch (e) { if (!res.headersSent) json(res, 500, { error: String(e.message ?? e) }); else res.end() }
    return true
  }
}

function startServer({ uiDir, dataDir, port = PORT }) {
  const api = createApi(dataDir, port)
  const server = http.createServer(async (req, res) => {
    if (await api(req, res)) return
    const name = decodeURIComponent(new URL(req.url, 'http://localhost').pathname)
    const file = path.join(uiDir, name === '/' ? 'index.html' : path.normalize(name))
    if (!file.startsWith(uiDir + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); return res.end() }
    // The start page is never cached: after an update it must point at the new files.
    res.setHeader('cache-control', name.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-store')
    sendFile(req, res, file, TYPES[path.extname(file)] ?? 'application/octet-stream')
  })
  return new Promise((ok, no) => { server.once('error', no); server.listen(port, '127.0.0.1', () => ok(server)) })
}

module.exports = { PORT, createApi, startServer }

if (require.main === module) {
  const root = path.join(__dirname, '..')
  startServer({ uiDir: path.join(root, 'dist'), dataDir: process.env.MITYSING_DATA ?? path.join(root, 'data') })
    .then(() => console.log(`mITySing: http://localhost:${PORT}`), e => { console.error(e.message); process.exit(1) })
}
