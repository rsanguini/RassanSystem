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

const PROTOCOLOS_LOCAIS = new Set(['devtools:', 'data:'])

export function urlPermitida(url: string, o: OpcoesRede): boolean {
  let u: URL
  try {
    u = new URL(url)
  } catch {
    return false
  }
  // file: só local (host vazio): file://servidor/pasta seria um compartilhamento de rede
  if (u.protocol === 'file:') return u.host === ''
  if (PROTOCOLOS_LOCAIS.has(u.protocol)) return true
  if (o.empacotado || !o.urlDev) return false
  try {
    const dev = new URL(o.urlDev)
    return u.host === dev.host && ['http:', 'https:', 'ws:', 'wss:'].includes(u.protocol)
  } catch {
    return false
  }
}

/** will-navigate: só a própria página atual (recarregar) ou mudança de #; qualquer outro destino é recusado. */
export function navegacaoPermitida(destino: string, atual: string, o: OpcoesRede): boolean {
  if (!urlPermitida(destino, o)) return false
  try {
    const d = new URL(destino)
    const a = new URL(atual)
    d.hash = ''
    a.hash = ''
    return d.href === a.href
  } catch {
    return false
  }
}
