// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import { criarAvisoSaida, HTML_AVISO_SAIDA, janelaParaMostrar } from '@/main/avisoSaida'

function janelaFalsa() {
  let destruida = false
  return {
    isDestroyed: () => destruida,
    show: vi.fn(),
    focus: vi.fn(),
    restore: vi.fn(),
    isMinimized: () => false,
    destroy: vi.fn(() => { destruida = true })
  }
}

describe('aviso "Fazendo backup antes de fechar…"', () => {
  it('mostrar cria uma janela só uma vez e a traz para a frente; fechar destrói', () => {
    const j = janelaFalsa()
    const criar = vi.fn(() => j)
    const a = criarAvisoSaida(criar)
    expect(a.ativo()).toBe(false)
    a.mostrar()
    a.mostrar()
    expect(criar).toHaveBeenCalledTimes(1)
    expect(j.show).toHaveBeenCalled()
    expect(a.ativo()).toBe(true)
    a.fechar()
    expect(j.destroy).toHaveBeenCalled()
    expect(a.ativo()).toBe(false)
  })

  it('falha ao criar a janela não lança (o backup continua)', () => {
    const a = criarAvisoSaida(() => { throw new Error('sem tela') })
    expect(() => a.mostrar()).not.toThrow()
    expect(a.ativo()).toBe(false)
  })

  it('segunda abertura do programa: mostra o aviso se o backup estiver rodando; senão, a janela principal', () => {
    const principal = janelaFalsa()
    const aviso = janelaFalsa()
    expect(janelaParaMostrar({ aviso: null, principal })).toBe(principal)
    expect(janelaParaMostrar({ aviso, principal })).toBe(aviso)
    expect(janelaParaMostrar({ aviso, principal: undefined })).toBe(aviso)
    aviso.destroy()
    expect(janelaParaMostrar({ aviso, principal })).toBe(principal)
    expect(janelaParaMostrar({ aviso: null, principal: undefined })).toBeNull()
  })

  it('o texto do aviso está em português e não carrega nada de fora', () => {
    expect(HTML_AVISO_SAIDA).toContain('Fazendo backup antes de fechar…')
    expect(HTML_AVISO_SAIDA).not.toMatch(/https?:|src=/)
  })
})
