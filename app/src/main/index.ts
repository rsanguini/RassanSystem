import { app, BrowserWindow } from 'electron'
import { join } from 'path'

function criarJanela(): void {
  const janela = new BrowserWindow({
    width: 1280,
    height: 800,
    backgroundColor: '#F6F4F0',
    title: 'Sistema Rassan',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  })
  if (process.env['ELECTRON_RENDERER_URL']) {
    janela.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    janela.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

app.whenReady().then(criarJanela)
app.on('window-all-closed', () => app.quit())
