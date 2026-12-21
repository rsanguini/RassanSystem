import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Relatorios } from '@/renderer/telas/Relatorios'
import { Menu, ITENS_MENU } from '@/renderer/componentes/Menu'
import { hojeISO } from '@/shared/data'
import { somarMes } from '@/shared/relatorio'
import type { Api } from '@/shared/api'
import type { RelatorioMensal } from '@/shared/relatorio'

const mesAtual = hojeISO().slice(0, 7)
const REL: RelatorioMensal = {
  mes: mesAtual, nomeMes: 'dezembro de 2026', periodo: { inicio: `${mesAtual}-01`, fim: hojeISO(), parcial: true },
  totais: { cotacoesAbertas: 4, cotacoesFechadas: 2, cotacoesPerdidas: 1, contratosNovos: 3, renovacoes: 5, renovacoesEmAndamento: 0, naoRenovou: 0,
    cancelamentos: 1, pedidosCancelamento: 0, sinistrosAbertos: 1, sinistrosEncerrados: 0, pdfsAnexados: 9, saude: { entradas: 3, saidas: 1, vidasAtivas: 27 } },
  blocos: [
    { chave: 'seguro:1', tipo: 'seguro', clienteId: 1, clienteNome: 'Ana Lima', documento: '529.982.247-25', contato: '(11) 98888-7777', produto: 'automovel',
      produtoRotulo: 'Automóvel', detalhe: 'Placa ABC-1D23', seguradora: 'Porto', vigencia: { inicio: '2026-01-10', fim: '2027-01-10' }, premio: 1500,
      numeroApolice: '', situacao: 'Ativo', eventos: [{ data: '2026-12-03', tipo: 'sinistro_aberto', texto: 'Sinistro aberto: Colisão' }] },
    { chave: 'seguro:2', tipo: 'seguro', clienteId: 1, clienteNome: 'Ana Lima', documento: '529.982.247-25', contato: '', produto: 'celular',
      produtoRotulo: 'Celular', detalhe: '', seguradora: 'Azul', vigencia: null, premio: null, numeroApolice: '', situacao: 'Ativo', eventos: [{ data: '2026-12-04', tipo: 'pdf', texto: 'PDF anexado: a.pdf' }] }
  ],
  vazio: false
}
const LISTA = [{ nome: 'Relatorio_2026-11_2026-12-01-0900.pdf', mes: '2026-11', geradoEm: '2026-12-01T09:00' }]

function instalar(sobre: Partial<Api> = {}) {
  const a = {
    previaRelatorio: vi.fn().mockResolvedValue(REL),
    gerarRelatorioPdf: vi.fn().mockResolvedValue({ nome: 'Relatorio_X.pdf', mes: mesAtual, parcial: true }),
    listarRelatorios: vi.fn().mockResolvedValue(LISTA),
    abrirRelatorio: vi.fn().mockResolvedValue(undefined),
    abrirPastaRelatorios: vi.fn().mockResolvedValue(undefined),
    ...sobre
  }
  window.api = a as unknown as Api
  return a
}
beforeEach(() => { // @ts-expect-error limpeza
  delete window.api })

