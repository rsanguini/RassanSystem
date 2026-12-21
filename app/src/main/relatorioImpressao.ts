import { randomUUID } from 'node:crypto'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { BrowserWindow } from 'electron'
import logoColorida from '../renderer/assets/logo-colorida.png?inline'
import fonteRegular from '@fontsource/inter/files/inter-latin-400-normal.woff2?inline'
import fonteNegrito from '@fontsource/inter/files/inter-latin-700-normal.woff2?inline'
import type { PedidoImpressao } from './relatorioServico'

export const RECURSOS_RELATORIO = { logo: logoColorida, fonteRegular, fonteNegrito }

/**
 * HTML → PDF A4 numa janela escondida, sem rede: o HTML vai para um arquivo temporário dentro da pasta Relatórios
 * (apagado ao terminar) e a página só tem CSP fechada. Não exercitado nos testes (sem Electron aqui).
 */
export async function imprimirHtmlEmPdf(p: PedidoImpressao): Promise<Buffer> {
  mkdirSync(p.pasta, { recursive: true })
  const temp = join(p.pasta, `.rascunho-${randomUUID()}.html`)
  writeFileSync(temp, p.html, 'utf8')
  const janela = new BrowserWindow({
    show: false, width: 794, height: 1123,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, devTools: false }
  })
  try {
    await janela.loadFile(temp)
    return await janela.webContents.printToPDF({
      pageSize: 'A4', printBackground: true, displayHeaderFooter: true,
      headerTemplate: p.cabecalho, footerTemplate: p.rodape,
      margins: { top: 0.75, bottom: 0.7, left: 0.55, right: 0.55 }
    })
  } finally {
    if (!janela.isDestroyed()) janela.destroy()
    rmSync(temp, { force: true })
  }
}
