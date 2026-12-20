import { app, BrowserWindow, Menu, session } from 'electron'
import { join } from 'path'
import { registrarIpc } from './ipc'
import { relogioReal } from './backup'
import { navegacaoPermitida, urlPermitida } from './rede'

/** Defesa extra: nenhuma janela abre outra janela nem carrega ou navega para endereços fora do programa. */
function bloquearRede(): void {
  const regra = () => ({ empacotado: app.isPackaged, urlDev: process.env['ELECTRON_RENDERER_URL'] })
  session.defaultSession.webRequest.onBeforeRequest((d, retorno) => retorno({ cancel: !urlPermitida(d.url, regra()) }))
  app.on('web-contents-created', (_e, conteudo) => {
    conteudo.setWindowOpenHandler(() => ({ action: 'deny' }))
    conteudo.on('will-navigate', (e, url) => {
      if (!navegacaoPermitida(url, conteudo.getURL(), regra())) e.preventDefault()
    })
  })
}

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
  const { acesso, backup } = registrarIpc()
  // Agendamento das 12h30: começa quando o banco abre (depois do login) e para quando fecha.
  let agenda: { parar(): void } | null = null
  const vigiar = setInterval(() => {
    if (acesso.aberto() && !agenda) {
      agenda = backup.iniciarAgendamento(relogioReal, (e) => console.error('Backup automático falhou:', e))
    } else if (!acesso.aberto() && agenda) {
      agenda.parar()
      agenda = null
    }
  }, 2000)
  // Backup final ao fechar: segura a saída uma vez, espera no máximo 60 s e sai.
  app.on('before-quit', backup.criarAoSair(() => app.quit(), relogioReal))
  app.on('second-instance', () => {
    const [janela] = BrowserWindow.getAllWindows()
    if (janela) {
      if (janela.isMinimized()) janela.restore()
      janela.focus()
    }
  })
  app.whenReady().then(() => {
    Menu.setApplicationMenu(null)
    bloquearRede()
    criarJanela()
  })
  app.on('window-all-closed', () => app.quit())
  app.on('will-quit', () => {
    clearInterval(vigiar)
    agenda?.parar()
    acesso.fechar()
  })
}
