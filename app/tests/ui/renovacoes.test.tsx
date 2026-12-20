import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Inicio } from '@/renderer/telas/Inicio'
import { Renovacoes } from '@/renderer/telas/Renovacoes'
import type { Api } from '@/shared/api'
import type { ContagemInicio, ItemRenovacao } from '@/shared/tipos'

const item = (o: Partial<ItemRenovacao>): ItemRenovacao => ({
  contratoId: 1, clienteId: 10, clienteNome: 'Ana', produto: 'automovel', seguradora: 'Porto',
  fim: '2027-01-09', situacao: 'sem_contato', ...o
})

function instalar(itens: ItemRenovacao[], sobre: Record<string, unknown> = {}) {
  const a = {
    listarRenovaveis: vi.fn().mockResolvedValue(itens),
    marcarRenovacao: vi.fn().mockResolvedValue(undefined),
    renovar: vi.fn().mockResolvedValue({}),
    contarInicio: vi.fn().mockResolvedValue({ ate30: 0, de31a60: 0, vencidos: 0, cotacoesParaRetornar: 0 }),
    ...sobre
  } as Record<string, ReturnType<typeof vi.fn>>
  window.api = a as unknown as Api
  return a
}

beforeEach(() => {
  // @ts-expect-error limpeza entre testes
  delete window.api
})
afterEach(() => vi.useRealTimers())

const nomes = () => screen.getAllByRole('listitem').map((li) => within(li).getByTestId('cliente').textContent)

