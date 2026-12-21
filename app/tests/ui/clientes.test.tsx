import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from '@/renderer/App'
import { Confirmar } from '@/renderer/componentes/Confirmar'
import { Clientes } from '@/renderer/telas/Clientes'
import { Lixeira } from '@/renderer/telas/Lixeira'
import type { Api } from '@/shared/api'
import { hojeISO } from '@/shared/data'
import type { Cliente, ResumoCliente } from '@/shared/tipos'

const joao: ResumoCliente = {
  id: 1, nome: 'João Silva', tipo: 'pessoa', documento: '123.456.789-09', telefone: '11 98888-7777',
  proximoVencimento: '2027-01-10', faixa: 'ate30', semContato: false
}
const acme: ResumoCliente = {
  id: 2, nome: 'ACME Ltda', tipo: 'empresa', documento: null, telefone: null,
  proximoVencimento: null, faixa: null, semContato: true
}
const clienteJoao: Cliente = {
  id: 1, nome: 'João Silva', tipo: 'pessoa', documento: '123.456.789-09', telefone: '11 98888-7777',
  email: null, observacao: 'Cliente antigo', criadoEm: '2026-01-01', apagadoEm: null
}

function instalar(sobre: Partial<Api> = {}) {
  const a = {
    listarClientes: vi.fn().mockResolvedValue([joao, acme]),
    obterCliente: vi.fn().mockResolvedValue(clienteJoao),
    criarCliente: vi.fn().mockResolvedValue({ ...clienteJoao, id: 9 }),
    atualizarCliente: vi.fn().mockResolvedValue(clienteJoao),
    buscarDuplicado: vi.fn().mockResolvedValue(null),
    moverParaLixeira: vi.fn().mockResolvedValue(undefined),
    listarLixeira: vi.fn().mockResolvedValue([]),
    restaurarCliente: vi.fn().mockResolvedValue(undefined),
    listarContratos: vi.fn().mockResolvedValue([]),
    listarDocumentos: vi.fn().mockResolvedValue([]),
    contarInicio: vi.fn().mockResolvedValue({ ate30: 0, de31a60: 0, vencidos: 0, cotacoesParaRetornar: 0 }),
    ...sobre
  } as unknown as Api
  window.api = a
  return a
}

beforeEach(() => {
  // @ts-expect-error limpeza entre testes
  delete window.api
})

describe('lista de clientes', () => {
  it('mostra os clientes e os chips filtram pela API', async () => {
    const u = userEvent.setup()
    const a = instalar()
    render(<Clientes />)
    expect(await screen.findByText('João Silva')).toBeInTheDocument()
    expect(screen.getByText('ACME Ltda')).toBeInTheDocument()
    expect(screen.getByText('10/01/2027')).toBeInTheDocument()
    expect(a.listarClientes).toHaveBeenLastCalledWith({}, hojeISO())

    await u.click(screen.getByRole('button', { name: 'Pessoa' }))
    await waitFor(() => expect(a.listarClientes).toHaveBeenLastCalledWith({ tipo: 'pessoa' }, hojeISO()))
    await u.click(screen.getByRole('button', { name: 'Empresa' }))
    await waitFor(() => expect(a.listarClientes).toHaveBeenLastCalledWith({ tipo: 'empresa' }, hojeISO()))
    await u.click(screen.getByRole('button', { name: 'Vence em 30 dias' }))
    await waitFor(() => expect(a.listarClientes).toHaveBeenLastCalledWith({ vence30: true }, hojeISO()))
    expect(screen.getByRole('button', { name: 'Vence em 30 dias' })).toHaveAttribute('aria-pressed', 'true')
    await u.click(screen.getByRole('button', { name: 'Todos' }))
    await waitFor(() => expect(a.listarClientes).toHaveBeenLastCalledWith({}, hojeISO()))
  })

  it('a busca envia o texto', async () => {
    const u = userEvent.setup()
    const a = instalar()
    render(<Clientes />)
    await screen.findByText('João Silva')
    await u.type(screen.getByLabelText('Buscar cliente'), 'joao')
    await waitFor(() => expect(a.listarClientes).toHaveBeenLastCalledWith({ texto: 'joao' }, hojeISO()))
  })

  it('lista vazia avisa', async () => {
    instalar({ listarClientes: vi.fn().mockResolvedValue([]) })
    render(<Clientes />)
    expect(await screen.findByText('Nenhum cliente encontrado.')).toBeInTheDocument()
  })
})

