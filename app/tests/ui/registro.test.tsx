import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from '@/renderer/App'
import { ContratosCliente } from '@/renderer/componentes/ContratosCliente'
import { RegistrarCancelamento } from '@/renderer/componentes/RegistrarCancelamento'
import { RegistrarRenovacao } from '@/renderer/componentes/RegistrarRenovacao'
import { RegistrarSinistro } from '@/renderer/componentes/RegistrarSinistro'
import { Cancelamentos } from '@/renderer/telas/Cancelamentos'
import { Inicio } from '@/renderer/telas/Inicio'
import { NovoOrcamento } from '@/renderer/telas/NovoOrcamento'
import { Renovacoes } from '@/renderer/telas/Renovacoes'
import type { Api } from '@/shared/api'
import { hojeISO } from '@/shared/data'
import { somarDias } from '@/shared/dominio'
import type { ContratoFicha, ItemPedidoCancelamento, ItemRenovacao, ResultadoRegistro, SugestaoCliente } from '@/shared/tipos'

const HOJE = hojeISO()
const ana: SugestaoCliente = { id: 7, nome: 'Ana Souza', documento: null, produto: 'automovel', exato: false }
const contrato = (o: Partial<ContratoFicha> = {}): ContratoFicha => ({
  id: 11, clienteId: 7, produto: 'automovel', seguradora: 'Porto', numeroApolice: null, inicio: '2026-01-10', fim: '2027-01-10',
  premio: null, formaPagamento: null, situacao: 'ativo', situacaoRenovacao: 'sem_contato', canceladoEm: null, motivoCancelamento: null,
  camposProduto: { placa: 'ABC1D23' }, criadoEm: '2026-01-10', dias: 20, faixa: 'ate30', vidasAtivas: null, ...o
})
const res = (o: Partial<ResultadoRegistro> = {}): ResultadoRegistro =>
  ({ clienteId: 7, clienteNome: 'Ana Souza', clienteCriado: false, contratoId: 11, anexados: 0, falhas: [], ...o })

function instalar(sobre: Record<string, unknown> = {}) {
  const a = {
    sugerirClientes: vi.fn().mockResolvedValue({ sugestoes: [ana], naLixeira: false }),
    listarContratos: vi.fn().mockResolvedValue([contrato()]),
    escolherPdfs: vi.fn().mockResolvedValue([{ token: 't1', nome: 'doc.pdf' }]),
    registrarCotacao: vi.fn().mockResolvedValue(res({ cotacaoId: 3 })),
    registrarRenovacao: vi.fn().mockResolvedValue(res()),
    concluirRenovacao: vi.fn().mockResolvedValue(res()),
    registrarSinistro: vi.fn().mockResolvedValue(res({ sinistroId: 4 })),
    registrarCancelamento: vi.fn().mockResolvedValue(res()),
    confirmarCancelamento: vi.fn().mockResolvedValue(undefined),
    desistirCancelamento: vi.fn().mockResolvedValue(undefined),
    listarPedidosCancelamento: vi.fn().mockResolvedValue([]),
    listarCancelados: vi.fn().mockResolvedValue([]),
    listarRenovaveis: vi.fn().mockResolvedValue([]),
    listarSeguradoras: vi.fn().mockResolvedValue([]),
    ...sobre
  } as Record<string, ReturnType<typeof vi.fn>>
  window.api = a as unknown as Api
  return a
}

beforeEach(() => {
  // @ts-expect-error limpeza entre testes
  delete window.api
})

/** Digita o nome, escolhe com Enter (a primeira sugestão vem marcada) e espera o seguro. */
async function escolherAna(u: ReturnType<typeof userEvent.setup>, rotulo = 'Cliente') {
  await u.type(screen.getByLabelText(rotulo), 'ana')
  await screen.findByRole('option', { name: /Ana Souza/ })
  await u.keyboard('{Enter}')
  expect(screen.getByRole('note')).toHaveTextContent('Ana Souza')
}