describe('tela Relatórios', () => {
  it('mostra a prévia: período parcial, resumo e um bloco por seguro (cliente com dois seguros aparece duas vezes)', async () => {
    const a = instalar()
    render(<Relatorios />)
    expect(await screen.findByText(/Período:/)).toBeInTheDocument()
    expect(a.previaRelatorio).toHaveBeenCalledWith(mesAtual, hojeISO())
    expect(screen.getByText('parcial')).toBeInTheDocument()
    const resumo = screen.getByRole('region', { name: 'Resumo do período' })
    expect(within(resumo).getByText('Vidas ativas no fim do período')).toBeInTheDocument()
    expect(screen.getAllByText('Ana Lima')).toHaveLength(2)
    expect(screen.getByText('03/12/2026')).toBeInTheDocument()
    expect(screen.getByText('Sinistro aberto: Colisão')).toBeInTheDocument()
    expect(screen.getByText(/Prêmio:/)).toBeInTheDocument()
  })
  it('mês anterior/próximo; próximo desligado no mês atual; mês atual volta', async () => {
    const a = instalar()
    const u = userEvent.setup()
    render(<Relatorios />)
    await screen.findByText(/Período:/)
    expect(screen.getByRole('button', { name: 'Próximo mês' })).toBeDisabled()
    await u.click(screen.getByRole('button', { name: 'Mês anterior' }))
    await waitFor(() => expect(a.previaRelatorio).toHaveBeenLastCalledWith(somarMes(mesAtual, -1), hojeISO()))
    expect(screen.getByRole('button', { name: 'Próximo mês' })).toBeEnabled()
    await u.click(screen.getByRole('button', { name: 'Mês atual' }))
    await waitFor(() => expect(a.previaRelatorio).toHaveBeenLastCalledWith(mesAtual, hojeISO()))
  })
  it('mês sem atividade mostra a mensagem amigável', async () => {
    instalar({ previaRelatorio: vi.fn().mockResolvedValue({ ...REL, blocos: [], vazio: true }) })
    render(<Relatorios />)
    expect(await screen.findByText('Nenhuma atividade registrada neste período.')).toBeInTheDocument()
  })
  it('gerar PDF: manda só mês e hoje, mostra faixa verde com o nome e abre PDF e pasta sem passar caminho', async () => {
    const a = instalar()
    const u = userEvent.setup()
    render(<Relatorios />)
    await screen.findByText(/Período:/)
    await u.click(screen.getByRole('button', { name: 'Gerar relatório em PDF' }))
    const faixa = await screen.findByRole('status')
    expect(a.gerarRelatorioPdf).toHaveBeenCalledWith(mesAtual, hojeISO())
    expect(faixa).toHaveTextContent('Relatorio_X.pdf')
    expect(faixa).toHaveStyle({ background: '#E6F4EA' })
    await u.click(within(faixa).getByRole('button', { name: 'Abrir PDF' }))
    expect(a.abrirRelatorio).toHaveBeenCalledWith('Relatorio_X.pdf')
    await u.click(within(faixa).getByRole('button', { name: 'Abrir pasta' }))
    expect(a.abrirPastaRelatorios).toHaveBeenCalledWith()
    expect((a.listarRelatorios as ReturnType<typeof vi.fn>).mock.calls.length).toBeGreaterThan(1) // lista atualizada
  })
  it('erro ao gerar aparece como alerta, sem faixa verde', async () => {
    instalar({ gerarRelatorioPdf: vi.fn().mockRejectedValue(new Error('Não foi possível gerar o PDF. Tente de novo.')) })
    const u = userEvent.setup()
    render(<Relatorios />)
    await screen.findByText(/Período:/)
    await u.click(screen.getByRole('button', { name: 'Gerar relatório em PDF' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível gerar o PDF.')
    expect(screen.queryByRole('status')).toBeNull()
  })
  it('lista os relatórios já gerados e abre pelo nome', async () => {
    const a = instalar()
    const u = userEvent.setup()
    render(<Relatorios />)
    await u.click(await screen.findByRole('button', { name: 'Abrir Relatorio_2026-11_2026-12-01-0900.pdf' }))
    expect(a.abrirRelatorio).toHaveBeenCalledWith('Relatorio_2026-11_2026-12-01-0900.pdf')
    expect(screen.getByText(/Novembro de 2026, gerado em 01\/12\/2026 às 09:00/)).toBeInTheDocument()
  })
  it('botões com pelo menos 44 px', async () => {
    instalar()
    render(<Relatorios />)
    await screen.findByText(/Período:/)
    for (const b of screen.getAllByRole('button')) expect(parseInt(b.style.minHeight, 10)).toBeGreaterThanOrEqual(44)
  })
  it('o menu tem o item Relatórios', () => {
    expect(ITENS_MENU.some((i) => i.id === 'relatorios' && i.rotulo === 'Relatórios')).toBe(true)
    const aoSelecionar = vi.fn()
    render(<Menu atual="inicio" aoSelecionar={aoSelecionar} />)
    screen.getByRole('button', { name: /Relatórios/ }).click()
    expect(aoSelecionar).toHaveBeenCalledWith('relatorios')
  })
})
