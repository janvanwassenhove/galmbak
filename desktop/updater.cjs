// Ask-first updates from GitHub Releases, the same flow as mITyStudio: look at startup and
// every four hours, tell the page, and download or install only after a click.
const { ipcMain } = require('electron')

const EVERY = 4 * 60 * 60 * 1000

function initUpdater(getWin, enabled) {
  const send = state => { const w = getWin(); if (w && !w.isDestroyed()) w.webContents.send('update', state) }
  if (!enabled) {
    for (const c of ['update:check', 'update:download']) ipcMain.handle(c, () => ({ ok: false, error: 'Dit is geen geïnstalleerde versie.' }))
    return
  }
  const { autoUpdater } = require('electron-updater')
  autoUpdater.autoDownload = false
  autoUpdater.autoInstallOnAppQuit = true
  autoUpdater.on('download-progress', p => send({ phase: 'downloading', percent: Math.round(p.percent || 0) }))
  autoUpdater.on('update-downloaded', i => send({ phase: 'ready', version: i.version }))
  // Every call below reports its own failure. Without a listener Node would throw here.
  autoUpdater.on('error', e => console.log('[updater]', e?.message))
  const attempt = async f => { try { return { ok: true, ...(await f()) } } catch (e) { return { ok: false, error: String(e?.message ?? e).split('\n')[0] } } }

  const check = () => attempt(async () => {
    const r = await autoUpdater.checkForUpdates()
    const version = r?.isUpdateAvailable ? r.updateInfo.version : null
    if (version) send({ phase: 'available', version })
    return { version }
  })
  ipcMain.handle('update:check', check)
  ipcMain.handle('update:download', () => attempt(async () => { await autoUpdater.downloadUpdate() }))
  ipcMain.handle('update:install', () => { setImmediate(() => autoUpdater.quitAndInstall()) })
  getWin()?.webContents.once('did-finish-load', () => setTimeout(check, 3000))
  setInterval(check, EVERY).unref()
}
module.exports = { initUpdater }