describe('cadastro', () => {
  async function abrirNovo() {
    const u = userEvent.setup()
    render(<Clientes />)
    await u.click(await screen.findByRole('button', { name: '+ Novo cliente' }))
    await screen.findByRole('heading', { name: 'Novo cliente' })
    return u
  }

  it('exige só o nome antes de chamar a API (contato é opcional)', async () => {
    const a = instalar()
    const u = await abrirNovo()
    await u.click(screen.getByRole('button', { name: 'Salvar' }))
    expect(await screen.findByText('Informe o nome.')).toBeInTheDocument()
    expect(screen.queryByText('Informe um telefone ou e-mail.')).not.toBeInTheDocument()
    expect(a.criarCliente).not.toHaveBeenCalled()
  })

  it('salva só com o nome, sem telefone nem e-mail', async () => {
    const a = instalar()
    const u = await abrirNovo()
    await u.type(screen.getByLabelText('Nome'), 'Maria')
    await u.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(a.criarCliente).toHaveBeenCalledWith(expect.objectContaining({ nome: 'Maria', telefone: '', email: '' })))
  })

  it('telefone preenchido pela metade continua sendo recusado', async () => {
    const a = instalar()
    const u = await abrirNovo()
    await u.type(screen.getByLabelText('Nome'), 'Maria')
    await u.type(screen.getByLabelText('Telefone'), '11 9777')
    await u.click(screen.getByRole('button', { name: 'Salvar' }))
    expect(await screen.findByText(/Telefone incompleto/)).toBeInTheDocument()
    expect(a.criarCliente).not.toHaveBeenCalled()
  })

  it('só nome e telefone salva', async () => {
    const a = instalar()
    const u = await abrirNovo()
    await u.type(screen.getByLabelText('Nome'), 'Maria')
    await u.type(screen.getByLabelText('Telefone'), '11 97777-6666')
    await u.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() =>
      expect(a.criarCliente).toHaveBeenCalledWith({
        tipo: 'pessoa', nome: 'Maria', documento: '', telefone: '+55 (11) 97777-6666', email: '', observacao: ''
      })
    )
  })

  it('documento repetido: avisa com o nome, mas deixa salvar', async () => {
    const a = instalar({ buscarDuplicado: vi.fn().mockResolvedValue(clienteJoao) })
    const u = await abrirNovo()
    await u.type(screen.getByLabelText('Nome'), 'Outro João')
    await u.type(screen.getByLabelText('Telefone'), '1198888 7777')
    await u.type(screen.getByLabelText('CPF'), '12345678909')
    await u.tab()
    expect(await screen.findByText('Já existe um cliente com este CPF/CNPJ: João Silva')).toBeInTheDocument()
    expect(a.buscarDuplicado).toHaveBeenCalledWith('123.456.789-09', undefined)
    await u.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(a.criarCliente).toHaveBeenCalledTimes(1))
  })

  it('sem sair do campo, o primeiro Salvar mostra o aviso e o segundo salva', async () => {
    const a = instalar({ buscarDuplicado: vi.fn().mockResolvedValue(clienteJoao) })
    const u = await abrirNovo()
    await u.type(screen.getByLabelText('Nome'), 'Outro')
    await u.type(screen.getByLabelText('Telefone'), '11988887777')
    await u.type(screen.getByLabelText('CPF'), '12345678909{Enter}')
    expect(await screen.findByText('Já existe um cliente com este CPF/CNPJ: João Silva')).toBeInTheDocument()
    expect(a.criarCliente).not.toHaveBeenCalled()
    await u.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(a.criarCliente).toHaveBeenCalledTimes(1))
  })
})

describe('selo "sem contato"', () => {
  it('aparece na lista só para quem não tem telefone nem e-mail', async () => {
    instalar()
    render(<Clientes />)
    await screen.findByText('ACME Ltda')
    expect(screen.getAllByText('sem contato')).toHaveLength(1)
    const linhaAcme = screen.getByText('ACME Ltda').closest('tr')!
    expect(within(linhaAcme).getByText('sem contato')).toBeInTheDocument()
    const linhaJoao = screen.getByText('João Silva').closest('tr')!
    expect(within(linhaJoao).queryByText('sem contato')).not.toBeInTheDocument()
  })

  it('aparece no cabeçalho da ficha do cliente sem telefone e sem e-mail', async () => {
    instalar({ obterCliente: vi.fn().mockResolvedValue({ ...clienteJoao, telefone: null, email: null }) })
    const u = userEvent.setup()
    render(<Clientes />)
    await u.click(await screen.findByRole('button', { name: 'João Silva' }))
    await screen.findByRole('heading', { name: 'João Silva' })
    expect(await screen.findByText('sem contato')).toBeInTheDocument()
  })

  it('não aparece na ficha de quem tem contato', async () => {
    instalar()
    const u = userEvent.setup()
    render(<Clientes />)
    await u.click(await screen.findByRole('button', { name: 'João Silva' }))
    await screen.findByRole('heading', { name: 'João Silva' })
    expect(screen.queryByText('sem contato')).not.toBeInTheDocument()
  })
})

