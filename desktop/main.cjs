const { app, BrowserWindow, dialog, ipcMain, session, shell } = require('electron')
const { spawn } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')
const { PORT, startServer } = require('./server.cjs')
const { initUpdater } = require('./updater.cjs')

const URL_ = `http://localhost:${PORT}/`
const ours = url => { try { return new URL(url).origin === new URL(URL_).origin } catch { return false } }
// The build machine starts the packed app once with this set, to prove that it opens.
const SMOKE = process.env.MITYSING_SMOKE === '1'
if (process.env.MITYSING_DATA) app.setPath('userData', process.env.MITYSING_DATA)
let win = null

/** Only Chrome and Edge can cast a tab, whatever the default browser is. */
function openForCasting() {
  const roots = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA].filter(Boolean)
  const exe = ['Google/Chrome/Application/chrome.exe', 'Microsoft/Edge/Application/msedge.exe']
    .flatMap(p => roots.map(r => path.join(r, p))).find(p => fs.existsSync(p))
  if (exe) spawn(exe, [URL_], { detached: true, stdio: 'ignore' }).unref()
  else void shell.openExternal(URL_)
}

/** Version 0.2 was called Galmbak. Copies its library over, once. */
function adoptOldLibrary(library) {
  const old = path.join(app.getPath('userData'), '..', 'Galmbak', 'library')
  if (!fs.existsSync(library) && fs.existsSync(old)) fs.cpSync(old, library, { recursive: true })
}

async function boot() {
  const library = path.join(app.getPath('userData'), 'library')
  try {
    adoptOldLibrary(library)
    await startServer({ uiDir: path.join(__dirname, '..', 'dist'), dataDir: library })
  } catch (e) {
    if (SMOKE) { console.error(e); return app.exit(1) }
    dialog.showErrorBox('mITySing start niet', e.code === 'EADDRINUSE'
      ? `Een ander programma gebruikt poort ${PORT}. Draait mITySing nog in een ander venster of met npm?` : String(e.message))
    return app.quit()
  }
  // The page may use the mics and go full screen. What is embedded in it (YouTube) gets full screen only.
  const allowed = (permission, url) => permission === 'fullscreen' || (ours(url) && ['media', 'persistent-storage', 'display-capture'].includes(permission))
  session.defaultSession.setPermissionRequestHandler((_w, p, done, d) => done(allowed(p, d.requestingUrl)))
  session.defaultSession.setPermissionCheckHandler((_w, p, origin) => allowed(p, origin))

  let quiet = false
  ipcMain.handle('tap:quiet', (_e, on) => { quiet = !!on })
  // Lets the page hear its own window, to work out a melody. Never another window or the screen.
  session.defaultSession.setDisplayMediaRequestHandler((request, answer) => {
    if (request.frame && ours(request.frame.url)) answer({ video: request.frame, audio: request.frame, enableLocalEcho: !quiet })
    else answer({})
  })

  win = new BrowserWindow({
    width: 1440, height: 900, minWidth: 900, minHeight: 600, show: !SMOKE,
    backgroundColor: '#070a18', title: 'mITySing', icon: path.join(__dirname, '..', 'build', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), autoplayPolicy: 'no-user-gesture-required', backgroundThrottling: false },
  })
  win.removeMenu()
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) void shell.openExternal(url); return { action: 'deny' } })
  win.webContents.on('will-navigate', (e, url) => { if (!ours(url)) e.preventDefault() })
  ipcMain.handle('tv:open', openForCasting)
  ipcMain.handle('app:version', () => app.getVersion())
  initUpdater(() => win, app.isPackaged && !SMOKE)
  await win.loadURL(URL_)
  if (SMOKE) {
    const songs = await win.webContents.executeJavaScript('new Promise(r => { let n = 0; const t = setInterval(() => { const c = document.querySelectorAll(".song").length; if (c || ++n > 100) { clearInterval(t); r(c) } }, 100) })')
    console.log(`smoke: ${songs} songs`)
    app.exit(songs ? 0 : 1)
  }
}

if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus() } })
  app.whenReady().then(boot)
  app.on('window-all-closed', () => app.quit())
}
