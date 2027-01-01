const { app, BrowserWindow, dialog, ipcMain, net, protocol, shell } = require('electron')
const { spawn } = require('node:child_process')
const { join, relative, isAbsolute, normalize } = require('node:path')
const { createInterface } = require('node:readline')
const { pathToFileURL } = require('node:url')

const page = 'frock://app/index.html'
const namePage = 'frock://app/project-name.html'
const dist = join(__dirname, 'dist')
const filters = [{ name: '白板文件', extensions: ['canvas', 'json'] }]
const windowOptions = {
  autoHideMenuBar: true,
  icon: join(__dirname, 'frock.ico'),
  webPreferences: {
    preload: join(__dirname, 'preload.cjs'),
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: true,
  },
}

protocol.registerSchemesAsPrivileged([{
  scheme: 'frock',
  privileges: { standard: true, secure: true, supportFetchAPI: true },
}])
app.setName('frock')
app.setAppUserModelId('io.moyu.Canvas')

const sessions = new Map()
const projectDialogs = new Map()

function protectedWindow(options, url) {
  const window = new BrowserWindow({ ...windowOptions, ...options })
  window.webContents.on('will-navigate', event => event.preventDefault())
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.session.setPermissionRequestHandler((_contents, permission, callback) => callback(permission === 'media'))
  window.loadURL(url)
  return window
}

class WindowSession {
  constructor(slot, folder) {
    this.slot = slot
    this.folder = folder
  }

  projectName() {
    return new Promise(resolve => {
      const window = protectedWindow({
        title: '新建项目', parent: this.window, modal: true,
        width: 430, height: 205, resizable: false,
      }, namePage)
      projectDialogs.set(window.webContents.id, { window, resolve })
      const id = window.webContents.id
      window.on('closed', () => {
        projectDialogs.delete(id)
        resolve(null)
      })
    })
  }

  async nativeDialog(method, options) {
    if (!this.window || this.window.isDestroyed()) return null
    if (method === 'name') return this.projectName()
    if (method === 'link') {
      const url = new URL(options.url)
      if (url.protocol === 'https:' || url.protocol === 'http:') await shell.openExternal(url.href)
      return null
    }
    if (method === 'save') {
      const filename = options.filename || '未命名白板.canvas'
      const result = await dialog.showSaveDialog(this.window, {
        title: options.title,
        defaultPath: options.folder ? join(options.folder, filename) : filename,
        filters: [{ name: '白板文件', extensions: ['canvas'] }],
      })
      return result.canceled ? null : result.filePath
    }
    const folder = method === 'folder'
    const result = await dialog.showOpenDialog(this.window, {
      title: options.title || (folder ? '打开项目文件夹' : '打开白板'),
      defaultPath: options.folder || undefined,
      properties: [folder ? 'openDirectory' : 'openFile'],
      ...(folder ? {} : { filters: [...filters, { name: '所有文件', extensions: ['*'] }] }),
    })
    return result.canceled ? null : result.filePaths[0] ?? null
  }

  send(message) {
    if (this.backend?.stdin.writable && !this.stopping) this.backend.stdin.write(JSON.stringify(message) + '\n')
  }

  startBackend() {
    return new Promise((resolve, reject) => {
      const python = join(process.resourcesPath, 'python', 'python.exe')
      const service = join(__dirname, 'backend.py')
      this.backend = spawn(python, ['-B', '-u', '-X', 'utf8', service, this.slot === 0
        ? join(app.getPath('userData'), 'board.json')
        : join(app.getPath('userData'), 'windows', String(this.slot), 'board.json')], {
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true,
      })
      this.backend.stdin.on('error', error => console.error(error))
      this.backend.stderr.on('data', chunk => console.error(chunk.toString()))
      this.backend.on('error', reject)
      this.backend.on('exit', code => {
        if (this.stopping) return
        const error = new Error(`文件服务已退出 (${code})`)
        if (!this.window) reject(error)
        else dialog.showErrorBox('frock', error.message)
      })
      createInterface({ input: this.backend.stdout }).on('line', async line => {
        const message = JSON.parse(line)
        if (message.kind === 'ready') resolve(message.initial)
        else if (message.kind === 'result' && this.window && !this.window.isDestroyed()) {
          this.window.webContents.send('frock:result', message.detail)
        } else if (message.kind === 'dialog') {
          let value = null
          try {
            value = await this.nativeDialog(message.method, message.options)
          } catch (error) {
            dialog.showErrorBox('frock', error.message)
          }
          this.send({ kind: 'dialog', value })
        }
      })
    })
  }

