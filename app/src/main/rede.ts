/**
 * Defesa extra de "nada de internet": decide se um endereço pode ser carregado ou navegado pela janela.
 * O programa só usa arquivos locais; o servidor de desenvolvimento só vale fora do pacote instalado.
 * Função pura (sem Electron) para poder ser testada.
 */
export interface OpcoesRede {
  empacotado: boolean
  /** ELECTRON_RENDERER_URL do electron-vite (só existe em `npm run dev`). */
  urlDev?: string | null
}

const PROTOCOLOS_LOCAIS = new Set(['file:', 'devtools:', 'data:'])

export function urlPermitida(url: string, o: OpcoesRede): boolean {
  let u: URL
  try {
    u = new URL(url)
  } catch {
    return false
  }
  if (PROTOCOLOS_LOCAIS.has(u.protocol)) return true
  if (o.empacotado || !o.urlDev) return false
  try {
    const dev = new URL(o.urlDev)
    return u.host === dev.host && ['http:', 'https:', 'ws:', 'wss:'].includes(u.protocol)
  } catch {
    return false
  }
}
