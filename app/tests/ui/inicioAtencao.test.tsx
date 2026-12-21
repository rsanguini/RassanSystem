import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from '@/renderer/App'
import { esquecerFiltros } from '@/renderer/filtros'
import { Inicio } from '@/renderer/telas/Inicio'
import type { Api } from '@/shared/api'
import type { IdSecaoAtencao, ItemAtencao, SecaoAtencao } from '@/shared/tipos'

const item = (o: Partial<ItemAtencao> = {}): ItemAtencao => ({
  clienteId: 1, clienteNome: 'Ana Souza', produto: 'automovel', motivo: 'Colisão · Aberto', data: '2026-12-10', faixa: null, ...o
})
const secao = (id: IdSecaoAtencao, titulo: string, itens: ItemAtencao[], total = itens.length): SecaoAtencao => ({ id, titulo, total, itens })
const TITULOS: Record<Exclude<IdSecaoAtencao, 'cancelamentos'>, string> = {
  sinistros: 'Sinistros em andamento', vencidos: 'Vencidos sem resposta', ate30: 'Vencimentos nos próximos 30 dias',
  cotacoes: 'Cotações para retornar', de31a60: 'Vencimentos de 31 a 60 dias', saude: 'Aniversário de plano de saúde (reajuste)'
}
const TODAS: SecaoAtencao[] = (Object.keys(TITULOS) as (keyof typeof TITULOS)[]).map((id, i) =>
  secao(id, TITULOS[id], [item({ clienteId: i + 1, clienteNome: `Cliente ${id}` })], 7))

const ZERO = { ate30: 3, de31a60: 2, vencidos: 1, cotacoesParaRetornar: 4 }
function instalar(atencao: SecaoAtencao[] | Error = TODAS, sobre: Record<string, unknown> = {}) {
  const a = {
    contarInicio: vi.fn().mockResolvedValue(ZERO),
    obterEstadoBackup: vi.fn().mockRejectedValue(new Error('x')),
    listarAtencao: atencao instanceof Error ? vi.fn().mockRejectedValue(atencao) : vi.fn().mockResolvedValue(atencao),
    ...sobre
  } as Record<string, ReturnType<typeof vi.fn>>
  window.api = a as unknown as Api
  return a
}
beforeEach(() => {
  // @ts-expect-error limpeza entre testes
  delete window.api
  esquecerFiltros()
})

