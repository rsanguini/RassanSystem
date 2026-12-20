import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from '@/renderer/App'
import type { Api, ItemBackup } from '@/shared/api'

const itens: ItemBackup[] = [
  { id: 'local:2026-12-20-1230', carimbo: '2026-12-20-1230', origem: 'local' },
  { id: 'externo:2026-12-18-0905', carimbo: '2026-12-18-0905', origem: 'externo' }
]

function instalar(sobre: Record<string, unknown> = {}) {
  const a = {
    estadoInicial: vi.fn().mockResolvedValue('bloqueado'),
    entrar: vi.fn().mockResolvedValue({ ok: false, motivo: 'banco_ilegivel' }),
    entrarComCodigo: vi.fn(),
    listarBackupsSemBanco: vi.fn().mockResolvedValue({ temChaves: true, itens }),
    restaurarSemBanco: vi.fn().mockResolvedValue({ ok: true }),
    ...sobre
  } as Record<string, ReturnType<typeof vi.fn>>
  window.api = a as unknown as Api
  return a
}

beforeEach(() => {
  // @ts-expect-error limpeza entre testes
  delete window.api
})

async function abrirTela(u: ReturnType<typeof userEvent.setup>) {
  render(<App />)
  await u.click(await screen.findByRole('button', { name: 'Restaurar de um backup' }))
  await screen.findByRole('heading', { name: 'Restaurar de um backup' })
}

describe('tela de entrada: restaurar sem banco', () => {
  it('banco ilegível: a mensagem aponta para esta tela', async () => {
    instalar()
    const u = userEvent.setup()
    render(<App />)
    await u.type(await screen.findByLabelText('Senha'), 'senha-12345')
    await u.click(screen.getByRole('button', { name: 'Entrar' }))
    expect(await screen.findByText('Não foi possível abrir os dados. Use "Restaurar de um backup" nesta tela.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Restaurar de um backup' })).toBeInTheDocument()
  })

  it('escolhe, digita a senha, confirma e manda só o id e a senha', async () => {
    const a = instalar()
    const u = userEvent.setup()
    await abrirTela(u)
    await u.click(within(screen.getByRole('radiogroup', { name: 'Backups disponíveis' })).getByRole('radio', { name: /18\/12\/2026 09:05.*disco externo/ }))
    await u.type(screen.getByLabelText('Senha'), 'senha-12345')
    await u.click(screen.getByRole('button', { name: 'Restaurar o backup escolhido' }))
    const caixa = screen.getByRole('alertdialog')
    expect(caixa).toHaveTextContent('18/12/2026 09:05')
    expect(caixa).toHaveTextContent('fechar e abrir de novo')
    await u.click(within(caixa).getByRole('button', { name: 'Restaurar' }))
    await waitFor(() => expect(a.restaurarSemBanco).toHaveBeenCalledWith('externo:2026-12-18-0905', { tipo: 'senha', valor: 'senha-12345' }))
    expect(await screen.findByText(/O programa vai abrir de novo/)).toBeInTheDocument()
  })

  it('senha errada: mensagem clara e continua na tela', async () => {
    instalar({ restaurarSemBanco: vi.fn().mockResolvedValue({ ok: false, motivo: 'senha_incorreta' }) })
    const u = userEvent.setup()
    await abrirTela(u)
    await u.click(screen.getByRole('radio', { name: /20\/12\/2026 12:30/ }))
    await u.type(screen.getByLabelText('Senha'), 'errada-123')
    await u.click(screen.getByRole('button', { name: 'Restaurar o backup escolhido' }))
    await u.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Restaurar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Senha incorreta.')
  })

  it('com o código de recuperação', async () => {
    const a = instalar()
    const u = userEvent.setup()
    await abrirTela(u)
    await u.click(screen.getByRole('radio', { name: /20\/12\/2026 12:30/ }))
    await u.click(screen.getByRole('button', { name: 'Usar o código de recuperação' }))
    await u.type(screen.getByLabelText('Código de recuperação'), 'ABCDE-FGHJK-LMNPQ-RSTUV-WXYZ2')
    await u.click(screen.getByRole('button', { name: 'Restaurar o backup escolhido' }))
    await u.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Restaurar' }))
    await waitFor(() => expect(a.restaurarSemBanco).toHaveBeenCalledWith('local:2026-12-20-1230', { tipo: 'codigo', valor: 'ABCDE-FGHJK-LMNPQ-RSTUV-WXYZ2' }))
  })

  it('sem chaves.json: explica o caso e cita docs/recuperacao.md', async () => {
    instalar({ listarBackupsSemBanco: vi.fn().mockResolvedValue({ temChaves: false, itens: [itens[0]] }) })
    const u = userEvent.setup()
    await abrirTela(u)
    expect(screen.getByText(/arquivo de chaves deste computador está faltando ou estragado/)).toBeInTheDocument()
    expect(screen.getByText(/docs\/recuperacao\.md/)).toBeInTheDocument()
  })

  it('erro do Electron aparece sem o prefixo em inglês', async () => {
    instalar({ restaurarSemBanco: vi.fn().mockRejectedValue(new Error("Error invoking remote method 'api:restaurarSemBanco': Error: Este backup não abre com a sua chave ou está danificado. Nada foi alterado.")) })
    const u = userEvent.setup()
    await abrirTela(u)
    await u.click(screen.getByRole('radio', { name: /20\/12\/2026 12:30/ }))
    await u.type(screen.getByLabelText('Senha'), 'senha-12345')
    await u.click(screen.getByRole('button', { name: 'Restaurar o backup escolhido' }))
    await u.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Restaurar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/^Este backup não abre com a sua chave ou está danificado\. Nada foi alterado\.$/)
  })

  it('sem backups: diz isso; Voltar retorna para Entrar', async () => {
    instalar({ listarBackupsSemBanco: vi.fn().mockResolvedValue({ temChaves: true, itens: [] }) })
    const u = userEvent.setup()
    await abrirTela(u)
    expect(screen.getByText(/Nenhum backup encontrado/)).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Voltar' }))
    expect(await screen.findByRole('heading', { name: 'Entrar' })).toBeInTheDocument()
  })

  it('botão fica desabilitado até escolher backup e digitar a senha', async () => {
    instalar()
    const u = userEvent.setup()
    await abrirTela(u)
    const b = screen.getByRole('button', { name: 'Restaurar o backup escolhido' })
    expect(b).toBeDisabled()
    await u.click(screen.getByRole('radio', { name: /20\/12\/2026 12:30/ }))
    expect(b).toBeDisabled()
    await u.type(screen.getByLabelText('Senha'), 'x')
    expect(b).toBeEnabled()
  })
})

