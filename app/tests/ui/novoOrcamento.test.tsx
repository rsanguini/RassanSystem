import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from '@/renderer/App'
import { Inicio } from '@/renderer/telas/Inicio'
import { NovoOrcamento } from '@/renderer/telas/NovoOrcamento'
import type { Api } from '@/shared/api'
import { dataBR, hojeISO } from '@/shared/data'
import { somarDias } from '@/shared/dominio'
import { PRODUTOS, type ResultadoOrcamentoRapido, type ResultadoSugestoes, type SugestaoCliente } from '@/shared/tipos'

const RETORNO = somarDias(hojeISO(), 3)
const SEM: ResultadoSugestoes = { sugestoes: [], naLixeira: false }
const sug = (o: Partial<SugestaoCliente> = {}): SugestaoCliente => ({ id: 7, nome: 'Maria Souza', documento: null, produto: null, exato: false, ...o })
const ok = (o: Partial<ResultadoOrcamentoRapido> = {}): ResultadoOrcamentoRapido => ({
  clienteId: 42, clienteNome: 'Maria Souza', clienteCriado: true, cotacaoId: 5, produto: 'automovel', anexados: 1, falhas: [], ...o
})

function instalar(sobre: Record<string, unknown> = {}) {
  const a = {
    sugerirClientes: vi.fn().mockResolvedValue(SEM),
    escolherPdfs: vi.fn().mockResolvedValue([{ token: 't1', nome: 'Cotação Porto.pdf' }]),
    registrarCotacao: vi.fn().mockResolvedValue(ok()),
    ...sobre
  } as Record<string, ReturnType<typeof vi.fn>>
  window.api = a as unknown as Api
  return a
}

beforeEach(() => {
  // @ts-expect-error limpeza entre testes
  delete window.api
})

const nome = () => screen.getByLabelText('Nome do cliente')
const produto = () => screen.getByLabelText('Produto')
async function anexar(u: ReturnType<typeof userEvent.setup>) {
  await u.click(screen.getByRole('button', { name: 'Anexar PDFs' }))
  await screen.findByText('Cotação Porto.pdf')
}

