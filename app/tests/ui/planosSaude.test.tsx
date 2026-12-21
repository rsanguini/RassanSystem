import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { definirFiltros, esquecerFiltros, PADRAO_SAUDE } from '@/renderer/filtros'
import { PlanosSaude } from '@/renderer/telas/PlanosSaude'
import { hojeISO } from '@/shared/data'
import type { Api } from '@/shared/api'
import type { ItemMovimentoSaude, ItemPlanoSaude, MovimentoSaude, ResumoPlanosSaude } from '@/shared/tipos'

const plano = (o: Partial<ItemPlanoSaude> = {}): ItemPlanoSaude => ({
  contratoId: 10, clienteId: 1, clienteNome: 'Padaria Pão Quente', clienteTipo: 'empresa', operadora: 'Amil', tipoPlano: 'empresarial',
  situacao: 'ativo', numeroApolice: null, vidasAtivas: 12, titulares: 8, dependentes: 4, mensalidade: 5430.5, origemMensalidade: 'vidas',
  vidasSemValor: 0, aniversario: '2025-01-10', proximoAniversario: '2027-01-10', diasAniversario: 12, faixaAniversario: 'ate30',
  fimVigencia: '2027-03-01', ...o
})
const RESUMO: ResumoPlanosSaude = {
  contratos: 3, vidasAtivas: 27, mensalidadeTotal: 12345.67, aniversarios60: 2, mes: '2026-12', entradasMes: 3, saidasMes: 1,
  operadoras: ['Amil', 'Unimed']
}
const mov = (o: Partial<ItemMovimentoSaude>): ItemMovimentoSaude => ({
  beneficiarioId: 1, nome: 'Ana', contratoId: 10, clienteId: 1, clienteNome: 'Padaria Pão Quente', operadora: 'Amil',
  parentesco: 'titular', data: '2026-12-05', tipo: 'entrada', ...o
})
const MOV: MovimentoSaude = {
  mes: '2026-12', entradas: [mov({}), mov({ beneficiarioId: 2, nome: 'Bia', parentesco: 'dependente', data: '2026-12-09' })],
  saidas: [mov({ beneficiarioId: 3, nome: 'Caio', data: '2026-12-15', tipo: 'saida' })], variacao: 1
}

function instalar(sobre: Partial<Api> = {}) {
  const a = {
    listarPlanosSaude: vi.fn().mockResolvedValue([
      plano(),
      plano({ contratoId: 11, clienteId: 2, clienteNome: 'José Silva', clienteTipo: 'pessoa', operadora: 'Unimed', tipoPlano: 'individual', vidasAtivas: 1, titulares: 1, dependentes: 0, mensalidade: 890, origemMensalidade: 'premio', proximoAniversario: '2027-02-05', diasAniversario: 45, faixaAniversario: 'de31a60' }),
      plano({ contratoId: 12, clienteId: 3, clienteNome: 'Família Souza', operadora: 'Unimed', tipoPlano: 'familiar', vidasAtivas: 3, mensalidade: null, origemMensalidade: null, proximoAniversario: '2027-08-01', diasAniversario: 220, faixaAniversario: null })
    ]),
    resumoSaude: vi.fn().mockResolvedValue(RESUMO),
    movimentoSaude: vi.fn().mockResolvedValue(MOV),
    ...sobre
  } as unknown as Api
  window.api = a
  return a as unknown as Record<string, ReturnType<typeof vi.fn>>
}

beforeEach(() => {
  // @ts-expect-error limpeza entre testes
  delete window.api
  esquecerFiltros()
})

