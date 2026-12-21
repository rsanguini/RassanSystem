import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { BarraFiltros, SemResultados } from '@/renderer/componentes/BarraFiltros'
import { esquecerFiltros, filtroCancelamentos, filtroClientes, filtroCotacoes, filtroRenovacoes, filtroSinistros, PADRAO_CLIENTES } from '@/renderer/filtros'
import { Cancelamentos } from '@/renderer/telas/Cancelamentos'
import { Clientes } from '@/renderer/telas/Clientes'
import { Cotacoes } from '@/renderer/telas/Cotacoes'
import { Lixeira } from '@/renderer/telas/Lixeira'
import { Renovacoes } from '@/renderer/telas/Renovacoes'
import { Sinistros } from '@/renderer/telas/Sinistros'
import type { Api } from '@/shared/api'
import { hojeISO } from '@/shared/data'
import type { ItemCancelado, ItemCotacao, ItemRenovacao, ItemSinistro, ResumoCliente } from '@/shared/tipos'

const hoje = hojeISO()
const cliente = (o: Partial<ResumoCliente> = {}): ResumoCliente => ({
  id: 1, nome: 'João Silva', tipo: 'pessoa', documento: '123.456.789-09', telefone: '+55 (11) 98888-7777',
  proximoVencimento: '2027-01-10', faixa: 'ate30', semContato: false, ...o
})