describe('NovoOrcamento: fluxo rápido', () => {
  it('abre com o foco no nome e um cartão só: cliente novo, nome, contato, produto, seguradora, como está, anexar e registrar', () => {
    instalar()
    render(<NovoOrcamento />)
    expect(nome()).toHaveFocus()
    expect(produto()).toBeInTheDocument()
    expect(screen.getByLabelText('Seguradora (opcional)')).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'Cliente novo' })).toBeChecked()
    expect(screen.getByLabelText('Contato (opcional)')).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'Em aberto' })).toBeChecked()
    expect(screen.getByLabelText('Retornar ao cliente em')).toHaveValue(RETORNO)
    expect(screen.getByRole('button', { name: 'Anexar PDFs' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Registrar cotação' })).toBeInTheDocument()
  })

  it('o produto lista os 10 produtos e a seguradora tem opção em branco', () => {
    instalar()
    render(<NovoOrcamento />)
    const opcoesProduto = within(produto()).getAllByRole('option').map((o) => o.textContent)
    expect(opcoesProduto).toHaveLength(PRODUTOS.length + 1)
    expect(opcoesProduto[0]).toBe('Selecione o produto')
    expect(within(screen.getByLabelText('Seguradora (opcional)')).getAllByRole('option')[0]).toHaveValue('')
  })

  it('Enter no nome passa para o contato e do contato para o produto; salva com nome + produto (+ PDF) e limpa o formulário', async () => {
    const a = instalar()
    const u = userEvent.setup()
    const aoAbrirCliente = vi.fn()
    render(<NovoOrcamento aoAbrirCliente={aoAbrirCliente} />)
    await u.type(nome(), 'Maria Souza{Enter}')
    expect(screen.getByLabelText('Contato (opcional)')).toHaveFocus()
    await u.keyboard('{Enter}')
    expect(produto()).toHaveFocus()
    await u.selectOptions(produto(), 'automovel')
    await anexar(u)
    await u.click(screen.getByRole('button', { name: 'Registrar cotação' }))
    await waitFor(() => expect(a.registrarCotacao).toHaveBeenCalledTimes(1))
    expect(a.registrarCotacao).toHaveBeenCalledWith(
      { nome: 'Maria Souza', produto: 'automovel', origem: 'whatsapp', como: 'aberta', retornarEm: RETORNO, pdfs: ['t1'] }, hojeISO()
    )
    const banner = await screen.findByRole('status')
    expect(banner).toHaveTextContent(`Registrado: Maria Souza · Automóvel · em aberto, retorno ${dataBR(RETORNO)} · 1 PDF`)
    expect(nome()).toHaveValue('')
    expect(produto()).toHaveValue('')
    expect(screen.queryByText('Cotação Porto.pdf')).not.toBeInTheDocument()
    expect(nome()).toHaveFocus()
    expect(screen.getByText(/Último salvo:/)).toHaveTextContent('Maria Souza')
    await u.click(screen.getByRole('button', { name: 'Abrir cliente' }))
    expect(aoAbrirCliente).toHaveBeenCalledWith(42)
  })

  it('Ctrl+Enter salva de qualquer campo; seguradora escolhida vai junto; plural de PDFs', async () => {
    const a = instalar({
      escolherPdfs: vi.fn().mockResolvedValue([{ token: 't1', nome: 'a.pdf' }, { token: 't2', nome: 'b.pdf' }]),
      registrarCotacao: vi.fn().mockResolvedValue(ok({ anexados: 2, produto: 'vida' }))
    })
    const u = userEvent.setup()
    render(<NovoOrcamento />)
    await u.type(nome(), 'Maria Souza')
    await u.selectOptions(produto(), 'vida')
    await u.selectOptions(screen.getByLabelText('Seguradora (opcional)'), 'Porto Seguro')
    await u.click(screen.getByRole('button', { name: 'Anexar PDFs' }))
    await screen.findByText('b.pdf')
    await u.keyboard('{Control>}{Enter}{/Control}')
    await waitFor(() => expect(a.registrarCotacao).toHaveBeenCalled())
    expect(a.registrarCotacao.mock.calls[0][0]).toMatchObject({ seguradora: 'Porto Seguro', pdfs: ['t1', 't2'] })
    expect(await screen.findByRole('status')).toHaveTextContent(/Maria Souza · Vida · em aberto, retorno .* · 2 PDFs/)
  })

  it('mostra os arquivos escolhidos e cada um pode ser removido antes de salvar', async () => {
    const a = instalar({ escolherPdfs: vi.fn().mockResolvedValue([{ token: 't1', nome: 'a.pdf' }, { token: 't2', nome: 'b.pdf' }]) })
    const u = userEvent.setup()
    render(<NovoOrcamento />)
    await u.click(screen.getByRole('button', { name: 'Anexar PDFs' }))
    await screen.findByText('a.pdf')
    await u.click(screen.getByRole('button', { name: 'Remover a.pdf' }))
    expect(screen.queryByText('a.pdf')).not.toBeInTheDocument()
    await u.type(nome(), 'Ana')
    await u.selectOptions(produto(), 'celular')
    await u.click(screen.getByRole('button', { name: 'Registrar cotação' }))
    await waitFor(() => expect(a.registrarCotacao).toHaveBeenCalled())
    expect(a.registrarCotacao.mock.calls[0][0].pdfs).toEqual(['t2'])
  })

  it('cancelar a caixa de arquivos não muda nada; erro na caixa aparece em vermelho', async () => {
    const a = instalar({ escolherPdfs: vi.fn().mockResolvedValueOnce([]).mockRejectedValueOnce(new Error('Entre no programa primeiro.')) })
    const u = userEvent.setup()
    render(<NovoOrcamento />)
    await u.click(screen.getByRole('button', { name: 'Anexar PDFs' }))
    expect(screen.queryByRole('list', { name: 'PDFs escolhidos' })).not.toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Anexar PDFs' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Entre no programa primeiro.')
    expect(a.escolherPdfs).toHaveBeenCalledTimes(2)
  })
})