describe('primeiro acesso: já tenho backup (computador novo)', () => {
  it('mostra a restauração, cita C:\\Rassan\\Backups e Voltar retorna ao primeiro acesso', async () => {
    const a = instalar({
      estadoInicial: vi.fn().mockResolvedValue('primeiro_acesso'),
      criarAcesso: vi.fn(),
      listarBackupsSemBanco: vi.fn().mockResolvedValue({ temChaves: false, itens: [itens[0]] })
    })
    const u = userEvent.setup()
    render(<App />)
    await u.click(await screen.findByRole('button', { name: 'Já tenho backup (computador novo)' }))
    expect(await screen.findByRole('heading', { name: 'Restaurar de um backup' })).toBeInTheDocument()
    expect(screen.getAllByText(/C:\\Rassan\\Backups/).length).toBeGreaterThan(0)
    expect(screen.queryByText(/arquivo de chaves deste computador está faltando/)).not.toBeInTheDocument()
    await u.click(screen.getByRole('radio', { name: /20\/12\/2026 12:30/ }))
    await u.type(screen.getByLabelText('Senha'), 'senha-antiga-1')
    await u.click(screen.getByRole('button', { name: 'Restaurar o backup escolhido' }))
    await u.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Restaurar' }))
    await waitFor(() => expect(a.restaurarSemBanco).toHaveBeenCalledWith('local:2026-12-20-1230', { tipo: 'senha', valor: 'senha-antiga-1' }))
    expect(a.criarAcesso).not.toHaveBeenCalled()
  })

  it('Voltar retorna ao primeiro acesso sem criar nada', async () => {
    const a = instalar({
      estadoInicial: vi.fn().mockResolvedValue('primeiro_acesso'),
      criarAcesso: vi.fn(),
      listarBackupsSemBanco: vi.fn().mockResolvedValue({ temChaves: false, itens: [] })
    })
    const u = userEvent.setup()
    render(<App />)
    await u.click(await screen.findByRole('button', { name: 'Já tenho backup (computador novo)' }))
    expect(await screen.findByText(/Nenhum backup encontrado/)).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Voltar' }))
    expect(await screen.findByRole('heading', { name: 'Primeiro acesso' })).toBeInTheDocument()
    expect(a.criarAcesso).not.toHaveBeenCalled()
  })
})

it('tela de entrada: o texto diz que também lista os backups de C:\\Rassan\\Backups', async () => {
  instalar()
  const u = userEvent.setup()
  await abrirTela(u)
  expect(screen.getByText(/lista os backups encontrados em C:\\Rassan\\Backups/)).toBeInTheDocument()
})
