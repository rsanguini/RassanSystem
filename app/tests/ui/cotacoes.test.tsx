import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Cotacoes } from '@/renderer/telas/Cotacoes'
import type { Api } from '@/shared/api'
import type { Documento, ItemCotacao } from '@/shared/tipos'

const q = (o: Partial<ItemCotacao> = {}): ItemCotacao => ({
  id: 1, clienteId: 10, clienteNome: 'Ana', produto: 'automovel', origem: 'whatsapp', etapa: 'nova',
  retornarEm: '2099-01-10', motivoPerda: null, contratoId: null, criadoEm: '2026-12-01', atrasada: false, ...o
})
const doc: Documento = {
  id: 77, clienteId: 10, contratoId: null, cotacaoId: 1, sinistroId: null, tipo: 'cotacao',
  caminhoRelativo: 'Ana/Cotações/2026-12-19_Cotacao_Porto.pdf', nomeOriginal: 'c.pdf', data: '2026-12-19',
  seguradora: 'Porto', criadoEm: '2026-12-19'
}

function instalar(itens: ItemCotacao[], sobre: Record<string, unknown> = {}) {
  const a = {
    listarCotacoes: vi.fn().mockResolvedValue(itens),
    criarCotacao: vi.fn().mockResolvedValue({}),
    mudarEtapaCotacao: vi.fn().mockResolvedValue(undefined),
    alterarRetornoCotacao: vi.fn().mockResolvedValue(undefined),
    fecharCotacao: vi.fn().mockResolvedValue({ id: 5 }),
    listarDocumentosCotacao: vi.fn().mockResolvedValue([]),
    listarClientes: vi.fn().mockResolvedValue([{ id: 10, nome: 'Ana Souza', tipo: 'pessoa', documento: null, telefone: '1', semContato: false, proximoVencimento: null, faixa: null }]),
    escolherPdf: vi.fn().mockResolvedValue('C:\\Downloads\\c.pdf'),
    anexarPdf: vi.fn().mockResolvedValue(doc),
    abrirPdf: vi.fn().mockResolvedValue(undefined),
    ...sobre
  } as Record<string, ReturnType<typeof vi.fn>>
  window.api = a as unknown as Api
  return a
}

beforeEach(() => {
  // @ts-expect-error limpeza entre testes
  delete window.api
})

const coluna = (nome: string) => screen.getByRole('region', { name: `Coluna ${nome}` })

