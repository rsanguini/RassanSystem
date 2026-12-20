/**
 * Aviso visível enquanto o backup final roda ao fechar (até 60 s): sem ele o programa parece fechado, mas
 * continua rodando, e abrir de novo não fazia nada. Sem Electron aqui (index.ts cria a janela de verdade).
 */
export interface JanelaMostravel {
  isDestroyed(): boolean
  show(): void
  focus(): void
  isMinimized?(): boolean
  restore?(): void
}

export interface JanelaAviso extends JanelaMostravel {
  destroy(): void
}

/** Página do aviso (carregada como data:, sem nada de fora). */
export const HTML_AVISO_SAIDA = `<!DOCTYPE html>
<html lang="pt-BR"><head><meta charset="utf-8"><title>Sistema Rassan</title>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<style>
html,body{margin:0;height:100%;background:#F6F4F0;color:#1B2733;font-family:'Segoe UI',system-ui,sans-serif}
body{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;text-align:center;padding:0 24px}
p{margin:0;font-size:18px;line-height:1.5}
.titulo{font-size:20px;font-weight:700;color:#004182}
</style></head>
<body role="status"><p class="titulo">Fazendo backup antes de fechar…</p>
<p>Aguarde: o programa fecha sozinho quando terminar (no máximo 1 minuto).</p></body></html>`

export function criarAvisoSaida(criar: () => JanelaAviso) {
  let janela: JanelaAviso | null = null
  const ativo = () => !!janela && !janela.isDestroyed()
  return {
    ativo,
    janela: (): JanelaAviso | null => (ativo() ? janela : null),
    /** Cria (uma vez) e traz para a frente. Nunca lança: o backup continua mesmo sem o aviso. */
    mostrar(): void {
      try {
        if (!ativo()) janela = criar()
        janela!.show()
        janela!.focus()
      } catch {
        janela = null
      }
    },
    fechar(): void {
      try {
        if (ativo()) janela!.destroy()
      } catch {
        // já fechada
      }
      janela = null
    }
  }
}

/** Segunda abertura do programa: o aviso do backup (se estiver rodando) ou a janela principal. */
export function janelaParaMostrar<T extends JanelaMostravel>(o: { aviso: T | null; principal: T | undefined }): T | null {
  if (o.aviso && !o.aviso.isDestroyed()) return o.aviso
  if (o.principal && !o.principal.isDestroyed()) return o.principal
  return null
}
