import { app, BrowserWindow, Menu } from 'electron'
import { join } from 'path'
import { registrarIpc } from './ipc'

function criarJanela(): void {
  const janela = new BrowserWindow({
    width: 1280,
    height: 800,
    backgroundColor: '#F6F4F0',
    title: 'Sistema Rassan',
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      devTools: !app.isPackaged
    }
  })
  if (process.env['ELECTRON_RENDERER_URL']) {
    janela.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    janela.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

// Janela única: um segundo programa aberto só traz a janela existente para a frente.
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  const acesso = registrarIpc()
  app.on('second-instance', () => {
    const [janela] = BrowserWindow.getAllWindows()
    if (janela) {
      if (janela.isMinimized()) janela.restore()
      janela.focus()
    }
  })
  app.whenReady().then(() => {
    Menu.setApplicationMenu(null)
    criarJanela()
  })
  app.on('window-all-closed', () => app.quit())
  app.on('will-quit', () => acesso.fechar())
}