describe('Início: O que precisa de atenção', () => {
  it('mostra "O que precisa de atenção" antes dos cartões, na ordem dos dados, com Ver todos (N)', async () => {
    instalar()
    render(<Inicio aoAbrirRenovacoes={vi.fn()} aoAbrirCotacoes={vi.fn()} aoVerTodos={vi.fn()} aoAbrirCliente={vi.fn()} />)
    const titulos = await screen.findAllByRole('heading', { level: 3 })
    expect(titulos.map((h) => h.textContent?.replace(/\d+$/, '').trim())).toEqual(Object.values(TITULOS))
    const h2 = screen.getByRole('heading', { name: 'O que precisa de atenção' })
    expect(h2.compareDocumentPosition(screen.getByText('Vencem em até 30 dias')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.getAllByRole('button', { name: 'Ver todos (7)' })).toHaveLength(6)
  })

  it('cada item mostra cliente, produto, motivo e data; clicar abre a ficha', async () => {
    const u = userEvent.setup()
    instalar([secao('sinistros', TITULOS.sinistros, [item(), item({ clienteId: 2, clienteNome: 'Bia Lima', produto: 'celular', motivo: 'Roubo · Em análise', data: '2026-11-02' })])])
    const abrir = vi.fn()
    render(<Inicio aoAbrirRenovacoes={vi.fn()} aoAbrirCotacoes={vi.fn()} aoAbrirCliente={abrir} />)
    const bia = await screen.findByRole('button', { name: /Abrir ficha de Bia Lima/ })
    expect(bia).toHaveTextContent('Celular · Roubo · Em análise')
    expect(bia).toHaveTextContent('02/11/2026')
    expect(parseInt(bia.style.minHeight, 10)).toBeGreaterThanOrEqual(44)
    await u.click(bia)
    expect(abrir).toHaveBeenCalledWith(2)
  })

  it('Ver todos chama o atalho da seção; botão tem 44 px ou mais', async () => {
    const u = userEvent.setup()
    instalar([secao('ate30', TITULOS.ate30, [item({ faixa: 'ate30' })], 9)])
    const ver = vi.fn()
    render(<Inicio aoAbrirRenovacoes={vi.fn()} aoAbrirCotacoes={vi.fn()} aoVerTodos={ver} />)
    const b = await screen.findByRole('button', { name: 'Ver todos (9)' })
    expect(parseInt(b.style.minHeight, 10)).toBeGreaterThanOrEqual(44)
    await u.click(b)
    expect(ver).toHaveBeenCalledWith('ate30')
  })

  it('tudo em dia: "Nada pendente"; os cartões e Novo orçamento continuam', async () => {
    instalar([])
    render(<Inicio aoAbrirRenovacoes={vi.fn()} aoAbrirCotacoes={vi.fn()} aoNovoOrcamento={vi.fn()} />)
    expect(await screen.findByText(/Nada pendente por enquanto/)).toBeInTheDocument()
    expect(screen.queryAllByRole('heading', { level: 3 })).toHaveLength(0)
    expect(screen.getByRole('button', { name: '+ Novo orçamento' })).toBeInTheDocument()
    expect(await screen.findByText('Vencem em até 30 dias')).toBeInTheDocument()
  })

  it('se a lista falhar, o resto do Início continua e não diz "nada pendente"', async () => {
    instalar(new Error('x'))
    render(<Inicio aoAbrirRenovacoes={vi.fn()} aoAbrirCotacoes={vi.fn()} />)
    expect(await screen.findByText('Vencem em até 30 dias')).toBeInTheDocument()
    expect(screen.queryByText(/Nada pendente/)).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'O que precisa de atenção' })).not.toBeInTheDocument()
  })

  it('o dia de hoje vai como parâmetro', async () => {
    const a = instalar([])
    render(<Inicio aoAbrirRenovacoes={vi.fn()} aoAbrirCotacoes={vi.fn()} />)
    await waitFor(() => expect(a.listarAtencao).toHaveBeenCalledWith(expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/)))
  })
})