describe('Renovacoes', () => {
  const tres = [
    item({ contratoId: 1, clienteNome: 'Carlos', fim: '2027-01-05', situacao: 'em_negociacao' }),
    item({ contratoId: 2, clienteNome: 'Ana', fim: '2027-01-20', situacao: 'sem_contato' }),
    item({ contratoId: 3, clienteNome: 'Bia', fim: '2026-12-10', situacao: 'aguardando_cliente', produto: 'celular' }),
    item({ contratoId: 4, clienteNome: 'Davi', fim: '2027-01-01', situacao: 'renovado' }),
    item({ contratoId: 5, clienteNome: 'Eva', fim: '2027-01-02', situacao: 'nao_renovou' })
  ]

  it('padrão ordena por urgência e recolhe os concluídos em "Ver concluídos (n)"', async () => {
    instalar(tres)
    render(<Renovacoes />)
    await screen.findByText('Carlos')
    expect(nomes()).toEqual(['Ana', 'Bia', 'Carlos'])
    expect(screen.queryByText('Davi')).not.toBeInTheDocument()
    const u = userEvent.setup()
    await u.click(screen.getByRole('button', { name: 'Ver concluídos (2)' }))
    expect(nomes()).toEqual(['Ana', 'Bia', 'Carlos', 'Davi', 'Eva'])
    await u.click(screen.getByRole('button', { name: 'Ocultar concluídos' }))
    expect(screen.queryByText('Davi')).not.toBeInTheDocument()
  })

  it('filtra por situação e por produto, e ordena por nome ou vencimento', async () => {
    instalar(tres)
    render(<Renovacoes />)
    await screen.findByText('Carlos')
    const u = userEvent.setup()
    await u.click(screen.getByRole('button', { name: 'Ordenar por vencimento' }))
    expect(nomes()).toEqual(['Bia', 'Carlos', 'Ana'])
    await u.click(screen.getByRole('button', { name: 'Ordenar por nome' }))
    expect(nomes()).toEqual(['Ana', 'Bia', 'Carlos'])
    await u.click(screen.getByRole('button', { name: 'Filtrar situação: Em negociação' }))
    expect(nomes()).toEqual(['Carlos'])
    await u.click(screen.getByRole('button', { name: 'Filtrar situação: Todas' }))
    await u.click(screen.getByRole('button', { name: 'Filtrar produto: Celular' }))
    expect(nomes()).toEqual(['Bia'])
    await u.click(screen.getByRole('button', { name: 'Filtrar situação: Em negociação' }))
    expect(screen.getByText('Nenhuma renovação com esses filtros.')).toBeInTheDocument()
  })

  it('faixa inicial vinda do Início pré-seleciona o filtro', async () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 20, 10, 0, 0), toFake: ['Date'] }) // só o relógio; timers reais
    instalar(tres)
    const { unmount } = render(<Renovacoes faixaInicial="vencido" />)
    await screen.findByText('Bia')
    expect(nomes()).toEqual(['Bia'])
    unmount()
    render(<Renovacoes faixaInicial="de31a60" />)
    await screen.findByText('Ana')
    expect(nomes()).toEqual(['Ana'])
  })

  it('mostra os dias: hoje (0) não é vencido, ontem é vencido, e 29/02 conta certo', async () => {
    vi.useFakeTimers({ now: new Date(2028, 1, 29, 10, 0, 0) })
    instalar([
      item({ contratoId: 1, clienteNome: 'Hoje', fim: '2028-02-29' }),
      item({ contratoId: 2, clienteNome: 'Ontem', fim: '2028-02-28' }),
      item({ contratoId: 3, clienteNome: 'Amanha', fim: '2028-03-01' })
    ])
    render(<Renovacoes />)
    await act(async () => { await vi.advanceTimersByTimeAsync(0) })
    const li = (n: string) => screen.getByText(n).closest('li')!
    expect(within(li('Hoje')).getByText(/vence hoje/)).toBeInTheDocument()
    expect(within(li('Hoje')).queryByText(/vencido/)).not.toBeInTheDocument()
    expect(within(li('Ontem')).getByText(/vencido há 1 dia/)).toBeInTheDocument()
    expect(within(li('Amanha')).getByText(/em 1 dia/)).toBeInTheDocument()
    expect(within(li('Hoje')).getByText(/29\/02\/2028/)).toBeInTheDocument()
    expect(nomes()).toEqual(['Ontem', 'Hoje', 'Amanha'])
  })

  it('o nome do cliente abre a ficha', async () => {
    instalar(tres)
    const abrir = vi.fn()
    render(<Renovacoes aoAbrirCliente={abrir} />)
    await userEvent.click(await screen.findByRole('button', { name: 'Abrir ficha de Ana' }))
    expect(abrir).toHaveBeenCalledWith(10)
  })

  it('ao marcar, o item fica destacado por 1,8 s antes de mudar de lugar', async () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 20, 10, 0, 0) })
    const a = instalar([
      item({ contratoId: 1, clienteNome: 'Ana', fim: '2027-01-05' }),
      item({ contratoId: 2, clienteNome: 'Bia', fim: '2027-01-10' })
    ])
    render(<Renovacoes />)
    await act(async () => { await vi.advanceTimersByTimeAsync(0) })
    expect(nomes()).toEqual(['Ana', 'Bia'])
    const linhaAna = () => screen.getByText('Ana').closest('li')!
    await act(async () => {
      fireEvent.click(within(linhaAna()).getByRole('button', { name: 'Em negociação' }))
    })
    expect(a.marcarRenovacao).toHaveBeenCalledWith(1, 'em_negociacao')
    expect(linhaAna()).toHaveAttribute('data-destacado', 'true')
    expect(within(linhaAna()).getByRole('button', { name: 'Em negociação' })).toHaveAttribute('aria-pressed', 'true')
    expect(nomes()).toEqual(['Ana', 'Bia'])
    await act(async () => { await vi.advanceTimersByTimeAsync(1799) })
    expect(nomes()).toEqual(['Ana', 'Bia'])
    expect(linhaAna()).toHaveAttribute('data-destacado', 'true')
    await act(async () => { await vi.advanceTimersByTimeAsync(1) })
    expect(nomes()).toEqual(['Bia', 'Ana'])
    expect(linhaAna()).not.toHaveAttribute('data-destacado')
  })

  it('"Não renovou" só marca: sem formulário de nova vigência', async () => {
    const a = instalar([item({ contratoId: 1 })])
    render(<Renovacoes />)
    const u = userEvent.setup()
    await u.click(await screen.findByRole('button', { name: 'Não renovou' }))
    expect(a.marcarRenovacao).toHaveBeenCalledWith(1, 'nao_renovou')
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(a.renovar).not.toHaveBeenCalled()
  })

  it('"Renovado" abre a nova vigência com início = fim anterior e fim = +1 ano (29/02 → 28/02)', async () => {
    const a = instalar([item({ contratoId: 7, fim: '2028-02-29', seguradora: 'Porto' })])
    render(<Renovacoes />)
    const u = userEvent.setup()
    await u.click(await screen.findByRole('button', { name: 'Renovado' }))
    expect(a.marcarRenovacao).not.toHaveBeenCalled() // só o formulário: renovar() marca junto com a nova vigência
    const dlg = await screen.findByRole('alertdialog')
    expect(within(dlg).getByLabelText('Início da nova vigência')).toHaveValue('2028-02-29')
    expect(within(dlg).getByLabelText('Fim da nova vigência')).toHaveValue('2029-02-28')
    expect(within(dlg).getByLabelText('Seguradora')).toHaveValue('Porto')
    await u.type(within(dlg).getByLabelText('Prêmio (R$)'), '1.234,50')
    a.listarRenovaveis.mockResolvedValue([])
    await u.click(within(dlg).getByRole('button', { name: 'Salvar nova vigência' }))
    expect(a.renovar).toHaveBeenCalledWith(7, { inicio: '2028-02-29', fim: '2029-02-28', premio: 1234.5, seguradora: 'Porto' })
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    expect(await screen.findByText('Nenhuma renovação com esses filtros.')).toBeInTheDocument()
  })

  it('erro ao salvar a vigência aparece na caixa e ela continua aberta', async () => {
    const a = instalar([item({ contratoId: 7, fim: '2027-01-09' })], {
      renovar: vi.fn().mockRejectedValue(new Error("Error invoking remote method 'api:renovar': ValidacaoContrato: A nova vigência precisa terminar depois da anterior."))
    })
    render(<Renovacoes />)
    const u = userEvent.setup()
    await u.click(await screen.findByRole('button', { name: 'Renovado' }))
    const dlg = await screen.findByRole('alertdialog')
    await u.click(within(dlg).getByRole('button', { name: 'Salvar nova vigência' }))
    expect(await within(dlg).findByRole('alert')).toHaveTextContent('A nova vigência precisa terminar depois da anterior.')
    expect(screen.getByRole('alertdialog')).toBeInTheDocument()
    expect(a.renovar).toHaveBeenCalledTimes(1)
  })

  it('cancelar a nova vigência não muda nada: o contrato continua na lista com a situação antiga', async () => {
    const a = instalar([item({ contratoId: 7, clienteNome: 'Ana', fim: '2027-01-09', situacao: 'em_negociacao' })])
    render(<Renovacoes />)
    const u = userEvent.setup()
    await u.click(await screen.findByRole('button', { name: 'Renovado' }))
    const dlg = await screen.findByRole('alertdialog')
    await u.click(within(dlg).getByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(a.renovar).not.toHaveBeenCalled()
    expect(a.marcarRenovacao).not.toHaveBeenCalled()
    await new Promise((r) => setTimeout(r, 1900)) // passa o tempo do destaque: nada some
    expect(nomes()).toEqual(['Ana'])
    const li = screen.getByText('Ana').closest('li')!
    expect(within(li).getByRole('button', { name: 'Renovado' })).toHaveAttribute('aria-pressed', 'false')
    expect(within(li).getByRole('button', { name: 'Em negociação' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByRole('button', { name: /Ver concluídos/ })).not.toBeInTheDocument()
  })

  it('"renovado" antigo sem nova vigência (dados de antes) continua em concluídos com o botão Nova vigência', async () => {
    instalar([item({ contratoId: 7, clienteNome: 'Ana', fim: '2027-01-09', situacao: 'renovado' })])
    render(<Renovacoes />)
    const u = userEvent.setup()
    await u.click(await screen.findByRole('button', { name: 'Ver concluídos (1)' }))
    const li = screen.getByText('Ana').closest('li')!
    await u.click(within(li).getByRole('button', { name: 'Nova vigência' }))
    expect(await screen.findByRole('alertdialog')).toBeInTheDocument()
    expect(screen.getByLabelText('Início da nova vigência')).toHaveValue('2027-01-09')
  })

  it('erro ao marcar mostra aviso e não muda a situação', async () => {
    instalar([item({ contratoId: 1 })], { marcarRenovacao: vi.fn().mockRejectedValue(new Error('x')) })
    render(<Renovacoes />)
    const u = userEvent.setup()
    await u.click(await screen.findByRole('button', { name: 'Em negociação' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível marcar a renovação.')
    expect(screen.getByRole('button', { name: 'Em negociação' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('com o programa aberto na virada da meia-noite, recalcula os dias e consulta com a nova data', async () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 20, 23, 59, 50) })
    const a = instalar([item({ contratoId: 1, clienteNome: 'Ana', fim: '2026-12-20' })])
    render(<Renovacoes />)
    await act(async () => { await vi.advanceTimersByTimeAsync(0) })
    expect(a.listarRenovaveis).toHaveBeenLastCalledWith('2026-12-20')
    expect(screen.getByText(/vence hoje/)).toBeInTheDocument()
    await act(async () => { await vi.advanceTimersByTimeAsync(11_000) })
    expect(a.listarRenovaveis).toHaveBeenLastCalledWith('2026-12-21')
    expect(screen.getByText(/vencido há 1 dia/)).toBeInTheDocument()
    expect(screen.queryByText(/vence hoje/)).not.toBeInTheDocument()
  })
})

describe('Renovacoes: marcações em sequência, desmontagem e alvos de toque', () => {
  it('marcar a linha B com a espera de A pendente solta A na hora (só uma linha fica segura por vez)', async () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 20, 10, 0, 0) })
    instalar([
      item({ contratoId: 1, clienteNome: 'Ana', fim: '2027-01-05' }),
      item({ contratoId: 2, clienteNome: 'Bia', fim: '2027-01-10' }),
      item({ contratoId: 3, clienteNome: 'Caio', fim: '2027-01-15' })
    ])
    render(<Renovacoes />)
    await act(async () => { await vi.advanceTimersByTimeAsync(0) })
    const linha = (n: string) => screen.getByText(n).closest('li')!
    await act(async () => { fireEvent.click(within(linha('Ana')).getByRole('button', { name: 'Em negociação' })) })
    expect(nomes()).toEqual(['Ana', 'Bia', 'Caio'])
    await act(async () => { await vi.advanceTimersByTimeAsync(500) })
    await act(async () => { fireEvent.click(within(linha('Bia')).getByRole('button', { name: 'Aguardando cliente' })) })
    // A reordena já (negociação vem depois de aguardando/sem contato); B segue destacada na posição antiga
    expect(linha('Ana')).not.toHaveAttribute('data-destacado')
    expect(linha('Bia')).toHaveAttribute('data-destacado', 'true')
    expect(nomes()).toEqual(['Bia', 'Caio', 'Ana'])
    await act(async () => { await vi.advanceTimersByTimeAsync(1800) })
    expect(linha('Bia')).not.toHaveAttribute('data-destacado')
    expect(nomes()).toEqual(['Caio', 'Bia', 'Ana'])
  })

  it('desmontar com o destaque pendente não deixa timers nem avisos', async () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 20, 10, 0, 0) })
    const erros = vi.spyOn(console, 'error').mockImplementation(() => {})
    instalar([item({ contratoId: 1, clienteNome: 'Ana' })])
    const { unmount } = render(<Renovacoes />)
    await act(async () => { await vi.advanceTimersByTimeAsync(0) })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Em negociação' })) })
    unmount()
    expect(vi.getTimerCount()).toBe(0)
    await act(async () => { await vi.advanceTimersByTimeAsync(3000) })
    expect(erros).not.toHaveBeenCalled()
    erros.mockRestore()
  })

  it('botões de situação, filtros, nome do cliente e "Ver concluídos" têm 44 px ou mais e texto de 15 px ou mais', async () => {
    instalar([
      item({ contratoId: 1, clienteNome: 'Ana' }),
      item({ contratoId: 2, clienteNome: 'Davi', situacao: 'renovado' })
    ])
    render(<Renovacoes aoAbrirCliente={vi.fn()} />)
    await screen.findByText('Ana')
    const ok = (el: HTMLElement) => {
      expect(parseInt(el.style.minHeight, 10), el.textContent ?? '').toBeGreaterThanOrEqual(44)
      expect(parseInt(el.style.fontSize, 10), el.textContent ?? '').toBeGreaterThanOrEqual(15)
    }
    const li = screen.getByText('Ana').closest('li')!
    within(li).getAllByRole('button').forEach(ok)
    screen.getAllByRole('button', { name: /^(Filtrar|Ordenar)/ }).forEach(ok)
    ok(screen.getByRole('button', { name: 'Ver concluídos (1)' }))
  })
})