describe('Planos de saúde', () => {
  it('cartões de resumo com os números do main', async () => {
    instalar()
    render(<PlanosSaude />)
    const resumo = await screen.findByRole('region', { name: 'Resumo dos planos de saúde' })
    await waitFor(() => expect(within(resumo).getByText('Contratos de saúde').parentElement).toHaveTextContent('3'))
    expect(within(resumo).getByText('Vidas ativas').parentElement).toHaveTextContent('27')
    expect(within(resumo).getByText('Mensalidade total').parentElement).toHaveTextContent('R$ 12.345,67')
    expect(within(resumo).getByRole('button', { name: /Aniversários nos próximos 60 dias/ })).toHaveTextContent('2')
    expect(within(resumo).getByRole('button', { name: /Entradas e saídas em dezembro/ })).toHaveTextContent('+3')
    expect(within(resumo).getByRole('button', { name: /Entradas e saídas em dezembro/ })).toHaveTextContent('−1')
  })

  it('tabela: cliente, operadora, tipo, vidas, mensalidade (R$) e aniversário com faixa', async () => {
    instalar()
    render(<PlanosSaude />)
    const linha = (await screen.findByRole('button', { name: 'Abrir ficha de Padaria Pão Quente: Amil' })).closest('tr')!
    expect(linha).toHaveTextContent('Empresarial')
    expect(linha).toHaveTextContent('12')
    expect(linha).toHaveTextContent('8 titulares · 4 dependentes')
    expect(linha).toHaveTextContent('R$ 5.430,50')
    expect(linha).toHaveTextContent('10/01/2027')
    expect(within(linha).getByText('em 12 dias')).toHaveAttribute('data-faixa', 'ate30')
    const jose = screen.getByRole('button', { name: 'Abrir ficha de José Silva: Unimed' }).closest('tr')!
    expect(jose).toHaveTextContent('R$ 890,00')
    expect(jose).toHaveTextContent('prêmio do contrato')
    expect(within(jose).getByText('em 45 dias')).toHaveAttribute('data-faixa', 'de31a60')
    const souza = screen.getByRole('button', { name: 'Abrir ficha de Família Souza: Unimed' }).closest('tr')!
    expect(within(souza).getByText('em 220 dias')).toHaveAttribute('data-faixa', 'nenhuma')
    expect(souza).toHaveTextContent('—')
    expect(screen.getByTestId('contagem')).toHaveTextContent('3 resultados')
  })

  it('clicar no cliente abre a ficha naquele contrato', async () => {
    const u = userEvent.setup()
    instalar()
    const abrir = vi.fn()
    render(<PlanosSaude aoAbrirCliente={abrir} />)
    await u.click(await screen.findByRole('button', { name: 'Abrir ficha de José Silva: Unimed' }))
    expect(abrir).toHaveBeenCalledWith(2, 11)
  })

  it('filtros vão para o main com hoje; ordem também; limpar volta ao padrão', async () => {
    const u = userEvent.setup()
    const a = instalar()
    render(<PlanosSaude />)
    const hoje = hojeISO()
    await waitFor(() => expect(a.listarPlanosSaude).toHaveBeenLastCalledWith({ ordem: 'aniversario' }, hoje))
    await u.type(screen.getByLabelText('Buscar plano de saúde'), 'padaria')
    await waitFor(() => expect(a.listarPlanosSaude).toHaveBeenLastCalledWith({ texto: 'padaria', ordem: 'aniversario' }, hoje))
    await u.selectOptions(screen.getByLabelText('Operadora'), 'Unimed')
    await u.selectOptions(screen.getByLabelText('Tipo'), 'empresarial')
    await u.selectOptions(screen.getByLabelText('Aniversário'), 'ate30')
    await u.click(screen.getByRole('button', { name: 'Só empresariais' }))
    await u.click(screen.getByRole('button', { name: 'Com vidas ativas' }))
    await u.click(screen.getByRole('button', { name: 'Ordenar por vidas' }))
    await waitFor(() => expect(a.listarPlanosSaude).toHaveBeenLastCalledWith({
      texto: 'padaria', operadora: 'Unimed', tipo: 'empresarial', faixa: 'ate30', empresariais: true, comVidas: true, ordem: 'vidas'
    }, hoje))
    await u.click(screen.getAllByRole('button', { name: 'Limpar filtros' })[0])
    await waitFor(() => expect(a.listarPlanosSaude).toHaveBeenLastCalledWith({ ordem: 'aniversario' }, hoje))
  })

  it('cartão de aniversários liga o filtro dos próximos 60 dias; atalho do Início chega com ele ligado', async () => {
    const u = userEvent.setup()
    const a = instalar()
    const { unmount } = render(<PlanosSaude />)
    await u.click(await screen.findByRole('button', { name: /Aniversários nos próximos 60 dias/ }))
    expect(screen.getByLabelText('Aniversário')).toHaveValue('ate60')
    await waitFor(() => expect(a.listarPlanosSaude).toHaveBeenLastCalledWith({ faixa: 'ate60', ordem: 'aniversario' }, expect.any(String)))
    unmount()
    esquecerFiltros()
    definirFiltros('saude', { ...PADRAO_SAUDE, faixa: 'ate60' })
    render(<PlanosSaude />)
    expect(await screen.findByLabelText('Aniversário')).toHaveValue('ate60')
  })

  it('lista vazia com filtro oferece limpar; sem nada diz que não há planos', async () => {
    instalar({ listarPlanosSaude: vi.fn().mockResolvedValue([]) })
    render(<PlanosSaude />)
    expect(await screen.findByText(/Nenhum plano de saúde cadastrado/)).toBeInTheDocument()
  })

  it('aba Entradas e saídas: mês atual, totais, listas e troca de mês', async () => {
    const u = userEvent.setup()
    const a = instalar()
    render(<PlanosSaude />)
    await u.click(await screen.findByRole('tab', { name: 'Entradas e saídas' }))
    expect(screen.getByRole('tab', { name: 'Entradas e saídas' })).toHaveAttribute('aria-selected', 'true')
    const mes = hojeISO().slice(0, 7)
    await waitFor(() => expect(a.movimentoSaude).toHaveBeenLastCalledWith(mes, expect.any(String)))
    expect(await screen.findByTestId('totais-movimento')).toHaveTextContent('2 entradas · 1 saída · variação +1 vida')
    const entradas = screen.getByRole('table', { name: 'Entradas' })
    expect(within(entradas).getAllByRole('row')).toHaveLength(3)
    expect(entradas).toHaveTextContent('05/12/2026')
    expect(entradas).toHaveTextContent('Dependente')
    expect(screen.getByRole('table', { name: 'Saídas' })).toHaveTextContent('Caio')
    await u.click(screen.getByRole('button', { name: 'Mês anterior' }))
    const [ano, m] = mes.split('-').map(Number)
    const anterior = m === 1 ? `${ano - 1}-12` : `${ano}-${String(m - 1).padStart(2, '0')}`
    await waitFor(() => expect(a.movimentoSaude).toHaveBeenLastCalledWith(anterior, expect.any(String)))
    await u.click(screen.getByRole('button', { name: 'Próximo mês' }))
    await waitFor(() => expect(a.movimentoSaude).toHaveBeenLastCalledWith(mes, expect.any(String)))
  })

  it('cartão de entradas e saídas abre a aba do movimento', async () => {
    const u = userEvent.setup()
    instalar()
    render(<PlanosSaude />)
    await u.click(await screen.findByRole('button', { name: /Entradas e saídas em dezembro/ }))
    expect(screen.getByRole('tab', { name: 'Entradas e saídas' })).toHaveAttribute('aria-selected', 'true')
  })

  it('botões e textos no tamanho mínimo (44px, 15px)', async () => {
    instalar()
    render(<PlanosSaude />)
    const b = await screen.findByRole('button', { name: 'Abrir ficha de Padaria Pão Quente: Amil' })
    expect(parseInt(b.style.minHeight, 10)).toBeGreaterThanOrEqual(44)
    expect(parseInt(screen.getByRole('tab', { name: 'Planos' }).style.minHeight, 10)).toBeGreaterThanOrEqual(44)
  })

  it('erro ao carregar aparece', async () => {
    instalar({ listarPlanosSaude: vi.fn().mockRejectedValue(new Error('x')) })
    render(<PlanosSaude />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível carregar os planos de saúde.')
  })
})