describe('NovoOrcamento: validação', () => {
  it('mostra os avisos de nome e produto (PDF é opcional em aberto), foca o primeiro e não chama a API', async () => {
    const a = instalar()
    const u = userEvent.setup()
    render(<NovoOrcamento />)
    await u.click(screen.getByRole('button', { name: 'Registrar cotação' }))
    expect(await screen.findByText('Informe o nome')).toBeInTheDocument()
    expect(screen.getByText('Escolha o produto')).toBeInTheDocument()
    expect(screen.queryByText(/anexe o PDF/i)).not.toBeInTheDocument()
    expect(nome()).toHaveFocus()
    expect(nome()).toHaveAttribute('aria-invalid', 'true')
    expect(a.registrarCotacao).not.toHaveBeenCalled()
  })

  it('nome só com espaços conta como vazio; foca o produto quando o nome está certo; em aberto salva sem PDF', async () => {
    const a = instalar()
    const u = userEvent.setup()
    render(<NovoOrcamento />)
    await u.type(nome(), '   ')
    await u.click(screen.getByRole('button', { name: 'Registrar cotação' }))
    expect(await screen.findByText('Informe o nome')).toBeInTheDocument()
    await u.type(nome(), 'Ana')
    await u.click(screen.getByRole('button', { name: 'Registrar cotação' }))
    expect(produto()).toHaveFocus()
    expect(screen.queryByText('Informe o nome')).not.toBeInTheDocument()
    await u.selectOptions(produto(), 'vida')
    await u.click(screen.getByRole('button', { name: 'Registrar cotação' }))
    await waitFor(() => expect(a.registrarCotacao).toHaveBeenCalledTimes(1))
    expect(a.registrarCotacao.mock.calls[0][0].pdfs).toEqual([])
  })

  it('o aviso de um campo some quando ele é corrigido', async () => {
    instalar()
    const u = userEvent.setup()
    render(<NovoOrcamento />)
    await u.click(screen.getByRole('button', { name: 'Registrar cotação' }))
    await screen.findByText('Escolha o produto')
    await u.selectOptions(produto(), 'vida')
    expect(screen.queryByText('Escolha o produto')).not.toBeInTheDocument()
  })
})

describe('NovoOrcamento: erros ao salvar', () => {
  it('erro da API: faixa vermelha role=alert com o motivo, e o formulário NÃO é limpo', async () => {
    const a = instalar({
      registrarCotacao: vi.fn().mockRejectedValue(new Error("Error invoking remote method 'api:registrarCotacao': Error: O banco está fechado."))
    })
    const u = userEvent.setup()
    render(<NovoOrcamento />)
    await u.type(nome(), 'Ana')
    await u.selectOptions(produto(), 'vida')
    await anexar(u)
    await u.click(screen.getByRole('button', { name: 'Registrar cotação' }))
    const alerta = await screen.findByRole('alert')
    expect(alerta).toHaveTextContent('O banco está fechado.')
    expect(alerta).not.toHaveTextContent('Error invoking')
    expect(nome()).toHaveValue('Ana')
    expect(screen.getByText('Cotação Porto.pdf')).toBeInTheDocument()
    expect(a.registrarCotacao).toHaveBeenCalledTimes(1)
  })

  it('PDF que falhou: a cotação foi salva, o formulário limpa e a faixa lista o arquivo e o motivo', async () => {
    instalar({
      registrarCotacao: vi.fn().mockResolvedValue(
        ok({ anexados: 1, falhas: [{ nome: 'falso.pdf', motivo: 'O arquivo não é um PDF.' }] })
      )
    })
    const u = userEvent.setup()
    render(<NovoOrcamento />)
    await u.type(nome(), 'Maria Souza')
    await u.selectOptions(produto(), 'automovel')
    await anexar(u)
    await u.click(screen.getByRole('button', { name: 'Registrar cotação' }))
    expect(await screen.findByRole('status')).toHaveTextContent(`Registrado: Maria Souza · Automóvel · em aberto, retorno ${dataBR(RETORNO)} · 1 PDF`)
    const alerta = screen.getByRole('alert')
    expect(alerta).toHaveTextContent('falso.pdf')
    expect(alerta).toHaveTextContent('O arquivo não é um PDF.')
    expect(alerta).toHaveTextContent(/não foi anexado/)
    expect(nome()).toHaveValue('')
  })

  it('não deixa salvar duas vezes enquanto salva', async () => {
    let fim: (r: ResultadoOrcamentoRapido) => void = () => undefined
    const a = instalar({ registrarCotacao: vi.fn().mockReturnValue(new Promise((r) => { fim = r })) })
    const u = userEvent.setup()
    render(<NovoOrcamento />)
    await u.type(nome(), 'Ana')
    await u.selectOptions(produto(), 'vida')
    await anexar(u)
    await u.click(screen.getByRole('button', { name: 'Registrar cotação' }))
    await u.keyboard('{Control>}{Enter}{/Control}')
    expect(a.registrarCotacao).toHaveBeenCalledTimes(1)
    fim(ok())
    await screen.findByRole('status')
  })
})