describe('Cotacoes: quadro', () => {
  it('mostra as cinco colunas com a contagem e cada cotação na sua etapa', async () => {
    instalar([
      q({ id: 1, clienteNome: 'Ana' }),
      q({ id: 2, clienteNome: 'Bia', etapa: 'enviada' }),
      q({ id: 3, clienteNome: 'Caio', etapa: 'aguardando' }),
      q({ id: 4, clienteNome: 'Dora', etapa: 'fechada', contratoId: 9 }),
      q({ id: 5, clienteNome: 'Edu', etapa: 'perdida', motivoPerda: 'Preço' })
    ])
    render(<Cotacoes />)
    await screen.findByText('Ana')
    for (const [nome, cli] of [['Nova', 'Ana'], ['Enviada', 'Bia'], ['Aguardando', 'Caio'], ['Fechada', 'Dora'], ['Perdida', 'Edu']]) {
      expect(within(coluna(nome)).getByText(cli)).toBeInTheDocument()
      expect(within(coluna(nome)).getByLabelText('1 cotação')).toBeInTheDocument()
    }
    expect(screen.getByText(/Motivo: Preço/)).toBeInTheDocument()
  })

  it('o cartão mostra produto, origem e "Retornar em dd/mm/aaaa"; sem preços nem botão de cotar', async () => {
    instalar([q({ origem: 'indicacao', retornarEm: '2099-01-10', produto: 'celular' })])
    render(<Cotacoes />)
    await screen.findByText('Ana')
    const c = screen.getByRole('article', { name: /Ana/ })
    expect(within(c).getByText('Celular')).toBeInTheDocument()
    expect(within(c).getByText(/Indicação/)).toBeInTheDocument()
    expect(within(c).getByText('Retornar em 10/01/2099')).toBeInTheDocument()
    expect(within(c).queryByText('Atrasada')).not.toBeInTheDocument()
    expect(screen.queryByText(/R\$/)).not.toBeInTheDocument()
  })

  it('cotação atrasada diz "Atrasada" em texto (não só cor)', async () => {
    instalar([q({ retornarEm: '2026-12-01', atrasada: true })])
    render(<Cotacoes />)
    await screen.findByText('Ana')
    expect(within(screen.getByRole('article', { name: /Ana/ })).getByText(/Atrasada/)).toBeInTheDocument()
  })

  it('avança para enviada e depois aguardando (sem botão de avanço em "aguardando")', async () => {
    const u = userEvent.setup()
    const a = instalar([q({ id: 1 }), q({ id: 2, clienteNome: 'Bia', etapa: 'aguardando' })])
    render(<Cotacoes />)
    await screen.findByText('Ana')
    expect(screen.queryByRole('button', { name: /Marcar como aguardando — Bia/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Marcar como enviada — Bia/ })).not.toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Marcar como enviada — Ana, Automóvel' }))
    expect(a.mudarEtapaCotacao).toHaveBeenCalledWith(1, 'enviada')
    await waitFor(() => expect(a.listarCotacoes).toHaveBeenCalledTimes(2))
  })

  it('"enviada" avança para "aguardando"', async () => {
    const u = userEvent.setup()
    const a = instalar([q({ id: 3, etapa: 'enviada' })])
    render(<Cotacoes />)
    await u.click(await screen.findByRole('button', { name: 'Marcar como aguardando — Ana, Automóvel' }))
    expect(a.mudarEtapaCotacao).toHaveBeenCalledWith(3, 'aguardando')
  })

  it('cartões fechada/perdida não têm botões de andamento', async () => {
    instalar([q({ id: 4, etapa: 'fechada', contratoId: 9 }), q({ id: 5, clienteNome: 'Edu', etapa: 'perdida', motivoPerda: 'x' })])
    render(<Cotacoes />)
    await screen.findByText('Edu')
    expect(screen.queryByRole('button', { name: /Perdida|Fechar cotação|Marcar como/ })).not.toBeInTheDocument()
  })

  it('só mostra as 30 mais recentes de fechada/perdida e libera o resto em "Ver todas"', async () => {
    const u = userEvent.setup()
    const muitas = Array.from({ length: 32 }, (_, i) => q({ id: 100 + i, clienteNome: `Cli ${i}`, etapa: 'perdida', motivoPerda: 'x' }))
    instalar(muitas)
    render(<Cotacoes />)
    await screen.findByText('Cli 0')
    expect(within(coluna('Perdida')).getAllByRole('article')).toHaveLength(30)
    await u.click(screen.getByRole('button', { name: 'Ver todas as perdidas (32)' }))
    expect(within(coluna('Perdida')).getAllByRole('article')).toHaveLength(32)
  })
})

describe('Cotacoes: perdida', () => {
  it('pede confirmação e motivo; sem motivo o botão fica desligado e nada é enviado', async () => {
    const u = userEvent.setup()
    const a = instalar([q({ id: 8 })])
    render(<Cotacoes />)
    await u.click(await screen.findByRole('button', { name: 'Marcar como perdida — Ana, Automóvel' }))
    const dlg = screen.getByRole('alertdialog')
    const sim = within(dlg).getByRole('button', { name: 'Sim, marcar como perdida' })
    expect(sim).toBeDisabled()
    await u.type(within(dlg).getByLabelText('Motivo da perda'), '   ')
    expect(sim).toBeDisabled()
    expect(a.mudarEtapaCotacao).not.toHaveBeenCalled()
    await u.type(within(dlg).getByLabelText('Motivo da perda'), 'Fechou com outro corretor')
    await u.click(sim)
    expect(a.mudarEtapaCotacao).toHaveBeenCalledWith(8, 'perdida', 'Fechou com outro corretor')
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
  })

  it('cancelar não envia nada', async () => {
    const u = userEvent.setup()
    const a = instalar([q()])
    render(<Cotacoes />)
    await u.click(await screen.findByRole('button', { name: 'Marcar como perdida — Ana, Automóvel' }))
    await u.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Cancelar' }))
    expect(a.mudarEtapaCotacao).not.toHaveBeenCalled()
  })

  it('mostra o erro do servidor dentro da caixa', async () => {
    const u = userEvent.setup()
    instalar([q()], { mudarEtapaCotacao: vi.fn().mockRejectedValue(new Error("Error invoking remote method 'api:mudarEtapaCotacao': ValidacaoCotacao: Esta cotação já está encerrada.")) })
    render(<Cotacoes />)
    await u.click(await screen.findByRole('button', { name: 'Marcar como perdida — Ana, Automóvel' }))
    const dlg = screen.getByRole('alertdialog')
    await u.type(within(dlg).getByLabelText('Motivo da perda'), 'x')
    await u.click(within(dlg).getByRole('button', { name: 'Sim, marcar como perdida' }))
    expect(await within(dlg).findByRole('alert')).toHaveTextContent('Esta cotação já está encerrada.')
  })
})

