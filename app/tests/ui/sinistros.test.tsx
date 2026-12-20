import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ContratosCliente } from '@/renderer/componentes/ContratosCliente'
import { Cancelamentos } from '@/renderer/telas/Cancelamentos'
import { Sinistros } from '@/renderer/telas/Sinistros'
import type { Api } from '@/shared/api'
import { hojeISO } from '@/shared/data'
import type { ContratoFicha, Documento, ItemCancelado, ItemSinistro, Sinistro } from '@/shared/tipos'

const item = (o: Partial<ItemSinistro> = {}): ItemSinistro => ({
  id: 1, contratoId: 3, data: '2026-12-10', tipo: 'Colisão', situacao: 'aberto', descricao: null, criadoEm: '2026-12-11',
  clienteId: 10, clienteNome: 'Ana Souza', produto: 'automovel', seguradora: 'Porto', ...o
})
const canc = (o: Partial<ItemCancelado> = {}): ItemCancelado => ({
  contratoId: 3, clienteId: 10, clienteNome: 'Ana Souza', produto: 'automovel', seguradora: 'Porto',
  tipo: 'cancelado', data: '2026-12-01', motivo: 'Vendeu o carro', ...o
})

beforeEach(() => {
  // @ts-expect-error limpeza entre testes
  delete window.api
})

function instalar(sobre: Record<string, unknown> = {}) {
  const a = {
    listarSinistros: vi.fn().mockResolvedValue([]),
    mudarSituacaoSinistro: vi.fn().mockResolvedValue(undefined),
    listarCancelados: vi.fn().mockResolvedValue([]),
    reativarContrato: vi.fn().mockResolvedValue(undefined),
    marcarRenovacao: vi.fn().mockResolvedValue(undefined),
    ...sobre
  } as Record<string, ReturnType<typeof vi.fn>>
  window.api = a as unknown as Api
  return a
}