describe('Início → Ver todos abre a tela com o filtro pronto', () => {
  async function entrar(a: Record<string, ReturnType<typeof vi.fn>>) {
    window.api = {
      estadoInicial: vi.fn().mockResolvedValue('bloqueado'), entrar: vi.fn().mockResolvedValue({ ok: true }),
      listarRenovaveis: vi.fn().mockResolvedValue([]), listarCotacoes: vi.fn().mockResolvedValue([]),
      listarSinistros: vi.fn().mockResolvedValue([]), listarClientes: vi.fn().mockResolvedValue([]),
      listarSeguradoras: vi.fn().mockResolvedValue([]), listarDocumentosCotacao: vi.fn().mockResolvedValue([]),
      listarPlanosSaude: vi.fn().mockResolvedValue([]), movimentoSaude: vi.fn().mockResolvedValue({ mes: '2026-12', entradas: [], saidas: [], variacao: 0 }),
      resumoSaude: vi.fn().mockResolvedValue({ contratos: 0, vidasAtivas: 0, mensalidadeTotal: 0, aniversarios60: 0, mes: '2026-12', entradasMes: 0, saidasMes: 0, operadoras: [] }),
      ...a
    } as unknown as Api
    const u = userEvent.setup()
    render(<App />)
    await u.type(await screen.findByLabelText('Senha'), 'senha-12345')
    await u.click(screen.getByRole('button', { name: 'Entrar' }))
    return u
  }
  const aberto = (a: Record<string, ReturnType<typeof vi.fn>>) => ({ ...a })

  it('vencidos sem resposta → Renovações: vencidos + sem resposta', async () => {
    const a = instalar(TODAS)
    const u = await entrar(aberto(a))
    const sec = await screen.findByRole('region', { name: TITULOS.vencidos })
    await u.click(within(sec).getByRole('button', { name: 'Ver todos (7)' }))
    expect(await screen.findByRole('heading', { name: 'Renovações' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Filtrar vencimento: Vencidos' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Filtrar situação: Sem resposta' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('30 dias e 31 a 60 → Renovações na faixa certa; sinistros → Em andamento; cotações → retorno pendente; saúde → Planos de saúde nos próximos 60 dias', async () => {
    const a = instalar(TODAS)
    const u = await entrar(aberto(a))
    const menu = () => within(screen.getByRole('navigation'))
    const voltar = async () => { await u.click(menu().getByRole('button', { name: 'Início' })); await screen.findByRole('region', { name: TITULOS.sinistros }) }
    await screen.findByRole('region', { name: TITULOS.sinistros })

    await u.click(within(screen.getByRole('region', { name: TITULOS.ate30 })).getByRole('button', { name: /Ver todos/ }))
    expect(await screen.findByRole('button', { name: 'Filtrar vencimento: Até 30 dias' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Filtrar situação: Todas' })).toHaveAttribute('aria-pressed', 'true')
    await voltar()

    await u.click(within(screen.getByRole('region', { name: TITULOS.de31a60 })).getByRole('button', { name: /Ver todos/ }))
    expect(await screen.findByRole('button', { name: 'Filtrar vencimento: 31 a 60 dias' })).toHaveAttribute('aria-pressed', 'true')
    await voltar()

    await u.click(within(screen.getByRole('region', { name: TITULOS.sinistros })).getByRole('button', { name: /Ver todos/ }))
    expect(await screen.findByRole('button', { name: 'Filtrar: Em andamento' })).toHaveAttribute('aria-pressed', 'true')
    await voltar()

    await u.click(within(screen.getByRole('region', { name: TITULOS.cotacoes })).getByRole('button', { name: /Ver todos/ }))
    expect(await screen.findByLabelText('Retorno')).toHaveValue('pendente')
    await waitFor(() => expect(window.api.listarCotacoes).toHaveBeenLastCalledWith(expect.any(String), { retorno: 'pendente' }))
    await voltar()

    await u.click(within(screen.getByRole('region', { name: TITULOS.saude })).getByRole('button', { name: /Ver todos/ }))
    expect(await screen.findByRole('heading', { name: 'Planos de saúde', level: 1 })).toBeInTheDocument()
    expect(screen.getByLabelText('Aniversário')).toHaveValue('ate60')
    await waitFor(() => expect(window.api.listarPlanosSaude).toHaveBeenLastCalledWith({ faixa: 'ate60', ordem: 'aniversario' }, expect.any(String)))
  })

  it('o atalho substitui filtros antigos e o menu lembra os filtros da tela', async () => {
    const a = instalar(TODAS)
    const u = await entrar(aberto(a))
    const menu = () => within(screen.getByRole('navigation'))
    await u.click(await menu().findByRole('button', { name: 'Renovações' }))
    await u.type(await screen.findByLabelText('Buscar em renovações'), 'ana')
    await u.click(menu().getByRole('button', { name: 'Início' }))
    await u.click(await menu().findByRole('button', { name: 'Renovações' }))
    expect(await screen.findByLabelText('Buscar em renovações')).toHaveValue('ana')
    await u.click(menu().getByRole('button', { name: 'Início' }))
    await u.click(within(await screen.findByRole('region', { name: TITULOS.ate30 })).getByRole('button', { name: /Ver todos/ }))
    expect(await screen.findByLabelText('Buscar em renovações')).toHaveValue('')
  })

  it('clicar num item abre a ficha do cliente', async () => {
    const a = instalar(TODAS, { obterCliente: vi.fn().mockResolvedValue({ id: 1, nome: 'Cliente sinistros', tipo: 'pessoa', documento: null, telefone: null, email: null, observacao: null, criadoEm: '2026-01-01', apagadoEm: null }), listarContratos: vi.fn().mockResolvedValue([]), listarDocumentos: vi.fn().mockResolvedValue([]) })
    const u = await entrar(aberto(a))
    await u.click(await screen.findByRole('button', { name: /Abrir ficha de Cliente sinistros/ }))
    expect(await screen.findByRole('heading', { name: 'Cliente sinistros' })).toBeInTheDocument()
  })
})