  async open() {
    this.initial = await this.startBackend()
    if (this.folder) this.initial.startupFolder = this.folder
    this.window = protectedWindow({ title: 'frock', width: 1220, height: 800, minWidth: 560, minHeight: 430 }, page)
    this.window.on('close', event => {
      if (this.closeReady || this.window.webContents.isLoadingMainFrame()) return
      event.preventDefault()
      if (this.closePending) return
      this.closePending = true
      this.window.webContents.executeJavaScript(
        "window.dispatchEvent(new Event('frock-prepare-close', {cancelable: true}))",
      ).then(ready => {
        if (ready && this.closePending) this.finishClose()
      }).catch(() => {
        this.closePending = false
      })
    })
    this.window.on('closed', () => this.stop())
  }

  finishClose() {
    this.closePending = false
    this.closeReady = true
    this.window.close()
  }

  stop() {
    this.stopping = true
    const release = () => {
      sessions.delete(this.slot)
      if (!sessions.size && BrowserWindow.getAllWindows().length === 0) app.quit()
    }
    if (this.backend?.pid && this.backend.exitCode === null && this.backend.signalCode === null) {
      const timeout = setTimeout(() => this.backend.kill(), 2500)
      this.backend.once('close', () => {
        clearTimeout(timeout)
        release()
      })
      this.backend.stdin.end()
    } else {
      release()
    }
  }

  async action(payload) {
    if (payload.action === 'newWindow') {
      await openWindow()
    } else if (payload.action === 'openProjectWindows') {
      const result = await dialog.showOpenDialog(this.window, {
        title: '选择项目文件夹', properties: ['openDirectory', 'multiSelections'],
      })
      if (!result.canceled) await Promise.all(result.filePaths.map(folder => openWindow(folder)))
    } else if (payload.action === 'markdownCloseReady' || payload.action === 'markdownCloseBlocked') {
      if (!this.closePending) return
      this.closePending = false
      if (payload.action === 'markdownCloseReady') this.finishClose()
    } else {
      this.send({ kind: 'action', payload })
    }
  }
}

async function openWindow(folder) {
  let slot = 0
  while (sessions.has(slot)) slot += 1
  const session = new WindowSession(slot, folder)
  sessions.set(slot, session)
  try {
    await session.open()
  } catch (error) {
    session.stop()
    throw error
  }
}

function fromWindow(event, window, url) {
  return window && !window.isDestroyed() && event.sender === window.webContents && event.senderFrame?.url === url
}

function sessionFor(event) {
  return [...sessions.values()].find(session => fromWindow(event, session.window, page))
}

ipcMain.on('frock:initial', event => {
  event.returnValue = sessionFor(event)?.initial ?? null
})
ipcMain.on('frock:action', async (event, message) => {
  const session = sessionFor(event)
  if (!session || typeof message !== 'string') return
  try {
    await session.action(JSON.parse(message))
  } catch (error) {
    dialog.showErrorBox('frock', error.message)
  }
})
ipcMain.on('frock:project-name', (event, value) => {
  const pending = projectDialogs.get(event.sender.id)
  if (!pending || !fromWindow(event, pending.window, namePage)) return
  if (typeof value === 'string' || value === null) {
    pending.resolve(value)
    pending.window.close()
  }
})
ipcMain.handle('frock:file-uris', (event, paths) => {
  if (!sessionFor(event)) return []
  return paths.filter(path => typeof path === 'string' && isAbsolute(path))
    .map(path => pathToFileURL(path).href)
})

if (!app.requestSingleInstanceLock()) app.quit()
else app.whenReady().then(async () => {
  protocol.handle('frock', request => {
    const url = new URL(request.url)
    if (url.host !== 'app') return new Response(null, { status: 404 })
    if (url.pathname === '/project-name.html') {
      return net.fetch(pathToFileURL(join(__dirname, 'project-name.html')).href)
    }
    const asset = join(dist, normalize(decodeURIComponent(url.pathname)))
    const within = relative(dist, asset)
    if (!within || within.startsWith('..') || isAbsolute(within)) return new Response(null, { status: 404 })
    return net.fetch(pathToFileURL(asset).href)
  })
  await openWindow()
}).catch(error => {
  dialog.showErrorBox('无法启动 frock', error.message)
  app.quit()
})

app.on('second-instance', () => {
  app.whenReady().then(() => openWindow()).catch(error => dialog.showErrorBox('无法打开窗口', error.message))
})
app.on('window-all-closed', () => {
  if (!sessions.size) app.quit()
})