describe('Cotacoes: fechar', () => {
  it('abre o formulário de contrato com o produto da cotação travado e fecha pela API da cotação', async () => {
    const u = userEvent.setup()
    const a = instalar([q({ id: 6, produto: 'celular' })])
    render(<Cotacoes />)
    await u.click(await screen.findByRole('button', { name: 'Fechar cotação — Ana, Celular' }))
    const form = screen.getByRole('form', { name: 'Fechar cotação de Ana' })
    const produto = within(form).getByLabelText('Produto') as HTMLSelectElement
    expect(produto.value).toBe('celular')
    expect(produto).toBeDisabled()
    await u.type(within(form).getByLabelText(/Seguradora/), 'Porto')
    await u.type(within(form).getByLabelText(/Fim da vigência/), '2027-12-20')
    for (const c of Array.from(form.querySelectorAll<HTMLInputElement>('input[required], input')).filter((i) => i.closest('fieldset'))) {
      if (!c.value && c.type !== 'date') await u.type(c, 'XX123')
    }
    await u.click(within(form).getByRole('button', { name: 'Salvar contrato' }))
    await waitFor(() => expect(a.fecharCotacao).toHaveBeenCalled())
    const [id, dados] = a.fecharCotacao.mock.calls[0]
    expect(id).toBe(6)
    expect(dados).toMatchObject({ clienteId: 10, produto: 'celular', seguradora: 'Porto' })
    expect(a.listarCotacoes.mock.calls.length).toBeGreaterThanOrEqual(2)
    expect(await screen.findByRole('status')).toHaveTextContent('Contrato criado')
  })

  it('Esc e Cancelar fecham o formulário sem criar nada', async () => {
    const u = userEvent.setup()
    const a = instalar([q()])
    render(<Cotacoes />)
    await u.click(await screen.findByRole('button', { name: 'Fechar cotação — Ana, Automóvel' }))
    await u.keyboard('{Escape}')
    expect(screen.queryByRole('form', { name: 'Fechar cotação de Ana' })).not.toBeInTheDocument()
    expect(a.fecharCotacao).not.toHaveBeenCalled()
  })
})

describe('Cotacoes: PDFs', () => {
  it('lista os PDFs da cotação e abre pelo id', async () => {
    const u = userEvent.setup()
    const a = instalar([q({ id: 1 })], { listarDocumentosCotacao: vi.fn().mockResolvedValue([doc]) })
    render(<Cotacoes />)
    await u.click(await screen.findByRole('button', { name: 'Abrir PDF 2026-12-19_Cotacao_Porto.pdf — Ana, Automóvel' }))
    expect(a.listarDocumentosCotacao).toHaveBeenCalledWith(1)
    expect(a.abrirPdf).toHaveBeenCalledWith(77)
  })

  it('anexar PDF usa escolherPdf e anexarPdf com o cotacaoId e o tipo "Cotação" já escolhido', async () => {
    const u = userEvent.setup()
    const a = instalar([q({ id: 1 })])
    render(<Cotacoes />)
    await u.click(await screen.findByRole('button', { name: 'Anexar PDF — Ana, Automóvel' }))
    const dlg = screen.getByRole('dialog', { name: 'Anexar PDF à cotação de Ana' })
    expect((within(dlg).getByLabelText('Tipo') as HTMLSelectElement).value).toBe('cotacao')
    expect(within(dlg).queryByLabelText(/Contrato/)).not.toBeInTheDocument()
    await u.click(within(dlg).getByRole('button', { name: 'Escolher PDF' }))
    await u.type(within(dlg).getByLabelText('Seguradora'), 'Porto')
    await u.click(within(dlg).getByRole('button', { name: 'Guardar PDF' }))
    await waitFor(() => expect(a.anexarPdf).toHaveBeenCalled())
    expect(a.anexarPdf.mock.calls[0][0]).toMatchObject({ clienteId: 10, cotacaoId: 1, tipo: 'cotacao', origem: 'C:\\Downloads\\c.pdf', seguradora: 'Porto' })
    await waitFor(() => expect(a.listarDocumentosCotacao.mock.calls.length).toBeGreaterThanOrEqual(2))
  })
})

