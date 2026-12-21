import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FormContrato } from '@/renderer/componentes/FormContrato'
import { Clientes } from '@/renderer/telas/Clientes'
import type { Api } from '@/shared/api'
import type { Cliente, ResumoCliente } from '@/shared/tipos'

const criado: Cliente = {
  id: 9, nome: 'Maria Souza', tipo: 'pessoa', documento: '123.456.789-09', telefone: '+55 (11) 91234-5678',
  email: null, observacao: null, criadoEm: '2026-12-20', apagadoEm: null
}
const legado: Cliente = {
  id: 3, nome: 'Importado', tipo: 'pessoa', documento: null, telefone: 'Não informado',
  email: null, observacao: null, criadoEm: '2026-01-01', apagadoEm: null
}
const resumo = (c: Cliente): ResumoCliente => ({
  id: c.id, nome: c.nome, tipo: c.tipo, documento: c.documento, telefone: c.telefone, semContato: false, proximoVencimento: null, faixa: null
})

function instalar(sobre: Partial<Api> = {}) {
  const a = {
    listarClientes: vi.fn().mockResolvedValue([resumo(legado)]),
    obterCliente: vi.fn().mockResolvedValue(legado),
    criarCliente: vi.fn().mockResolvedValue(criado),
    atualizarCliente: vi.fn().mockImplementation(async (_id: number, d: object) => ({ ...legado, ...d })),
    buscarDuplicado: vi.fn().mockResolvedValue(null),
    listarContratos: vi.fn().mockResolvedValue([]),
    listarDocumentos: vi.fn().mockResolvedValue([]),
    criarContrato: vi.fn().mockResolvedValue({}),
    ...sobre
  } as unknown as Api
  window.api = a
  return a
}

beforeEach(() => {
  // @ts-expect-error limpeza entre testes
  delete window.api
})

async function abrirNovo() {
  if (!window.api) instalar()
  const u = userEvent.setup()
  render(<Clientes />)
  await u.click(await screen.findByRole('button', { name: '+ Novo cliente' }))
  await screen.findByRole('heading', { name: 'Novo cliente' })
  return u
}