describe('Registrar cotação: cliente já cadastrado e "como está"', () => {
  it('cliente já cadastrado pela busca (Enter escolhe) manda só o clienteId e o produto vem do cliente', async () => {
    const a = instalar()
    const u = userEvent.setup()
    render(<NovoOrcamento />)
    await u.click(screen.getByRole('radio', { name: 'Cliente já cadastrado' }))
    expect(screen.getByLabelText('Buscar cliente cadastrado')).toHaveFocus()
    await escolherAna(u, 'Buscar cliente cadastrado')
    expect(screen.getByLabelText('Produto')).toHaveValue('automovel')
    await u.keyboard('{Control>}{Enter}{/Control}')
    await waitFor(() => expect(a.registrarCotacao).toHaveBeenCalled())
    expect(a.registrarCotacao.mock.calls[0][0]).toEqual({
      clienteId: 7, produto: 'automovel', origem: 'whatsapp', como: 'aberta', retornarEm: somarDias(HOJE, 3), pdfs: []
    })
    expect(await screen.findByRole('status')).toHaveTextContent('Registrado: Ana Souza · Automóvel · em aberto')
    expect(screen.getByLabelText('Buscar cliente cadastrado')).toHaveValue('')
  })

  it('cliente novo leva o contato; já fechada exige PDF e seguradora e manda o contrato', async () => {
    const a = instalar({ sugerirClientes: vi.fn().mockResolvedValue({ sugestoes: [], naLixeira: false }), registrarCotacao: vi.fn().mockResolvedValue(res({ clienteNome: 'Zé', anexados: 1 })) })
    const u = userEvent.setup()
    render(<NovoOrcamento />)
    await u.type(screen.getByLabelText('Nome do cliente'), 'Zé')
    await u.type(screen.getByLabelText('Contato (opcional)'), '11987654321')
    await u.selectOptions(screen.getByLabelText('Produto'), 'vida')
    await u.click(screen.getByRole('radio', { name: 'Já fechada' }))
    expect(screen.queryByLabelText('Seguradora (opcional)')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Início da vigência')).toHaveValue(HOJE)
    await u.click(screen.getByRole('button', { name: 'Registrar cotação' }))
    expect(await screen.findByText('Informe a seguradora.')).toBeInTheDocument()
    expect(screen.getByText('Cotação fechada: anexe o PDF')).toBeInTheDocument()
    expect(a.registrarCotacao).not.toHaveBeenCalled()
    await u.type(screen.getByLabelText('Seguradora'), 'Azul')
    await u.type(screen.getByLabelText('Prêmio (R$, opcional)'), '1.200,50')
    await u.click(screen.getByRole('button', { name: 'Anexar PDFs' }))
    await screen.findByText('doc.pdf')
    await u.click(screen.getByRole('button', { name: 'Registrar cotação' }))
    await waitFor(() => expect(a.registrarCotacao).toHaveBeenCalled())
    expect(a.registrarCotacao.mock.calls[0][0]).toMatchObject({
      nome: 'Zé', contato: '11987654321', produto: 'vida', como: 'fechada', pdfs: ['t1'],
      contrato: { seguradora: 'Azul', inicio: HOJE, premio: 1200.5 }
    })
    expect(a.registrarCotacao.mock.calls[0][0]).not.toHaveProperty('retornarEm')
    expect(await screen.findByRole('status')).toHaveTextContent('Registrado: Zé · Vida · fechada, contrato criado · 1 PDF')
  })

  it('perdida pede motivo e confirmação antes de gravar', async () => {
    const a = instalar({ sugerirClientes: vi.fn().mockResolvedValue({ sugestoes: [], naLixeira: false }) })
    const u = userEvent.setup()
    render(<NovoOrcamento />)
    await u.type(screen.getByLabelText('Nome do cliente'), 'Zé')
    await u.selectOptions(screen.getByLabelText('Produto'), 'vida')
    await u.click(screen.getByRole('radio', { name: 'Perdida' }))
    await u.click(screen.getByRole('button', { name: 'Registrar cotação' }))
    expect(await screen.findByText('Informe o motivo da perda')).toBeInTheDocument()
    expect(screen.getByLabelText('Motivo da perda')).toHaveFocus()
    await u.type(screen.getByLabelText('Motivo da perda'), 'Preço')
    await u.click(screen.getByRole('button', { name: 'Registrar cotação' }))
    const dlg = await screen.findByRole('alertdialog')
    expect(a.registrarCotacao).not.toHaveBeenCalled()
    await u.click(within(dlg).getByRole('button', { name: 'Sim, registrar perdida' }))
    await waitFor(() => expect(a.registrarCotacao).toHaveBeenCalled())
    expect(a.registrarCotacao.mock.calls[0][0]).toMatchObject({ como: 'perdida', motivo: 'Preço' })
  })
})

describe('Registrar renovação', () => {
  it('um só seguro ativo já vem escolhido; já renovada manda a nova vigência (fim + 1 ano) e limpa com faixa verde', async () => {
    const a = instalar()
    const u = userEvent.setup()
    render(<RegistrarRenovacao />)
    await escolherAna(u)
    expect(await screen.findByRole('radio', { name: /Automóvel · Porto · ABC1D23/ })).toBeChecked()
    expect(screen.getByLabelText('Início da nova vigência')).toHaveValue('2027-01-10')
    expect(screen.getByLabelText('Fim da nova vigência')).toHaveValue('2028-01-10')
    await u.click(screen.getByRole('button', { name: 'Anexar PDF da apólice (opcional)' }))
    await screen.findByText('doc.pdf')
    await u.keyboard('{Control>}{Enter}{/Control}')
    await waitFor(() => expect(a.registrarRenovacao).toHaveBeenCalled())
    expect(a.registrarRenovacao).toHaveBeenCalledWith(
      { contratoId: 11, como: 'renovada', nova: { inicio: '2027-01-10', fim: '2028-01-10', seguradora: 'Porto' }, pdfs: ['t1'] }, HOJE)
    expect(await screen.findByRole('status')).toHaveTextContent('Registrado: Ana Souza · Automóvel · renovada até 10/01/2028')
    expect(screen.getByLabelText('Cliente')).toHaveValue('')
  })

  it('em andamento manda situação, anotação e retorno; seguro cancelado não aparece para escolher', async () => {
    const a = instalar({ listarContratos: vi.fn().mockResolvedValue([contrato(), contrato({ id: 12, situacao: 'cancelado', seguradora: 'Azul' })]) })
    const u = userEvent.setup()
    render(<RegistrarRenovacao />)
    await escolherAna(u)
    await screen.findByRole('radio', { name: /Porto/ })
    expect(screen.queryByRole('radio', { name: /Azul/ })).not.toBeInTheDocument()
    await u.click(screen.getByRole('radio', { name: 'Em andamento' }))
    await u.click(screen.getByRole('radio', { name: 'Em negociação' }))
    await u.type(screen.getByLabelText('Anotação (opcional)'), 'Quer desconto')
    await u.click(screen.getByRole('button', { name: 'Registrar renovação' }))
    await waitFor(() => expect(a.registrarRenovacao).toHaveBeenCalled())
    expect(a.registrarRenovacao.mock.calls[0][0]).toEqual({
      contratoId: 11, como: 'andamento', situacao: 'em_negociacao', nota: 'Quer desconto', retornarEm: somarDias(HOJE, 3)
    })
  })

  it('sem cliente avisa e foca a busca; erro do main aparece em vermelho e mantém o formulário', async () => {
    const a = instalar({ registrarRenovacao: vi.fn().mockRejectedValue(new Error("Error invoking remote method 'api:registrarRenovacao': ValidacaoRegistro: Este cliente está na Lixeira.")) })
    const u = userEvent.setup()
    render(<RegistrarRenovacao />)
    await u.click(screen.getByRole('button', { name: 'Registrar renovação' }))
    expect(screen.getByText('Escolha o cliente')).toBeInTheDocument()
    expect(screen.getByLabelText('Cliente')).toHaveFocus()
    await escolherAna(u)
    await screen.findByRole('radio', { name: /Porto/ })
    await u.click(screen.getByRole('button', { name: 'Registrar renovação' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Este cliente está na Lixeira.')
    expect(screen.getByRole('note')).toHaveTextContent('Ana Souza')
    expect(a.registrarRenovacao).toHaveBeenCalledTimes(1)
  })
})

describe('Renovações: em andamento e Concluir', () => {
  const item = (o: Partial<ItemRenovacao> = {}): ItemRenovacao => ({
    contratoId: 11, clienteId: 7, clienteNome: 'Ana Souza', produto: 'automovel', seguradora: 'Porto', fim: somarDias(HOJE, 20),
    situacao: 'em_negociacao', retornarEm: somarDias(HOJE, -1), nota: 'Quer desconto', ...o
  })

  it('mostra retorno (atrasado) e anotação; "Concluir" → não renovou pede confirmação e chama concluirRenovacao', async () => {
    const a = instalar({ listarRenovaveis: vi.fn().mockResolvedValue([item()]) })
    const u = userEvent.setup()
    render(<Renovacoes />)
    expect(await screen.findByText(/Retornar em .* \(atrasado\)/)).toBeInTheDocument()
    expect(screen.getByText(/Quer desconto/)).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Concluir renovação de Ana Souza, Automóvel' }))
    const form = screen.getByRole('form', { name: 'Concluir renovação de Ana Souza' })
    await u.click(within(form).getByRole('radio', { name: 'Não renovou' }))
    await u.click(within(form).getByRole('button', { name: 'Concluir' }))
    const dlg = await screen.findByRole('alertdialog')
    expect(a.concluirRenovacao).not.toHaveBeenCalled()
    await u.click(within(dlg).getByRole('button', { name: 'Sim, não renovou' }))
    await waitFor(() => expect(a.concluirRenovacao).toHaveBeenCalledWith(11, { como: 'nao_renovou' }, HOJE))
    expect(await screen.findByRole('status')).toHaveTextContent('Registrado: Ana Souza · Automóvel · não renovou')
    await waitFor(() => expect(a.listarRenovaveis).toHaveBeenCalledTimes(2))
  })

  it('"Concluir" → renovou manda a nova vigência; "+ Registrar renovação" abre o painel', async () => {
    const a = instalar({ listarRenovaveis: vi.fn().mockResolvedValue([item({ fim: '2027-01-10' })]) })
    const u = userEvent.setup()
    render(<Renovacoes />)
    await u.click(await screen.findByRole('button', { name: 'Concluir renovação de Ana Souza, Automóvel' }))
    const form = screen.getByRole('form', { name: 'Concluir renovação de Ana Souza' })
    await u.click(within(form).getByRole('button', { name: 'Concluir' }))
    await waitFor(() => expect(a.concluirRenovacao).toHaveBeenCalledWith(11, { como: 'renovada', nova: { inicio: '2027-01-10', fim: '2028-01-10', seguradora: 'Porto' }, pdfs: [] }, HOJE))
    await u.click(screen.getByRole('button', { name: '+ Registrar renovação' }))
    expect(screen.getByRole('form', { name: 'Registrar renovação' })).toBeInTheDocument()
  })
})

describe('Registrar sinistro', () => {
  it('já encerrado (negado) com descrição e PDF; volta limpo com faixa verde', async () => {
    const a = instalar({ registrarSinistro: vi.fn().mockResolvedValue(res({ sinistroId: 4, anexados: 1 })) })
    const u = userEvent.setup()
    render(<RegistrarSinistro />)
    await escolherAna(u)
    expect(screen.getByLabelText('Tipo do sinistro')).toHaveFocus()
    await u.type(screen.getByLabelText('Tipo do sinistro'), 'Colisão{Enter}')
    expect(screen.getByLabelText('Data da ocorrência')).toHaveFocus()
    expect(screen.getByLabelText('Data da ocorrência')).toHaveValue(HOJE)
    await u.click(screen.getByRole('radio', { name: 'Já encerrado' }))
    await u.click(screen.getByRole('radio', { name: 'Negado' }))
    await u.type(screen.getByLabelText('Descrição (opcional)'), 'Sem cobertura')
    await u.click(screen.getByRole('button', { name: 'Anexar PDFs (opcional)' }))
    await screen.findByText('doc.pdf')
    await u.click(screen.getByRole('button', { name: 'Registrar sinistro' }))
    await waitFor(() => expect(a.registrarSinistro).toHaveBeenCalled())
    expect(a.registrarSinistro).toHaveBeenCalledWith(
      { contratoId: 11, data: HOJE, tipo: 'Colisão', situacao: 'negado', descricao: 'Sem cobertura', pdfs: ['t1'] }, HOJE)
    expect(await screen.findByRole('status')).toHaveTextContent('Registrado: Ana Souza · Automóvel · Colisão em')
    expect(screen.getByLabelText('Tipo do sinistro')).toHaveValue('')
  })

  it('sem tipo não grava; PDF que falhou aparece na faixa vermelha', async () => {
    const a = instalar({ registrarSinistro: vi.fn().mockResolvedValue(res({ falhas: [{ nome: 'x.pdf', motivo: 'O arquivo não é um PDF.' }] })) })
    const u = userEvent.setup()
    render(<RegistrarSinistro />)
    await escolherAna(u)
    await screen.findByRole('radio', { name: /Porto/ })
    await u.click(screen.getByRole('button', { name: 'Registrar sinistro' }))
    expect(screen.getByText('Informe o tipo do sinistro')).toBeInTheDocument()
    expect(a.registrarSinistro).not.toHaveBeenCalled()
    await u.type(screen.getByLabelText('Tipo do sinistro'), 'Vidros')
    await u.click(screen.getByRole('button', { name: 'Registrar sinistro' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('x.pdf: O arquivo não é um PDF.')
    expect(a.registrarSinistro.mock.calls[0][0].situacao).toBe('aberto')
  })

  it('cliente sem seguro: avisa e não deixa registrar', async () => {
    const a = instalar({ listarContratos: vi.fn().mockResolvedValue([]) })
    const u = userEvent.setup()
    render(<RegistrarSinistro />)
    await escolherAna(u)
    expect(await screen.findByText(/não tem seguro cadastrado/)).toBeInTheDocument()
    await u.type(screen.getByLabelText('Tipo do sinistro'), 'Vidros')
    await u.click(screen.getByRole('button', { name: 'Registrar sinistro' }))
    expect(a.registrarSinistro).not.toHaveBeenCalled()
  })
})

describe('Registrar cancelamento e pedidos em andamento', () => {
  it('já cancelado pede confirmação antes de gravar', async () => {
    const a = instalar()
    const u = userEvent.setup()
    render(<RegistrarCancelamento />)
    await escolherAna(u)
    await screen.findByRole('radio', { name: /Porto/ })
    await u.type(screen.getByLabelText('Motivo'), 'Vendeu o carro')
    await u.click(screen.getByRole('button', { name: 'Registrar cancelamento' }))
    const dlg = await screen.findByRole('alertdialog')
    expect(a.registrarCancelamento).not.toHaveBeenCalled()
    await u.click(within(dlg).getByRole('button', { name: 'Sim, cancelar contrato' }))
    await waitFor(() => expect(a.registrarCancelamento).toHaveBeenCalledWith({ contratoId: 11, data: HOJE, motivo: 'Vendeu o carro', como: 'cancelado' }, HOJE))
    expect(await screen.findByRole('status')).toHaveTextContent('cancelado em')
  })

  it('pedido em andamento grava direto (contrato continua ativo); sem motivo não grava', async () => {
    const a = instalar()
    const u = userEvent.setup()
    render(<RegistrarCancelamento />)
    await escolherAna(u)
    await screen.findByRole('radio', { name: /Porto/ })
    await u.click(screen.getByRole('radio', { name: 'Pedido em andamento' }))
    await u.click(screen.getByRole('button', { name: 'Registrar cancelamento' }))
    expect(screen.getByText('Informe o motivo')).toBeInTheDocument()
    await u.type(screen.getByLabelText('Motivo'), 'Mudou de seguradora')
    await u.keyboard('{Control>}{Enter}{/Control}')
    await waitFor(() => expect(a.registrarCancelamento).toHaveBeenCalledWith({ contratoId: 11, data: HOJE, motivo: 'Mudou de seguradora', como: 'pedido' }, HOJE))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(await screen.findByRole('status')).toHaveTextContent('pedido de cancelamento em andamento')
  })

  const pedido: ItemPedidoCancelamento = {
    contratoId: 11, clienteId: 7, clienteNome: 'Ana Souza', produto: 'automovel', seguradora: 'Porto', solicitadoEm: '2026-12-18', motivo: 'Caro'
  }

  it('Cancelamentos mostra "Pedidos em andamento" e "Cancelados"; confirmar usa data e o motivo do pedido', async () => {
    const a = instalar({ listarPedidosCancelamento: vi.fn().mockResolvedValue([pedido]) })
    const u = userEvent.setup()
    render(<Cancelamentos />)
    const sec = await screen.findByRole('region', { name: 'Pedidos em andamento' })
    expect(within(sec).getByText(/Pedido em 18\/12\/2026 · Caro/)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Cancelados' })).toBeInTheDocument()
    await u.click(within(sec).getByRole('button', { name: 'Confirmar cancelamento: Automóvel de Ana Souza' }))
    const dlg = screen.getByRole('alertdialog')
    expect(within(dlg).getByLabelText('Motivo')).toHaveValue('Caro')
    await u.click(within(dlg).getByRole('button', { name: 'Sim, cancelar contrato' }))
    await waitFor(() => expect(a.confirmarCancelamento).toHaveBeenCalledWith(11, HOJE, 'Caro', HOJE))
    expect(await screen.findByRole('status')).toHaveTextContent('Registrado: Automóvel de Ana Souza cancelado em')
    expect(a.listarPedidosCancelamento.mock.calls.length).toBeGreaterThanOrEqual(2)
  })

  it('desistir do pedido pede confirmação; cancelar a caixa não faz nada', async () => {
    const a = instalar({ listarPedidosCancelamento: vi.fn().mockResolvedValue([pedido]) })
    const u = userEvent.setup()
    render(<Cancelamentos />)
    const b = await screen.findByRole('button', { name: 'Desistir do pedido: Automóvel de Ana Souza' })
    await u.click(b)
    await u.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Cancelar' }))
    expect(a.desistirCancelamento).not.toHaveBeenCalled()
    await u.click(b)
    await u.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Sim, desistir do pedido' }))
    await waitFor(() => expect(a.desistirCancelamento).toHaveBeenCalledWith(11, HOJE))
    expect(await screen.findByRole('status')).toHaveTextContent('continua ativo')
  })

  it('filtro de tipo (Cancelado / Não renovou) esconde os pedidos', async () => {
    instalar({ listarPedidosCancelamento: vi.fn().mockResolvedValue([pedido]) })
    const u = userEvent.setup()
    render(<Cancelamentos />)
    await screen.findByRole('region', { name: 'Pedidos em andamento' })
    await u.selectOptions(screen.getByLabelText('Tipo'), 'cancelado')
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Pedidos em andamento' })).not.toBeInTheDocument())
  })

  it('a ficha mostra o selo "Cancelamento solicitado" no contrato', async () => {
    instalar({
      listarContratos: vi.fn().mockResolvedValue([contrato({ cancelamentoSolicitadoEm: '2026-12-18', cancelamentoPedidoMotivo: 'Caro' })]),
      listarSinistrosDoContrato: vi.fn().mockResolvedValue([])
    })
    render(<ContratosCliente clienteId={7} />)
    expect(await screen.findByText('Cancelamento solicitado')).toBeInTheDocument()
    expect(screen.getByText(/Pedido em 18\/12\/2026: Caro/)).toBeInTheDocument()
  })
})

describe('Início e navegação', () => {
  it('Início tem os atalhos "+ Registrar renovação / sinistro / cancelamento"', async () => {
    window.api = {
      contarInicio: vi.fn().mockResolvedValue({ ate30: 0, de31a60: 0, vencidos: 0, cotacoesParaRetornar: 0 }),
      obterEstadoBackup: vi.fn().mockRejectedValue(new Error('x')),
      listarAtencao: vi.fn().mockResolvedValue([])
    } as unknown as Api
    const u = userEvent.setup()
    const aoRegistrar = vi.fn()
    render(<Inicio aoAbrirRenovacoes={vi.fn()} aoAbrirCotacoes={vi.fn()} aoNovoOrcamento={vi.fn()} aoRegistrar={aoRegistrar} />)
    for (const [rotulo, tela] of [['+ Registrar renovação', 'renovacoes'], ['+ Registrar sinistro', 'sinistros'], ['+ Registrar cancelamento', 'cancelamentos']]) {
      const b = await screen.findByRole('button', { name: rotulo })
      expect(parseInt(b.style.minHeight, 10)).toBeGreaterThanOrEqual(48)
      await u.click(b)
      expect(aoRegistrar).toHaveBeenLastCalledWith(tela)
    }
  })

  it('no programa: o atalho abre Sinistros com o painel aberto e o foco na busca; "Ver todos" dos pedidos abre Cancelamentos', async () => {
    instalar({
      estadoInicial: vi.fn().mockResolvedValue('bloqueado'),
      entrar: vi.fn().mockResolvedValue({ ok: true }),
      contarInicio: vi.fn().mockResolvedValue({ ate30: 0, de31a60: 0, vencidos: 0, cotacoesParaRetornar: 0 }),
      obterEstadoBackup: vi.fn().mockRejectedValue(new Error('x')),
      listarAtencao: vi.fn().mockResolvedValue([{
        id: 'cancelamentos', titulo: 'Pedidos de cancelamento em andamento', total: 1,
        itens: [{ clienteId: 7, clienteNome: 'Ana Souza', produto: 'automovel', motivo: 'Cancelamento pedido', data: '2026-12-18', faixa: null }]
      }]),
      listarSinistros: vi.fn().mockResolvedValue([]),
      buscaRapida: vi.fn().mockResolvedValue([])
    })
    const u = userEvent.setup()
    render(<App />)
    await u.type(await screen.findByLabelText('Senha'), 'senha-12345')
    await u.click(screen.getByRole('button', { name: 'Entrar' }))
    await u.click(await screen.findByRole('button', { name: '+ Registrar sinistro' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Sinistros' })).toBeInTheDocument()
    expect(screen.getByRole('form', { name: 'Registrar sinistro' })).toBeInTheDocument()
    await u.click(within(screen.getByRole('navigation')).getByRole('button', { name: 'Início' }))
    const sec = await screen.findByRole('region', { name: 'Pedidos de cancelamento em andamento' })
    await u.click(within(sec).getByRole('button', { name: 'Ver todos (1)' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Cancelamentos' })).toBeInTheDocument()
    expect(screen.queryByRole('form', { name: 'Registrar cancelamento' })).not.toBeInTheDocument()
  })

  it('painéis de registro: botões e campos com 44 px ou mais e texto de 15 px ou mais', async () => {
    instalar()
    const u = userEvent.setup()
    render(<RegistrarSinistro aoFechar={vi.fn()} />)
    await escolherAna(u)
    await screen.findByRole('radio', { name: /Porto/ })
    const ok = (el: HTMLElement) => {
      const alvo = el.tagName === 'INPUT' && (el as HTMLInputElement).type === 'radio' ? el.closest('label')! : el
      expect(parseInt(alvo.style.minHeight || alvo.style.height, 10), alvo.textContent ?? '').toBeGreaterThanOrEqual(44)
      expect(parseInt(alvo.style.fontSize, 10), alvo.textContent ?? '').toBeGreaterThanOrEqual(15)
    }
    screen.getAllByRole('button').forEach(ok)
    screen.getAllByRole('radio').forEach(ok)
    ;[screen.getByLabelText('Tipo do sinistro'), screen.getByLabelText('Data da ocorrência')].forEach((c) => {
      expect(parseInt(c.style.minHeight, 10)).toBeGreaterThanOrEqual(44)
      expect(parseInt(c.style.fontSize, 10)).toBeGreaterThanOrEqual(15)
    })
  })
})