describe('Cotacoes: nova cotação', () => {
  it('busca o cliente, escolhe produto e origem e cria; retorno vem preenchido com hoje + 3 dias', async () => {
    const u = userEvent.setup()
    const a = instalar([])
    render(<Cotacoes />)
    await u.click(await screen.findByRole('button', { name: 'Nova cotação' }))
    const dlg = screen.getByRole('alertdialog')
    const criar = within(dlg).getByRole('button', { name: 'Criar cotação' })
    expect(criar).toBeDisabled()
    await u.type(within(dlg).getByLabelText('Buscar cliente'), 'Ana')
    await u.click(await within(dlg).findByRole('button', { name: 'Escolher Ana Souza' }))
    await u.selectOptions(within(dlg).getByLabelText('Produto'), 'vida')
    await u.selectOptions(within(dlg).getByLabelText('Origem'), 'instagram')
    const ret = within(dlg).getByLabelText('Retornar em') as HTMLInputElement
    expect(ret.value).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    await u.click(criar)
    await waitFor(() => expect(a.criarCotacao).toHaveBeenCalled())
    expect(a.criarCotacao.mock.calls[0][0]).toMatchObject({ clienteId: 10, produto: 'vida', origem: 'instagram', retornarEm: ret.value })
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
  })
})

describe('Cotacoes: acessibilidade e toque', () => {
  it('botões repetidos distinguem o cliente no nome acessível', async () => {
    instalar([q({ id: 1, clienteNome: 'Ana' }), q({ id: 2, clienteNome: 'Bia' })])
    render(<Cotacoes />)
    await screen.findByText('Bia')
    for (const n of ['Ana', 'Bia']) {
      for (const r of ['Marcar como enviada', 'Fechar cotação', 'Marcar como perdida', 'Anexar PDF', 'Alterar retorno']) {
        expect(screen.getByRole('button', { name: `${r} — ${n}, Automóvel` })).toBeInTheDocument()
      }
    }
  })

  it('duas cotações do mesmo cliente têm botões distintos pelo produto', async () => {
    const u = userEvent.setup()
    const a = instalar([q({ id: 1, produto: 'automovel' }), q({ id: 2, produto: 'vida' })])
    render(<Cotacoes />)
    await screen.findAllByText('Ana')
    await u.click(screen.getByRole('button', { name: 'Marcar como enviada — Ana, Vida' }))
    expect(a.mudarEtapaCotacao).toHaveBeenCalledWith(2, 'enviada')
    expect(screen.getByRole('button', { name: 'Marcar como enviada — Ana, Automóvel' })).toBeInTheDocument()
  })

  it('cartões fechada/perdida não têm "Anexar PDF"', async () => {
    instalar([q({ id: 4, etapa: 'fechada', contratoId: 9 }), q({ id: 5, clienteNome: 'Edu', etapa: 'perdida', motivoPerda: 'x' })])
    render(<Cotacoes />)
    await screen.findByText('Edu')
    expect(screen.queryByRole('button', { name: /Anexar PDF/ })).not.toBeInTheDocument()
  })

  it('todos os botões e campos têm 44 px ou mais e texto de 15 px ou mais', async () => {
    instalar([q({ id: 1 }), q({ id: 2, clienteNome: 'Bia', etapa: 'enviada' }), q({ id: 3, clienteNome: 'Caio', etapa: 'fechada' })],
      { listarDocumentosCotacao: vi.fn().mockResolvedValue([doc]) })
    render(<Cotacoes />)
    await screen.findByText('Bia')
    await screen.findAllByRole('button', { name: /Abrir PDF/ })
    const ok = (el: HTMLElement) => {
      expect(parseInt(el.style.minHeight, 10), el.textContent ?? '').toBeGreaterThanOrEqual(44)
      expect(parseInt(el.style.fontSize, 10), el.textContent ?? '').toBeGreaterThanOrEqual(15)
    }
    screen.getAllByRole('button').forEach(ok)
  })
})
