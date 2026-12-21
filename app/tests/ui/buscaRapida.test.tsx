import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from '@/renderer/App'
import { BuscaRapida } from '@/renderer/componentes/BuscaRapida'
import { esquecerFiltros } from '@/renderer/filtros'
import type { Api } from '@/shared/api'
import { hojeISO } from '@/shared/data'
import type { ResultadoBuscaRapida } from '@/shared/tipos'

const r = (id: number, nome: string, o: Partial<ResultadoBuscaRapida> = {}): ResultadoBuscaRapida => ({
  id, nome, documento: '***.456.789-**', produtos: ['automovel', 'celular'], ...o
})

function instalar(achados: ResultadoBuscaRapida[] = [r(1, 'Ana Souza'), r(2, 'Ana Lima', { documento: null, produtos: [] })]) {
  const buscaRapida = vi.fn().mockResolvedValue(achados)
  window.api = { buscaRapida } as unknown as Api
  return buscaRapida
}
beforeEach(() => {
  // @ts-expect-error limpeza entre testes
  delete window.api
  esquecerFiltros()
})
const campo = () => screen.getByRole('combobox', { name: 'Busca rápida de clientes' })

describe('BuscaRapida', () => {
  it('mostra nome, CPF/CNPJ parcial e produtos; o campo tem 44 px ou mais', async () => {
    const u = userEvent.setup()
    const busca = instalar()
    render(<BuscaRapida aoAbrirCliente={vi.fn()} />)
    expect(parseInt(campo().style.height, 10)).toBeGreaterThanOrEqual(44)
    await u.type(campo(), 'ana')
    const lista = await screen.findByRole('listbox')
    expect(busca).toHaveBeenLastCalledWith('ana', hojeISO())
    const [a, b] = within(lista).getAllByRole('option')
    expect(a).toHaveTextContent('Ana Souza')
    expect(a).toHaveTextContent('***.456.789-** · Automóvel, Celular')
    expect(b).toHaveTextContent('Sem seguro ativo')
    expect(a.textContent).not.toMatch(/\d{3}\.\d{3}\.\d{3}-\d{2}/)
    expect(parseInt(a.style.minHeight, 10)).toBeGreaterThanOrEqual(44)
  })

  it('Enter abre o primeiro; setas + Enter abrem o escolhido; o campo é limpo', async () => {
    const u = userEvent.setup()
    instalar()
    const abrir = vi.fn()
    render(<BuscaRapida aoAbrirCliente={abrir} />)
    await u.type(campo(), 'ana')
    await screen.findByRole('listbox')
    await u.keyboard('{Enter}')
    expect(abrir).toHaveBeenLastCalledWith(1)
    expect(campo()).toHaveValue('')
    await u.type(campo(), 'ana')
    await screen.findByRole('listbox')
    await u.keyboard('{ArrowDown}{ArrowDown}')
    expect(campo()).toHaveAttribute('aria-activedescendant', expect.stringContaining('-op-1'))
    await u.keyboard('{Enter}')
    expect(abrir).toHaveBeenLastCalledWith(2)
  })

  it('clique abre a ficha', async () => {
    const u = userEvent.setup()
    instalar()
    const abrir = vi.fn()
    render(<BuscaRapida aoAbrirCliente={abrir} />)
    await u.type(campo(), 'ana')
    await u.click(await screen.findByRole('option', { name: /Ana Lima/ }))
    expect(abrir).toHaveBeenCalledWith(2)
  })

  it('Esc fecha e limpa; sem resultado avisa; texto em branco não busca', async () => {
    const u = userEvent.setup()
    const busca = instalar([])
    const abrir = vi.fn()
    render(<BuscaRapida aoAbrirCliente={abrir} />)
    await u.type(campo(), '   ')
    expect(busca).not.toHaveBeenCalled()
    await u.clear(campo())
    await u.type(campo(), 'zzz')
    expect(await screen.findByText('Nenhum cliente para “zzz”.')).toBeInTheDocument()
    await u.keyboard('{Enter}')
    expect(abrir).not.toHaveBeenCalled()
    await u.keyboard('{Escape}')
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    expect(campo()).toHaveValue('')
  })

  it('com 8 achados oferece "Ver todos os resultados em Clientes"', async () => {
    const u = userEvent.setup()
    instalar(Array.from({ length: 8 }, (_, i) => r(i + 1, `Ana ${i}`)))
    const verTodos = vi.fn()
    render(<BuscaRapida aoAbrirCliente={vi.fn()} aoVerTodos={verTodos} />)
    await u.type(campo(), ' ana ')
    await u.click(await screen.findByRole('option', { name: 'Ver todos os resultados em Clientes' }))
    expect(verTodos).toHaveBeenCalledWith('ana')
  })

  it('erro da API não quebra: avisa', async () => {
    const u = userEvent.setup()
    window.api = { buscaRapida: vi.fn().mockRejectedValue(new Error('x')) } as unknown as Api
    render(<BuscaRapida aoAbrirCliente={vi.fn()} />)
    await u.type(campo(), 'ana')
    expect(await screen.findByText('Não foi possível buscar agora.')).toBeInTheDocument()
  })

  it('Ctrl+K e "/" focam o campo; "/" digitado em outro campo não é roubado', async () => {
    const u = userEvent.setup()
    instalar()
    render(<><input aria-label="outro" /><BuscaRapida aoAbrirCliente={vi.fn()} /></>)
    expect(campo()).not.toHaveFocus()
    await u.keyboard('{Control>}k{/Control}')
    expect(campo()).toHaveFocus()
    await u.keyboard('{Escape}')
    expect(campo()).not.toHaveFocus()
    await u.keyboard('/')
    expect(campo()).toHaveFocus()
    expect(campo()).toHaveValue('')
    await u.click(screen.getByLabelText('outro'))
    await u.keyboard('a/b')
    expect(screen.getByLabelText('outro')).toHaveValue('a/b')
    expect(campo()).not.toHaveFocus()
  })
})

