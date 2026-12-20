import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DocumentosCliente } from '@/renderer/componentes/DocumentosCliente'
import type { Api } from '@/shared/api'
import { SEGURADORAS } from '@/shared/seguradoras'
import type { ContratoFicha, Documento } from '@/shared/tipos'

const doc: Documento = {
  id: 5, clienteId: 7, contratoId: null, cotacaoId: null, sinistroId: null, tipo: 'apolice', caminhoRelativo: 'Maria/Geral/2026-01-09_Apolice_PortoSeguro.pdf',
  nomeOriginal: 'apolice.pdf', data: '2026-01-09', seguradora: 'Porto Seguro', criadoEm: '2026-01-09'
}
const contrato = {
  id: 3, clienteId: 7, produto: 'automovel', seguradora: 'Porto', camposProduto: { placa: 'ABC1D23' }, situacao: 'ativo'
} as unknown as ContratoFicha

function instalar(sobre: Partial<Api> = {}) {
  const a = {
    listarDocumentos: vi.fn().mockResolvedValue([doc]),
    listarContratos: vi.fn().mockResolvedValue([contrato]),
    escolherPdf: vi.fn().mockResolvedValue('C:\\Downloads\\novo.pdf'),
    anexarPdf: vi.fn().mockResolvedValue(doc),
    abrirPdf: vi.fn().mockResolvedValue(undefined),
    abrirPastaCliente: vi.fn().mockResolvedValue(undefined),
    ...sobre
  } as unknown as Api
  window.api = a
  return a
}

beforeEach(() => {
  // @ts-expect-error limpeza entre testes
  delete window.api
})

describe('DocumentosCliente', () => {
  it('lista documentos com data, tipo, seguradora e nome, e abre pelo id', async () => {
    const u = userEvent.setup()
    const a = instalar()
    render(<DocumentosCliente clienteId={7} />)
    const linha = (await screen.findByText('2026-01-09_Apolice_PortoSeguro.pdf')).closest('tr')!
    expect(within(linha).getByText('09/01/2026')).toBeInTheDocument()
    expect(within(linha).getByText('Apólice')).toBeInTheDocument()
    expect(within(linha).getByText('Porto Seguro')).toBeInTheDocument()
    await u.click(within(linha).getByRole('button', { name: 'Abrir PDF 2026-01-09_Apolice_PortoSeguro.pdf' }))
    expect(a.abrirPdf).toHaveBeenCalledWith(5)
  })

  it('mostra aviso quando não há documentos e abre a pasta do cliente', async () => {
    const u = userEvent.setup()
    const a = instalar({ listarDocumentos: vi.fn().mockResolvedValue([]) })
    render(<DocumentosCliente clienteId={7} />)
    expect(await screen.findByText('Nenhum PDF guardado ainda.')).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Abrir pasta do cliente' }))
    expect(a.abrirPastaCliente).toHaveBeenCalledWith(7)
  })

  it('anexa: escolhe o arquivo, preenche tipo/data/seguradora/contrato e envia', async () => {
    const u = userEvent.setup()
    const a = instalar()
    render(<DocumentosCliente clienteId={7} />)
    await u.click(await screen.findByRole('button', { name: 'Anexar PDF' }))
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(
      expect.arrayContaining(['Cotação', 'Apólice', 'Proposta', 'Boleto', 'Outro'])
    )
    expect(document.querySelectorAll('datalist option')).toHaveLength(SEGURADORAS.length)
    expect(SEGURADORAS).toHaveLength(15)
    await u.click(screen.getByRole('button', { name: 'Escolher PDF' }))
    expect(await screen.findByText('novo.pdf')).toBeInTheDocument()
    await u.selectOptions(screen.getByLabelText('Tipo'), 'boleto')
    await u.type(screen.getByLabelText('Seguradora'), 'Zurich')
    await u.selectOptions(screen.getByLabelText('Contrato (opcional)'), '3')
    await u.click(screen.getByRole('button', { name: 'Guardar PDF' }))
    await waitFor(() => expect(a.anexarPdf).toHaveBeenCalled())
    const enviado = (a.anexarPdf as ReturnType<typeof vi.fn>).mock.calls[0][0]
    expect(enviado).toMatchObject({
      clienteId: 7, contratoId: 3, origem: 'C:\\Downloads\\novo.pdf', tipo: 'boleto', seguradora: 'Zurich'
    })
    expect(enviado.data).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(a.listarDocumentos).toHaveBeenCalledTimes(2)
  })

  it('sem arquivo escolhido pede para escolher; erro da API aparece em português', async () => {
    const u = userEvent.setup()
    instalar({
      escolherPdf: vi.fn().mockResolvedValue('C:\\x.pdf'),
      anexarPdf: vi.fn().mockRejectedValue(new Error("Error invoking remote method 'api:anexarPdf': Error: O arquivo não é um PDF."))
    })
    render(<DocumentosCliente clienteId={7} />)
    await u.click(await screen.findByRole('button', { name: 'Anexar PDF' }))
    await u.click(screen.getByRole('button', { name: 'Guardar PDF' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Escolha o arquivo PDF.')
    await u.click(screen.getByRole('button', { name: 'Escolher PDF' }))
    await u.click(screen.getByRole('button', { name: 'Guardar PDF' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('O arquivo não é um PDF.')
  })

  it('erro ao abrir mostra mensagem', async () => {
    const u = userEvent.setup()
    instalar({ abrirPdf: vi.fn().mockRejectedValue(new Error('O arquivo não está mais na pasta.')) })
    render(<DocumentosCliente clienteId={7} />)
    await u.click(await screen.findByRole('button', { name: /^Abrir PDF/ }))
    expect(await screen.findByRole('alert')).toHaveTextContent('O arquivo não está mais na pasta.')
  })

  it('o botão de cada linha leva o nome do arquivo e a coluna de ações tem título', async () => {
    instalar()
    render(<DocumentosCliente clienteId={7} />)
    expect(await screen.findByRole('button', { name: 'Abrir PDF 2026-01-09_Apolice_PortoSeguro.pdf' })).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Ações' })).toBeInTheDocument()
  })

  it('falha ao carregar os contratos mostra mensagem em português', async () => {
    const u = userEvent.setup()
    instalar({ listarContratos: vi.fn().mockRejectedValue(new Error('x')) })
    render(<DocumentosCliente clienteId={7} />)
    await u.click(await screen.findByRole('button', { name: 'Anexar PDF' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível carregar os contratos.')
  })
})