describe('ficha', () => {
  async function abrirFicha(a = instalar()) {
    const u = userEvent.setup()
    render(<Clientes />)
    await u.click(await screen.findByRole('button', { name: /João Silva/ }))
    await screen.findByRole('heading', { name: 'João Silva' })
    return { u, a }
  }

  it('mostra os dados, edita e marca as seções futuras', async () => {
    const { u, a } = await abrirFicha()
    expect(a.obterCliente).toHaveBeenCalledWith(1)
    expect(screen.getByLabelText('Nome')).toHaveValue('João Silva')
    expect(screen.getByLabelText('Observação')).toHaveValue('Cliente antigo')
    expect(await screen.findByText('Nenhum contrato cadastrado.')).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: 'Anexar PDF' })).toBeInTheDocument()
    await u.clear(screen.getByLabelText('Nome'))
    await u.type(screen.getByLabelText('Nome'), 'João S.')
    await u.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() =>
      expect(a.atualizarCliente).toHaveBeenCalledWith(1, expect.objectContaining({ nome: 'João S.' }))
    )
    expect(a.buscarDuplicado).not.toHaveBeenCalled()
  })

  it('mover para a Lixeira pede confirmação; cancelar não chama a API', async () => {
    const { u, a } = await abrirFicha()
    await u.click(screen.getByRole('button', { name: 'Mover para a Lixeira' }))
    const caixa = await screen.findByRole('alertdialog')
    expect(within(caixa).getByText(/90 dias/)).toBeInTheDocument()
    await u.click(within(caixa).getByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(a.moverParaLixeira).not.toHaveBeenCalled()

    await u.click(screen.getByRole('button', { name: 'Mover para a Lixeira' }))
    await u.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Sim, mover para a Lixeira' }))
    await waitFor(() => expect(a.moverParaLixeira).toHaveBeenCalledWith(1))
    expect(await screen.findByLabelText('Buscar cliente')).toBeInTheDocument()
  })
})

describe('Confirmar', () => {
  it('só aparece aberto e chama os dois retornos', async () => {
    const u = userEvent.setup()
    const ok = vi.fn(), nao = vi.fn()
    const { rerender } = render(
      <Confirmar aberto={false} titulo="T" mensagem="M" rotuloConfirmar="Sim" aoConfirmar={ok} aoCancelar={nao} />
    )
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    rerender(<Confirmar aberto titulo="T" mensagem="M" rotuloConfirmar="Sim" aoConfirmar={ok} aoCancelar={nao} />)
    await u.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(nao).toHaveBeenCalled()
    await u.click(screen.getByRole('button', { name: 'Sim' }))
    expect(ok).toHaveBeenCalled()
  })
})

describe('Lixeira', () => {
  it('lista com dias restantes e restaura com um clique', async () => {
    const u = userEvent.setup()
    const itens = [{ id: 5, nome: 'Lia Souza', tipo: 'pessoa', apagadoEm: '2026-12-10', diasRestantes: 80 }]
    const a = instalar({
      listarLixeira: vi.fn().mockResolvedValueOnce(itens).mockResolvedValue([])
    })
    render(<Lixeira />)
    expect(await screen.findByText('Lia Souza')).toBeInTheDocument()
    expect(screen.getByText('10/12/2026')).toBeInTheDocument()
    expect(screen.getByText('80 dias')).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Restaurar Lia Souza' }))
    expect(a.restaurarCliente).toHaveBeenCalledWith(5)
    expect(await screen.findByText('A Lixeira está vazia.')).toBeInTheDocument()
  })
})

describe('shell', () => {
  it('Clientes e Lixeira aparecem no menu em vez de "Em construção"', async () => {
    const u = userEvent.setup()
    instalar({
      estadoInicial: vi.fn().mockResolvedValue('bloqueado'),
      entrar: vi.fn().mockResolvedValue({ ok: true })
    })
    render(<App />)
    await u.type(await screen.findByLabelText('Senha'), 'senha-12345')
    await u.click(screen.getByRole('button', { name: 'Entrar' }))
    await u.click(await screen.findByRole('button', { name: 'Clientes' }))
    expect(await screen.findByLabelText('Buscar cliente')).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Lixeira' }))
    expect(await screen.findByText('A Lixeira está vazia.')).toBeInTheDocument()
  })
})