describe('Inicio', () => {
  const cont = (o: Partial<ContagemInicio> = {}): ContagemInicio =>
    ({ ate30: 4, de31a60: 7, vencidos: 2, cotacoesParaRetornar: 5, ...o })

  it('mostra os cartões: até 30 dias, 31 a 60, cotações para retornar e vencidos em destaque', async () => {
    const a = instalar([], { contarInicio: vi.fn().mockResolvedValue(cont()) })
    render(<Inicio aoAbrirRenovacoes={vi.fn()} aoAbrirCotacoes={vi.fn()} />)
    const c30 = await screen.findByRole('button', { name: /Vencem em até 30 dias/ })
    expect(c30).toHaveTextContent('4')
    expect(screen.getByRole('button', { name: /Vencem de 31 a 60 dias/ })).toHaveTextContent('7')
    expect(screen.getByRole('button', { name: /Cotações para retornar/ })).toHaveTextContent('5')
    expect(screen.getByRole('button', { name: '2 vencidos' })).toBeInTheDocument()
    expect(a.contarInicio).toHaveBeenCalledWith(expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/))
  })

  it('o destaque de vencidos tem alvo de toque de 44 px e texto de 15 px', async () => {
    instalar([], { contarInicio: vi.fn().mockResolvedValue(cont()) })
    render(<Inicio aoAbrirRenovacoes={vi.fn()} aoAbrirCotacoes={vi.fn()} />)
    const b = await screen.findByRole('button', { name: '2 vencidos' })
    expect(parseInt(b.style.minHeight, 10)).toBeGreaterThanOrEqual(44)
    expect(parseInt(b.style.fontSize, 10)).toBeGreaterThanOrEqual(15)
  })

  it('sem vencidos não mostra o destaque; com 1 usa o singular', async () => {
    instalar([], { contarInicio: vi.fn().mockResolvedValue(cont({ vencidos: 0 })) })
    const { unmount } = render(<Inicio aoAbrirRenovacoes={vi.fn()} aoAbrirCotacoes={vi.fn()} />)
    await screen.findByRole('button', { name: /Vencem em até 30 dias/ })
    expect(screen.queryByText(/vencido/)).not.toBeInTheDocument()
    unmount()
    instalar([], { contarInicio: vi.fn().mockResolvedValue(cont({ vencidos: 1 })) })
    render(<Inicio aoAbrirRenovacoes={vi.fn()} aoAbrirCotacoes={vi.fn()} />)
    expect(await screen.findByRole('button', { name: '1 vencido' })).toBeInTheDocument()
  })

  it('clicar nos cartões navega com o filtro certo', async () => {
    instalar([], { contarInicio: vi.fn().mockResolvedValue(cont()) })
    const reno = vi.fn()
    const cot = vi.fn()
    render(<Inicio aoAbrirRenovacoes={reno} aoAbrirCotacoes={cot} />)
    const u = userEvent.setup()
    await u.click(await screen.findByRole('button', { name: /Vencem em até 30 dias/ }))
    expect(reno).toHaveBeenLastCalledWith('ate30')
    await u.click(screen.getByRole('button', { name: /Vencem de 31 a 60 dias/ }))
    expect(reno).toHaveBeenLastCalledWith('de31a60')
    await u.click(screen.getByRole('button', { name: '2 vencidos' }))
    expect(reno).toHaveBeenLastCalledWith('vencido')
    await u.click(screen.getByRole('button', { name: /Cotações para retornar/ }))
    expect(cot).toHaveBeenCalled()
  })

  it('recalcula quando passa da meia-noite com o programa aberto', async () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 20, 23, 59, 55) })
    const a = instalar([], { contarInicio: vi.fn().mockResolvedValue(cont()) })
    render(<Inicio aoAbrirRenovacoes={vi.fn()} aoAbrirCotacoes={vi.fn()} />)
    await act(async () => { await vi.advanceTimersByTimeAsync(0) })
    expect(a.contarInicio).toHaveBeenLastCalledWith('2026-12-20')
    await act(async () => { await vi.advanceTimersByTimeAsync(6_000) })
    expect(a.contarInicio).toHaveBeenLastCalledWith('2026-12-21')
  })

  it('mostra aviso se não conseguir carregar', async () => {
    instalar([], { contarInicio: vi.fn().mockRejectedValue(new Error('x')) })
    render(<Inicio aoAbrirRenovacoes={vi.fn()} aoAbrirCotacoes={vi.fn()} />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível carregar o resumo.')
  })
})
