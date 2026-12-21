import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ContratosCliente } from '@/renderer/componentes/ContratosCliente'
import { Confirmar } from '@/renderer/componentes/Confirmar'
import { FormContrato } from '@/renderer/componentes/FormContrato'
import type { Api } from '@/shared/api'
import type { Beneficiario, ContratoFicha } from '@/shared/tipos'

const base: ContratoFicha = {
  id: 1, clienteId: 7, produto: 'automovel', seguradora: 'Porto', numeroApolice: '123', inicio: '2026-03-01',
  fim: '2027-01-10', premio: 2500.5, formaPagamento: 'Cartão', situacao: 'ativo', situacaoRenovacao: 'sem_contato',
  canceladoEm: null, motivoCancelamento: null, camposProduto: { placa: 'ABC1D23', modelo: 'Gol' },
  criadoEm: '2026-03-01', dias: 21, faixa: 'ate30', vidasAtivas: null
}
const saude: ContratoFicha = {
  ...base, id: 2, produto: 'convenios_saude', seguradora: 'Amil', camposProduto: { tipo_plano: 'empresarial', aniversario: '2027-06-01' },
  dias: 160, faixa: 'em_dia', vidasAtivas: 5
}
const pessoas = (n: number): Beneficiario[] =>
  Array.from({ length: n }, (_, i) => ({
    id: i + 1, contratoId: 2, nome: `Pessoa ${i + 1}`, nascimento: null, parentesco: 'titular', entrada: '2026-06-01',
    saida: i === 5 ? '2026-12-01' : null, valorMensal: i === 0 ? 450.9 : null
  }))

function instalar(sobre: Partial<Api> = {}) {
  const a = {
    listarContratos: vi.fn().mockResolvedValue([]),
    criarContrato: vi.fn().mockResolvedValue(base),
    cancelarContrato: vi.fn().mockResolvedValue(undefined),
    reativarContrato: vi.fn().mockResolvedValue(undefined),
    listarBeneficiarios: vi.fn().mockResolvedValue([]),
    listarSinistrosDoContrato: vi.fn().mockResolvedValue([]),
    listarDocumentosSinistro: vi.fn().mockResolvedValue([]),
    adicionarBeneficiario: vi.fn().mockResolvedValue(undefined),
    darSaidaBeneficiario: vi.fn().mockResolvedValue(undefined),
    atualizarBeneficiario: vi.fn().mockResolvedValue(undefined),
    ...sobre
  } as unknown as Api
  window.api = a
  return a
}

beforeEach(() => {
  // @ts-expect-error limpeza entre testes
  delete window.api
})