function instalar(sobre: Record<string, unknown> = {}) {
  const a = {
    listarClientes: vi.fn().mockResolvedValue([cliente(), cliente({ id: 2, nome: 'Maria Souza' })]),
    listarSeguradoras: vi.fn().mockResolvedValue(['Azul', 'Porto Seguro']),
    listarCotacoes: vi.fn().mockResolvedValue([]),
    listarRenovaveis: vi.fn().mockResolvedValue([]),
    listarSinistros: vi.fn().mockResolvedValue([]),
    listarCancelados: vi.fn().mockResolvedValue([]),
    listarLixeira: vi.fn().mockResolvedValue([]),
    listarDocumentosCotacao: vi.fn().mockResolvedValue([]),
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

const alturas = (el: HTMLElement) => parseInt(getComputedStyle(el).height || el.style.height || el.style.minHeight, 10)

describe('BarraFiltros', () => {
  it('busca com limpar, contagem, Limpar filtros e Esc', async () => {
    const u = userEvent.setup()
    const mudar = vi.fn(); const limpar = vi.fn()
    render(<BarraFiltros rotuloBusca="Buscar x" placeholder="Nome" texto="ana" aoMudarTexto={mudar} ativos={2} aoLimpar={limpar} total={1} />)
    expect(screen.getByTestId('contagem')).toHaveTextContent('1 resultado')
    await u.click(screen.getByRole('button', { name: 'Limpar busca' }))
    expect(mudar).toHaveBeenCalledWith('')
    await u.click(screen.getByRole('button', { name: 'Limpar filtros' }))
    expect(limpar).toHaveBeenCalled()
    mudar.mockClear()
    await u.type(screen.getByRole('searchbox', { name: 'Buscar x' }), '{Escape}')
    expect(mudar).toHaveBeenCalledWith('')
  })

  it('sem filtros ligados não mostra Limpar filtros; plural e carregando', () => {
    const { rerender } = render(<BarraFiltros rotuloBusca="Buscar x" placeholder="" texto="" aoMudarTexto={vi.fn()} ativos={0} aoLimpar={vi.fn()} total={3} />)
    expect(screen.queryByRole('button', { name: 'Limpar filtros' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Limpar busca' })).not.toBeInTheDocument()
    expect(screen.getByTestId('contagem')).toHaveTextContent('3 resultados')
    rerender(<BarraFiltros rotuloBusca="Buscar x" placeholder="" texto="" aoMudarTexto={vi.fn()} ativos={0} aoLimpar={vi.fn()} total={null} />)
    expect(screen.getByTestId('contagem')).toHaveTextContent('')
  })

  it('seletores têm rótulo, opção "Todos" e controles com 44 px ou mais', async () => {
    const u = userEvent.setup()
    const muda = vi.fn()
    render(<BarraFiltros rotuloBusca="Buscar x" placeholder="" texto="" aoMudarTexto={vi.fn()} ativos={1} aoLimpar={vi.fn()}
      seletores={[{ id: 'p', rotulo: 'Produto', valor: '', opcoes: [{ valor: 'automovel', rotulo: 'Automóvel' }], aoMudar: muda }]} />)
    const sel = screen.getByLabelText('Produto')
    expect(within(sel).getByRole('option', { name: 'Todos' })).toBeInTheDocument()
    await u.selectOptions(sel, 'automovel')
    expect(muda).toHaveBeenCalledWith('automovel')
    expect(alturas(sel)).toBeGreaterThanOrEqual(44)
    expect(alturas(screen.getByRole('searchbox'))).toBeGreaterThanOrEqual(44)
    expect(parseInt(screen.getByRole('button', { name: 'Limpar filtros' }).style.minHeight, 10)).toBeGreaterThanOrEqual(44)
  })
})

describe('SemResultados', () => {
  it('sem filtro: mensagem de lista vazia, sem botão; com texto: "Nenhum resultado para …" e limpar; só chips: mensagem de filtros', async () => {
    const u = userEvent.setup()
    const limpar = vi.fn()
    const { rerender } = render(<SemResultados texto="" ativos={0} aoLimpar={limpar} vazio="Nada aqui." />)
    expect(screen.getByText('Nada aqui.')).toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
    rerender(<SemResultados texto=" zé " ativos={1} aoLimpar={limpar} vazio="Nada aqui." />)
    expect(screen.getByText('Nenhum resultado para “zé”.')).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Limpar filtros' }))
    expect(limpar).toHaveBeenCalled()
    rerender(<SemResultados texto="" ativos={2} aoLimpar={limpar} vazio="Nada aqui." />)
    expect(screen.getByText('Nenhum resultado com esses filtros.')).toBeInTheDocument()
  })
})

describe('conversão do estado da tela em filtro do main', () => {
  it('só entra o que está preenchido', () => {
    expect(filtroClientes(PADRAO_CLIENTES)).toEqual({})
    expect(filtroClientes({ ...PADRAO_CLIENTES, texto: '  ana ', chip: 'vence30', produto: 'automovel', seguradora: 'Azul', situacao: 'vencido', semContato: true }))
      .toEqual({ texto: 'ana', vence30: true, produto: 'automovel', seguradora: 'Azul', situacaoContrato: 'vencido', semContato: true })
    expect(filtroCotacoes({ texto: '', etapa: 'enviada', produto: '', origem: 'whatsapp', seguradora: '', retorno: 'pendente' }))
      .toEqual({ etapa: 'enviada', origem: 'whatsapp', retorno: 'pendente' })
    expect(filtroRenovacoes({ texto: 'a', seguradora: 'Azul', faixa: 'ate30', situacao: 'todas', produto: 'todos' })).toEqual({ texto: 'a', seguradora: 'Azul' })
    expect(filtroSinistros({ texto: '', situacao: 'todos', produto: 'celular', seguradora: '' })).toEqual({ produto: 'celular' })
    expect(filtroCancelamentos({ texto: '', tipo: 'nao_renovou', produto: '' })).toEqual({ tipo: 'nao_renovou' })
  })
})

describe('Clientes: busca e filtros', () => {
  it('produto, seguradora, situação e "Sem contato" vão para o main; tudo se soma', async () => {
    const u = userEvent.setup()
    const a = instalar()
    render(<Clientes />)
    await screen.findByText('João Silva')
    expect(screen.getByTestId('contagem')).toHaveTextContent('2 resultados')
    await u.selectOptions(screen.getByLabelText('Produto'), 'automovel')
    await waitFor(() => expect(a.listarClientes).toHaveBeenLastCalledWith({ produto: 'automovel' }, hoje))
    await u.selectOptions(await screen.findByLabelText('Seguradora'), 'Porto Seguro')
    await u.selectOptions(screen.getByLabelText('Situação do contrato'), 'vencendo')
    await u.click(screen.getByRole('button', { name: 'Sem contato' }))
    await u.type(screen.getByLabelText('Buscar cliente'), '529.982')
    await waitFor(() => expect(a.listarClientes).toHaveBeenLastCalledWith(
      { produto: 'automovel', seguradora: 'Porto Seguro', situacaoContrato: 'vencendo', semContato: true, texto: '529.982' }, hoje))
    expect(screen.getByRole('button', { name: 'Sem contato' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('"Limpar filtros" volta a lista inteira', async () => {
    const u = userEvent.setup()
    const a = instalar()
    render(<Clientes />)
    await screen.findByText('João Silva')
    await u.selectOptions(screen.getByLabelText('Produto'), 'celular')
    await u.type(screen.getByLabelText('Buscar cliente'), 'zz')
    await waitFor(() => expect(a.listarClientes).toHaveBeenLastCalledWith({ produto: 'celular', texto: 'zz' }, hoje))
    await u.click(screen.getByRole('button', { name: 'Limpar filtros' }))
    await waitFor(() => expect(a.listarClientes).toHaveBeenLastCalledWith({}, hoje))
    expect(screen.getByLabelText('Buscar cliente')).toHaveValue('')
    expect(screen.getByLabelText('Produto')).toHaveValue('')
    expect(screen.queryByRole('button', { name: 'Limpar filtros' })).not.toBeInTheDocument()
  })

  it('sem resultado: "Nenhum resultado para …" com botão de limpar', async () => {
    const u = userEvent.setup()
    const a = instalar({ listarClientes: vi.fn().mockResolvedValue([]) })
    render(<Clientes />)
    expect(await screen.findByText('Nenhum cliente encontrado.')).toBeInTheDocument()
    await u.type(screen.getByLabelText('Buscar cliente'), 'xyz')
    expect(await screen.findByText('Nenhum resultado para “xyz”.')).toBeInTheDocument()
    expect(screen.getByTestId('contagem')).toHaveTextContent('0 resultados')
    a.listarClientes.mockResolvedValue([cliente()])
    const botoes = screen.getAllByRole('button', { name: 'Limpar filtros' })
    await u.click(botoes[botoes.length - 1])
    expect(await screen.findByText('João Silva')).toBeInTheDocument()
  })

  it('o filtro é lembrado ao sair da tela e voltar', async () => {
    const u = userEvent.setup()
    const a = instalar()
    const { unmount } = render(<Clientes />)
    await screen.findByText('João Silva')
    await u.selectOptions(screen.getByLabelText('Produto'), 'vida')
    await u.type(screen.getByLabelText('Buscar cliente'), 'joão')
    await u.click(screen.getByRole('button', { name: 'Empresa' }))
    unmount()
    render(<Clientes />)
    await waitFor(() => expect(a.listarClientes).toHaveBeenLastCalledWith({ tipo: 'empresa', produto: 'vida', texto: 'joão' }, hoje))
    expect(screen.getByLabelText('Buscar cliente')).toHaveValue('joão')
    expect(screen.getByLabelText('Produto')).toHaveValue('vida')
    expect(screen.getByRole('button', { name: 'Empresa' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('se a API de seguradoras falhar, usa a lista fixa', async () => {
    instalar({ listarSeguradoras: vi.fn().mockRejectedValue(new Error('x')) })
    render(<Clientes />)
    await screen.findByText('João Silva')
    expect(within(screen.getByLabelText('Seguradora')).getByRole('option', { name: 'Porto Seguro' })).toBeInTheDocument()
  })
})

describe('Cotações: filtros', () => {
  const q = (o: Partial<ItemCotacao> = {}): ItemCotacao => ({
    id: 1, clienteId: 1, produto: 'automovel', origem: 'whatsapp', etapa: 'nova', retornarEm: hoje, motivoPerda: null,
    contratoId: null, criadoEm: hoje, clienteNome: 'Ana', atrasada: false, ...o
  })
  it('filtros vão para o main; a situação escolhida deixa só a sua coluna', async () => {
    const u = userEvent.setup()
    const a = instalar({ listarCotacoes: vi.fn().mockResolvedValue([q()]) })
    render(<Cotacoes />)
    await screen.findByText('Ana')
    expect(a.listarCotacoes).toHaveBeenLastCalledWith(hoje)
    await u.selectOptions(screen.getByLabelText('Situação'), 'fechada')
    await u.selectOptions(screen.getByLabelText('Retorno'), 'atrasado')
    await u.selectOptions(screen.getByLabelText('Origem'), 'whatsapp')
    await u.type(screen.getByLabelText('Buscar em cotações'), 'an')
    await waitFor(() => expect(a.listarCotacoes).toHaveBeenLastCalledWith(hoje, { etapa: 'fechada', retorno: 'atrasado', origem: 'whatsapp', texto: 'an' }))
    expect(screen.getByRole('region', { name: 'Coluna Fechadas' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Coluna Em aberto' })).not.toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Limpar filtros' }))
    await waitFor(() => expect(a.listarCotacoes).toHaveBeenLastCalledWith(hoje))
    expect(screen.getByRole('region', { name: 'Coluna Em aberto' })).toBeInTheDocument()
  })
  it('nada encontrado com filtro mostra a mensagem e o botão', async () => {
    instalar({ listarCotacoes: vi.fn().mockResolvedValue([]) })
    const u = userEvent.setup()
    render(<Cotacoes />)
    await u.selectOptions(await screen.findByLabelText('Produto'), 'vida')
    expect(await screen.findByText('Nenhuma cotação com esses filtros.')).toBeInTheDocument()
  })
})

describe('Renovações: busca e seguradora', () => {
  const r = (o: Partial<ItemRenovacao> = {}): ItemRenovacao => ({
    contratoId: 1, clienteId: 1, clienteNome: 'Ana', produto: 'automovel', seguradora: 'Porto', fim: '2099-01-01', situacao: 'sem_contato', ...o
  })
  it('texto e seguradora vão para o main; "Sem resposta" é um filtro da tela', async () => {
    const u = userEvent.setup()
    const a = instalar({ listarRenovaveis: vi.fn().mockResolvedValue([
      r({ contratoId: 1, clienteNome: 'Ana', situacao: 'sem_contato' }),
      r({ contratoId: 2, clienteNome: 'Bia', situacao: 'em_negociacao' }),
      r({ contratoId: 3, clienteNome: 'Caio', situacao: 'aguardando_cliente' })
    ]) })
    render(<Renovacoes />)
    await screen.findByText('Ana')
    expect(a.listarRenovaveis).toHaveBeenLastCalledWith(hoje)
    await u.click(screen.getByRole('button', { name: 'Filtrar situação: Sem resposta' }))
    expect(screen.getAllByTestId('cliente').map((n) => n.textContent)).toEqual(['Ana', 'Caio'])
    expect(screen.getByTestId('contagem')).toHaveTextContent('2 resultados')
    await u.selectOptions(await screen.findByLabelText('Seguradora'), 'Azul')
    await u.type(screen.getByLabelText('Buscar em renovações'), 'an')
    await waitFor(() => expect(a.listarRenovaveis).toHaveBeenLastCalledWith(hoje, { seguradora: 'Azul', texto: 'an' }))
  })
  it('o filtro vindo de um atalho (faixa e situação) é lido da memória dos filtros', async () => {
    const { definirFiltros, PADRAO_RENOVACOES } = await import('@/renderer/filtros')
    definirFiltros('renovacoes', { ...PADRAO_RENOVACOES, faixa: 'vencido', situacao: 'sem_resposta' })
    instalar({ listarRenovaveis: vi.fn().mockResolvedValue([r({ clienteNome: 'Velho', fim: '2000-01-01' }), r({ contratoId: 2, clienteNome: 'Novo' })]) })
    render(<Renovacoes />)
    await screen.findByText('Velho')
    expect(screen.queryByText('Novo')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Filtrar vencimento: Vencidos' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Filtrar situação: Sem resposta' })).toHaveAttribute('aria-pressed', 'true')
  })
})

describe('Sinistros e Cancelamentos e Lixeira: busca', () => {
  const s = (o: Partial<ItemSinistro> = {}): ItemSinistro => ({
    id: 1, contratoId: 3, data: '2026-12-10', tipo: 'Colisão', situacao: 'aberto', descricao: null, criadoEm: '2026-12-11',
    clienteId: 10, clienteNome: 'Ana Souza', produto: 'automovel', seguradora: 'Porto', ...o
  })
  it('Sinistros: busca, produto e seguradora', async () => {
    const u = userEvent.setup()
    const a = instalar({ listarSinistros: vi.fn().mockResolvedValue([s()]) })
    render(<Sinistros />)
    await screen.findByText('Ana Souza')
    expect(a.listarSinistros).toHaveBeenLastCalledWith()
    await u.selectOptions(screen.getByLabelText('Produto'), 'celular')
    await u.type(screen.getByLabelText('Buscar em sinistros'), 'col')
    await waitFor(() => expect(a.listarSinistros).toHaveBeenLastCalledWith({ produto: 'celular', texto: 'col' }))
  })
  it('Sinistros: nada encontrado oferece limpar', async () => {
    const u = userEvent.setup()
    instalar({ listarSinistros: vi.fn().mockResolvedValue([]) })
    render(<Sinistros />)
    await u.type(await screen.findByLabelText('Buscar em sinistros'), 'zzz')
    expect(await screen.findByText('Nenhum resultado para “zzz”.')).toBeInTheDocument()
  })
  it('Cancelamentos: tipo e produto', async () => {
    const u = userEvent.setup()
    const c: ItemCancelado = { contratoId: 3, clienteId: 10, clienteNome: 'Ana', produto: 'automovel', seguradora: 'Porto', tipo: 'cancelado', data: '2026-12-01', motivo: 'x' }
    const a = instalar({ listarCancelados: vi.fn().mockResolvedValue([c]) })
    render(<Cancelamentos />)
    await screen.findByText('Ana')
    expect(a.listarCancelados).toHaveBeenLastCalledWith()
    await u.selectOptions(screen.getByLabelText('Tipo'), 'nao_renovou')
    await u.selectOptions(screen.getByLabelText('Produto'), 'vida')
    await u.type(screen.getByLabelText('Buscar em cancelamentos'), 'an')
    await waitFor(() => expect(a.listarCancelados).toHaveBeenLastCalledWith({ tipo: 'nao_renovou', produto: 'vida', texto: 'an' }))
  })
  it('Lixeira: busca por nome', async () => {
    const u = userEvent.setup()
    const a = instalar({ listarLixeira: vi.fn().mockResolvedValue([{ id: 1, nome: 'Zé', tipo: 'pessoa', apagadoEm: '2026-12-01', diasRestantes: 70 }]) })
    render(<Lixeira />)
    await screen.findByText('Zé')
    expect(a.listarLixeira).toHaveBeenLastCalledWith()
    await u.type(screen.getByLabelText('Buscar na Lixeira'), 'ze')
    await waitFor(() => expect(a.listarLixeira).toHaveBeenLastCalledWith({ texto: 'ze' }))
  })
})