describe('busca rápida no programa', () => {
  async function entrar(sobre: Record<string, unknown> = {}) {
    window.api = {
      estadoInicial: vi.fn().mockResolvedValue('bloqueado'),
      entrar: vi.fn().mockResolvedValue({ ok: true }),
      contarInicio: vi.fn().mockResolvedValue({ ate30: 0, de31a60: 0, vencidos: 0, cotacoesParaRetornar: 0 }),
      obterEstadoBackup: vi.fn().mockRejectedValue(new Error('x')),
      listarAtencao: vi.fn().mockResolvedValue([]),
      buscaRapida: vi.fn().mockResolvedValue([r(7, 'Rita Prado')]),
      obterCliente: vi.fn().mockResolvedValue({ id: 7, nome: 'Rita Prado', tipo: 'pessoa', documento: null, telefone: null, email: null, observacao: null, criadoEm: '2026-01-01', apagadoEm: null }),
      listarContratos: vi.fn().mockResolvedValue([]),
      listarDocumentos: vi.fn().mockResolvedValue([]),
      listarClientes: vi.fn().mockResolvedValue([]),
      listarSeguradoras: vi.fn().mockResolvedValue([]),
      listarCancelados: vi.fn().mockResolvedValue([]),
      ...sobre
    } as unknown as Api
    const u = userEvent.setup()
    render(<App />)
    await u.type(await screen.findByLabelText('Senha'), 'senha-12345')
    await u.click(screen.getByRole('button', { name: 'Entrar' }))
    await screen.findByRole('navigation')
    return u
  }

  it('não aparece antes do login; depois aparece em todas as telas', async () => {
    window.api = { estadoInicial: vi.fn().mockResolvedValue('bloqueado') } as unknown as Api
    const { unmount } = render(<App />)
    await screen.findByLabelText('Senha')
    expect(screen.queryByRole('combobox', { name: 'Busca rápida de clientes' })).not.toBeInTheDocument()
    unmount()
    const u = await entrar()
    for (const tela of ['Início', 'Cancelamentos', 'Clientes']) {
      await u.click(within(screen.getByRole('navigation')).getByRole('button', { name: tela }))
      expect(campo()).toBeInTheDocument()
    }
  })

  it('escolher o cliente abre a ficha dele', async () => {
    const u = await entrar()
    await u.type(campo(), 'rita')
    await u.click(await screen.findByRole('option', { name: /Rita Prado/ }))
    expect(await screen.findByRole('heading', { name: 'Rita Prado' })).toBeInTheDocument()
    await waitFor(() => expect(window.api.obterCliente).toHaveBeenCalledWith(7))
    expect(campo()).toHaveValue('')
  })

  it('Ctrl+K funciona em qualquer tela', async () => {
    const u = await entrar()
    await u.click(within(screen.getByRole('navigation')).getByRole('button', { name: 'Cancelamentos' }))
    await u.keyboard('{Control>}k{/Control}')
    expect(campo()).toHaveFocus()
  })
})