describe('máscaras no cadastro de cliente', () => {
  it('digitar só números formata telefone e CPF; colar com +55 também', async () => {
    const u = await abrirNovo()
    await u.type(screen.getByLabelText('Telefone'), '11912345678')
    expect(screen.getByLabelText('Telefone')).toHaveValue('+55 (11) 91234-5678')
    await u.clear(screen.getByLabelText('Telefone'))
    await u.click(screen.getByLabelText('Telefone'))
    await u.paste('+55 11 1234-5678')
    expect(screen.getByLabelText('Telefone')).toHaveValue('+55 (11) 1234-5678')
    await u.type(screen.getByLabelText('CPF'), '12345678909')
    expect(screen.getByLabelText('CPF')).toHaveValue('123.456.789-09')
  })

  it('o tipo manda: Empresa pede CNPJ e remonta a máscara', async () => {
    const u = await abrirNovo()
    await u.type(screen.getByLabelText('CPF'), '11222333000181')
    expect(screen.getByLabelText('CPF')).toHaveValue('112.223.330-00') // CPF corta em 11 dígitos
    await u.clear(screen.getByLabelText('CPF'))
    await u.selectOptions(screen.getByLabelText('Tipo'), 'empresa')
    await u.type(screen.getByLabelText('CNPJ'), '11222333000181')
    expect(screen.getByLabelText('CNPJ')).toHaveValue('11.222.333/0001-81')
  })

  it('incompleto: erro ao sair do campo, aria-invalid e aria-describedby', async () => {
    const u = await abrirNovo()
    await u.type(screen.getByLabelText('Telefone'), '1191234')
    await u.tab()
    const campo = screen.getByLabelText('Telefone')
    const erro = await screen.findByText('Telefone incompleto. Use DDD + número, ex.: (11) 91234-5678')
    expect(campo).toHaveAttribute('aria-invalid', 'true')
    expect(campo.getAttribute('aria-describedby')).toBe(erro.id)
    await u.type(screen.getByLabelText('CPF'), '1234567')
    await u.tab()
    expect(await screen.findByText('CPF incompleto')).toBeInTheDocument()
    await u.clear(screen.getByLabelText('CPF'))
    await u.type(screen.getByLabelText('CPF'), '11111111111')
    await u.tab()
    expect(await screen.findByText('CPF inválido')).toBeInTheDocument()
  })

  it('salvar com campo incompleto não chama a API, mostra o resumo e foca o primeiro campo inválido', async () => {
    const a = instalar()
    const u = await abrirNovo()
    await u.type(screen.getByLabelText('Nome'), 'Maria Souza')
    await u.type(screen.getByLabelText('Telefone'), '119123')
    await u.type(screen.getByLabelText('CPF'), '123')
    await u.type(screen.getByLabelText('E-mail'), 'maria@')
    await u.click(screen.getByRole('button', { name: 'Salvar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Faltam ajustes: CPF, Telefone, E-mail.')
    expect(screen.getByLabelText('CPF')).toHaveFocus()
    expect(screen.getByLabelText('E-mail')).toHaveAttribute('aria-invalid', 'true')
    expect(a.criarCliente).not.toHaveBeenCalled()
  })

  it('campo vazio opcional não bloqueia; válido salva', async () => {
    const a = instalar()
    const u = await abrirNovo()
    await u.type(screen.getByLabelText('Nome'), 'Maria Souza')
    await u.type(screen.getByLabelText('Telefone'), '11912345678')
    await u.type(screen.getByLabelText('CPF'), '12345678909')
    await u.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() =>
      expect(a.criarCliente).toHaveBeenCalledWith({
        tipo: 'pessoa', nome: 'Maria Souza', documento: '123.456.789-09', telefone: '+55 (11) 91234-5678', email: '', observacao: ''
      })
    )
  })
})

describe('aviso ao salvar o cliente', () => {
  it('antes de salvar não existe área de anexos; depois do sucesso: aviso verde com foco, depois "Próximo passo"', async () => {
    instalar()
    const u = await abrirNovo()
    expect(screen.queryByRole('button', { name: 'Anexar PDF' })).not.toBeInTheDocument()
    expect(screen.queryByText('Documentos')).not.toBeInTheDocument()
    expect(screen.queryByText(/Próximo passo/)).not.toBeInTheDocument()
    await u.type(screen.getByLabelText('Nome'), 'Maria Souza')
    await u.type(screen.getByLabelText('Telefone'), '11912345678')
    await u.click(screen.getByRole('button', { name: 'Salvar' }))

    const aviso = await screen.findByRole('status')
    expect(aviso).toHaveTextContent('Cliente criado: Maria Souza')
    expect(aviso).toHaveFocus()
    const bloco = await screen.findByRole('region', { name: 'Próximo passo: anexar PDFs e adicionar contrato' })
    expect(within(bloco).getByRole('button', { name: 'Anexar PDF' })).toBeInTheDocument()
    expect(within(bloco).getByRole('button', { name: 'Novo contrato' })).toBeInTheDocument()
    // ordem: aviso → próximo passo → formulário
    const form = screen.getByRole('heading', { name: 'Dados do cliente' })
    expect(aviso.compareDocumentPosition(bloco) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(bloco.compareDocumentPosition(form) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('erro do processo principal: aviso vermelho com a mensagem e sem anexos', async () => {
    const a = instalar({
      criarCliente: vi.fn().mockRejectedValue(new Error("Error invoking remote method 'api:criarCliente': ValidacaoCliente: CPF inválido"))
    })
    const u = await abrirNovo()
    await u.type(screen.getByLabelText('Nome'), 'Maria')
    await u.type(screen.getByLabelText('Telefone'), '11912345678')
    await u.click(screen.getByRole('button', { name: 'Salvar' }))
    const aviso = await screen.findByRole('alert')
    expect(aviso).toHaveTextContent(/^CPF inválido$/)
    expect(aviso).toHaveFocus()
    expect(a.criarCliente).toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: 'Anexar PDF' })).not.toBeInTheDocument()
  })

  it('editar: aviso "Alterações salvas"', async () => {
    const a = instalar()
    const u = userEvent.setup()
    render(<Clientes abrirId={3} />)
    await screen.findByRole('heading', { name: 'Importado' })
    await u.clear(screen.getByLabelText('Nome'))
    await u.type(screen.getByLabelText('Nome'), 'Importado Silva')
    await u.click(screen.getByRole('button', { name: 'Salvar' }))
    const aviso = await screen.findByRole('status')
    expect(aviso).toHaveTextContent('Alterações salvas')
    expect(aviso).toHaveFocus()
    expect(a.atualizarCliente).toHaveBeenCalledWith(3, expect.objectContaining({ nome: 'Importado Silva' }))
    // cliente já existente: não aparece o bloco de próximo passo
    expect(screen.queryByText(/Próximo passo/)).not.toBeInTheDocument()
  })
})

describe('dados legados', () => {
  it('"Não informado" aparece como está, abre e salva sem bloquear; ao editar o telefone, valida', async () => {
    const a = instalar()
    const u = userEvent.setup()
    render(<Clientes abrirId={3} />)
    await screen.findByRole('heading', { name: 'Importado' })
    expect(screen.getByLabelText('Telefone')).toHaveValue('Não informado')
    await u.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(a.atualizarCliente).toHaveBeenCalledTimes(1))
    expect(a.atualizarCliente).toHaveBeenCalledWith(3, expect.objectContaining({ telefone: 'Não informado' }))
    await u.clear(screen.getByLabelText('Telefone'))
    await u.type(screen.getByLabelText('Telefone'), '1191')
    await u.click(screen.getByRole('button', { name: 'Salvar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Faltam ajustes: Telefone.')
    expect(a.atualizarCliente).toHaveBeenCalledTimes(1)
  })

  it('valores guardados sem formatação aparecem formatados na lista e na ficha', async () => {
    instalar({
      listarClientes: vi.fn().mockResolvedValue([{ ...resumo(legado), documento: '12345678909', telefone: '11 98888-7777' }]),
      obterCliente: vi.fn().mockResolvedValue({ ...legado, documento: '12345678909', telefone: '11 98888-7777' })
    })
    const u = userEvent.setup()
    render(<Clientes />)
    expect(await screen.findByText('123.456.789-09')).toBeInTheDocument()
    expect(screen.getByText('+55 (11) 98888-7777')).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: /Importado/ }))
    await screen.findByRole('heading', { name: 'Importado' })
    expect(screen.getByLabelText('CPF')).toHaveValue('123.456.789-09')
    expect(screen.getByLabelText('Telefone')).toHaveValue('+55 (11) 98888-7777')
  })
})