describe('Sinistros (tela)', () => {
  const lista = [
    item({ id: 1, clienteNome: 'Ana Souza', data: '2026-11-01' }),
    item({ id: 2, clienteNome: 'Bia Lima', data: '2026-12-02', situacao: 'em_analise', tipo: 'Roubo', produto: 'celular', seguradora: 'Azul' }),
    item({ id: 3, clienteNome: 'Caio Reis', data: '2026-10-05', situacao: 'pago', tipo: 'Furto' }),
    item({ id: 4, clienteNome: 'Dora Alves', data: '2026-09-01', situacao: 'negado', tipo: 'Incêndio' }),
    item({ id: 5, clienteNome: 'Edu Prado', data: '2026-08-01', situacao: 'encerrado', tipo: 'Granizo' })
  ]
  const nomes = () => screen.getAllByTestId('cliente').map((n) => n.textContent)

  it('começa em "Em andamento" (aberto e em análise), na ordem que a API manda, com situação em texto', async () => {
    instalar({ listarSinistros: vi.fn().mockResolvedValue(lista) })
    render(<Sinistros />)
    await screen.findByText('Ana Souza')
    expect(nomes()).toEqual(['Ana Souza', 'Bia Lima'])
    expect(screen.getByRole('button', { name: 'Filtrar: Em andamento' })).toHaveAttribute('aria-pressed', 'true')
    const a = screen.getByRole('listitem', { name: /Ana Souza/ })
    expect(within(a).getByText('Automóvel · Porto')).toBeInTheDocument()
    expect(within(a).getByText(/Colisão/)).toBeInTheDocument()
    expect(within(a).getByText(/Ocorrido em 01\/11\/2026/)).toBeInTheDocument()
    expect(within(a).getByTestId('situacao')).toHaveTextContent('Aberto')
    expect(within(screen.getByRole('listitem', { name: /Bia Lima/ })).getByTestId('situacao')).toHaveTextContent('Em análise')
  })

  it('"Encerrados" mostra pago, negado e encerrado; "Todos" mostra tudo, sempre na ordem da API', async () => {
    const u = userEvent.setup()
    instalar({ listarSinistros: vi.fn().mockResolvedValue(lista) })
    render(<Sinistros />)
    await screen.findByText('Ana Souza')
    await u.click(screen.getByRole('button', { name: 'Filtrar: Encerrados' }))
    expect(nomes()).toEqual(['Caio Reis', 'Dora Alves', 'Edu Prado'])
    await u.click(screen.getByRole('button', { name: 'Filtrar: Todos' }))
    expect(nomes()).toEqual(['Ana Souza', 'Bia Lima', 'Caio Reis', 'Dora Alves', 'Edu Prado'])
  })

  it('mudar a situação chama a API, mostra o novo estado em texto e mantém a linha no lugar', async () => {
    const u = userEvent.setup()
    const a = instalar({ listarSinistros: vi.fn().mockResolvedValue(lista) })
    render(<Sinistros />)
    await screen.findByText('Ana Souza')
    const grupo = screen.getByRole('group', { name: 'Situação do sinistro Colisão de Ana Souza em 01/11/2026' })
    expect(within(grupo).getAllByRole('button').map((b) => b.textContent)).toEqual(['Aberto', 'Em análise', 'Pago', 'Negado', 'Encerrado'])
    expect(within(grupo).getByRole('button', { name: 'Aberto' })).toHaveAttribute('aria-pressed', 'true')
    await u.click(within(grupo).getByRole('button', { name: 'Pago' }))
    expect(a.mudarSituacaoSinistro).toHaveBeenCalledWith(1, 'pago')
    await waitFor(() => expect(within(screen.getByRole('listitem', { name: /Ana Souza/ })).getByTestId('situacao')).toHaveTextContent('Pago'))
    expect(nomes()).toEqual(['Ana Souza', 'Bia Lima']) // não some nem pula sob o mouse
    // clicar na situação atual não chama de novo
    await u.click(within(grupo).getByRole('button', { name: 'Pago' }))
    expect(a.mudarSituacaoSinistro).toHaveBeenCalledTimes(1)
  })

  it('mostra o erro em pt-BR quando a troca falha e não muda a situação', async () => {
    const u = userEvent.setup()
    instalar({
      listarSinistros: vi.fn().mockResolvedValue(lista),
      mudarSituacaoSinistro: vi.fn().mockRejectedValue(new Error("Error invoking remote method 'api:mudarSituacaoSinistro': ValidacaoSinistro: O sinistro já está nesta situação."))
    })
    render(<Sinistros />)
    await screen.findByText('Ana Souza')
    const grupo = screen.getByRole('group', { name: /Colisão de Ana Souza/ })
    await u.click(within(grupo).getByRole('button', { name: 'Pago' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('O sinistro já está nesta situação.')
  })

  it('botões com 44 px ou mais e texto de 15 px ou mais; rótulos distinguem cada sinistro', async () => {
    instalar({ listarSinistros: vi.fn().mockResolvedValue(lista) })
    render(<Sinistros />)
    await screen.findByText('Ana Souza')
    for (const b of screen.getAllByRole('button')) {
      expect(parseInt(b.style.minHeight)).toBeGreaterThanOrEqual(44)
      expect(parseInt(b.style.fontSize)).toBeGreaterThanOrEqual(15)
    }
    expect(screen.getByRole('group', { name: /Roubo de Bia Lima em 02\/12\/2026/ })).toBeInTheDocument()
  })

  it('o nome do cliente abre a ficha quando há retorno de chamada; sem ele é só texto', async () => {
    const u = userEvent.setup()
    instalar({ listarSinistros: vi.fn().mockResolvedValue(lista) })
    const abrir = vi.fn()
    const { unmount } = render(<Sinistros aoAbrirCliente={abrir} />)
    await u.click(await screen.findByRole('button', { name: 'Abrir ficha de Ana Souza' }))
    expect(abrir).toHaveBeenCalledWith(10)
    unmount()
    render(<Sinistros />)
    await screen.findByText('Ana Souza')
    expect(screen.queryByRole('button', { name: /Abrir ficha/ })).not.toBeInTheDocument()
  })

  it('estado vazio com texto: sem sinistros, e sem sinistros no filtro', async () => {
    const u = userEvent.setup()
    instalar()
    const { unmount } = render(<Sinistros />)
    expect(await screen.findByText(/Nenhum sinistro registrado/)).toBeInTheDocument()
    unmount()
    instalar({ listarSinistros: vi.fn().mockResolvedValue([item({ situacao: 'pago' })]) })
    render(<Sinistros />)
    expect(await screen.findByText('Nenhum sinistro em andamento.')).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Filtrar: Encerrados' }))
    expect(screen.getByText('Ana Souza')).toBeInTheDocument()
  })

  it('erro ao carregar vira mensagem, não lista vazia', async () => {
    instalar({ listarSinistros: vi.fn().mockRejectedValue(new Error('x')) })
    render(<Sinistros />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível carregar os sinistros.')
    expect(screen.queryByText(/Nenhum sinistro/)).not.toBeInTheDocument()
  })
})

describe('Cancelamentos (tela)', () => {
  const lista = [
    canc({ contratoId: 3, clienteNome: 'Ana Souza', tipo: 'cancelado', data: '2026-12-01', motivo: 'Vendeu o carro' }),
    canc({ contratoId: 4, clienteNome: 'Bia Lima', tipo: 'nao_renovou', data: '2026-11-20', motivo: null, produto: 'celular', seguradora: 'Azul' })
  ]

  it('mostra o tipo em texto, a data dd/mm/aaaa, o motivo e o seguro', async () => {
    instalar({ listarCancelados: vi.fn().mockResolvedValue(lista) })
    render(<Cancelamentos />)
    await screen.findByText('Ana Souza')
    const a = screen.getByText('Ana Souza').closest('tr')!
    expect(within(a).getByText('Cancelado')).toBeInTheDocument()
    expect(within(a).getByText('01/12/2026')).toBeInTheDocument()
    expect(within(a).getByText('Vendeu o carro')).toBeInTheDocument()
    expect(within(a).getByText('Automóvel · Porto')).toBeInTheDocument()
    const b = screen.getByText('Bia Lima').closest('tr')!
    expect(within(b).getByText('Não renovou')).toBeInTheDocument()
    expect(within(b).getByText('20/11/2026')).toBeInTheDocument()
    expect(within(b).getByText('—')).toBeInTheDocument()
  })

  it('"Reativar" chama reativarContrato e a linha sai da lista (sem confirmação: é fácil de desfazer)', async () => {
    const u = userEvent.setup()
    const a = instalar({ listarCancelados: vi.fn().mockResolvedValueOnce(lista).mockResolvedValue([lista[1]]) })
    render(<Cancelamentos />)
    await screen.findByText('Ana Souza')
    await u.click(screen.getByRole('button', { name: 'Reativar Automóvel de Ana Souza' }))
    expect(a.reativarContrato).toHaveBeenCalledWith(3)
    expect(a.marcarRenovacao).not.toHaveBeenCalled()
    await waitFor(() => expect(screen.queryByText('Ana Souza')).not.toBeInTheDocument())
    expect(screen.getByText('Bia Lima')).toBeInTheDocument()
  })

  it('"Voltar para renovação" marca sem contato e a linha sai', async () => {
    const u = userEvent.setup()
    const a = instalar({ listarCancelados: vi.fn().mockResolvedValueOnce(lista).mockResolvedValue([lista[0]]) })
    render(<Cancelamentos />)
    await screen.findByText('Bia Lima')
    await u.click(screen.getByRole('button', { name: 'Voltar para renovação: Celular de Bia Lima' }))
    expect(a.marcarRenovacao).toHaveBeenCalledWith(4, 'sem_contato')
    expect(a.reativarContrato).not.toHaveBeenCalled()
    await waitFor(() => expect(screen.queryByText('Bia Lima')).not.toBeInTheDocument())
  })

  it('erro ao reativar aparece e a lista continua', async () => {
    const u = userEvent.setup()
    instalar({
      listarCancelados: vi.fn().mockResolvedValue(lista),
      reativarContrato: vi.fn().mockRejectedValue(new Error("Error invoking remote method 'api:reativarContrato': ValidacaoContrato: Só é possível reativar um contrato cancelado."))
    })
    render(<Cancelamentos />)
    await u.click(await screen.findByRole('button', { name: 'Reativar Automóvel de Ana Souza' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Só é possível reativar um contrato cancelado.')
    expect(screen.getByText('Ana Souza')).toBeInTheDocument()
  })

  it('botões de 44 px+, texto 15 px+, nome do cliente abre a ficha, estado vazio com texto', async () => {
    const u = userEvent.setup()
    instalar({ listarCancelados: vi.fn().mockResolvedValue(lista) })
    const abrir = vi.fn()
    const { unmount } = render(<Cancelamentos aoAbrirCliente={abrir} />)
    await screen.findByText('Ana Souza')
    for (const b of screen.getAllByRole('button')) {
      expect(parseInt(b.style.minHeight)).toBeGreaterThanOrEqual(44)
      expect(parseInt(b.style.fontSize)).toBeGreaterThanOrEqual(15)
    }
    await u.click(screen.getByRole('button', { name: 'Abrir ficha de Ana Souza' }))
    expect(abrir).toHaveBeenCalledWith(10)
    unmount()
    instalar()
    render(<Cancelamentos />)
    expect(await screen.findByText(/Nenhum cancelamento/)).toBeInTheDocument()
  })

  it('erro ao carregar vira mensagem', async () => {
    instalar({ listarCancelados: vi.fn().mockRejectedValue(new Error('x')) })
    render(<Cancelamentos />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível carregar os cancelamentos.')
  })
})

describe('Ficha: sinistros do contrato', () => {
  const contrato = {
    id: 3, clienteId: 10, produto: 'automovel', seguradora: 'Porto', numeroApolice: null, inicio: '2026-03-01', fim: '2027-06-10',
    premio: null, formaPagamento: null, situacao: 'ativo', situacaoRenovacao: 'sem_contato', canceladoEm: null,
    motivoCancelamento: null, camposProduto: {}, criadoEm: '2026-03-01', dias: 100, faixa: 'em_dia', vidasAtivas: null
  } as ContratoFicha
  const s = (o: Partial<Sinistro> = {}): Sinistro => ({
    id: 8, contratoId: 3, data: '2026-12-10', tipo: 'Colisão', situacao: 'aberto', descricao: 'Batida leve', criadoEm: '2026-12-11', ...o
  })
  const doc: Documento = {
    id: 90, clienteId: 10, contratoId: 3, cotacaoId: null, sinistroId: 8, tipo: 'outro',
    caminhoRelativo: 'Ana/Sinistros/2026-12-11_Outro_Porto.pdf', nomeOriginal: 'laudo.pdf', data: '2026-12-11', seguradora: 'Porto', criadoEm: '2026-12-11'
  }
  const ficha = (sobre: Record<string, unknown> = {}) =>
    instalar({
      listarContratos: vi.fn().mockResolvedValue([contrato]),
      listarSinistrosDoContrato: vi.fn().mockResolvedValue([s()]),
      listarDocumentosSinistro: vi.fn().mockResolvedValue([]),
      abrirSinistro: vi.fn().mockResolvedValue(s({ id: 9 })),
      escolherPdf: vi.fn().mockResolvedValue('C:\\Downloads\\laudo.pdf'),
      anexarPdf: vi.fn().mockResolvedValue(doc),
      abrirPdf: vi.fn().mockResolvedValue(undefined),
      ...sobre
    })
  const cartao = async () => within(await screen.findByRole('article', { name: /Contrato Automóvel Porto/ }))

  it('lista os sinistros do contrato com data, tipo, descrição e situação em texto', async () => {
    const a = ficha()
    render(<ContratosCliente clienteId={10} />)
    const c = await cartao()
    expect(await c.findByText(/Colisão/)).toBeInTheDocument()
    expect(a.listarSinistrosDoContrato).toHaveBeenCalledWith(3)
    expect(c.getByText(/10\/12\/2026/)).toBeInTheDocument()
    expect(c.getByText('Batida leve')).toBeInTheDocument()
    expect(c.getByTestId('situacao')).toHaveTextContent('Aberto')
  })

  it('"Registrar sinistro" abre o formulário com a data de hoje; salva e recarrega a lista', async () => {
    const u = userEvent.setup()
    const a = ficha()
    render(<ContratosCliente clienteId={10} />)
    const c = await cartao()
    const abrir = await c.findByRole('button', { name: 'Registrar sinistro — Automóvel Porto' })
    expect(parseInt(abrir.style.minHeight)).toBeGreaterThanOrEqual(44)
    await u.click(abrir)
    expect(c.getByLabelText('Data do sinistro')).toHaveValue(hojeISO())
    await u.type(c.getByLabelText('Tipo do sinistro'), '  Roubo ')
    await u.type(c.getByLabelText('Descrição (opcional)'), 'Levaram o rádio')
    await u.click(c.getByRole('button', { name: 'Guardar sinistro' }))
    expect(a.abrirSinistro).toHaveBeenCalledWith({ contratoId: 3, data: hojeISO(), tipo: 'Roubo', descricao: 'Levaram o rádio' })
    await waitFor(() => expect(c.queryByLabelText('Tipo do sinistro')).not.toBeInTheDocument())
    expect(a.listarSinistrosDoContrato).toHaveBeenCalledTimes(2)
  })

  it('exige o tipo antes de chamar a API e mostra o erro do servidor em pt-BR', async () => {
    const u = userEvent.setup()
    const a = ficha({
      abrirSinistro: vi.fn().mockRejectedValue(new Error("Error invoking remote method 'api:abrirSinistro': ValidacaoSinistro: A data do sinistro não pode ser depois de hoje."))
    })
    render(<ContratosCliente clienteId={10} />)
    const c = await cartao()
    await u.click(await c.findByRole('button', { name: 'Registrar sinistro — Automóvel Porto' }))
    await u.click(c.getByRole('button', { name: 'Guardar sinistro' }))
    expect(await c.findByRole('alert')).toHaveTextContent('Informe o tipo do sinistro.')
    expect(a.abrirSinistro).not.toHaveBeenCalled()
    await u.type(c.getByLabelText('Tipo do sinistro'), 'Roubo')
    await u.click(c.getByRole('button', { name: 'Guardar sinistro' }))
    expect(await c.findByText('A data do sinistro não pode ser depois de hoje.')).toBeInTheDocument()
    expect(c.getByLabelText('Tipo do sinistro')).toHaveValue('Roubo') // não perde o que digitou
  })

  it('muda a situação do sinistro pela ficha', async () => {
    const u = userEvent.setup()
    const a = ficha()
    render(<ContratosCliente clienteId={10} />)
    const c = await cartao()
    const grupo = await c.findByRole('group', { name: 'Situação do sinistro Colisão de 10/12/2026' })
    await u.click(within(grupo).getByRole('button', { name: 'Em análise' }))
    expect(a.mudarSituacaoSinistro).toHaveBeenCalledWith(8, 'em_analise')
  })

  it('anexa PDF do sinistro com tipo "outro" fixo e abre os PDFs do sinistro', async () => {
    const u = userEvent.setup()
    const a = ficha({ listarDocumentosSinistro: vi.fn().mockResolvedValue([doc]) })
    render(<ContratosCliente clienteId={10} />)
    const c = await cartao()
    await u.click(await c.findByRole('button', { name: 'Abrir PDF 2026-12-11_Outro_Porto.pdf' }))
    expect(a.listarDocumentosSinistro).toHaveBeenCalledWith(8)
    expect(a.abrirPdf).toHaveBeenCalledWith(90)
    await u.click(c.getByRole('button', { name: 'Anexar PDF ao sinistro Colisão de 10/12/2026' }))
    expect(c.queryByLabelText('Tipo')).not.toBeInTheDocument()
    expect(c.queryByLabelText('Contrato (opcional)')).not.toBeInTheDocument()
    await u.click(c.getByRole('button', { name: 'Escolher PDF' }))
    await u.click(await c.findByText('laudo.pdf'))
    expect(c.getByLabelText('Seguradora')).toHaveValue('Porto') // vem do contrato do sinistro
    await u.click(c.getByRole('button', { name: 'Guardar PDF' }))
    await waitFor(() => expect(a.anexarPdf).toHaveBeenCalled())
    const chamada = a.anexarPdf.mock.calls[0][0]
    expect(chamada).toMatchObject({ clienteId: 10, sinistroId: 8, tipo: 'outro', origem: 'C:\\Downloads\\laudo.pdf', seguradora: 'Porto' })
    expect(chamada.contratoId).toBeUndefined()
  })

  it('sem sinistros mostra o texto vazio; contrato cancelado também aceita registrar', async () => {
    ficha({
      listarContratos: vi.fn().mockResolvedValue([{ ...contrato, situacao: 'cancelado', canceladoEm: '2026-12-01', motivoCancelamento: 'x' }]),
      listarSinistrosDoContrato: vi.fn().mockResolvedValue([])
    })
    render(<ContratosCliente clienteId={10} />)
    const c = await cartao()
    expect(await c.findByText('Nenhum sinistro registrado neste contrato.')).toBeInTheDocument()
    expect(c.getByRole('button', { name: 'Registrar sinistro — Automóvel Porto' })).toBeInTheDocument()
  })
})