describe('NovoOrcamento: nome com sugestões e homônimos', () => {
  it('mostra sugestões ao digitar; escolher uma usa o cliente existente (clienteId, sem nome)', async () => {
    const a = instalar({
      sugerirClientes: vi.fn().mockResolvedValue({ sugestoes: [sug({ id: 7, nome: 'Maria Souza', documento: '529.982.247-25', produto: 'vida' }), sug({ id: 8, nome: 'Maria Souto' })], naLixeira: false })
    })
    const u = userEvent.setup()
    render(<NovoOrcamento />)
    await u.type(nome(), 'Mar')
    const lista = await screen.findByRole('listbox', { name: 'Clientes encontrados' })
    const opcoes = within(lista).getAllByRole('option')
    expect(opcoes).toHaveLength(2)
    expect(opcoes[0]).toHaveTextContent('Maria Souza')
    expect(opcoes[0]).toHaveTextContent('529.982.247-25')
    expect(opcoes[0]).toHaveTextContent('Vida')
    await u.click(opcoes[0])
    expect(nome()).toHaveValue('Maria Souza')
    expect(screen.getByText(/Cliente existente/)).toBeInTheDocument()
    expect(produto()).toHaveFocus()
    await u.selectOptions(produto(), 'vida')
    await anexar(u)
    await u.click(screen.getByRole('button', { name: 'Registrar cotação' }))
    await waitFor(() => expect(a.registrarCotacao).toHaveBeenCalled())
    expect(a.registrarCotacao.mock.calls[0][0]).toEqual({ clienteId: 7, produto: 'vida', origem: 'whatsapp', como: 'aberta', retornarEm: RETORNO, pdfs: ['t1'] })
  })

  it('setas + Enter escolhem a sugestão pelo teclado; Esc fecha a lista', async () => {
    instalar({ sugerirClientes: vi.fn().mockResolvedValue({ sugestoes: [sug({ id: 7, nome: 'Maria Souza' }), sug({ id: 8, nome: 'Maria Souto' })], naLixeira: false }) })
    const u = userEvent.setup()
    render(<NovoOrcamento />)
    await u.type(nome(), 'Mar')
    await screen.findByRole('listbox')
    await u.keyboard('{ArrowDown}{ArrowDown}{Enter}')
    expect(nome()).toHaveValue('Maria Souto')
    expect(produto()).toHaveFocus()
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    await u.click(nome())
    await u.type(nome(), 'x')
    await screen.findByRole('listbox')
    await u.keyboard('{Escape}')
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })

  it('digitar de novo depois de escolher solta o cliente escolhido', async () => {
    const a = instalar({ sugerirClientes: vi.fn().mockResolvedValue({ sugestoes: [sug({ id: 7, nome: 'Maria Souza' })], naLixeira: false }) })
    const u = userEvent.setup()
    render(<NovoOrcamento />)
    await u.type(nome(), 'Mar')
    await u.click(await screen.findByRole('option', { name: /Maria Souza/ }))
    a.sugerirClientes.mockResolvedValue(SEM)
    await u.click(nome())
    await u.type(nome(), ' Nova')
    expect(screen.queryByText(/Cliente existente/)).not.toBeInTheDocument()
    await u.selectOptions(produto(), 'vida')
    await anexar(u)
    await u.click(screen.getByRole('button', { name: 'Registrar cotação' }))
    await waitFor(() => expect(a.registrarCotacao).toHaveBeenCalled())
    expect(a.registrarCotacao.mock.calls[0][0]).toMatchObject({ nome: 'Maria Souza Nova' })
    expect(a.registrarCotacao.mock.calls[0][0]).not.toHaveProperty('clienteId')
  })

  const EXATOS: ResultadoSugestoes = {
    sugestoes: [sug({ id: 7, nome: 'João Silva', documento: '529.982.247-25', produto: 'automovel', exato: true }), sug({ id: 9, nome: 'Joao Silva', produto: 'vida', exato: true })],
    naLixeira: false
  }
  async function digitarHomonimo(u: ReturnType<typeof userEvent.setup>) {
    await u.type(nome(), 'João Silva')
    await screen.findByText('Já existe cliente com este nome')
  }

  it('nome igual ao de cliente existente: pergunta, com "Usar o existente" marcado e o produto/CPF para distinguir', async () => {
    const a = instalar({ sugerirClientes: vi.fn().mockResolvedValue(EXATOS) })
    const u = userEvent.setup()
    render(<NovoOrcamento />)
    await digitarHomonimo(u)
    const grupo = screen.getByRole('group', { name: 'Já existe cliente com este nome' })
    const usar = within(grupo).getAllByRole('radio', { name: /Usar o existente/ })
    expect(usar).toHaveLength(2)
    expect(usar[0]).toBeChecked()
    expect(within(grupo).getAllByText(/529\.982\.247-25/).length).toBeGreaterThan(0)
    expect(grupo).toHaveTextContent('Automóvel')
    expect(grupo).toHaveTextContent('Vida')
    expect(within(grupo).getByRole('radio', { name: 'Criar outro com o mesmo nome' })).not.toBeChecked()
    await u.selectOptions(produto(), 'automovel')
    await anexar(u)
    await u.click(screen.getByRole('button', { name: 'Registrar cotação' }))
    await waitFor(() => expect(a.registrarCotacao).toHaveBeenCalled())
    expect(a.registrarCotacao.mock.calls[0][0]).toEqual({ clienteId: 7, produto: 'automovel', origem: 'whatsapp', como: 'aberta', retornarEm: RETORNO, pdfs: ['t1'] })
  })

  it('pode usar o segundo homônimo', async () => {
    const a = instalar({ sugerirClientes: vi.fn().mockResolvedValue(EXATOS) })
    const u = userEvent.setup()
    render(<NovoOrcamento />)
    await digitarHomonimo(u)
    await u.click(screen.getAllByRole('radio', { name: /Usar o existente/ })[1])
    await u.selectOptions(produto(), 'vida')
    await anexar(u)
    await u.click(screen.getByRole('button', { name: 'Registrar cotação' }))
    await waitFor(() => expect(a.registrarCotacao).toHaveBeenCalled())
    expect(a.registrarCotacao.mock.calls[0][0].clienteId).toBe(9)
  })

  it('"Criar outro com o mesmo nome" manda nome + criarOutro', async () => {
    const a = instalar({ sugerirClientes: vi.fn().mockResolvedValue(EXATOS) })
    const u = userEvent.setup()
    render(<NovoOrcamento />)
    await digitarHomonimo(u)
    await u.click(screen.getByRole('radio', { name: 'Criar outro com o mesmo nome' }))
    await u.selectOptions(produto(), 'vida')
    await anexar(u)
    await u.click(screen.getByRole('button', { name: 'Registrar cotação' }))
    await waitFor(() => expect(a.registrarCotacao).toHaveBeenCalled())
    expect(a.registrarCotacao.mock.calls[0][0]).toEqual({ nome: 'João Silva', criarOutro: true, produto: 'vida', origem: 'whatsapp', como: 'aberta', retornarEm: RETORNO, pdfs: ['t1'] })
  })

  it('depois de salvar, a pergunta some e a próxima escolha volta ao padrão', async () => {
    instalar({ sugerirClientes: vi.fn().mockImplementation(async (t: string) => (t === 'João Silva' ? EXATOS : SEM)) })
    const u = userEvent.setup()
    render(<NovoOrcamento />)
    await digitarHomonimo(u)
    await u.click(screen.getByRole('radio', { name: 'Criar outro com o mesmo nome' }))
    await u.selectOptions(produto(), 'vida')
    await anexar(u)
    await u.click(screen.getByRole('button', { name: 'Registrar cotação' }))
    await screen.findByRole('status')
    expect(screen.queryByText('Já existe cliente com este nome')).not.toBeInTheDocument()
  })

  it('só com homônimos exatos, a pergunta substitui a lista suspensa (sem repetição)', async () => {
    instalar({ sugerirClientes: vi.fn().mockResolvedValue(EXATOS) })
    const u = userEvent.setup()
    render(<NovoOrcamento />)
    await digitarHomonimo(u)
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })

  it('avisa quando há cliente com o mesmo nome na Lixeira (e que ele não será reutilizado)', async () => {
    instalar({ sugerirClientes: vi.fn().mockResolvedValue({ sugestoes: [], naLixeira: true }) })
    const u = userEvent.setup()
    render(<NovoOrcamento />)
    await u.type(nome(), 'Carla')
    expect(await screen.findByText(/na Lixeira/)).toHaveTextContent(/não será reutilizado/)
  })

  it('se a lista falhar, o nome continua funcionando', async () => {
    const a = instalar({ sugerirClientes: vi.fn().mockRejectedValue(new Error('x')) })
    const u = userEvent.setup()
    render(<NovoOrcamento />)
    await u.type(nome(), 'Ana')
    await u.selectOptions(produto(), 'vida')
    await anexar(u)
    await u.click(screen.getByRole('button', { name: 'Registrar cotação' }))
    await waitFor(() => expect(a.registrarCotacao).toHaveBeenCalled())
  })

  it('se o main recusar por nome repetido (lista ainda não tinha chegado), mostra a pergunta e o erro', async () => {
    const a = instalar({
      registrarCotacao: vi.fn().mockRejectedValue(new Error('Já existe cliente com este nome. Use o existente ou escolha criar outro com o mesmo nome.'))
    })
    const u = userEvent.setup()
    render(<NovoOrcamento />)
    await u.type(nome(), 'João Silva')
    a.sugerirClientes.mockResolvedValue(EXATOS)
    await u.selectOptions(produto(), 'vida')
    await anexar(u)
    await u.click(screen.getByRole('button', { name: 'Registrar cotação' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Já existe cliente com este nome')
    expect(nome()).toHaveValue('João Silva')
  })
})

describe('NovoOrcamento: tamanhos e acesso', () => {
  it('botões e campos têm 44 px ou mais e texto de 15 px ou mais; o salvar tem 48', async () => {
    instalar()
    const u = userEvent.setup()
    render(<NovoOrcamento />)
    await anexar(u)
    const medida = (el: HTMLElement, minimo: number) => {
      const altura = parseInt(el.style.minHeight || el.style.height, 10)
      expect(altura, el.textContent || el.getAttribute('aria-label') || '').toBeGreaterThanOrEqual(minimo)
      expect(parseInt(el.style.fontSize, 10), el.textContent ?? '').toBeGreaterThanOrEqual(15)
    }
    screen.getAllByRole('button').forEach((b) => medida(b, 44))
    for (const c of [nome(), produto(), screen.getByLabelText('Seguradora (opcional)')]) medida(c, 44)
    medida(screen.getByRole('button', { name: 'Registrar cotação' }), 48)
  })
})

describe('Novo orçamento no programa', () => {
  it('Início tem o botão principal "Novo orçamento"', async () => {
    window.api = {
      contarInicio: vi.fn().mockResolvedValue({ ate30: 0, de31a60: 0, vencidos: 0, cotacoesParaRetornar: 0 }),
      obterEstadoBackup: vi.fn().mockRejectedValue(new Error('x'))
    } as unknown as Api
    const u = userEvent.setup()
    const aoNovoOrcamento = vi.fn()
    render(<Inicio aoAbrirRenovacoes={vi.fn()} aoAbrirCotacoes={vi.fn()} aoNovoOrcamento={aoNovoOrcamento} />)
    const b = await screen.findByRole('button', { name: '+ Novo orçamento' })
    expect(parseInt(b.style.minHeight, 10)).toBeGreaterThanOrEqual(48)
    await u.click(b)
    expect(aoNovoOrcamento).toHaveBeenCalled()
  })

  it('o menu abre a tela "Novo orçamento" com o foco no nome', async () => {
    window.api = {
      estadoInicial: vi.fn().mockResolvedValue('bloqueado'),
      entrar: vi.fn().mockResolvedValue({ ok: true }),
      ...instalarApi()
    } as unknown as Api
    const u = userEvent.setup()
    render(<App />)
    await u.type(await screen.findByLabelText('Senha'), 'senha-12345')
    await u.click(screen.getByRole('button', { name: 'Entrar' }))
    const menu = await screen.findByRole('navigation')
    await u.click(within(menu).getByRole('button', { name: 'Novo orçamento' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Novo orçamento' })).toBeInTheDocument()
    expect(screen.getByLabelText('Nome do cliente')).toHaveFocus()
  })

  it('o botão do Início também abre a tela', async () => {
    window.api = {
      estadoInicial: vi.fn().mockResolvedValue('bloqueado'),
      entrar: vi.fn().mockResolvedValue({ ok: true }),
      ...instalarApi()
    } as unknown as Api
    const u = userEvent.setup()
    render(<App />)
    await u.type(await screen.findByLabelText('Senha'), 'senha-12345')
    await u.click(screen.getByRole('button', { name: 'Entrar' }))
    await u.click(await screen.findByRole('button', { name: '+ Novo orçamento' }))
    expect(await screen.findByLabelText('Nome do cliente')).toHaveFocus()
  })
})

function instalarApi() {
  return {
    sugerirClientes: vi.fn().mockResolvedValue(SEM),
    escolherPdfs: vi.fn().mockResolvedValue([]),
    registrarCotacao: vi.fn(),
    contarInicio: vi.fn().mockResolvedValue({ ate30: 0, de31a60: 0, vencidos: 0, cotacoesParaRetornar: 0 }),
    obterEstadoBackup: vi.fn().mockRejectedValue(new Error('x'))
  }
}
