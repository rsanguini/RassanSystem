import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Importar } from '@/renderer/telas/Importar'
import type { Api } from '@/shared/api'
import type { PlanoImportacao, ResultadoImportacao } from '@/shared/tipos'

const plano: PlanoImportacao = {
  clientes: [
    { nome: 'Maria Silva', pdfs: [{ origem: 'C:\\o\\a.pdf', tipo: 'cotacao' }, { origem: 'C:\\b\\b.pdf', tipo: 'boleto' }, { origem: 'C:\\b\\c.pdf', tipo: 'boleto' }] },
    { nome: 'Bia', pdfs: [{ origem: 'C:\\o\\x.pdf', tipo: 'cotacao' }] }
  ],
  ignorados: ['C:\\o\\Maria\\foto.jpg']
}
const resultado: ResultadoImportacao = { clientes: 2, pdfs: 4, repetidos: 0, naLixeira: [], falhas: [] }

function instalar(sobre: Record<string, unknown> = {}) {
  const a = {
    escolherPastaImportacao: vi.fn(async (q: string) => (q === 'orcamentos' ? 'C:\\Antigas\\Orçamentos' : 'C:\\Antigas\\Boletos')),
    analisarImportacao: vi.fn().mockResolvedValue({ token: 't1', plano }),
    executarImportacao: vi.fn().mockResolvedValue(resultado),
    ...sobre
  } as Record<string, ReturnType<typeof vi.fn>>
  window.api = a as unknown as Api
  return a
}
beforeEach(() => {
  // @ts-expect-error limpeza entre testes
  delete window.api
})

describe('Importar', () => {
  it('diz que nada é apagado nem movido e só libera "Conferir" com as duas pastas', async () => {
    instalar()
    render(<Importar />)
    expect(screen.getByText(/nada será apagado ou movido/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Conferir' })).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: 'Escolher pasta de Orçamentos' }))
    expect(await screen.findByText('C:\\Antigas\\Orçamentos')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Conferir' })).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: 'Escolher pasta de Boletos' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Conferir' })).toBeEnabled())
  })

  it('mostra a lista para conferência antes de importar: o botão de importar só existe depois dela', async () => {
    const a = instalar()
    render(<Importar />)
    expect(screen.queryByRole('button', { name: /Importar agora/ })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Escolher pasta de Orçamentos' }))
    await userEvent.click(screen.getByRole('button', { name: 'Escolher pasta de Boletos' }))
    await userEvent.click(screen.getByRole('button', { name: 'Conferir' }))
    expect(await screen.findByText('Maria Silva')).toBeInTheDocument()
    expect(screen.getByText('Bia')).toBeInTheDocument()
    expect(screen.getByText(/2 clientes/)).toBeInTheDocument()
    expect(screen.getByText(/4 PDFs/)).toBeInTheDocument()
    expect(screen.getByText('C:\\o\\Maria\\foto.jpg')).toBeInTheDocument()
    expect(a.executarImportacao).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: /Importar agora/ })).toBeEnabled()
  })

  it('importar manda só o código da conferência e mostra o resumo', async () => {
    const a = instalar({
      executarImportacao: vi.fn().mockResolvedValue({
        ...resultado, repetidos: 1, naLixeira: ['Zé'], falhas: [{ origem: 'C:\\o\\ruim.pdf', motivo: 'O arquivo não é um PDF.' }]
      })
    })
    render(<Importar />)
    await userEvent.click(screen.getByRole('button', { name: 'Escolher pasta de Orçamentos' }))
    await userEvent.click(screen.getByRole('button', { name: 'Escolher pasta de Boletos' }))
    await userEvent.click(screen.getByRole('button', { name: 'Conferir' }))
    await userEvent.click(await screen.findByRole('button', { name: /Importar agora/ }))
    expect(a.executarImportacao).toHaveBeenCalledWith('t1')
    expect(await screen.findByText(/2 clientes novos e 4 PDFs copiados/)).toBeInTheDocument()
    expect(screen.getByText('C:\\o\\ruim.pdf')).toBeInTheDocument()
    expect(screen.getByText(/Zé/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Importar agora/ })).not.toBeInTheDocument()
  })

  it('erro ao importar aparece em português', async () => {
    instalar({ executarImportacao: vi.fn().mockRejectedValue(new Error('As pastas mudaram desde a conferência. Confira de novo.')) })
    render(<Importar />)
    await userEvent.click(screen.getByRole('button', { name: 'Escolher pasta de Orçamentos' }))
    await userEvent.click(screen.getByRole('button', { name: 'Escolher pasta de Boletos' }))
    await userEvent.click(screen.getByRole('button', { name: 'Conferir' }))
    await userEvent.click(await screen.findByRole('button', { name: /Importar agora/ }))
    expect(await screen.findByText(/As pastas mudaram/)).toBeInTheDocument()
  })
})

describe('Importar: recusas do main', () => {
  it('backup antes de importar falhou: mostra o erro e não mostra resumo', async () => {
    instalar({
      executarImportacao: vi.fn().mockRejectedValue(new Error("Error invoking remote method 'api:executarImportacao': Error: Não foi possível fazer o backup antes de importar. Nada foi copiado."))
    })
    render(<Importar />)
    await userEvent.click(screen.getByRole('button', { name: 'Escolher pasta de Orçamentos' }))
    await userEvent.click(screen.getByRole('button', { name: 'Escolher pasta de Boletos' }))
    await userEvent.click(screen.getByRole('button', { name: 'Conferir' }))
    await userEvent.click(await screen.findByRole('button', { name: /Importar agora/ }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/^Não foi possível fazer o backup antes de importar\. Nada foi copiado\.$/)
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('pasta recusada (mesma, aninhada ou do programa): mostra o motivo', async () => {
    instalar({
      escolherPastaImportacao: vi.fn().mockRejectedValue(new Error("Error invoking remote method 'api:escolherPastaImportacao': Error: Escolha pastas diferentes para Orçamentos e Boletos."))
    })
    render(<Importar />)
    await userEvent.click(screen.getByRole('button', { name: 'Escolher pasta de Boletos' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/^Escolha pastas diferentes para Orçamentos e Boletos\.$/)
    expect(screen.getAllByText('Nenhuma pasta escolhida')).toHaveLength(2)
  })
})