describe('contrato: placa, CNPJ e prêmio', () => {
  it('placa em maiúsculas com hífen, guardada normalizada; placa incompleta bloqueia', async () => {
    const a = instalar()
    const u = userEvent.setup()
    render(<FormContrato clienteId={7} aoSalvar={vi.fn()} aoCancelar={vi.fn()} />)
    await u.type(screen.getByLabelText('Seguradora ou operadora'), 'Porto')
    await u.type(screen.getByLabelText('Fim da vigência'), '2027-06-01')
    await u.type(screen.getByLabelText('Placa'), 'abc1d')
    expect(screen.getByLabelText('Placa')).toHaveValue('ABC-1D')
    await u.click(screen.getByRole('button', { name: 'Salvar contrato' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Faltam ajustes: Placa.')
    expect(a.criarContrato).not.toHaveBeenCalled()
    await u.type(screen.getByLabelText('Placa'), '23')
    expect(screen.getByLabelText('Placa')).toHaveValue('ABC-1D23')
    await u.click(screen.getByRole('button', { name: 'Salvar contrato' }))
    await waitFor(() => expect(a.criarContrato).toHaveBeenCalled())
    expect((a.criarContrato as ReturnType<typeof vi.fn>).mock.calls[0][0].camposProduto.placa).toBe('ABC1D23')
  })

  it('CNPJ do empresarial tem máscara e checa dígitos', async () => {
    instalar()
    const u = userEvent.setup()
    render(<FormContrato clienteId={7} aoSalvar={vi.fn()} aoCancelar={vi.fn()} produtoInicial="empresarial" />)
    await u.type(screen.getByLabelText('CNPJ'), '11222333000182')
    expect(screen.getByLabelText('CNPJ')).toHaveValue('11.222.333/0001-82')
    await u.tab()
    expect(await screen.findByText('CNPJ inválido')).toBeInTheDocument()
  })

  it('prêmio é mostrado em R$ ao sair do campo e continua sendo lido corretamente', async () => {
    const a = instalar()
    const u = userEvent.setup()
    render(<FormContrato clienteId={7} aoSalvar={vi.fn()} aoCancelar={vi.fn()} />)
    await u.type(screen.getByLabelText('Seguradora ou operadora'), 'Porto')
    await u.type(screen.getByLabelText('Fim da vigência'), '2027-06-01')
    await u.type(screen.getByLabelText('Prêmio (R$)'), '1234,5')
    await u.tab()
    expect((screen.getByLabelText('Prêmio (R$)') as HTMLInputElement).value.replace(/\s/g, ' ')).toBe('R$ 1.234,50')
    await u.click(screen.getByRole('button', { name: 'Salvar contrato' }))
    await waitFor(() => expect(a.criarContrato).toHaveBeenCalled())
    expect((a.criarContrato as ReturnType<typeof vi.fn>).mock.calls[0][0].premio).toBe(1234.5)
  })
})