describe('FormContrato', () => {
  it('trocar o produto troca os campos específicos', async () => {
    const u = userEvent.setup()
    instalar()
    render(<FormContrato clienteId={7} aoSalvar={vi.fn()} aoCancelar={vi.fn()} />)
    expect(screen.getByLabelText('Placa')).toBeInTheDocument()
    await u.type(screen.getByLabelText('Placa'), 'abc')
    await u.selectOptions(screen.getByLabelText('Produto'), 'celular')
    expect(screen.queryByLabelText('Placa')).not.toBeInTheDocument()
    expect(screen.getByLabelText('IMEI')).toBeInTheDocument()
    await u.selectOptions(screen.getByLabelText('Produto'), 'convenios_saude')
    expect(screen.getByLabelText('Aniversário do contrato (reajuste) (obrigatório)')).toBeInTheDocument()
    expect(screen.getByLabelText('Tipo')).toBeInTheDocument()
    await u.selectOptions(screen.getByLabelText('Produto'), 'automovel')
    expect(screen.getByLabelText('Placa')).toHaveValue('') // não carrega valores de outro produto
  })

  it('exige seguradora e fim; saúde exige aniversário; só então chama a API', async () => {
    const u = userEvent.setup()
    const a = instalar()
    const salvo = vi.fn()
    render(<FormContrato clienteId={7} aoSalvar={salvo} aoCancelar={vi.fn()} />)
    await u.click(screen.getByRole('button', { name: 'Salvar contrato' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Faltam ajustes: Seguradora, Fim da vigência.')
    expect(screen.getByText('Informe a seguradora.')).toBeInTheDocument()
    expect(screen.getByLabelText('Seguradora ou operadora')).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByLabelText('Seguradora ou operadora')).toHaveFocus()
    await u.type(screen.getByLabelText('Seguradora ou operadora'), 'Porto')
    await u.click(screen.getByRole('button', { name: 'Salvar contrato' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Faltam ajustes: Fim da vigência.')
    expect(screen.getByText('Informe o fim da vigência.')).toBeInTheDocument()
    await u.selectOptions(screen.getByLabelText('Produto'), 'convenios_saude')
    await u.type(screen.getByLabelText('Fim da vigência'), '2027-06-01')
    await u.click(screen.getByRole('button', { name: 'Salvar contrato' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Faltam ajustes: Aniversário do contrato (reajuste).')
    expect(screen.getByText('Informe: Aniversário do contrato (reajuste).')).toBeInTheDocument()
    expect(a.criarContrato).not.toHaveBeenCalled()
    await u.type(screen.getByLabelText('Aniversário do contrato (reajuste) (obrigatório)'), '2027-06-01')
    await u.type(screen.getByLabelText('Prêmio (R$)'), '1.234,56')
    await u.click(screen.getByRole('button', { name: 'Salvar contrato' }))
    await waitFor(() => expect(salvo).toHaveBeenCalled())
    expect(a.criarContrato).toHaveBeenCalledWith({
      clienteId: 7, produto: 'convenios_saude', seguradora: 'Porto', numeroApolice: '', inicio: undefined,
      fim: '2027-06-01', premio: 1234.56, formaPagamento: '', camposProduto: { aniversario: '2027-06-01' }
    })
  })

  it.each([
    ['1.500', 1500], ['12.500', 12500], ['1.234,56', 1234.56], ['1234,5', 1234.5], ['1234.5', 1234.5], ['0', 0]
  ])('prêmio "%s" vira %d', async (texto, esperado) => {
    const u = userEvent.setup()
    const a = instalar()
    render(<FormContrato clienteId={7} aoSalvar={vi.fn()} aoCancelar={vi.fn()} />)
    await u.type(screen.getByLabelText('Seguradora ou operadora'), 'Porto')
    await u.type(screen.getByLabelText('Fim da vigência'), '2027-06-01')
    await u.type(screen.getByLabelText('Prêmio (R$)'), texto)
    await u.click(screen.getByRole('button', { name: 'Salvar contrato' }))
    await waitFor(() => expect(a.criarContrato).toHaveBeenCalled())
    expect((a.criarContrato as ReturnType<typeof vi.fn>).mock.calls[0][0].premio).toBe(esperado)
  })

  it.each(['abc', '-5'])('prêmio inválido "%s" é recusado com mensagem', async (texto) => {
    const u = userEvent.setup()
    const a = instalar()
    render(<FormContrato clienteId={7} aoSalvar={vi.fn()} aoCancelar={vi.fn()} />)
    await u.type(screen.getByLabelText('Seguradora ou operadora'), 'Porto')
    await u.type(screen.getByLabelText('Fim da vigência'), '2027-06-01')
    await u.type(screen.getByLabelText('Prêmio (R$)'), texto)
    await u.click(screen.getByRole('button', { name: 'Salvar contrato' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Faltam ajustes: Prêmio.')
    expect(screen.getByText('Prêmio: informe um valor de zero ou mais.')).toBeInTheDocument()
    expect(a.criarContrato).not.toHaveBeenCalled()
  })

  it('mostra o erro do servidor em português, sem o prefixo do IPC', async () => {
    const u = userEvent.setup()
    instalar({
      criarContrato: vi.fn().mockRejectedValue(
        new Error("Error invoking remote method 'api:criarContrato': ValidacaoContrato: O início da vigência não pode ser depois do fim.")
      )
    })
    render(<FormContrato clienteId={7} aoSalvar={vi.fn()} aoCancelar={vi.fn()} />)
    await u.type(screen.getByLabelText('Seguradora ou operadora'), 'Porto')
    await u.type(screen.getByLabelText('Fim da vigência'), '2027-06-01')
    await u.click(screen.getByRole('button', { name: 'Salvar contrato' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/^O início da vigência não pode ser depois do fim\.$/)
  })
})

describe('contratos na ficha', () => {
  it('selos de vencimento por faixa, e cancelado sem selo de prazo', async () => {
    instalar({
      listarContratos: vi.fn().mockResolvedValue([
        { ...base, id: 1, dias: -3, faixa: 'vencido', seguradora: 'A' },
        { ...base, id: 2, dias: 10, faixa: 'ate30', seguradora: 'B' },
        { ...base, id: 3, dias: 45, faixa: 'de31a60', seguradora: 'C' },
        { ...base, id: 4, dias: 90, faixa: 'em_dia', seguradora: 'D' },
        { ...base, id: 5, dias: 5, faixa: 'ate30', seguradora: 'E', situacao: 'cancelado', canceladoEm: '2026-12-01', motivoCancelamento: 'Vendeu' }
      ])
    })
    render(<ContratosCliente clienteId={7} />)
    const selo = async (nome: string) => within(await screen.findByRole('article', { name: nome })).getByText(/Vence|Vencido|Cancelado$/, { selector: '.selo' })
    expect(await selo('Contrato Automóvel A')).toHaveClass('selo-vencido')
    expect(await selo('Contrato Automóvel A')).toHaveTextContent('Vencido há 3 dias')
    expect(await selo('Contrato Automóvel B')).toHaveClass('selo-ate30')
    expect(await selo('Contrato Automóvel C')).toHaveClass('selo-de31a60')
    expect(await selo('Contrato Automóvel D')).toHaveClass('selo-em_dia')
    const cancelado = await selo('Contrato Automóvel E')
    expect(cancelado).toHaveClass('selo-cancelado')
    expect(cancelado).not.toHaveClass('selo-ate30')
    expect(screen.getByText(/Cancelado em 01\/12\/2026: Vendeu/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reativar' })).toBeInTheDocument()
  })

  it('mostra os dados do produto e a placa no cartão', async () => {
    instalar({ listarContratos: vi.fn().mockResolvedValue([base]) })
    render(<ContratosCliente clienteId={7} />)
    expect(await screen.findByText(/Placa: ABC-1D23 · Modelo: Gol/)).toBeInTheDocument()
    expect(screen.getByText(/01\/03\/2026 a 10\/01\/2027/)).toBeInTheDocument()
  })

  it('cancelar exige motivo; o botão de confirmar só habilita com motivo', async () => {
    const u = userEvent.setup()
    const a = instalar({ listarContratos: vi.fn().mockResolvedValue([base]) })
    render(<ContratosCliente clienteId={7} />)
    await u.click(await screen.findByRole('button', { name: 'Cancelar contrato' }))
    const dlg = screen.getByRole('alertdialog')
    const confirmar = within(dlg).getByRole('button', { name: 'Sim, cancelar contrato' })
    expect(confirmar).toBeDisabled()
    await u.type(within(dlg).getByLabelText('Motivo do cancelamento'), '   ')
    expect(confirmar).toBeDisabled()
    await u.type(within(dlg).getByLabelText('Motivo do cancelamento'), 'Vendeu o carro')
    expect(confirmar).toBeEnabled()
    await u.click(confirmar)
    await waitFor(() => expect(a.cancelarContrato).toHaveBeenCalledWith(1, expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/), 'Vendeu o carro'))
    expect(a.listarContratos).toHaveBeenCalledTimes(2)
  })

  it('o caminho de cancelar do diálogo não chama a API (botão e Esc)', async () => {
    const u = userEvent.setup()
    const a = instalar({ listarContratos: vi.fn().mockResolvedValue([base]) })
    render(<ContratosCliente clienteId={7} />)
    await u.click(await screen.findByRole('button', { name: 'Cancelar contrato' }))
    await u.type(screen.getByLabelText('Motivo do cancelamento'), 'x')
    await u.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Cancelar contrato' }))
    await u.keyboard('{Escape}')
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(a.cancelarContrato).not.toHaveBeenCalled()
  })

  it('reativar chama a API e recarrega', async () => {
    const u = userEvent.setup()
    const canc = { ...base, situacao: 'cancelado' as const, canceladoEm: '2026-12-01', motivoCancelamento: 'x' }
    const a = instalar({ listarContratos: vi.fn().mockResolvedValueOnce([canc]).mockResolvedValue([base]) })
    render(<ContratosCliente clienteId={7} />)
    await u.click(await screen.findByRole('button', { name: 'Reativar' }))
    await waitFor(() => expect(a.reativarContrato).toHaveBeenCalledWith(1))
    expect(await screen.findByRole('button', { name: 'Cancelar contrato' })).toBeInTheDocument()
  })

  it('erro da API ao cancelar aparece na tela', async () => {
    const u = userEvent.setup()
    instalar({
      listarContratos: vi.fn().mockResolvedValue([base]),
      cancelarContrato: vi.fn().mockRejectedValue(new Error('Este contrato já está cancelado.'))
    })
    render(<ContratosCliente clienteId={7} />)
    await u.click(await screen.findByRole('button', { name: 'Cancelar contrato' }))
    await u.type(screen.getByLabelText('Motivo do cancelamento'), 'x')
    await u.click(screen.getByRole('button', { name: 'Sim, cancelar contrato' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Este contrato já está cancelado.')
  })

  it('plano de saúde: bloco Beneficiários e vidas aberto, 10 primeiros, "ver todos"; outros produtos não têm tabela', async () => {
    const u = userEvent.setup()
    const a = instalar({
      listarContratos: vi.fn().mockResolvedValue([base, saude]),
      listarBeneficiarios: vi.fn().mockResolvedValue(pessoas(12))
    })
    render(<ContratosCliente clienteId={7} />)
    const bloco = await screen.findByRole('region', { name: 'Beneficiários e vidas' })
    expect(within(bloco).getByRole('heading', { name: 'Beneficiários e vidas' })).toBeInTheDocument()
    await waitFor(() => expect(within(bloco).getAllByRole('row')).toHaveLength(1 + 10))
    expect(screen.getByText('Pessoa 10')).toBeInTheDocument()
    expect(screen.queryByText('Pessoa 11')).not.toBeInTheDocument()
    expect(a.listarBeneficiarios).toHaveBeenCalledTimes(1) // só o contrato de saúde
    await u.click(screen.getByRole('button', { name: 'Ver todos (12)' }))
    expect(within(bloco).getAllByRole('row')).toHaveLength(1 + 12)
    await u.click(screen.getByRole('button', { name: 'Mostrar menos' }))
    expect(within(bloco).getAllByRole('row')).toHaveLength(1 + 10)
  })

  it('mostra mensalidade por vida (R$), entrada e saída, e os totais calculados no main', async () => {
    instalar({
      listarContratos: vi.fn().mockResolvedValue([{
        ...saude, totaisSaude: { vidasAtivas: 5, titulares: 3, dependentes: 2, mensalidade: 2345.6, origemMensalidade: 'vidas', vidasSemValor: 4 }
      }]),
      listarBeneficiarios: vi.fn().mockResolvedValue(pessoas(6))
    })
    render(<ContratosCliente clienteId={7} />)
    expect(await screen.findByTestId('totais-saude')).toHaveTextContent(
      '5 vidas ativas · 3 titulares · 2 dependentes · Mensalidade total R$ 2.345,60 · 4 vidas sem valor'
    )
    const linha1 = (await screen.findByText('Pessoa 1')).closest('tr')!
    expect(linha1).toHaveTextContent('R$ 450,90')
    expect(linha1).toHaveTextContent('01/06/2026')
    expect(screen.getByText('Pessoa 6').closest('tr')).toHaveTextContent('01/12/2026')
    expect(within(screen.getByText('Pessoa 6').closest('tr')!).queryByRole('button', { name: /Dar saída/ })).not.toBeInTheDocument()
    for (const h of ['Nome', 'Vínculo', 'Nascimento', 'Entrada', 'Saída', 'Mensalidade']) {
      expect(screen.getByRole('columnheader', { name: h })).toBeInTheDocument()
    }
  })

  it('sem valores por vida: total é o prêmio do contrato', async () => {
    instalar({
      listarContratos: vi.fn().mockResolvedValue([{
        ...saude, totaisSaude: { vidasAtivas: 1, titulares: 1, dependentes: 0, mensalidade: 2500.5, origemMensalidade: 'premio', vidasSemValor: 1 }
      }])
    })
    render(<ContratosCliente clienteId={7} />)
    expect(await screen.findByTestId('totais-saude')).toHaveTextContent('1 vida ativa · 1 titular · 0 dependentes · Mensalidade total R$ 2.500,50 (prêmio do contrato)')
    expect(screen.getByText(/Nenhum beneficiário cadastrado/)).toBeInTheDocument()
  })

  it('plano individual também mostra o bloco de beneficiários', async () => {
    const a = instalar({
      listarContratos: vi.fn().mockResolvedValue([{ ...saude, camposProduto: { tipo_plano: 'individual', aniversario: '2027-06-01' } }])
    })
    render(<ContratosCliente clienteId={7} />)
    expect(await screen.findByRole('region', { name: 'Beneficiários e vidas' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Adicionar beneficiário' })).toBeInTheDocument()
    await waitFor(() => expect(a.listarBeneficiarios).toHaveBeenCalledWith(2))
  })

  it('adiciona beneficiário com mensalidade e dá saída (com confirmação)', async () => {
    const u = userEvent.setup()
    const a = instalar({
      listarContratos: vi.fn().mockResolvedValue([saude]),
      listarBeneficiarios: vi.fn().mockResolvedValue(pessoas(2))
    })
    render(<ContratosCliente clienteId={7} />)
    await u.click(await screen.findByRole('button', { name: 'Adicionar beneficiário' }))
    await u.click(screen.getByRole('button', { name: 'Salvar beneficiário' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Informe o nome do beneficiário.')
    await u.type(screen.getByLabelText('Nome do beneficiário'), 'Nova Pessoa')
    await u.type(screen.getByLabelText('Mensalidade (R$)'), 'abc')
    await u.click(screen.getByRole('button', { name: 'Salvar beneficiário' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/Mensalidade/)
    expect(a.adicionarBeneficiario).not.toHaveBeenCalled()
    await u.clear(screen.getByLabelText('Mensalidade (R$)'))
    await u.type(screen.getByLabelText('Mensalidade (R$)'), '1.234,56')
    await u.selectOptions(screen.getByLabelText('Vínculo'), 'dependente')
    await u.type(screen.getByLabelText('Entrada no plano'), '2026-12-01')
    await u.click(screen.getByRole('button', { name: 'Salvar beneficiário' }))
    await waitFor(() => expect(a.adicionarBeneficiario).toHaveBeenCalledWith(2, {
      nome: 'Nova Pessoa', nascimento: undefined, parentesco: 'dependente', entrada: '2026-12-01', valorMensal: 1234.56
    }))
    expect(screen.queryByRole('button', { name: 'Salvar beneficiário' })).not.toBeInTheDocument()

    await u.click(await screen.findByRole('button', { name: 'Dar saída Pessoa 1' }))
    await u.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Cancelar' }))
    expect(a.darSaidaBeneficiario).not.toHaveBeenCalled()
    await u.click(screen.getByRole('button', { name: 'Dar saída Pessoa 1' }))
    await u.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Sim, dar saída' }))
    await waitFor(() => expect(a.darSaidaBeneficiario).toHaveBeenCalledWith(1, expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/)))
  })

  it('editar beneficiário: abre preenchido (mensalidade em formato brasileiro) e salva pelo main', async () => {
    const u = userEvent.setup()
    const a = instalar({
      listarContratos: vi.fn().mockResolvedValue([saude]),
      listarBeneficiarios: vi.fn().mockResolvedValue(pessoas(6))
    })
    render(<ContratosCliente clienteId={7} />)
    await u.click(await screen.findByRole('button', { name: 'Editar Pessoa 1' }))
    const form = screen.getByRole('group', { name: 'Editar beneficiário' })
    expect(within(form).getByLabelText('Nome do beneficiário')).toHaveValue('Pessoa 1')
    expect(within(form).getByLabelText('Mensalidade (R$)')).toHaveValue('450,90')
    expect(within(form).getByLabelText('Entrada no plano')).toHaveValue('2026-06-01')
    expect(within(form).queryByLabelText('Saída do plano')).not.toBeInTheDocument()
    await u.clear(within(form).getByLabelText('Mensalidade (R$)'))
    await u.type(within(form).getByLabelText('Mensalidade (R$)'), '500')
    await u.click(within(form).getByRole('button', { name: 'Salvar alterações' }))
    await waitFor(() => expect(a.atualizarBeneficiario).toHaveBeenCalledWith(1, {
      nome: 'Pessoa 1', parentesco: 'titular', nascimento: null, entrada: '2026-06-01', valorMensal: 500
    }))
    // quem já saiu: a data de saída pode ser corrigida
    await u.click(await screen.findByRole('button', { name: 'Editar Pessoa 6' }))
    expect(screen.getByLabelText('Saída do plano')).toHaveValue('2026-12-01')
    await u.click(screen.getByRole('button', { name: 'Salvar alterações' }))
    await waitFor(() => expect(a.atualizarBeneficiario).toHaveBeenLastCalledWith(6, expect.objectContaining({ saida: '2026-12-01', valorMensal: null })))
  })

  it('vindo de Planos de saúde: o contrato pedido fica em destaque', async () => {
    instalar({ listarContratos: vi.fn().mockResolvedValue([base, saude]) })
    render(<ContratosCliente clienteId={7} focoContratoId={2} />)
    const art = await screen.findByRole('article', { name: 'Contrato Convênios médicos e saúde Amil' })
    expect(art).toHaveAttribute('data-destaque', 'sim')
    await waitFor(() => expect(art).toHaveFocus())
    expect(screen.getByRole('article', { name: 'Contrato Automóvel Porto' })).not.toHaveAttribute('data-destaque')
  })
})

describe('Confirmar (acessibilidade)', () => {
  function Host({ aoCancelar = () => {} }: { aoCancelar?: () => void }) {
    const [aberto, setAberto] = useState(false)
    return (
      <>
        <button onClick={() => setAberto(true)}>Abrir</button>
        <button>Outro</button>
        <Confirmar
          aberto={aberto} titulo="T" mensagem="M" rotuloConfirmar="Sim" aoConfirmar={() => setAberto(false)}
          aoCancelar={() => { aoCancelar(); setAberto(false) }}
        >
          <input aria-label="Campo" data-foco-inicial />
        </Confirmar>
      </>
    )
  }

  it('é um alertdialog modal com título e descrição', async () => {
    const u = userEvent.setup()
    render(<Host />)
    await u.click(screen.getByRole('button', { name: 'Abrir' }))
    const d = screen.getByRole('alertdialog', { name: 'T', description: 'M' })
    expect(d).toHaveAttribute('aria-modal', 'true')
  })

  it('Tab e Shift+Tab circulam dentro da caixa', async () => {
    const u = userEvent.setup()
    render(<Host />)
    await u.click(screen.getByRole('button', { name: 'Abrir' }))
    const campo = screen.getByLabelText('Campo')
    const cancelar = screen.getByRole('button', { name: 'Cancelar' })
    const sim = screen.getByRole('button', { name: 'Sim' })
    expect(campo).toHaveFocus()
    await u.tab(); expect(cancelar).toHaveFocus()
    await u.tab(); expect(sim).toHaveFocus()
    await u.tab(); expect(campo).toHaveFocus() // volta ao início, não escapa para "Outro"
    await u.tab({ shift: true }); expect(sim).toHaveFocus()
    expect(screen.getByRole('button', { name: 'Outro' })).not.toHaveFocus()
  })

  it('Esc cancela mesmo com o foco fora da caixa (no body) ou num campo dentro dela', async () => {
    const u = userEvent.setup()
    const nao = vi.fn()
    render(<Host aoCancelar={nao} />)
    await u.click(screen.getByRole('button', { name: 'Abrir' }))
    await u.type(screen.getByLabelText('Campo'), 'a{Escape}')
    expect(nao).toHaveBeenCalledTimes(1)
    await u.click(screen.getByRole('button', { name: 'Abrir' }))
    ;(document.activeElement as HTMLElement).blur()
    expect(document.body).toHaveFocus()
    await u.keyboard('{Escape}')
    expect(nao).toHaveBeenCalledTimes(2)
  })

  it('devolve o foco a quem abriu', async () => {
    const u = userEvent.setup()
    render(<Host />)
    const abrir = screen.getByRole('button', { name: 'Abrir' })
    await u.click(abrir)
    expect(abrir).not.toHaveFocus()
    await u.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(abrir).toHaveFocus()
  })

  it('sem filhos, o foco inicial é o botão Cancelar (ação segura)', async () => {
    render(<Confirmar aberto titulo="T" mensagem="M" rotuloConfirmar="Sim" aoConfirmar={vi.fn()} aoCancelar={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Cancelar' })).toHaveFocus()
  })
})

// ---------- revisão final: S4 ----------
import { lerPremio } from '@/renderer/componentes/FormContrato'

describe('lerPremio (formato brasileiro)', () => {
  it.each([
    ['1.500', 1500], ['1.500,50', 1500.5], ['1500,5', 1500.5], ['1500', 1500], ['R$ 1.234,56', 1234.56], ['0,99', 0.99], ['', undefined]
  ])('"%s" → %s', (texto, esperado) => {
    expect(lerPremio(texto)).toBe(esperado)
  })

  it.each(['1,234.56', '0x10', '1e3', '1.234,567', '12,3,4', 'Infinity', '1 500', '+5', '-5', '.5'])('"%s" é recusado (NaN)', (texto) => {
    expect(lerPremio(texto)).toBeNaN()
  })

  it.each(['1,234.56', '0x10', '1e3'])('formulário recusa "%s" com mensagem', async (texto) => {
    const u = userEvent.setup()
    const a = instalar()
    render(<FormContrato clienteId={7} aoSalvar={vi.fn()} aoCancelar={vi.fn()} />)
    await u.type(screen.getByLabelText('Seguradora ou operadora'), 'Porto')
    await u.type(screen.getByLabelText('Fim da vigência'), '2027-06-01')
    await u.type(screen.getByLabelText('Prêmio (R$)'), texto)
    await u.click(screen.getByRole('button', { name: 'Salvar contrato' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Faltam ajustes: Prêmio.')
    expect(screen.getByText('Prêmio: informe um valor de zero ou mais.')).toBeInTheDocument()
    expect(a.criarContrato).not.toHaveBeenCalled()
  })
})
